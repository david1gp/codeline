import { createContext } from "solid-js"

/**
 * Styling an AppSidebar hands down to the menus, flyouts and dropdowns it portals out of itself:
 * they leave the aside's DOM subtree, so neither its accent variable nor a scoping class reaches them.
 */
export const appSidebarPopoverContext = createContext<{
  popoverClass: () => string | undefined
  accentColor: () => string | undefined
}>({
  popoverClass: () => undefined,
  accentColor: () => undefined,
})
