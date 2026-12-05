import { mdiCheck } from "@adaptive-ds/mdi/mdiCheck.js"
import { mdiChevronDown } from "@adaptive-ds/mdi/mdiChevronDown.js"
import { mdiLogout } from "@adaptive-ds/mdi/mdiLogout.js"
import { createEffect, createSignal, For, type Element as JSXElement, Match, Show, Switch, untrack } from "solid-js"
import { AppSettingsProfileHeader } from "#ui/modules/app_sidebar/AppSettingsProfileHeader.jsx"
import type {
  AppSidebarUserMenuOption,
  AppSidebarUserMenuSection,
} from "#ui/modules/app_sidebar/AppSidebarUserMenu.jsx"
import { Icon } from "#ui/static/icon/Icon.jsx"
import { classArr } from "#ui/utils/classArr.js"

export interface AppSettingsPanelProps {
  name?: string
  email?: string
  userInitials?: string
  userImageUrl?: string
  userAvatar?: JSXElement
  /** Profile cover content, e.g. <AppSidebarCssBanner />; takes precedence over bannerImageUrl. */
  banner?: JSXElement
  bannerImageUrl?: string
  editProfileLabel?: string
  onEditProfile?: () => void
  /** Same section shape as the user menu; options with `preview` render as window mockup tiles. */
  sections?: AppSidebarUserMenuSection[]
  logoutLabel?: string
  onLogout?: () => void
  /** Where the logout button goes: inside the profile header (default) or as a full-width card at the bottom. */
  logoutPlacement?: "header" | "bottom"
  class?: string
}

/**
 * Settings page body: the user menu options laid out as grouped cards with selectable tiles.
 * Purely presentational: tiles are selectable, but only do something if the caller passes onClick.
 */
export function AppSettingsPanel(p: AppSettingsPanelProps) {
  const hasProfile = () => !!(p.name || p.email || p.userAvatar || p.userImageUrl || p.userInitials)
  const logoutInHeader = () => hasProfile() && p.logoutPlacement !== "bottom"
  return (
    <div class={classArr("flex flex-col gap-3 w-full text-neutral-950 dark:text-neutral-50", p.class)}>
      <Show when={hasProfile()}>
        <AppSettingsProfileHeader
          name={p.name}
          email={p.email}
          userInitials={p.userInitials}
          userImageUrl={p.userImageUrl}
          userAvatar={p.userAvatar}
          banner={p.banner}
          bannerImageUrl={p.bannerImageUrl}
          editProfileLabel={p.editProfileLabel}
          onEditProfile={p.onEditProfile}
          logoutLabel={logoutInHeader() ? p.logoutLabel : undefined}
          onLogout={p.onLogout}
        />
      </Show>

      <Show when={p.sections?.length}>
        <Card class={"flex flex-col gap-6"}>
          <For each={p.sections}>
            {(section) => (
              <Show when={section.drawer} fallback={<TileSection section={section} />}>
                <DrawerSection section={section} />
              </Show>
            )}
          </For>
        </Card>
      </Show>

      <Show when={p.logoutLabel && !logoutInHeader()}>
        <Card compact>
          <button
            type={"button"}
            onClick={() => p.onLogout?.()}
            class={classArr(
              "flex items-center gap-3 w-full h-11 px-3 rounded-xl cursor-pointer text-sm font-medium", // layout
              "text-red-600 dark:text-red-400 hover:bg-black/5 dark:hover:bg-white/10", // color
            )}
          >
            <Icon path={mdiLogout} class={"size-5"} />
            <span>{p.logoutLabel}</span>
          </button>
        </Card>
      </Show>
    </div>
  )
}

function Card(p: { class?: string; compact?: boolean; children: JSXElement }) {
  return (
    <div
      class={classArr(
        p.compact ? "p-1" : "p-4",
        "app-settings-card rounded-2xl border border-neutral-200 bg-neutral-50 dark:border-white/5 dark:bg-[#292A2D]",
        p.class,
      )}
    >
      {p.children}
    </div>
  )
}

