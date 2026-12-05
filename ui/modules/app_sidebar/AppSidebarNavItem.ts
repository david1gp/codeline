/** A single entry of an AppSidebar navigation group. */
export interface AppSidebarNavItem {
  /** Stable identity for reordering; falls back to label when omitted. */
  id?: string
  /** MDI path string. */
  icon: string
  /** Optional classes for the entry icon, e.g. light and dark color utilities. */
  iconClass?: string
  label: string
  /** Compact label for the mobile bottom bar; falls back to `label`. */
  shortLabel?: string
  isActive?: boolean
  /** Short status or count shown beside the label; in the icon rail it becomes a dot. */
  badge?: string | number
  badgeTone?: "accent" | "alert"
  /** Completion percentage from 0 to 100, drawn as a thin bar below the label. Values outside that range are clamped. */
  progress?: number
  /** Independent actions displayed beside the item when hovered or keyboard focused. */
  quickActions?: { label: string; icon: string; onClick: () => void; disabled?: boolean }[]
  onClick?: () => void
  /** Enables inline renaming via double-click or F2; called with the trimmed, non-empty new label. */
  onRename?: (label: string) => void
  /** Enables deletion; called directly without confirmation so the consumer can implement undo or confirmation. */
  onDelete?: () => void
  /** Start in rename mode when the entry is first rendered, e.g. right after creating it. */
  autoEdit?: boolean
}
