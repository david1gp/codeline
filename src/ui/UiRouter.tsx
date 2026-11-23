import { createRouter, intentPreload } from "@solidjs/router"
import { getRoutesAuth } from "../identity/auth_url/getRoutesAuth.js"
import { getRoutesNote } from "../note/note_url/getRoutesNote.js"
import { ApplicationRoot } from "./ApplicationRoot.js"
import { getRoutesDashboard } from "./dashboard_url/getRoutesDashboard.js"
import { getRoutesDemo } from "./demo_url/getRoutesDemo.js"
import { getRoutesFiles } from "./files_url/getRoutesFiles.js"
import { getRoutesSettings } from "./settings_url/getRoutesSettings.js"
import { getRoutesSimulate } from "./simulate_url/getRoutesSimulate.js"
import { getRoutesWorkspace } from "./workspace_url/getRoutesWorkspace.js"

export const UiRouter = createRouter({
  preloadLinks: intentPreload(),
  routes: [
    {
      path: "/",
      component: ApplicationRoot,
      children: [
        ...getRoutesDashboard(),
        ...getRoutesWorkspace(),
        ...getRoutesFiles(),
        ...getRoutesNote(),
        ...getRoutesSettings(),
        ...getRoutesSimulate(),
      ],
    },
    ...getRoutesAuth(),
    ...getRoutesDemo(),
  ],
})