/** Tile row with local selection that also follows external selection changes. */
function TileSection(p: { section: AppSidebarUserMenuSection }) {
  const selectedFromOptions = () => p.section.options.findIndex((o) => o.selected)
  const [selected, setSelected] = createSignal(untrack(selectedFromOptions))
  createEffect(selectedFromOptions, (index) => {
    setSelected(index)
  })
  const sectionIcon = () => p.section.icon
  const select = (o: AppSidebarUserMenuOption, i: number) => {
    setSelected(i)
    o.onClick?.()
  }
  // Sections whose options all carry a color render as a row of round swatches below the label.
  const isSwatches = () => p.section.options.length > 0 && p.section.options.every((o) => o.color)
  // Window mockup tiles; all other sections render as a compact segmented control.
  const isPreviews = () => p.section.options.some((o) => o.preview)
  return (
    <div class={"flex flex-col gap-3"}>
      <div class={"flex items-center gap-3 text-sm font-medium"}>
        <Show when={sectionIcon()}>
          {(icon) => <Icon path={icon()} class={"size-5 text-neutral-500 dark:text-neutral-400"} />}
        </Show>
        <span>{p.section.label}</span>
      </div>
      <Show when={!isSwatches() && p.section.hint}>
        <span class={"-mt-1 text-xs text-red-600 dark:text-red-400"}>{p.section.hint}</span>
      </Show>
      <Show when={isSwatches()}>
        <div class={"flex flex-wrap items-center gap-3"}>
          <For each={p.section.options}>
            {(o, i) => <Swatch option={o} selected={selected() === i()} onClick={() => select(o, i())} />}
          </For>
        </div>
      </Show>
      <Show when={isPreviews()}>
        <div class={"grid grid-flow-col auto-cols-fr gap-2"}>
          <For each={p.section.options}>
            {(o, i) => <Tile option={o} selected={selected() === i()} onClick={() => select(o, i())} />}
          </For>
        </div>
      </Show>
      <Show when={!isSwatches() && !isPreviews()}>
        {/* Container query: in narrow drawers the segments stack icon over label instead of truncating. */}
        <div class={"@container grid grid-flow-col auto-cols-fr gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/5"}>
          <For each={p.section.options}>
            {(o, i) => <Segment option={o} selected={selected() === i()} onClick={() => select(o, i())} />}
          </For>
        </div>
      </Show>
    </div>
  )
}

