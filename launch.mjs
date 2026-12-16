import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

// Read Vite's per-project discovery records. Leave lock ownership to Vite.
async function runningEditor() {
  const dir = resolve("node_modules/.vite/lock");
  if (process.env.MIDIAL_DIR || !existsSync(dir)) return;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".json")) continue;
    try {
      const record = JSON.parse(readFileSync(resolve(dir, file), "utf8"));
      if (record.command !== "dev" || resolve(record.root) !== process.cwd())
        continue;
      process.kill(record.pid, 0);
      const url = record.urls.local[0];
      if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url)) continue;
      const response = await fetch(url, {
        signal: AbortSignal.timeout(2000),
        redirect: "error",
      });
      if (response.ok && (await response.text()).includes("<title>Midial ·"))
        return url;
    } catch {
      // Stale or incomplete records are handled by the normal Vite startup.
    }
  }
}

const url = await runningEditor();
if (url) {
  console.log("Midial is already running at", url);
  if (process.argv.includes("--open")) {
    const [command, ...args] =
      process.platform === "win32"
        ? ["rundll32.exe", "url.dll,FileProtocolHandler"]
        : [process.platform === "darwin" ? "open" : "xdg-open"];
    execFileSync(command, [...args, url], { windowsHide: true });
  }
} else {
  await import("./node_modules/vite/bin/vite.js");
}
