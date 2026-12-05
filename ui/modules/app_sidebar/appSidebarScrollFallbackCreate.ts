import { onCleanup, untrack } from "solid-js"
import { appSidebarScrollFallbackResolve } from "#ui/modules/app_sidebar/appSidebarScrollFallbackResolve.js"

/** Rows kept visible per scrollable group before the nav falls back to scrolling as a whole. */
const floorRows = 2
/** A tile reserves its add row too, so allow it to shrink to one project row. */
const tileFloorRows = 1

/** A false→true edge waits out running transitions this long before showing the nav scrollbar. */
const activateGraceMs = 550
/** Bound for the wait: a genuinely small nav still falls back even while transitions run on. */
const activateDeadlineMs = 1200

/**
 * Switches the sidebar nav between list-scroll and fallback mode.
 *
 * List mode (no attribute): fixed chrome stays put and only each open
 * scrollable group's item list scrolls, so there is never more than one
 * scrollbar. Fallback mode (`data-scroll-fallback` on the nav): the lists
 * render at full height and the nav scrolls as a whole, as before.
 *
 * The decision uses mode-independent heights (fixed chrome plus one floor
 * per open group that actually shows items: chrome plus one or two rows),
 * so switching modes cannot oscillate once the layout settles. Each open
 * group's floor is written back as its `min-height`, so several scrollable
 * groups share the remaining space without ever overflowing the nav.
 * A verify pass forces fallback while the nav would overflow in list mode.
 *
 * Mid-animation rects are transient (a collapsing group still covers its old
 * height for ~500ms), so a false→true edge waits out running transitions
 * instead of flashing the nav scrollbar; leaving fallback applies at once.
 */