/** Header row that shows the current choice and expands into a list of all choices. */
function DrawerSection(p: { section: AppSidebarUserMenuSection }) {
  const selectedFromOptions = () => p.section.options.findIndex((o) => o.selected)
  const [selected, setSelected] = createSignal(untrack(selectedFromOptions))
  createEffect(selectedFromOptions, (index) => {
    setSelected(index)
  })
  const [open, setOpen] = createSignal(false)
  const sectionIcon = () => p.section.icon
  const select = (o: AppSidebarUserMenuOption, i: number) => {
    setSelected(i)
    setOpen(false)
    o.onClick?.()
  }
  return (
    <div class={"flex flex-col gap-2"}>
      <button
        type={"button"}
        aria-expanded={open() ? "true" : "false"}
        onClick={() => setOpen(!open())}
        class={classArr(
          // -my-2.5 cancels the h-10 hit area's extra height so the section gap matches the others.
          "flex items-center gap-3 -mx-2 -my-2.5 px-2 h-10 rounded-xl cursor-pointer text-sm font-medium text-left", // layout
          "hover:bg-black/5 dark:hover:bg-white/5", // hover
        )}
      >
        <Show when={sectionIcon()}>
          {(icon) => <Icon path={icon()} class={"size-5 shrink-0 text-neutral-500 dark:text-neutral-400"} />}
        </Show>
        <span class={"flex-1 min-w-0 truncate"}>{p.section.label}</span>
        <span class={"shrink-0 text-neutral-500 dark:text-neutral-400"}>{p.section.options[selected()]?.label}</span>
        <Icon
          path={mdiChevronDown}
          class={classArr(
            "size-5 shrink-0 text-neutral-500 dark:text-neutral-400 transition-transform duration-200 motion-reduce:transition-none",
            open() && "rotate-180",
          )}
        />
      </button>
      <Show when={p.section.hint}>
        <span class={"mt-0.5 text-xs text-red-600 dark:text-red-400"}>{p.section.hint}</span>
      </Show>
      <div
        aria-hidden={open() ? "false" : "true"}
        inert={!open()}
        class={classArr(
          "grid grid-rows-[1fr] mt-2.5 opacity-100 aria-hidden:grid-rows-[0fr] aria-hidden:opacity-0 aria-hidden:-mt-2", // layout
          "transition-[grid-template-rows,opacity,margin] duration-200 motion-reduce:transition-none", // animation
        )}
      >
        <div class={"min-h-0 overflow-hidden"}>
          <div class={"flex flex-col gap-0.5 p-1 rounded-xl bg-white/60 dark:bg-white/5"}>
            <For each={p.section.options}>
              {(o, i) => (
                <button
                  type={"button"}
                  aria-pressed={selected() === i() ? "true" : "false"}
                  onClick={() => select(o, i())}
                  class={classArr(
                    "flex items-center gap-2 h-9 px-3 rounded-lg cursor-pointer text-sm text-left", // layout
                    selected() === i()
                      ? "font-semibold bg-white dark:bg-white/10 shadow-sm"
                      : "font-medium hover:bg-black/5 dark:hover:bg-white/5",
                  )}
                >
                  <Show when={o.icon}>{(path) => <Icon path={path()} class={"size-4"} />}</Show>
                  <span class={"flex-1 min-w-0 truncate"}>{o.label}</span>
                  <Show when={selected() === i()}>
                    <Icon path={mdiCheck} class={"size-4 shrink-0"} />
                  </Show>
                </button>
              )}
            </For>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Round color swatch; the selected one gets an outline ring with a transparent gap and a check mark. */
function Swatch(p: { option: AppSidebarUserMenuOption; selected: boolean; onClick: () => void }) {
  return (
    <button
      type={"button"}
      aria-pressed={p.selected ? "true" : "false"}
      aria-label={p.option.label}
      title={p.option.label}
      onClick={() => p.onClick()}
      style={{
        "background-color": p.option.color,
        "outline-color": p.option.color,
        "--app-swatch": p.option.color,
        // Contrast-aware check mark: near-black on light accents (yellow, green), white otherwise.
        color: p.option.color ? `oklch(from ${p.option.color} clamp(0.18, (0.7 - l) * 1000, 1) 0 0)` : undefined,
      }}
      class={classArr(
        "app-settings-swatch flex items-center justify-center size-8 rounded-lg cursor-pointer text-white", // layout, flat rounded square
        "outline-solid outline-offset-2 transition-[outline-width] duration-150 motion-reduce:transition-none", // ring
        // No opacity/filter on hover: it promotes a compositing layer and makes the surrounding text re-rasterize (visible jump).
        p.selected ? "outline-2" : "outline-0 hover:outline-2",
      )}
    >
      <Show when={p.selected}>
        <Icon path={mdiCheck} class={"size-5"} />
      </Show>
    </button>
  )
}

/** Window mockup tile with its label below; capped in height so the previews do not dominate the panel. */
function Tile(p: { option: AppSidebarUserMenuOption; selected: boolean; onClick: () => void }) {
  return (
    <button
      type={"button"}
      aria-pressed={p.selected ? "true" : "false"}
      onClick={() => p.onClick()}
      class={"group flex flex-col items-center gap-2 cursor-pointer text-sm font-medium"}
    >
      <span
        class={classArr(
          // min-h-0 + overflow-hidden: keep 4:3 in narrow drawers; otherwise the mockup's content height
          // overrides aspect-ratio and the tiles end up with different heights.
          "flex items-center justify-center w-full aspect-[4/3] min-h-0 max-h-28 overflow-hidden rounded-xl p-1 transition-colors", // layout
          "border-2", // frame
          p.selected
            ? "border-neutral-900 bg-white dark:border-white/80 dark:bg-white/10 shadow-sm"
            : "border-transparent bg-white/60 dark:bg-white/5 group-hover:border-neutral-300 dark:group-hover:border-white/20",
        )}
      >
        <Show when={p.option.preview}>{(preview) => <WindowPreview variant={preview()} />}</Show>
      </span>
      <span
        class={classArr(
          p.selected ? "text-neutral-950 dark:text-neutral-50" : "text-neutral-500 dark:text-neutral-400",
        )}
      >
        {p.option.label}
      </span>
    </button>
  )
}

/** One choice of a segmented control, e.g. font size "Aa Klein | Aa Normal | Aa Groß". */
function Segment(p: { option: AppSidebarUserMenuOption; selected: boolean; onClick: () => void }) {
  const icon = () => p.option.icon
  return (
    <button
      type={"button"}
      aria-pressed={p.selected ? "true" : "false"}
      onClick={() => p.onClick()}
      class={classArr(
        "flex flex-col @xs:flex-row items-center justify-center gap-1 @xs:gap-2 min-w-0 py-1.5 @xs:py-0 @xs:h-9 px-1 @xs:px-2 rounded-lg cursor-pointer text-sm transition-colors", // layout
        p.selected
          ? "font-semibold bg-white text-neutral-950 shadow-sm dark:bg-white/15 dark:text-white"
          : "font-medium text-neutral-600 hover:bg-black/5 hover:text-neutral-950 dark:text-neutral-300 dark:hover:bg-white/5 dark:hover:text-white",
      )}
    >
      <Show
        when={p.option.leading}
        fallback={
          <Show when={p.option.flag}>
            <span aria-hidden="true">{p.option.flag}</span>
          </Show>
        }
      >
        {p.option.leading}
      </Show>
      <Show when={icon()}>{(path) => <Icon path={path()} class={"size-4 shrink-0"} />}</Show>
      <span class={"max-w-full truncate"}>{p.option.label}</span>
    </button>
  )
}

/** Miniature app window in the given color scheme; "system" shows light and dark side by side. */
function WindowPreview(p: { variant: "light" | "dark" | "system" }) {
  return (
    <Switch>
      <Match when={p.variant === "system"}>
        <span class={"relative flex size-full overflow-hidden rounded-lg"}>
          <span class={"absolute inset-0"}>
            <Window dark={false} />
          </span>
          <span class={"absolute inset-0 [clip-path:inset(0_0_0_50%)]"}>
            <Window dark />
          </span>
        </span>
      </Match>
      <Match when={true}>
        <span class={"flex size-full overflow-hidden rounded-lg"}>
          <Window dark={p.variant === "dark"} />
        </span>
      </Match>
    </Switch>
  )
}

function Window(p: { dark: boolean }) {
  const dot = () => (p.dark ? "bg-neutral-500" : "bg-neutral-300")
  const line = () => (p.dark ? "bg-neutral-600" : "bg-neutral-300")
  return (
    <span
      class={classArr(
        "flex flex-col size-full gap-1 p-1 border rounded-lg",
        p.dark ? "bg-neutral-900 border-neutral-700" : "bg-neutral-100 border-neutral-200",
      )}
    >
      <span class={"flex gap-0.5"}>
        <span class={classArr("size-1 rounded-full", dot())} />
        <span class={classArr("size-1 rounded-full", dot())} />
        <span class={classArr("size-1 rounded-full", dot())} />
      </span>
      <span class={"flex flex-1 min-h-0 items-center gap-1.5"}>
        <span class={classArr("aspect-square h-[70%] rounded-full", p.dark ? "bg-neutral-700" : "bg-neutral-300")} />
        <span class={"flex flex-1 h-[70%] min-h-4 flex-col justify-between"}>
          <span class={classArr("h-1 w-1/2 rounded-full", line())} />
          <span class={classArr("h-1 w-full rounded-full", line())} />
          <span class={classArr("h-1 w-3/4 rounded-full", line())} />
        </span>
      </span>
    </span>
  )
}
