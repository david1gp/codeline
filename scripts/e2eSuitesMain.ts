import { e2eCheckpointStoreCreate } from "../e2e/e2eCheckpointStoreCreate.js"
import { e2eEnvironmentFileLoad } from "../e2e/e2eEnvironmentFileLoad.js"
import { e2eFixtureCleanupCreate } from "../e2e/e2eFixtureCleanupCreate.js"
import { e2eExpiredFixturesCleanupCreate } from "../e2e/e2eExpiredFixturesCleanupCreate.js"
import { e2eOriginGet } from "../e2e/e2eOriginGet.js"
import { e2eRepositoryRoot } from "../e2e/e2eRepositoryRoot.js"
import { e2eSuiteManifestDiscover } from "../e2e/e2eSuiteManifestDiscover.js"
import { e2eSuiteStepsRun } from "../e2e/e2eSuiteStepsRun.js"
import { e2eSuitesRun } from "../e2e/e2eSuitesRun.js"

e2eEnvironmentFileLoad()
const mode = process.argv[2]
if (mode !== "production" && mode !== "dev") throw new Error("Specify production or dev target")
const devOrigin = e2eOriginGet(process.env.E2E_DEV_ORIGIN ?? process.env.PUBLIC_ORIGIN, "E2E_DEV_ORIGIN")
const productionOrigin = "https://codeline-preview.david-siewert.com"
const origin = mode === "production" ? productionOrigin : devOrigin
if (!origin.startsWith("https://") || new URL(origin).origin !== origin)
  throw new Error("E2E_DEV_ORIGIN must be an HTTPS origin for dev mode")
const token = process.env.E2E_FIXTURE_API_TOKEN
if (!token) throw new Error("E2E_FIXTURE_API_TOKEN is required")

const suites = await e2eSuiteManifestDiscover(e2eRepositoryRoot)
if (suites.length === 0) throw new Error("No E2E suites discovered")
await e2eSuitesRun({
  target: mode,
  origin,
  suites,
  store: e2eCheckpointStoreCreate(),
  cleanup: e2eFixtureCleanupCreate(token, { production: productionOrigin, dev: devOrigin }),
  cleanupExpiredServerRuns: e2eExpiredFixturesCleanupCreate(token, {
    production: productionOrigin,
    dev: devOrigin,
  }),
  suiteRun: e2eSuiteStepsRun,
})
