import { mdiClose } from "@adaptive-ds/mdi/mdiClose.js"
import { mdiDotsHorizontal } from "@adaptive-ds/mdi/mdiDotsHorizontal.js"
import { mdiMagnify } from "@adaptive-ds/mdi/mdiMagnify.js"
import { mdiMenu } from "@adaptive-ds/mdi/mdiMenu.js"
import type { JSX } from "@solidjs/web"
import { For, type Element as JSXElement, Show } from "solid-js"
import { AppSidebar, type AppSidebarProps } from "#ui/modules/app_sidebar/AppSidebar.jsx"
import "./AppShell.css"
import { ttt } from "#ui/i18n/ttt.js"
import { appFontScaleStyle } from "#ui/modules/app_sidebar/appFontScaleStyle.js"
import { appShellStateCreate } from "#ui/modules/app_sidebar/appShellStateCreate.js"
import { Icon } from "#ui/static/icon/Icon.jsx"
import type { SignalObject } from "#ui/utils/createSignalObject.js"

/**
 * Application shell around AppSidebar: hash routing, persisted rail, mobile header, drawer and bottom tab bar. Example:
 * `<AppShell logo={<Logo />} brand="Atlas" groups={groups()} active={active()}
 *   onChange={setActive} bottomNav={["projects"]} settingsOpen={settingsOpen}
 *   sidebarProps={{ accentColor: "#2563eb" }} routing="hash" persistKey="sidebar">
 *   <Page />
 * </AppShell>`
 */
export function AppShell(p: {
  settingsOpen?: SignalObject<boolean>
  persistKey?: string
  routing?: "hash" | "none"
  active: string
  onChange: (id: string) => void
  areas?: { id: string; label: string; icon: string }[]
  activeArea?: string
  onAreaChange?: (id: string) => void
  bottomNav: readonly string[]
  class?: string
  style?: JSX.CSSProperties
  fontScale?: number
  backdrop?: JSXElement
  sidebarExtra?: JSXElement
  navigationExtra?: JSXElement
  sidebarProps?: Omit<AppSidebarProps, "collapsed" | "groups" | "logo" | "brand">
  groups: AppSidebarProps["groups"]
  logo: JSXElement
  brand: JSXElement
  labels?: { search?: string; menu?: string; close?: string; navigation?: string; more?: string }
  children: JSXElement
}) {
  const state = appShellStateCreate(p)
  return (
    <div
      class={`app-shell relative isolate flex h-dvh w-full shrink-0 overflow-clip ${p.class ?? ""}`}
      style={{
        "--app-sidebar-accent": p.sidebarProps?.accentColor ?? "#2563eb",
        ...appFontScaleStyle(p.fontScale ?? 1),
        ...p.style,
      }}
      data-viewport-shell
    >
      {p.backdrop}
      <header class="app-shell-mobile-header">
        <span class="flex items-center gap-2 text-lg font-bold">
          {p.logo}
          <span class={p.areas && p.areas.length >= 2 ? "flex flex-col leading-tight" : undefined}>
            <span>{p.brand}</span>
            <Show when={p.areas && p.areas.length >= 2}>
              <span class="text-xs font-medium">
                {(p.areas?.find((area) => area.id === p.activeArea) ?? p.areas?.[0])?.label}
              </span>
            </Show>
          </span>
        </span>
        <div class="flex items-center gap-2">
          <button
            type="button"
            aria-label={p.labels?.search ?? ttt("Open search")}
            onClick={() => state.drawer.show(true)}
          >
            <Icon path={mdiMagnify} class="size-5" />
          </button>
          <button
            type="button"
            aria-label={p.labels?.menu ?? ttt("Open menu")}
            aria-expanded={state.drawer.open() ? "true" : "false"}
            onClick={() => state.drawer.show()}
          >
            <Icon path={mdiMenu} class="size-5" />
          </button>
        </div>
      </header>
      <Show when={state.drawer.mobile() && state.drawer.open()}>
        <div class="app-shell-drawer-backdrop" onClick={state.drawer.close} aria-hidden="true" />
      </Show>
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: role/aria-modal are only set together while the mobile drawer is open as a dialog */}
      <div
        ref={state.drawer.attach}
        class={`app-shell-dock relative flex shrink-0 ${state.drawer.open() ? "app-shell-drawer-open" : ""}`}
        role={state.drawer.mobile() && state.drawer.open() ? "dialog" : undefined}
        aria-modal={state.drawer.mobile() && state.drawer.open() ? "true" : undefined}
        aria-label={
          state.drawer.mobile() && state.drawer.open() ? (p.labels?.navigation ?? ttt("Navigation")) : undefined
        }
        inert={state.drawer.mobile() && !state.drawer.open()}
        onClick={state.navClick}
      >
        <button
          type="button"
          data-drawer-close
          class="app-shell-drawer-close"
          aria-label={p.labels?.close ?? ttt("Close menu")}
          onClick={state.drawer.close}
        >
          <Icon path={mdiClose} class="size-5" />
        </button>
        <AppSidebar
          {...p.sidebarProps}
          class={state.automaticMotion() ? "app-shell-rail app-shell-rail-auto" : "app-shell-rail"}
          collapsed={state.collapsed}
          logo={p.logo}
          brand={p.brand}
          areas={p.areas}
          activeArea={p.activeArea}
          onAreaChange={p.onAreaChange}
          mobile={state.drawer.mobile()}
          groups={p.groups.map((group) => ({
            ...group,
            items: group.items.map((item) => ({
              ...item,
              get isActive() {
                return item.isActive ?? (item.id ?? item.label) === p.active
              },
              onClick: () => {
                if (item.onClick) item.onClick()
                else state.select(item.id ?? item.label)
              },
            })),
          }))}
        />
        {p.sidebarExtra}
      </div>
      {p.navigationExtra}
      <nav
        class={p.areas && p.areas.length >= 2 ? "app-shell-mobile-tabs app-shell-area-tabs" : "app-shell-mobile-tabs"}
        aria-label={p.labels?.navigation ?? ttt("Navigation")}
      >
        <For each={p.bottomNav.slice(0, 4)}>
          {(id) => (
            <For each={p.groups.flatMap((group) => group.items).filter((item) => (item.id ?? item.label) === id)}>
              {(item) => (
                <button
                  type="button"
                  aria-label={item.badge != null ? `${item.label}, ${item.badge} ${ttt("new")}` : item.label}
                  aria-current={p.active === id && !state.settingsOpen.get() ? "page" : undefined}
                  onClick={() => {
                    state.select(id)
                    state.settingsOpen.set(false)
                  }}
                >
                  <span class="relative">
                    <Icon path={item.icon} class="size-5" />
                    <Show when={item.badge != null}>
                      <span
                        aria-hidden="true"
                        class={`app-shell-tab-badge text-xs ${item.badgeTone === "alert" ? "app-shell-tab-badge-alert" : ""}`}
                      >
                        {item.badge}
                      </span>
                    </Show>
                  </span>
                  <span class="text-xs">{item.shortLabel ?? item.label}</span>
                </button>
              )}
            </For>
          )}
        </For>
        <button type="button" aria-label={p.labels?.more ?? ttt("More")} onClick={() => state.drawer.show()}>
          <Icon path={mdiDotsHorizontal} class="size-5" />
          <span class="text-xs">{p.labels?.more ?? ttt("More")}</span>
        </button>
      </nav>
      <main class="app-shell-main flex-1 min-w-0 p-8 overflow-y-auto">
        <div ref={state.contentRef}>{p.children}</div>
      </main>
    </div>
  )
}
