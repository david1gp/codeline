/**
 * Decides whether the sidebar nav falls back to scrolling as a whole.
 *
 * The caller measures mode-independent heights: `fixed` is the total height of
 * all non-scrollable nav children, `floors` holds one reserved minimum per open
 * scrollable group that actually shows items (fixed chrome plus about two
 * rows), and `available` is the nav's content-box height. Empty or collapsed
 * groups reserve no floor; their chrome stays inside `fixed`.
 */
export function appSidebarScrollFallbackResolve(p: {
  /** Usable nav height (content box) the fixed block plus all floors must fit into. */
  available: number
  /** Total height of the fixed nav children (groups without items, headers, add rows). */
  fixed: number
  /** Reserved minimum per open scrollable group with items. */
  floors: number[]
  /** Current fallback state; near the boundary the mode sticks until `release` clears. */
  current: boolean
  /**
   * Hysteresis margin in px that delays leaving fallback mode. Defaults to 0:
   * the inputs are mode-independent (fixed chrome plus reserved floors), so the
   * decision cannot oscillate and needs no dead band by default.
   */
  release?: number
}): boolean {
  const need = p.fixed + p.floors.reduce((sum, floor) => sum + floor, 0)
  if (need > p.available) return true
  if (p.current && need > p.available - (p.release ?? 0)) return true
  return false
}
