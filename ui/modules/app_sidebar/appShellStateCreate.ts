import { createEffect, onSettled, untrack } from "solid-js"
import type { AppSidebarNavGroup } from "#ui/modules/app_sidebar/AppSidebarNavGroup.js"
import { createSignalObject, type SignalObject } from "#ui/utils/createSignalObject.js"
import { appShellCollapseCreate } from "#ui/modules/app_sidebar/appShellCollapseCreate.js"
import { appShellContentAnimate } from "#ui/modules/app_sidebar/appShellContentAnimate.js"
import { appShellDrawerCreate } from "#ui/modules/app_sidebar/appShellDrawerCreate.js"
import { appShellHashParse } from "#ui/modules/app_sidebar/appShellHashParse.js"

export function appShellStateCreate(p: {
  settingsOpen?: SignalObject<boolean>
  persistKey?: string
  routing?: "hash" | "none"
  active: string
  onChange: (id: string) => void
  groups: AppSidebarNavGroup[]
  areas?: readonly { id: string; label: string }[]
  activeArea?: string
  onAreaChange?: (id: string) => void
}) {
  const settingsOpen = p.settingsOpen ?? createSignalObject(false)
  const collapse = appShellCollapseCreate(settingsOpen, p.persistKey)
  const drawer = appShellDrawerCreate()
  const slug = (value: string) => value.toLowerCase().replaceAll(" ", "-")
  let ready = false
  let pendingHash: string | undefined
  // A route-less URL (e.g. Back to the initial page) shows the initial selection again.
  const initial = untrack(() => ({ active: p.active, area: p.activeArea }))
  const emptyHash = (hash: string) => hash === "" || hash === "#" || hash === "#/"
  const sync = () => {
    if (p.routing !== "hash" || typeof window === "undefined") return
    const hash = window.location.hash
    if (emptyHash(hash)) {
      pendingHash = undefined
      if (initial.area && initial.area !== p.activeArea && p.onAreaChange) p.onAreaChange(initial.area)
      if (initial.active !== p.active) p.onChange(initial.active)
      return
    }
    const route = appShellHashParse(
      hash,
      untrack(() => p.groups),
      p.areas,
    )
    if (!route) return
    const area = route.area ?? (p.areas?.length ? p.areas[0]?.id : undefined)
    if (area && area !== p.activeArea && p.onAreaChange) {
      pendingHash = hash
      p.onAreaChange(area)
      return
    }
    pendingHash = undefined
    if (route.item && route.item !== p.active) p.onChange(route.item)
  }
  const writeHash = (active: string, area?: string) => {
    if (p.routing !== "hash" || typeof window === "undefined") return
    const hash = area ? `#/${slug(area)}/${slug(active)}` : `#/${slug(active)}`
    if (window.location.hash !== hash) window.history.pushState(null, "", hash)
  }
  onSettled(() => {
    let disposed = false
    if (p.areas && p.areas.length >= 2) {
      queueMicrotask(() => {
        if (disposed) return
        sync()
        ready = true
      })
    } else {
      sync()
      ready = true
    }
    if (p.routing !== "hash")
      return () => {
        disposed = true
      }
    window.addEventListener("hashchange", sync)
    return () => {
      disposed = true
      window.removeEventListener("hashchange", sync)
    }
  })
  createEffect(
    // Snapshot the groups here so reactive `items` getters are read (and tracked) in the compute, not the effect.
    () => [p.active, p.activeArea, p.groups.map((group) => ({ ...group, items: [...group.items] })), p.areas] as const,
    ([active, area, groups, areas]) => {
      if (!ready || p.routing !== "hash" || typeof window === "undefined") return
      if (pendingHash) {
        const route = appShellHashParse(pendingHash, groups, areas)
        pendingHash = undefined
        if (route?.item && route.item !== active) p.onChange(route.item)
        return
      }
      // Back/forward must not be overwritten while the restored props propagate.
      if (emptyHash(window.location.hash) && active === initial.active && area === initial.area) return
      const route = appShellHashParse(window.location.hash, groups, areas)
      if (route?.item === active && (!route.area || route.area === area)) return
      writeHash(active, area)
    },
  )
  const select = (id: string) => {
    p.onChange(id)
    writeHash(id, p.activeArea)
  }
  const content = appShellContentAnimate({ groups: () => p.groups, active: () => p.active })
  return {
    drawer,
    settingsOpen,
    select,
    contentRef: content.contentRef,
    automaticMotion: collapse.automaticMotion,
    collapsed: {
      get: () => (drawer.mobile() ? false : collapse.collapsed.get()),
      set: (value: boolean) => {
        if (!drawer.mobile()) collapse.collapsed.set(value)
      },
    },
    navClick: (event: MouseEvent) => {
      const entry = (event.target as Element).closest<HTMLElement>("[data-nav-entry]")
      if (drawer.mobile() && entry && !entry.getAttribute("aria-label")?.includes("1-3")) drawer.close()
    },
  }
}
