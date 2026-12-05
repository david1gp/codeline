import { createEffect, onCleanup } from "solid-js"
import type { AppSidebarNavGroup } from "#ui/modules/app_sidebar/AppSidebarNavGroup.js"

/**
 * Replays a subtle entry animation (opacity 0→1, translateY 6px→0, 180ms ease-out)
 * on the main content whenever the active nav entry changes — but not on first
 * mount. The active entry is derived from the computed items (a consumer-set
 * `item.isActive` wins, otherwise the item matching `active`), so any active
 * switch triggers the replay. The animation uses the Web Animations API with
 * `fill: "none"`, so no transform lingers and scrolling/layout are untouched;
 * children are never re-mounted, only animated. Skipped under
 * `prefers-reduced-motion: reduce`. A pending animation is cancelled before a
 * new one starts, so rapid switches never double-fire.
 */
export function appShellContentAnimate(p: { groups: () => readonly AppSidebarNavGroup[]; active: () => string }): {
  contentRef: (element: HTMLElement) => void
} {
  let element: HTMLElement | undefined
  let current: Animation | undefined
  let previous: string | undefined
  let primed = false

  const reducedMotion = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches

  // Mirror the computed `isActive` mapping in AppShell.
  const activeId = () => {
    for (const group of p.groups())
      for (const item of group.items)
        if (item.isActive ?? (item.id ?? item.label) === p.active()) return item.id ?? item.label
    return p.active()
  }

  const replay = () => {
    const node = element
    if (!node?.isConnected || reducedMotion()) return
    try {
      current?.cancel()
      current = node.animate(
        [
          { opacity: "0", transform: "translateY(6px)" },
          { opacity: "1", transform: "translateY(0)" },
        ],
        { duration: 180, easing: "ease-out", fill: "none" },
      )
    } catch {
      // Web Animations API unavailable — leave the content as is.
    }
  }

  const contentRef = (next: HTMLElement) => {
    element = next
  }

  createEffect(activeId, (id) => {
    if (!primed) {
      primed = true
      previous = id
      return
    }
    if (id === previous) return
    previous = id
    replay()
  })

  onCleanup(() => {
    try {
      current?.cancel()
    } catch {
      // Animation already gone — nothing to stop.
    }
    element = undefined
  })

  return { contentRef }
}
