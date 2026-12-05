import { onCleanup } from "solid-js"

/** Below this distance (px) two edges count as touching; floating-ui positions are fractional. */
const tolerance = 1

export interface FlyoutDock {
  /** Pass as Popover.Content ref. */
  attach: (content: HTMLElement) => void
}

/**
 * Keeps a rail flyout visually docked to its trigger tile. Floating-ui may shift the flyout
 * vertically to fit the viewport, so the docking point is measured instead of derived from the
 * placement. Writes to the content element:
 * - `data-dock`: "" when docked, plus "top" / "bottom" when the tile is flush with that edge
 * - `top` of its `[data-flyout-seam]` child: tile offset inside the flyout
 * (not on the content's own style, which is observed and would loop).
 */
export function appFlyoutDockCreate(trigger: () => HTMLElement | undefined): FlyoutDock {
  let observer: MutationObserver | undefined
  onCleanup(() => observer?.disconnect())

  function update(content: HTMLElement) {
    const tile = trigger()
    if (!tile) return
    const t = tile.getBoundingClientRect()
    // Layout box without the enter/exit scale transform (getBoundingClientRect would include it).
    const c = layoutRect(content)
    const docked =
      Math.abs(t.right - c.left) <= tolerance && t.top >= c.top - tolerance && t.bottom <= c.bottom + tolerance
    if (!docked) {
      content.removeAttribute("data-dock")
      return
    }
    const flags = ["docked"]
    if (Math.abs(t.top - c.top) <= tolerance) flags.push("top")
    if (Math.abs(t.bottom - c.bottom) <= tolerance) flags.push("bottom")
    content.setAttribute("data-dock", flags.join(" "))
    const seam = content.querySelector<HTMLElement>(":scope > [data-flyout-seam]")
    if (seam) seam.style.top = `${Math.max(0, t.top - c.top)}px`
  }

  function attach(content: HTMLElement) {
    observer?.disconnect()
    if (typeof MutationObserver === "undefined") return
    // floating-ui writes top/left inline on every reposition (scroll, resize, shift).
    observer = new MutationObserver(() => update(content))
    observer.observe(content, { attributes: true, attributeFilter: ["style", "data-placement"] })
    requestAnimationFrame(() => update(content))
  }

  return { attach }
}

function layoutRect(el: HTMLElement) {
  const parent = el.offsetParent
  let top: number
  let left: number
  if (!parent || parent === document.body) {
    top = el.offsetTop - window.scrollY
    left = el.offsetLeft - window.scrollX
  } else {
    const p = parent.getBoundingClientRect()
    top = p.top + parent.clientTop + el.offsetTop
    left = p.left + parent.clientLeft + el.offsetLeft
  }
  return { top, left, bottom: top + el.offsetHeight }
}
