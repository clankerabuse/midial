import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:5198",
    viewport: { width: 1360, height: 950 },
  },
  webServer: {
    command: "npm run dev -- --port 5198 --strictPort --bypass-lock",
    env: { MIDIAL_DIR: ".smoke-live", MIDIAL_CHAT_TEST: "1" },
    url: "http://127.0.0.1:5198",
  },
});
