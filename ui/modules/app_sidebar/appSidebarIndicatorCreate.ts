import { type Accessor, createSignal, onCleanup, onSettled } from "solid-js"

export interface SidebarIndicatorRect {
  x: number
  y: number
  width: number
  height: number
}

/** Reactive view of the sliding active indicator. */
export interface SidebarIndicator {
  /** Pass as ref of the entries container (the scrolling nav). */
  containerRef: (container: HTMLElement) => void
  /** True once positioned on a visible entry; gates the transparent-entry styles. */
  ready: Accessor<boolean>
  /** Inline style of the indicator element. */
  style: () => {
    transform: string
    width: string
    height: string
    opacity: number
    transition?: string
    // Kebab-case: Solid's object-form style binding passes keys to setProperty as-is.
    "clip-path"?: string
  }
}

/**
 * Positions one absolutely-placed indicator behind the active `[data-nav-entry]`
 * inside its container. The position is the entry's rect relative to the container
 * plus its scroll offset, so the indicator scrolls with the content. Re-measures on
 * active changes (MutationObserver), container/entry resizes (ResizeObserver, e.g. the
 * collapsed toggle), window resize and scroll events (capture phase, so nested group
 * lists are followed instantly without transition). While no active entry is visible
 * (group collapsed, filtered out) the indicator hides without moving.
 *
 * Entries inside a scrollable group list (`[data-scroll-list]`) are clipped to the
 * list's visible rect via `clip-path`, so the indicator never overlaps the fixed
 * group header or add row; when the entry is fully scrolled out the indicator hides.
 * On active changes the list scrolls the entry into view (`nearest`, smooth unless
 * reduced motion) without moving the page or main content.
 */
