import { defineConfig, devices } from "@playwright/test";

/** Isolated ports, database and results: never attach to another worktree's servers. */
export default defineConfig({
  testDir: "./tests/e2e", timeout: 600_000, workers: 1, retries: 0,
  outputDir: ".data/island-festival-results",
  reporter: [["list"], ["json", { outputFile: ".data/island-festival-evidence/browser-results.json" }]],
  use: { actionTimeout: 15_000, baseURL: "http://localhost:3194", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "festival-desktop", testMatch: /island-festival\.spec\.ts/, use: { ...devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } } },
    { name: "festival-phone", testMatch: /island-festival\.spec\.ts/, use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "festival-regression", testMatch: /(forest-continuity|tutorial-island|picky-dragon|wobblesworth|masquerade|royal-joust|numerology-goblin|fresh-editor|browser-run)\.spec\.ts/, use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    { command: "QUEST_CODER_RUNNER_TOKEN=festival-token QUEST_CODER_RUNNER_PORT=8814 QUEST_CODER_PRIVATE_PACK_PATH=$PWD/runner/tests/fixtures/non-production-private-pack.json python3 runner/service/app.py", url: "http://127.0.0.1:8814/healthz", reuseExistingServer: false, timeout: 30_000 },
    { command: "QUEST_CODER_DATABASE_PATH=.data/island-festival-e2e/quest-coder.sqlite QUEST_CODER_RUNNER_URL=http://127.0.0.1:8814 QUEST_CODER_RUNNER_TOKEN=festival-token npm run start -- --port 3194", url: "http://localhost:3194/api/health", reuseExistingServer: false, timeout: 60_000 }
  ]
});
