import { sessionSidebarNewStateCreate } from "../session/ui/sessionSidebarNewStateCreate.js"
import type { WorkspaceScreenView } from "./workspaceScreenView.js"

export function sessionsWorkspacePageStateCreate(workspace: () => WorkspaceScreenView) {
  return { sidebar: sessionSidebarNewStateCreate(() => workspace().sessionList) }
}
