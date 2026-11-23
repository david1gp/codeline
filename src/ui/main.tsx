import { render } from "@solidjs/web"
import { Loading } from "solid-js"
import { browserDiagnosticsInstall } from "./diagnostics/browserDiagnosticsInstall.js"
import { UiRouter } from "./UiRouter.js"
import "./tailwind.css"

browserDiagnosticsInstall()

const root = document.getElementById("app")

if (!root) {
  throw new Error("Missing application root")
}

render(
  () => (
    <Loading
      fallback={
        <p class="grid min-h-screen place-items-center" role="status">
          Loading Codeline…
        </p>
      }
    >
      <UiRouter />
    </Loading>
  ),
  root,
)
