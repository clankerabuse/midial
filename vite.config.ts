import { starter as demo, performanceProject } from "./src/session.ts";
import { defineConfig } from "vite";
import { PlanChat } from "./codex.ts";
import { validateSettings, type PlanModel } from "./src/modelSettings.ts";
import { askGPT, question } from "./gpt.ts";
import { parseReply, type Reply } from "./src/chat.ts";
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
import { read, summary, type Session as Project } from "./src/session.ts";
import { patch } from "./src/sessionPatch.ts";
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
          writeFileSync(file, encode(demo()), { flag: "wx" });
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
                selectedClipId: selected || null,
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
            atomic(
              resolve(dir, "project.mid"),
              midi(performanceProject(project)),
            );
            atomic(resolve(dir, "summary.txt"), summary(project));
            if (raw && next !== raw) atomic(file + ".bak", raw);
            raw = next;
            version = hash(next);
            if (offer && offer.base !== version) {
              offer = null;
              broadcast();
            }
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
          if (JSON.parse(raw.replace(/^\uFEFF/, "")).schemaVersion < 3) {
            const old = file + ".pre-v3.bak";
            if (!existsSync(old)) writeFileSync(old, raw, { flag: "wx" });
          }
          atomic(file, data);
          return hash(data);
        }
        const historyFile = resolve(dir, "requests.json");
        const replies = resolve(dir, "replies.json");
        const controller = new AbortController();
        server.httpServer.once("close", () => controller.abort());
        let busy = "",
          offer: {
            id: string;
            base: string;
            data: unknown;
            score: Project;
          } | null = null;
        const mock =
          process.env.MIDIAL_CHAT_TEST === "1" &&
          process.env.MIDIAL_DIR === ".smoke-live";
        const api =
          mock || (!process.env.MIDIAL_DIR && !!process.env.OPENAI_API_KEY);
        const plan = new PlanChat((state) =>
          server.ws.send("plan:state", state),
        );
        server.httpServer.once("close", () => plan.close());
        let simulated = false;
        let listedModels: PlanModel[] = [];
        server.ws.on("plan:models", async (_, client) => {
          try {
            if (mock ? !simulated : !(await plan.status()).connected)
              throw Error("Sign in to load models.");
            listedModels = mock
              ? [
                  {
                    model: "studio",
                    name: "Studio",
                    isDefault: true,
                    defaultEffort: "medium",
                    levels: [
                      {
                        effort: "low",
                        description: "Quick responses for simple edits",
                      },
                      {
                        effort: "medium",
                        description: "Balances speed and reasoning depth",
                      },
                      {
                        effort: "high",
                        description: "More time for complex arrangements",
                      },
                      {
                        effort: "xhigh",
                        description: "Extra reasoning for the hardest tasks",
                      },
                    ],
                    speeds: [
                      {
                        id: "priority",
                        name: "Fast",
                        description: "Increased usage",
                      },
                    ],
                  },
                  {
                    model: "mini",
                    name: "Mini",
                    isDefault: false,
                    defaultEffort: "low",
                    levels: [
                      { effort: "low", description: "Quick responses" },
                      { effort: "high", description: "More reasoning" },
                    ],
                    speeds: [],
                  },
                ]
              : await plan.models();
            client.send("plan:models", { models: listedModels });
          } catch {
            client.send("plan:models", { models: [] });
          }
        });
        server.ws.on("plan:account", async ({ action }, client) => {
          try {
            if (mock) {
              if (action === "login") simulated = true;
              if (action === "logout") simulated = false;
              client.send("plan:state", { connected: simulated, plan: "test" });
              return;
            }
            if (action === "login") {
              const url = await plan.login();
              client.send("plan:login", { url });
              return;
            }
            if (action === "cancel") await plan.cancel();
            if (action === "logout" && !busy) await plan.logout();
            client.send("plan:state", await plan.status());
          } catch (err) {
            client.send("plan:state", { connected: false, error: String(err) });
          }
        });
        let planRequest = "";
        server.ws.on("plan:stop", ({ id }) => {
          if (id && planRequest === id) void plan.interrupt();
        });
        function chatState() {
          return { api, busy, offer: offer?.base === version ? offer : null };
        }
        function broadcast() {
          server.ws.send("messages:state", chatState());
        }
        server.ws.on("messages:apply", ({ id }, client) => {
          try {
            refresh();
            if (!offer || offer.id !== id || error)
              throw Error("Proposal unavailable. Please ask again.");
            commit(
              patch(read(raw), version, {
                ...(offer.data as object),
                id,
                base: offer.base,
              }),
            );
            offer = null;
            refresh();
            broadcast();
          } catch (e) {
            client.send("messages:error", String(e));
          }
        });
        async function answer(
          list: ReturnType<typeof requests>,
          manual?: Reply,
        ) {
          const msg = list.at(-1);
          busy = msg.id;
          if (msg.provider === "plan") planRequest = msg.id;
          offer = null;
          broadcast();
          try {
            let reply: string;
            const score = read(raw);
            try {
              const result =
                manual ??
                (mock
                  ? {
                      answer: "Try a pedal tone",
                      proposal: JSON.stringify({
                        changes: { tempo: 103 },
                        clips: score.channels[0].clips.length
                          ? {
                              [score.channels[0].clips[0].id]: {
                                notes: [{ pitch: 69, length: 240 }],
                              },
                            }
                          : undefined,
                      }),
                    }
                  : msg.provider === "plan"
                    ? await plan.ask(
                        question(score, list, readReplies().map),
                        msg.settings,
                      )
                    : await askGPT(
                        question(score, list, readReplies().map),
                        controller.signal,
                      ));
              reply = result.answer;
              if (result.proposal) {
                try {
                  const data = JSON.parse(result.proposal);
                  const proposed = patch(score, msg.revision, {
                    ...data,
                    id: busy,
                    base: msg.revision,
                  });
                  if (version === msg.revision)
                    offer = {
                      id: busy,
                      base: msg.revision,
                      data,
                      score: proposed,
                    };
                  else
                    reply +=
                      "\nScore changed. Ask again for an updated proposal.";
                } catch (e) {
                  reply += "\nProposal rejected. " + String(e);
                }
              }
            } catch (e) {
              reply = String(e);
            }
            if (controller.signal.aborted) return;
            const map = readReplies().map;
            map[busy] = reply;
            const body = JSON.stringify(map, null, 2);
            if (Buffer.byteLength(body) > 2e6)
              throw Error("Reply history full. Archive the chat files.");
            atomic(replies, body);
            server.ws.send("messages:replies", map);
          } catch (e) {
            server.ws.send("messages:error", String(e));
          } finally {
            busy = "";
            planRequest = "";
            broadcast();
          }
        }
        function requests() {
          const list = existsSync(historyFile)
            ? JSON.parse(source(historyFile))
            : [];
          if (!Array.isArray(list)) throw Error("Invalid request history");
          return list;
        }
        server.ws.on("messages:read", (_, client) => {
          try {
            client.send("messages:list", requests());
            client.send("messages:state", chatState());
          } catch {
            client.send("messages:error", "Cannot read live/requests.json");
          }
        });
        server.ws.on("messages:add", (data, client) => {
          try {
            const { text, eventId, context, id } = data;
            if (busy) throw Error("Wait for the current reply.");
            if (data.revision !== version)
              throw Error("Score changed. Prepare a fresh prompt.");
            const manual =
              data.provider === "manual" &&
              typeof data.reply === "string" &&
              data.reply.length <= 120000
                ? parseReply(data.reply)
                : undefined;
            if (
              !manual &&
              data.provider !== "plan" &&
              (data.provider !== "api" || !api)
            )
              throw Error("Choose a configured chat provider.");
            if (!/^[a-f0-9-]{36}$/.test(id))
              throw Error("Refresh Midial before sending.");
            if (
              ![text, eventId, context, id].every(
                (x) => typeof x === "string" && x.length <= 2000,
              ) ||
              !text.trim()
            )
              throw Error("Invalid message");
            if (error || !version || source(file) !== raw)
              throw Error("Wait for score sync and retry.");
            const list = requests();
            if (!list.some((m) => m.id === id)) {
              list.push({
                id,
                text,
                context,
                eventId,
                provider: data.provider,
                settings:
                  data.provider === "plan" && data.settings !== undefined
                    ? validateSettings(listedModels, data.settings)
                    : undefined,
                revision: version,
                time: Date.now(),
              });
              const body = JSON.stringify(list, null, 2);
              if (Buffer.byteLength(body) > 2e6)
                throw Error(
                  "History full. Archive live/requests.json and live/replies.json.",
                );
              atomic(historyFile, body);
              void answer(list, manual);
            }
            server.ws.send("messages:list", list);
          } catch (e) {
            client.send("messages:error", String(e));
          }
        });
        let lastReplies = "";
        function readReplies() {
          const body = existsSync(replies)
            ? source(replies).replace(/^\uFEFF/, "")
            : "{}";
          const map = JSON.parse(body);
          if (
            !map ||
            typeof map !== "object" ||
            Array.isArray(map) ||
            Object.values(map).some((v) => typeof v !== "string")
          )
            throw Error("Invalid replies");
          return { body, map };
        }
        server.ws.on("messages:read", (_, client) => {
          try {
            client.send("messages:replies", readReplies().map);
          } catch {
            client.send("messages:error", "Cannot read live/replies.json");
          }
        });
        function poll() {
          try {
            const { body, map } = readReplies();
            if (body !== lastReplies) {
              lastReplies = body;
              server.ws.send("messages:replies", map);
            }
          } catch {
            if (lastReplies !== "invalid")
              server.ws.send("messages:error", "Cannot read live/replies.json");
            lastReplies = "invalid";
          }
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
