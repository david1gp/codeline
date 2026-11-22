import { render } from "@solidjs/web"
import { browserDiagnosticsInstall } from "./diagnostics/browserDiagnosticsInstall.js"
import { UiRouter } from "./UiRouter.js"
import "./tailwind.css"

browserDiagnosticsInstall()

const root = document.getElementById("app")

if (!root) {
  throw new Error("Missing application root")
}

render(() => <UiRouter />, root)
