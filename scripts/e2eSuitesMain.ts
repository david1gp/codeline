import { e2eCheckpointStoreCreate } from "../e2e/e2eCheckpointStoreCreate.js"
import { e2eEnvironmentFileLoad } from "../e2e/e2eEnvironmentFileLoad.js"
import { e2eExpiredFixturesCleanupCreate } from "../e2e/e2eExpiredFixturesCleanupCreate.js"
import { e2eFixtureCleanupCreate } from "../e2e/e2eFixtureCleanupCreate.js"
import { e2eRepositoryRoot } from "../e2e/e2eRepositoryRoot.js"
import { e2eSuiteManifestDiscover } from "../e2e/e2eSuiteManifestDiscover.js"
import { e2eSuiteStepsRun } from "../e2e/e2eSuiteStepsRun.js"
import { e2eSuitesRun } from "../e2e/e2eSuitesRun.js"
import { e2eTargetResolve } from "../e2e/e2eTargetResolve.js"

e2eEnvironmentFileLoad()
const { target, origin, previewOrigin, productionOrigin } = e2eTargetResolve(process.argv[2], process.env)
const token = process.env.E2E_FIXTURE_API_TOKEN
if (!token) throw new Error("E2E_FIXTURE_API_TOKEN is required")

const suites = await e2eSuiteManifestDiscover(e2eRepositoryRoot)
if (suites.length === 0) throw new Error("No E2E suites discovered")
await e2eSuitesRun({
  target,
  origin,
  suites,
  store: e2eCheckpointStoreCreate(),
  cleanup: e2eFixtureCleanupCreate(token, { production: productionOrigin, preview: previewOrigin }),
  cleanupExpiredServerRuns: e2eExpiredFixturesCleanupCreate(token, {
    production: productionOrigin,
    preview: previewOrigin,
  }),
  suiteRun: e2eSuiteStepsRun,
})
