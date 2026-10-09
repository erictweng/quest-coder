import { defineConfig, devices } from "@playwright/test";

/** Production-mode acceptance on isolated ports/storage; no attach to other worktrees. */
export default defineConfig({
  testDir: "./tests/e2e", timeout: 180_000, workers: 1, retries: 0,
  outputDir: ".data/spun-vault-teaching-results",
  reporter: [["list"], ["json", { outputFile: ".data/spun-vault-teaching-evidence/browser-results.json" }]],
  use: { actionTimeout: 15_000, baseURL: "http://localhost:3234", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "vault-teaching-desktop", testMatch: /spun-vault-teaching\.spec\.ts/, use: { ...devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } } },
    { name: "vault-teaching-phone", testMatch: /spun-vault-teaching\.spec\.ts/, use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "vault-neighbours", testMatch: /(spun-vault|vault-row|party-boss|forest-continuity|forest-story-controls|island-festival|ui-position-regressions|fresh-editor)\.spec\.ts/, use: { ...devices["Desktop Chrome"] } }
  ],
  webServer: [
    { command: "QUEST_CODER_RUNNER_TOKEN=spun-vault-non-production-test QUEST_CODER_RUNNER_PORT=8844 QUEST_CODER_PRIVATE_PACK_PATH=$PWD/runner/tests/fixtures/non-production-private-pack.json python3 runner/service/app.py", url: "http://127.0.0.1:8844/healthz", reuseExistingServer: false, timeout: 30_000 },
    { command: "QUEST_CODER_DATABASE_PATH=.data/spun-vault-teaching-e2e/quest-coder.sqlite QUEST_CODER_RUNNER_URL=http://127.0.0.1:8844 QUEST_CODER_RUNNER_TOKEN=spun-vault-non-production-test npm run start -- --port 3234", url: "http://localhost:3234/api/health", reuseExistingServer: false, timeout: 60_000 }
  ]
});
