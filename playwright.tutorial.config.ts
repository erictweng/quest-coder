import { defineConfig, devices } from "@playwright/test";

/** Isolated ports, database and results: never attach to another worktree's servers. */
export default defineConfig({
  testDir: "./tests/e2e", timeout: 600_000, workers: 1, retries: 0,
  outputDir: ".data/tutorial-workflow-results",
  reporter: [["list"], ["json", { outputFile: ".data/tutorial-workflow-evidence/browser-results.json" }]],
  use: { baseURL: "http://localhost:3186", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "tutorial-desktop", testMatch: /tutorial-workflow\.spec\.ts/, use: { ...devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } } },
    { name: "tutorial-phone", testMatch: /tutorial-workflow\.spec\.ts/, use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "tutorial-regression", testMatch: /(forest-continuity|tutorial-island|picky-dragon|wobblesworth|masquerade|royal-joust|numerology-goblin|fresh-editor|browser-run)\.spec\.ts/, use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    { command: "QUEST_CODER_RUNNER_TOKEN=tutorial-token QUEST_CODER_RUNNER_PORT=8804 QUEST_CODER_PRIVATE_PACK_PATH=$PWD/runner/tests/fixtures/non-production-private-pack.json python3 runner/service/app.py", url: "http://127.0.0.1:8804/healthz", reuseExistingServer: false, timeout: 30_000 },
    { command: "QUEST_CODER_DATABASE_PATH=.data/tutorial-workflow-e2e/quest-coder.sqlite QUEST_CODER_RUNNER_URL=http://127.0.0.1:8804 QUEST_CODER_RUNNER_TOKEN=tutorial-token npm run start -- --port 3186", url: "http://localhost:3186/api/health", reuseExistingServer: false, timeout: 60_000 }
  ]
});
