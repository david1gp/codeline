import { mdiArrowLeft } from "@adaptive-ds/mdi/mdiArrowLeft.js"
import { mdiPlus } from "@adaptive-ds/mdi/mdiPlus.js"
import { For } from "solid-js"
import { Button } from "#ui/interactive/button/Button.jsx"
import { ButtonIcon } from "#ui/interactive/button/ButtonIcon.jsx"
import { ButtonIconOnly } from "#ui/interactive/button/ButtonIconOnly.jsx"
import { buttonVariant } from "#ui/interactive/button/buttonCva.js"
import { CorvuDialog } from "#ui/interactive/dialog/CorvuDialog.jsx"
import { LinkButtonExternal } from "#ui/interactive/link/LinkButton.jsx"
import { LinkButtonIconOnlyExternal } from "#ui/interactive/link/LinkButtonIconOnly.jsx"
import { CorvuPopover } from "#ui/interactive/popover/CorvuPopover.jsx"
import { urlDemo } from "../demo_url/urlDemo.js"
import { buttonsDemoStateCreate } from "./buttonsDemoStateCreate.js"

export function ButtonsDemo() {
  const state = buttonsDemoStateCreate()

  return (
    <div class="grid gap-6 p-6">
      <section class="grid gap-2" aria-labelledby="button-variants">
        <h2 id="button-variants" class="text-sm font-semibold">
          Variants
        </h2>
        <div class="flex flex-wrap items-start gap-2">
          <For each={Object.values(buttonVariant)}>{(variant) => <Button variant={variant}>{variant}</Button>}</For>
          <Button variant="outline" disabled>
            Disabled
          </Button>
        </div>
      </section>
      <section class="grid gap-2" aria-labelledby="button-wrappers">
        <h2 id="button-wrappers" class="text-sm font-semibold">
          Icons, links, and triggers
        </h2>
        <div class="flex flex-wrap items-start gap-2">
          <ButtonIcon variant="outline" icon={mdiPlus}>
            Add item
          </ButtonIcon>
          <ButtonIconOnly variant="outline" icon={mdiPlus} title="Add item (icon only)" />
          <LinkButtonExternal variant="link" href={urlDemo()}>
            Demo catalog
          </LinkButtonExternal>
          <LinkButtonIconOnlyExternal
            variant="outline"
            href={urlDemo()}
            icon={mdiArrowLeft}
            aria-label="Back to demo catalog"
          />
          <CorvuPopover variant="outline" buttonChildren="Open popover">
            <p class="p-3">Popover content</p>
          </CorvuPopover>
          <CorvuDialog
            variant="outline"
            buttonChildren="Open dialog"
            title="Example dialog"
            open={state.dialogOpen()}
            onOpenChange={state.dialogOpenChange}
          >
            <p>Dialog content</p>
          </CorvuDialog>
        </div>
      </section>
      <section class="grid justify-items-start gap-2" aria-labelledby="button-compact">
        <h2 id="button-compact" class="text-sm font-semibold">
          Compact application controls
        </h2>
        <Button variant="none" class="p-0 text-accent">
          Retry
        </Button>
        <Button variant="none" class="px-2 py-1 text-[11px] text-accent">
          Load more
        </Button>
        <Button variant="none" class="rounded-md border border-line px-2 py-1 text-xs text-subtle">
          Up
        </Button>
        <Button
          variant="none"
          class={[
            "grid w-full max-w-48 rounded-lg px-2.5! py-2 text-left text-xs text-faint",
            { "bg-accent-soft text-accent": true },
          ]}
        >
          README.md
        </Button>
        <Button
          variant="none"
          class={["rounded px-2! py-1! text-[10px] text-faint", { "bg-line text-strong": true }]}
          aria-pressed="true"
        >
          Preview
        </Button>
        <Button
          variant="none"
          class="min-h-11 rounded-lg border border-danger-border px-2 py-0 text-[10px] font-semibold text-danger"
        >
          Retry loading agents
        </Button>
        <Button variant="ghost" class="h-8 rounded-lg px-2.5 py-0 text-[11px] text-faint">
          ＋ Context
        </Button>
        <Button
          variant="none"
          class="grid size-8 place-items-center rounded-full bg-accent p-0 text-accent-contrast"
          aria-label="Send message"
        >
          ↑
        </Button>
        <CorvuPopover
          variant="none"
          class="!w-full max-w-48 !justify-between !rounded-md !border !border-line !bg-surface !px-2 !py-1.5 !text-xs !text-foreground font-normal"
          buttonChildren="Select project"
        >
          <p class="p-3">Project list</p>
        </CorvuPopover>
        <Button
          variant="ghost"
          class="flex w-full max-w-48 items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-surface-hover"
        >
          Sign out
        </Button>
      </section>
    </div>
  )
}
