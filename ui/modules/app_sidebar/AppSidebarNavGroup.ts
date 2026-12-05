import type { AppSidebarNavItem } from "#ui/modules/app_sidebar/AppSidebarNavItem.js"

/** A labelled group of AppSidebar navigation entries. */
export interface AppSidebarNavGroup {
  /** Stable identity, e.g. for renamable groups; falls back to label when omitted. */
  id?: string
  label: string
  items: AppSidebarNavItem[]
  /** Enable item reordering. Indices refer to the current items array. */
  onReorder?: (fromIndex: number, toIndex: number) => void
  /** Optional action displayed after the group's items; also offered in the header menu. */
  addItem?: { label: string; icon?: string; onAdd: () => void }
  /** Draw a thin divider line above the group. */
  separator?: boolean
  /**
   * Give the group a fixed header and add row with only its item list scrolling.
   * Only applies in expanded (non-rail) mode while the drawer is open and holds
   * items; when fixed chrome plus the group floors no longer fit, the nav
   * switches to fallback mode (see appSidebarScrollFallbackCreate) where the
   * lists render at full height and the nav scrolls as a whole instead.
   */
  scrollable?: boolean
  /** Classes for the expanded list tile, including its fixed add row and in scroll fallback mode. */
  scrollListClass?: string
  /** Render the label as a drawer toggle that shows/hides the items. */
  collapsible?: boolean
  /** Initial drawer state when collapsible; defaults to closed. */
  defaultOpen?: boolean
  /**
   * MDI path shown in the icon rail while a collapsible drawer is closed; clicking it opens a
   * flyout with the items. Defaults to the first item's icon.
   */
  icon?: string
  /** Enables inline renaming of the header via F2 or its options menu; called with the trimmed, non-empty label. */
  onRename?: (label: string) => void
  /** Enables deleting the group via its options menu or the Delete key on the header. */
  onDelete?: () => void
  /** Adds "Insert category below" to the header's options menu. */
  onInsertAfter?: () => void
  /**
   * Start with the header in rename mode when first rendered, e.g. right after creating the group.
   * Cancelling (Escape) or confirming an empty name then calls onDelete.
   */
  autoEdit?: boolean
}
