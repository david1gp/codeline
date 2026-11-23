import { mdiClose } from "@adaptive-ds/mdi/mdiClose.js"
import Dialog from "@corvu-next/dialog"
import { createSignal } from "solid-js"
import { classesDisabledDirectly } from "#ui/classes/classesDisabledDirectly.js"
import { type ButtonCvaProps, buttonCva1, buttonCvaIconOnly, buttonVariant } from "#ui/interactive/button/buttonCva.js"
import { buttonIconCva } from "#ui/interactive/button/buttonIconCva.js"
import { classesButtonClickAnimation } from "#ui/interactive/button/classesButtonClickAnimation.js"
import type { CorcuDialogTexts } from "#ui/interactive/dialog/CorcuDialogTexts.js"
import { corvuDialogTextDefault } from "#ui/interactive/dialog/CorcuDialogTexts.js"
import { classesDialogContentMerge, classesDialogOverlayMerge } from "#ui/interactive/dialog/classesDialogContent.js"
import { Icon } from "#ui/static/icon/Icon.jsx"
import { classMerge } from "#ui/utils/classMerge.js"
import { type JSX } from "@solidjs/web"

type NewSessionDialogDialogProps = {
  buttonChildren?: JSX.Element
  class?: string
  description?: string
  descriptionClass?: string
  disabled?: boolean
  icon?: string
  iconClass?: string
  initialFocusEl?: HTMLElement
  innerClass?: string
  onOpenChange?: (open: boolean) => void
  open?: boolean
  title: string
  titleClass?: string
  variant?: ButtonCvaProps["variant"]
  children: JSX.Element
  texts?: CorcuDialogTexts
}

/** New-session dialog shell with Corvu's supported initial focus target. */
export function NewSessionDialogDialog(p: NewSessionDialogDialogProps) {
  const [trigger, setTrigger] = createSignal<HTMLButtonElement>()
  const texts = () => p.texts ?? corvuDialogTextDefault

  return (
    <Dialog initialFocusEl={p.initialFocusEl} finalFocusEl={trigger()} open={p.open} onOpenChange={p.onOpenChange}>
      <Dialog.Trigger
        ref={setTrigger}
        class={buttonCva1(
          p.variant ?? buttonVariant.ghost,
          classesButtonClickAnimation,
          p.disabled && classesDisabledDirectly,
          p.class,
        )}
      >
        {p.icon && <Icon path={p.icon} class={buttonIconCva(p.variant, p.buttonChildren && "mr-2", p.iconClass)} />}
        {p.buttonChildren}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay class={classesDialogOverlayMerge()} />
        <Dialog.Content class={classesDialogContentMerge(p.innerClass)}>
          <header class="flex items-center justify-between gap-2 mb-4">
            <div>
              <Dialog.Label class={classMerge("text-lg font-semibold", p.titleClass)}>{p.title}</Dialog.Label>
              {p.description && (
                <Dialog.Description class={classMerge("text-muted-foreground", p.descriptionClass)}>
                  {p.description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close class={buttonCvaIconOnly(buttonVariant.outline, false, false)} title={texts().closeDialog}>
              <Icon path={mdiClose} class={buttonIconCva(buttonVariant.outline, "")} />
            </Dialog.Close>
          </header>
          {p.children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  )
}