export function appSidebarScrollFallbackCreate(p: { enabled: () => boolean }): {
  /** Pass as ref of the nav element. */
  navRef: (nav: HTMLElement) => void
} {
  let nav: HTMLElement | undefined
  let sizes: ResizeObserver | undefined
  let rows: MutationObserver | undefined
  let fallback = true
  let scheduled = false
  let activateTimer: ReturnType<typeof setTimeout> | undefined
  let activateDeadline = 0

  const cancelPendingActivation = () => {
    if (activateTimer !== undefined) {
      clearTimeout(activateTimer)
      activateTimer = undefined
    }
    activateDeadline = 0
  }

  /**
   * True while a CSS transition or animation runs inside the nav, e.g. a
   * 500ms group height animation. Rects read mid-flight are transient: the
   * group still covers (about) its old height, so a fallback decision read
   * off them flips back once the animation lands.
   */
  const transitionsRunning = () => {
    if (!nav || typeof nav.getAnimations !== "function") return false
    return nav.getAnimations({ subtree: true }).some((animation) => {
      const state: string = animation.playState
      return state === "running" || state === "pending"
    })
  }

  const groups = () => (nav ? Array.from(nav.querySelectorAll(":scope > .app-sidebar-scroll-group")) : [])

  const apply = (next: boolean, floors: Map<Element, number>) => {
    fallback = next
    nav?.toggleAttribute("data-scroll-fallback", next)
    // The inline floor keeps the CSS minimum aligned with the measured one,
    // so the mode decision below can never overflow the nav in list mode.
    for (const group of groups()) {
      if (!(group instanceof HTMLElement)) continue
      const floor = floors.get(group)
      if (next || floor === undefined) group.style.removeProperty("min-height")
      else group.style.setProperty("min-height", `${floor}px`)
    }
  }

  /** Reserved minimum of one open scrollable group; undefined while closed or empty. */
  const measureGroup = (group: Element): number | undefined => {
    const list = group.querySelector("[data-scroll-list]")
    if (!(list instanceof HTMLElement)) return undefined
    // The items box collapses (aria-hidden) while the drawer is closed.
    const itemsBox = list.parentElement?.closest("[aria-hidden]")
    if (itemsBox?.getAttribute("aria-hidden") !== "false") return undefined
    const rows = list.querySelectorAll("[data-nav-entry]")
    if (rows.length === 0) return undefined
    // Invariant under the mode: the group is chrome plus the (possibly
    // constrained) list in both modes, so the difference is the chrome.
    // Ceiled: fractional row heights accumulate over many rows, and the
    // layout's scrollHeight rounds up while rects do not.
    const chrome = Math.ceil(group.getBoundingClientRect().height - list.getBoundingClientRect().height)
    const content = Math.ceil(list.firstElementChild?.getBoundingClientRect().height ?? list.scrollHeight)
    const minimumRows = list.closest("[data-scroll-tile]") ? tileFloorRows : floorRows
    const first = rows[0]?.getBoundingClientRect()
    const last = rows[Math.min(rows.length, minimumRows) - 1]?.getBoundingClientRect()
    const floorList = first && last && rows.length >= minimumRows ? Math.ceil(last.bottom - first.top) : content
    return chrome + Math.min(content, floorList)
  }

  /**
   * Holds a false→true edge while transitions run: the nav keeps list mode
   * (and no scrollbar) until the layout settles. Returns true while holding;
   * the retry re-runs the decision after the grace period, and the deadline
   * caps the wait for a genuinely small nav. Leaving fallback is never held.
   */
  const deferActivation = () => {
    const now = Date.now()
    if (activateDeadline === 0) activateDeadline = now + activateDeadlineMs
    if (now >= activateDeadline) {
      cancelPendingActivation()
      return false
    }
    if (activateTimer === undefined) {
      activateTimer = setTimeout(() => {
        activateTimer = undefined
        update()
      }, activateGraceMs)
    }
    return true
  }

  /** Content edge comparison: true while the nav would overflow in list mode. */
  const navOverflows = (style: CSSStyleDeclaration) => {
    if (!nav) return false
    const navBox = nav.getBoundingClientRect()
    const contentBottom = navBox.bottom - Number.parseFloat(style.paddingBottom)
    let maxBottom = 0
    for (const child of nav.children) {
      if (!(child instanceof HTMLElement) || child.classList.contains("app-sidebar-indicator")) continue
      maxBottom = Math.max(maxBottom, child.getBoundingClientRect().bottom)
    }
    return maxBottom > contentBottom + 1
  }

  const update = () => {
    scheduled = false
    if (!nav) return
    // Rail and other collapsed modes have no scrolling lists: the nav scrolls as a whole.
    // Untracked: also runs synchronously from the nav ref callback, which is no tracking scope.
    if (!untrack(p.enabled)) {
      cancelPendingActivation()
      apply(true, new Map())
      return
    }
    const style = getComputedStyle(nav)
    const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom) || 0
    // Floored with ceiled parts: scrollHeight rounds the true total up, so the
    // decision must fit the rounded-up need into the rounded-down space.
    const available = Math.floor(nav.getBoundingClientRect().height - padding)
    let fixed = 0
    const floors = new Map<Element, number>()
    for (const child of nav.children) {
      if (!(child instanceof HTMLElement)) continue
      if (child.classList.contains("app-sidebar-indicator")) continue
      if (child.classList.contains("app-sidebar-scroll-group")) {
        const floor = measureGroup(child)
        // Closed or empty groups keep their natural height as fixed chrome.
        if (floor === undefined) fixed += Math.ceil(child.getBoundingClientRect().height)
        else floors.set(child, floor)
        continue
      }
      fixed += Math.ceil(child.getBoundingClientRect().height)
    }
    const next = appSidebarScrollFallbackResolve({
      available,
      fixed,
      floors: [...floors.values()],
      current: fallback,
    })
    if (next && fallback) {
      apply(true, floors)
      return
    }
    if (!next) {
      cancelPendingActivation()
      apply(false, floors)
      // Verify pass: fractional accumulation can still push the rounded-up layout
      // past the nav edge. Compares content edges directly (no summation), so no
      // rounding gap applies; the indicator is excluded, it is absolutely
      // positioned and re-places itself on the mode switch.
      if (!navOverflows(style)) return
      if (transitionsRunning() && deferActivation()) return
      cancelPendingActivation()
      apply(true, floors)
      return
    }
    // A newly needed fallback waits out running transitions: mid-animation
    // rects are taller than the settled layout and would flash the nav
    // scrollbar for the animation's duration.
    if (transitionsRunning() && deferActivation()) return
    cancelPendingActivation()
    apply(true, floors)
  }

  const schedule = () => {
    if (scheduled) return
    scheduled = true
    requestAnimationFrame(update)
  }

  const navRef = (element: HTMLElement) => {
    sizes?.disconnect()
    rows?.disconnect()
    nav?.removeEventListener("transitionend", schedule)
    nav = element
    // Resolve synchronously so the first paint already uses the correct mode
    // instead of flashing the default for a frame.
    update()
    // A transition's end lands the layout: re-run the decision promptly
    // instead of waiting for the next resize or mutation.
    element.addEventListener("transitionend", schedule)
    if (typeof ResizeObserver !== "undefined") {
      sizes = new ResizeObserver(schedule)
      sizes.observe(element)
    }
    if (typeof MutationObserver !== "undefined") {
      rows = new MutationObserver(schedule)
      rows.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-hidden"] })
    }
  }

  if (typeof window !== "undefined") {
    window.addEventListener("resize", schedule)
    onCleanup(() => window.removeEventListener("resize", schedule))
  }
  onCleanup(() => {
    cancelPendingActivation()
    sizes?.disconnect()
    rows?.disconnect()
    nav?.removeEventListener("transitionend", schedule)
    nav = undefined
  })

  return { navRef }
}
