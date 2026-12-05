import { mdiChevronDown } from "@adaptive-ds/mdi/mdiChevronDown.js"
import Popover from "@corvu-next/popover"
import { For, Show, useContext } from "solid-js"
import { ttt } from "#ui/i18n/ttt.js"
import { Icon } from "#ui/static/icon/Icon.jsx"
import { appAreaSwitcherStateCreate } from "#ui/modules/app_sidebar/appAreaSwitcherStateCreate.js"
import { appSidebarPopoverContext } from "#ui/modules/app_sidebar/appSidebarPopoverContext.js"

export function AppAreaSwitcher(p: {
  areas: { id: string; label: string; icon: string }[]
  activeArea?: string
  onAreaChange?: (id: string) => void
  collapsed: boolean
  mobile?: boolean
  accentColor?: string
}) {
  const flyout = appAreaSwitcherStateCreate()
  const styling = useContext(appSidebarPopoverContext)
  return (
    <Show when={p.areas.length >= 2}>
      <div class="app-area-switcher px-2">
        <Show
          when={!p.collapsed && (p.areas.length <= 3 || p.mobile)}
          fallback={
            <Popover
              open={flyout.open()}
              onOpenChange={flyout.setOpen}
              placement={p.collapsed ? "right-start" : "bottom-start"}
              floatingOptions={{ offset: 4, flip: true, shift: { padding: 8 } }}
            >
              <Popover.Trigger
                title={p.areas.find((area) => area.id === p.activeArea)?.label ?? p.areas[0]?.label}
                aria-label={p.areas.find((area) => area.id === p.activeArea)?.label ?? p.areas[0]?.label}
                class={`app-area-trigger ${p.collapsed ? "app-area-rail" : "app-area-select"}`}
              >
                <Icon
                  path={(p.areas.find((area) => area.id === p.activeArea) ?? p.areas[0])?.icon ?? ""}
                  class="size-4 shrink-0"
                />
                <Show when={!p.collapsed}>
                  <span class="flex-1 text-left text-sm">
                    {(p.areas.find((area) => area.id === p.activeArea) ?? p.areas[0])?.label}
                  </span>
                  <Icon path={mdiChevronDown} class="size-4" />
                </Show>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  style={p.accentColor ? { "--app-sidebar-accent": p.accentColor } : undefined}
                  class={`app-sidebar-popover z-50 min-w-44 p-1 rounded-xl border border-neutral-200 dark:border-white/10 shadow-lg bg-white dark:bg-[#202124] ${styling.popoverClass() ?? ""}`}
                >
                  <For each={p.areas}>
                    {(area) => (
                      <button
                        type="button"
                        class="app-area-option text-sm"
                        data-active={
                          area.id === (p.areas.find((entry) => entry.id === p.activeArea)?.id ?? p.areas[0]?.id)
                            ? ""
                            : undefined
                        }
                        aria-pressed={
                          area.id === (p.areas.find((entry) => entry.id === p.activeArea)?.id ?? p.areas[0]?.id)
                            ? "true"
                            : "false"
                        }
                        onClick={() => {
                          flyout.setOpen(false)
                          p.onAreaChange?.(area.id)
                        }}
                      >
                        <Icon path={area.icon} class="size-4 shrink-0" />
                        <span>{area.label}</span>
                      </button>
                    )}
                  </For>
                </Popover.Content>
              </Popover.Portal>
            </Popover>
          }
        >
          <div class="app-area-segments" role="group" aria-label={ttt("Area")}>
            <For each={p.areas}>
              {(area) => (
                <button
                  type="button"
                  class="app-area-segment text-sm"
                  data-active={
                    area.id === (p.areas.find((entry) => entry.id === p.activeArea)?.id ?? p.areas[0]?.id)
                      ? ""
                      : undefined
                  }
                  aria-pressed={
                    area.id === (p.areas.find((entry) => entry.id === p.activeArea)?.id ?? p.areas[0]?.id)
                      ? "true"
                      : "false"
                  }
                  onClick={() => p.onAreaChange?.(area.id)}
                >
                  <Icon path={area.icon} class="size-4 shrink-0" />
                  <span>{area.label}</span>
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>
    </Show>
  )
}
