import { defineConfig } from "vite";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  statSync,
  mkdirSync,
} from "node:fs";
import { resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { read, seed, summary, type Project } from "./src/music.ts";
import { patch } from "./src/patch.ts";
import { midi } from "./src/midi.ts";

const hash = (data: string) => createHash("sha256").update(data).digest("hex");
const encode = (p: Project) => JSON.stringify(p, null, 2) + "\n";
function atomic(path: string, data: string | Uint8Array) {
  const tmp = path + "." + randomUUID() + ".tmp";
  writeFileSync(tmp, data, { flag: "wx" });
  renameSync(tmp, path);
}
function source(path: string) {
  if (statSync(path).size > 2e6) throw Error("File exceeds 2 MB");
  return readFileSync(path, "utf8");
}

// The bridge is local to the Vite session. File names never come from a client.
export default defineConfig({
  cacheDir: process.env.MIDIAL_DIR
    ? "node_modules/.vite-test"
    : "node_modules/.vite",
  server: {
    host: "127.0.0.1",
    watch: {
      ignored: ["**/live/**", "**/.smoke-live/**", "**/test-results/**"],
    },
  },
  plugins: [
    {
      name: "midial-live",
      configureServer(server) {
        if (!server.httpServer || process.env.VITEST) return;
        const dir = resolve(process.env.MIDIAL_DIR || "live");
        mkdirSync(dir, { recursive: true });
        const file = resolve(dir, "project.json"),
          inbox = resolve(dir, "edit.json"),
          session = resolve(dir, "session.json");
        if (!existsSync(file) && !existsSync(file + ".bak"))
          writeFileSync(file, encode(seed()), { flag: "wx" });
        let version = "",
          error = "",
          raw = "",
          selected = "";
        let lastEdit: {
          hash: string;
          id?: string;
          accepted: boolean;
          error?: string;
          revision?: string;
        } | null = null;
        try {
          lastEdit = JSON.parse(source(session)).lastEdit ?? null;
        } catch {
          /* first launch */
        }
        function status() {
          atomic(
            session,
            JSON.stringify(
              {
                revision: version,
                selectedEventId: selected || null,
                error: error || null,
                lastEdit,
              },
              null,
              2,
            ),
          );
        }
        server.ws.on("score:select", ({ id }) => {
          if (typeof id === "string" && id.length <= 256) {
            selected = id;
            try {
              status();
            } catch {
              /* refresh reports disk errors */
            }
          }
        });
        function refresh() {
          try {
            const next = source(file);
            if (next === raw && !error && version) return;
            const project = read(next);
            atomic(resolve(dir, "project.mid"), midi(project));
            atomic(resolve(dir, "summary.txt"), summary(project));
            if (raw && next !== raw) atomic(file + ".bak", raw);
            raw = next;
            version = hash(next);
            error = "";
            status();
            server.ws.send("score:state", { version, project });
          } catch (e) {
            if (String(e) !== error) {
              error = String(e);
              try {
                status();
              } catch {}
              server.ws.send("score:state", { error });
            }
          }
        }
        function commit(project: Project) {
          const data = encode(project);
          if (source(file) !== raw)
            throw Error("File changed during save. Retry.");
          atomic(file, data);
          return hash(data);
        }
        function poll() {
          refresh();
          if (!existsSync(inbox) || error) return;
          let digest = "",
            id: string | undefined;
          try {
            const text = source(inbox);
            digest = hash(text);
            if (lastEdit?.hash === digest) return;
            const req = JSON.parse(text.replace(/^\uFEFF/, ""));
            if (typeof req?.id === "string") id = req.id.slice(0, 128);
            const revision = commit(patch(read(raw), version, req));
            lastEdit = { id, hash: digest, accepted: true, revision };
            refresh();
          } catch (e) {
            if (lastEdit?.hash === digest) return;
            lastEdit = { id, hash: digest, accepted: false, error: String(e) };
          }
          try {
            status();
          } catch {
            /* retry on next score update */
          }
        }
        poll();
        const timer = setInterval(poll, 400).unref();
        server.httpServer.once("close", () => clearInterval(timer));
        server.ws.on("score:read", (_, client) => {
          refresh();
          client.send(
            "score:state",
            error ? { error } : { version, project: read(raw) },
          );
        });
        server.ws.on("score:write", ({ base, body, id }, client) => {
          try {
            refresh();
            if (error) throw Error(error);
            if (base !== version) {
              client.send("score:state", {
                version,
                project: read(raw),
                rejected: id,
              });
              return;
            }
            const next = commit(read(body));
            client.send("score:saved", { id, version: next });
            refresh();
          } catch (e) {
            client.send("score:failed", { error: String(e) });
          }
        });
      },
    },
  ],
});
