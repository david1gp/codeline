import { For, Match, Switch } from "solid-js"
import { ConfigurationEditor } from "../../configuration/ui/ConfigurationEditor.js"
import { urlDemo, urlDemoSection } from "../demo_url/urlDemo.js"
import { DemoCatalogIndex } from "./DemoCatalogIndex.js"
import { DemoSessionWorkspace } from "./DemoSessionWorkspace.js"
import { DemoShell } from "./DemoShell.js"
import { DemoSpecimenPanel } from "./DemoSpecimenPanel.js"
import type { demoAppStateCreate } from "./demoAppStateCreate.js"

export function DemoCatalogShell(props: { state: ReturnType<typeof demoAppStateCreate> }) {
  return (
    <main class="h-dvh overflow-hidden bg-surface-sunken text-foreground [font-family:Inter,ui-sans-serif,system-ui,sans-serif]">
      <header class="flex h-12 items-center gap-3 border-line border-b bg-surface px-4 min-[761px]:hidden">
        <a class="flex items-center gap-2 text-sm font-semibold no-underline" href={urlDemo()}>
          <span class="grid size-6 place-items-center rounded-md bg-accent font-mono text-xs text-accent-contrast">
            C/
          </span>
          Demo catalog
        </a>
        <nav class="ml-auto flex gap-1 text-xs" aria-label="Catalog sections">
          <a class="rounded-md px-2 py-1.5 no-underline hover:bg-surface-hover" href={urlDemoSection("screens")}>
            Screens
          </a>
          <a class="rounded-md px-2 py-1.5 no-underline hover:bg-surface-hover" href={urlDemoSection("components")}>
            Components
          </a>
          <a class="rounded-md px-2 py-1.5 no-underline hover:bg-surface-hover" href={urlDemoSection("config")}>
            Config
          </a>
        </nav>
      </header>

      <div
        class="demo-catalog-layout grid h-full min-h-0 max-[760px]:h-[calc(100dvh-48px)] max-[760px]:grid-cols-1"
        style={{ "--demo-catalog-sidebar-width": `${props.state.sidebar.width()}px` }}
      >
        <aside
          class="flex min-h-0 flex-col border-line border-r bg-surface max-[760px]:hidden"
          aria-label="Demo catalog directory"
        >
          <a
            class="flex h-14 items-center gap-2 border-line border-b px-4 text-sm font-semibold no-underline"
            href={urlDemo()}
          >
            <span class="grid size-7 place-items-center rounded-md bg-accent font-mono text-xs text-accent-contrast">
              C/
            </span>
            Demo catalog
          </a>
          <nav class="min-h-0 flex-1 overflow-auto p-3" aria-label="Catalog specimens">
            <For each={props.state.sections}>
              {(section) => (
                <section class="mb-5">
                  <a
                    class="mb-1 block px-2 font-mono text-xs tracking-[0.1em] text-faint uppercase no-underline"
                    href={urlDemoSection(section.slug)}
                  >
                    {section.label} · {section.items.length}
                  </a>
                  <For each={section.items}>
                    {(item) => (
                      <a
                        class={[
                          "block rounded-md border border-transparent px-2.5 py-2 text-sm no-underline transition-colors hover:border-line hover:bg-surface-hover hover:text-foreground focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-border",
                          {
                            "border-accent-border bg-accent-soft font-medium text-foreground":
                              props.state.activeSlug() === item.slug,
                            "text-subtle": props.state.activeSlug() !== item.slug,
                          },
                        ]}
                        href={item.href}
                        aria-current={props.state.activeSlug() === item.slug ? "page" : undefined}
                      >
                        {item.label}
                      </a>
                    )}
                  </For>
                </section>
              )}
            </For>
          </nav>
          <p class="m-0 border-line border-t px-4 py-3 font-mono text-xs tracking-[0.08em] text-faint uppercase">
            Fixtures only · no providers
          </p>
        </aside>
        <hr
          class={[
            "application-shell-resize-handle demo-catalog-sidebar-resize-handle",
            { "is-resizing": props.state.sidebar.isResizing() },
          ]}
          tabindex={0}
          aria-label="Resize demo catalog sidebar"
          aria-orientation="vertical"
          aria-valuemin={props.state.sidebar.minimumWidth()}
          aria-valuemax={props.state.sidebar.maximumWidth()}
          aria-valuenow={props.state.sidebar.width()}
          onKeyDown={props.state.sidebar.resizeKeyDown}
          onPointerCancel={props.state.sidebar.resizeCancel}
          onPointerDown={props.state.sidebar.resizeStart}
          onLostPointerCapture={props.state.sidebar.resizeEnd}
          onPointerMove={props.state.sidebar.resizeMove}
          onPointerUp={props.state.sidebar.resizeEnd}
        />

        <section class="min-h-0 min-w-0 overflow-hidden">
          <Switch
            fallback={
              <div class="h-full min-h-0 overflow-auto">
                <DemoCatalogIndex sections={props.state.indexSections()} />
              </div>
            }
          >
            <Match when={props.state.configuration()}>
              {(configuration) => (
                <div class="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)]">
                  <div class="flex min-h-12 items-center gap-3 border-line border-b bg-surface px-4 max-[760px]:min-h-11">
                    <a class="text-xs text-faint no-underline hover:text-foreground" href={urlDemo()}>
                      Catalog
                    </a>
                    <span class="text-placeholder">/</span>
                    <strong class="text-xs">{configuration().label}</strong>
                    <span class="ml-auto font-mono text-xs tracking-[0.08em] text-faint uppercase">
                      Local fixture editor
                    </span>
                  </div>
                  <div class="min-h-0 overflow-auto bg-background p-6 text-foreground max-[640px]:p-4">
                    <ConfigurationEditor state={props.state.configurationState()!} />
                  </div>
                </div>
              )}
            </Match>
            <Match when={props.state.specimen()}>
              {(specimen) => (
                <div class="grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]">
                  <div class="flex min-h-12 flex-wrap items-center gap-3 border-line border-b bg-surface px-4 max-[760px]:min-h-11">
                    <a class="text-xs text-faint no-underline hover:text-foreground" href={urlDemo()}>
                      Catalog
                    </a>
                    <span class="text-placeholder">/</span>
                    <strong class="text-xs">{specimen().label}</strong>
                    <nav class="ml-auto flex min-w-0 flex-wrap gap-1" aria-label="Specimen variants">
                      <For each={specimen().variants}>
                        {(variant) => (
                          <button
                            type="button"
                            class={[
                              "rounded-md border border-line px-2 py-1 font-mono text-xs text-faint uppercase",
                              {
                                "border-accent bg-accent-soft text-accent": props.state.variant() === variant,
                              },
                            ]}
                            aria-pressed={props.state.variant() === variant ? "true" : "false"}
                            onClick={() => props.state.variantSelect(variant)}
                          >
                            {variant}
                          </button>
                        )}
                      </For>
                    </nav>
                  </div>
                  <div class="min-h-0 overflow-auto bg-background text-foreground">
                    <DemoSpecimenPanel specimen={specimen()} state={props.state.specimenState} />
                  </div>
                </div>
              )}
            </Match>
            <Match when={props.state.scenario()}>
              {(scenario) => (
                <div class="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
                  <div class="flex min-h-12 items-center gap-3 border-line border-b bg-surface px-4 max-[760px]:min-h-11">
                    <a class="text-xs text-faint no-underline hover:text-foreground" href={urlDemo()}>
                      Catalog
                    </a>
                    <span class="text-placeholder">/</span>
                    <strong class="text-xs">{scenario().label}</strong>
                    <span class="ml-auto font-mono text-xs tracking-[0.08em] text-faint uppercase">
                      Screen scenario
                    </span>
                  </div>
                  {props.state.fixture()!.sessionWorkspace ? (
                    <DemoSessionWorkspace state={props.state.sessionWorkspaceState} />
                  ) : (
                    <DemoShell fixture={props.state.fixture()!} workspacePanelState={props.state.workspacePanelState} />
                  )}
                </div>
              )}
            </Match>
          </Switch>
        </section>
      </div>
    </main>
  )
}
