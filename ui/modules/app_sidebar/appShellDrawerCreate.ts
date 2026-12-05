import { onSettled } from "solid-js"
import { createSignalObject } from "#ui/utils/createSignalObject.js"

/** Mobile drawer keyboard handling and focus restoration. */
export function appShellDrawerCreate() {
  const open = createSignalObject(false)
  const mobile = createSignalObject(false)
  let drawer: HTMLElement | undefined
  let previous: HTMLElement | undefined
  const close = () => {
    if (!open.get()) return
    open.set(false)
    queueMicrotask(() => previous?.focus())
  }
  const show = (search = false) => {
    previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    open.set(true)
    requestAnimationFrame(() => {
      const target = search
        ? drawer?.querySelector<HTMLInputElement>('input[type="search"]')
        : drawer?.querySelector<HTMLElement>("[data-drawer-close]")
      target?.focus()
    })
  }
  onSettled(() => {
    const query = window.matchMedia("(max-width: 546px)")
    const update = () => {
      mobile.set(query.matches)
      if (!query.matches) close()
    }
    update()
    query.addEventListener("change", update)
    const keydown = (event: KeyboardEvent) => {
      if (mobile.get() && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        show(true)
        return
      }
      if (!open.get()) return
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault()
        close()
        return
      }
      if (event.key !== "Tab" || !drawer) return
      const focusable = Array.from(
        drawer.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => !el.closest('[inert], [aria-hidden="true"]') && el.getClientRects().length > 0)
      if (!focusable.length) return
      const first = focusable[0]!
      const last = focusable[focusable.length - 1]!
      if (event.shiftKey && (document.activeElement === first || !drawer.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !drawer.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener("keydown", keydown)
    return () => {
      query.removeEventListener("change", update)
      document.removeEventListener("keydown", keydown)
    }
  })
  return {
    open: open.get,
    mobile: mobile.get,
    show,
    close,
    attach: (el: HTMLElement) => {
      drawer = el
    },
  }
}