export function appSidebarIndicatorCreate(): SidebarIndicator {
  const [rect, setRect] = createSignal<SidebarIndicatorRect>({ x: 0, y: 0, width: 0, height: 0 })
  const [visible, setVisible] = createSignal(false)
  const [ready, setReady] = createSignal(false)
  const [animated, setAnimated] = createSignal(false)
  const [clip, setClip] = createSignal<string | undefined>(undefined)
  const [scrolledOut, setScrolledOut] = createSignal(false)
  let container: HTMLElement | undefined
  let mutations: MutationObserver | undefined
  let sizes: ResizeObserver | undefined
  let observedEntry: Element | undefined
  /** Last known size per observed entry; the initial observe notification carries no change. */
  const entrySizes = new Map<Element, string>()
  let enableTimer: ReturnType<typeof setTimeout> | undefined
  let raf = 0
  let lastEntry: Element | null = null

  const reducedMotion = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches

  // The rail tile (data-active) precedes its entries in DOM order, so the first match
  // is not always the visible one (e.g. expanded mode with the active entry inside an
  // open drawer: the rail tile is hidden). Return the first visible candidate.
  const activeEntry = (): HTMLElement | null => {
    if (!container) return null
    const candidates = container.querySelectorAll<HTMLElement>(
      ":scope [data-nav-entry][aria-current='page'], :scope [data-nav-entry][data-active]",
    )
    for (const entry of candidates) {
      if (entryVisible(entry)) return entry
    }
    return null
  }

  function entryVisible(entry: HTMLElement | null): entry is HTMLElement {
    if (!entry?.isConnected) return false
    // Collapsible wrappers hide content via aria-hidden while keeping layout for the height animation.
    if (entry.closest("[aria-hidden='true']")) return false
    if (entry.offsetParent === null) return false
    const box = entry.getBoundingClientRect()
    return box.width > 0 && box.height > 0
  }

  function entrySizeKey(entry: Element) {
    const box = entry.getBoundingClientRect()
    return `${box.width}x${box.height}`
  }

  function observeEntry(entry: HTMLElement) {
    if (!sizes || observedEntry === entry) return
    if (observedEntry) {
      sizes.unobserve(observedEntry)
      entrySizes.delete(observedEntry)
    }
    observedEntry = entry
    // Seed the size so the initial observe notification (no change yet) is ignored
    // instead of cancelling a running glide via placeInstant.
    entrySizes.set(entry, entrySizeKey(entry))
    sizes.observe(entry)
  }

  function place(animate: boolean) {
    if (!container) return
    const entry = activeEntry()
    if (!entryVisible(entry)) {
      // Keep the last rect: no movement while hidden.
      setVisible(false)
      lastEntry = null
      return
    }
    const box = container.getBoundingClientRect()
    const item = entry.getBoundingClientRect()
    const next = {
      x: item.left - box.left - container.clientLeft + container.scrollLeft,
      y: item.top - box.top - container.clientTop + container.scrollTop,
      width: item.width,
      height: item.height,
    }
    setRect(next)
    clipToList(entry, next, box)
    if (animate && entry !== lastEntry) scrollEntryIntoList(entry)
    lastEntry = entry
    observeEntry(entry)
    setVisible(true)
    // First positioning never animates: glide only once a previous position exists.
    setAnimated(animate && ready() && !reducedMotion())
    setReady(true)
  }

  /** Clip the indicator to the visible rect of the entry's inner scroll list, if any. */
  function clipToList(entry: HTMLElement, next: SidebarIndicatorRect, box: DOMRect) {
    let clipper: HTMLElement | undefined
    let parent = entry.parentElement
    while (parent && parent !== container) {
      if (parent.scrollHeight > parent.clientHeight + 1) {
        clipper = parent
        break
      }
      parent = parent.parentElement
    }
    if (!clipper || !container) {
      setClip(undefined)
      setScrolledOut(false)
      return
    }
    const list = clipper.getBoundingClientRect()
    // List padding box expressed in container content coords (same frame as the rect).
    const left = list.left + clipper.clientLeft - box.left - container.clientLeft + container.scrollLeft
    const top = list.top + clipper.clientTop - box.top - container.clientTop + container.scrollTop
    const right = left + clipper.clientWidth
    const bottom = top + clipper.clientHeight
    const innerLeft = Math.max(next.x, left)
    const innerTop = Math.max(next.y, top)
    const innerRight = Math.min(next.x + next.width, right)
    const innerBottom = Math.min(next.y + next.height, bottom)
    if (innerRight <= innerLeft || innerBottom <= innerTop) {
      setClip(undefined)
      setScrolledOut(true)
      return
    }
    setScrolledOut(false)
    const insetTop = innerTop - next.y
    const insetRight = next.x + next.width - innerRight
    const insetBottom = next.y + next.height - innerBottom
    const insetLeft = innerLeft - next.x
    const value = `inset(${insetTop}px ${insetRight}px ${insetBottom}px ${insetLeft}px)`
    setClip(value)
  }

  /** Reveal the entry inside its group list only; never scrolls the page or main content. */
  function scrollEntryIntoList(entry: HTMLElement) {
    const list = entry.closest("[data-scroll-list]")
    if (!(list instanceof HTMLElement)) return
    const listBox = list.getBoundingClientRect()
    const itemBox = entry.getBoundingClientRect()
    const above = itemBox.top < listBox.top - 1
    const below = itemBox.bottom > listBox.bottom + 1
    if (!above && !below) return
    const delta = above ? itemBox.top - listBox.top : itemBox.bottom - listBox.bottom
    list.scrollBy({ top: delta, behavior: reducedMotion() ? "auto" : "smooth" })
  }

  function placeInstant() {
    place(false)
    if (typeof window === "undefined") return
    clearTimeout(enableTimer)
    // ResizeObserver fires until the collapse/width animation settles; re-enable after.
    enableTimer = setTimeout(() => setAnimated(!reducedMotion() && ready()), 120)
  }

  function containerRef(next: HTMLElement) {
    container = next
  }

  onSettled(() => {
    if (typeof MutationObserver !== "undefined" && container) {
      mutations = new MutationObserver(() => place(true))
      mutations.observe(container, {
        attributes: true,
        // data-scroll-fallback: the fallback helper's mode switch repositions
        // every entry, so the indicator re-places instead of floating stale.
        attributeFilter: ["aria-current", "data-active", "aria-hidden", "class", "data-scroll-fallback"],
        childList: true,
        subtree: true,
      })
    }
    if (typeof ResizeObserver !== "undefined" && container) {
      sizes = new ResizeObserver((records) => {
        for (const record of records) {
          if (record.target === container) {
            placeInstant()
            return
          }
          // Entry records: ignore the initial observe notification (seeded size, no change).
          const key = entrySizeKey(record.target)
          if (entrySizes.get(record.target) === key) continue
          entrySizes.set(record.target, key)
          placeInstant()
          return
        }
      })
      sizes.observe(container)
    }
    if (typeof window !== "undefined") {
      window.addEventListener("resize", placeInstant)
      // Scroll events do not bubble: capture phase also catches nested group lists,
      // so the indicator follows them instantly instead of gliding behind.
      container?.addEventListener("scroll", placeInstant, true)
    }
    place(false)
    raf = requestAnimationFrame(() => setAnimated(!reducedMotion() && ready()))
  })

  onCleanup(() => {
    mutations?.disconnect()
    sizes?.disconnect()
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", placeInstant)
      container?.removeEventListener("scroll", placeInstant, true)
      clearTimeout(enableTimer)
      cancelAnimationFrame(raf)
    }
  })

  const style = () => {
    const box = rect()
    return {
      transform: `translate(${box.x}px, ${box.y}px)`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      opacity: visible() && !scrolledOut() ? 1 : 0,
      transition: animated() ? undefined : "none",
      "clip-path": clip(),
    }
  }

  return { containerRef, ready, style }
}
