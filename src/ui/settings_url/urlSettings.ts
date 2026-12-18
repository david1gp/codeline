import type { SettingsSection } from "../../configuration/ui/settingsSectionSchema.js"
import { pageRouteSettings } from "./pageRouteSettings.js"

export function urlSettings(section?: SettingsSection): string {
  if (!section || section === "general") return pageRouteSettings.settings
  return `${pageRouteSettings.settings}?section=${encodeURIComponent(section)}`
}
