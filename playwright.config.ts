import { defineConfig } from "@playwright/test"
import { e2eEnvironmentFileLoad } from "./e2e/e2eEnvironmentFileLoad.js"
import { e2eOriginGet } from "./e2e/e2eOriginGet.js"

/**
 * The end-to-end run never starts application or dependency processes of its own, so the
 * target server must already be running. The local `.env` is loaded first so the run and
 * its setup and cleanup scripts read the same development values.
 */
e2eEnvironmentFileLoad()

export default defineConfig({
  expect: { timeout: 15_000 },
  forbidOnly: true,
  fullyParallel: false,
  reporter: [["list"]],
  retries: 0,
  testDir: "./e2e",
  use: {
    baseURL: e2eOriginGet(),
    trace: "off",
  },
  workers: 1,
})
