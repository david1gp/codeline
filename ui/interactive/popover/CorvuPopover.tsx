import Popover from "@corvu-next/popover"
import type { Accessor } from "solid-js"
import { classesDisabledDirectly } from "#ui/classes/classesDisabledDirectly.js"
import { type ButtonCvaProps, buttonCva2 } from "#ui/interactive/button/buttonCva.js"
import { buttonIconCva } from "#ui/interactive/button/buttonIconCva.js"
import { classesButtonClickAnimation } from "#ui/interactive/button/classesButtonClickAnimation.js"
import { classesPopoverContentMerge } from "#ui/interactive/popover/classesPopoverContent.js"
import { Icon } from "#ui/static/icon/Icon.jsx"
import type { MayHaveChildren } from "#ui/utils/MayHaveChildren.js"
import type { MayHaveInnerClass } from "#ui/utils/MayHaveInnerClass.js"
import { type ComponentProps, type JSX } from "@solidjs/web"

export interface CorvuPopoverProps
  extends ComponentProps<"button">,
    ButtonCvaProps,
    MayHaveInnerClass,
    MayHaveChildren {
  icon?: string
  iconRight?: string
  iconClass?: string
  isDisabled?: Accessor<boolean>
  buttonChildren?: JSX.Element

  open?: boolean
  onOpenChange?: (open: boolean) => void
}

/** Popover anchored to a labeled trigger button. */
export function CorvuPopover(p: CorvuPopoverProps) {
  // const [a, buttonProps] = splitProps(p.buttonProps, ["onClick"])
  return (
    <Popover
      floatingOptions={{
        offset: 8,
        flip: true,
        shift: true,
      }}
      open={p.open}
      onOpenChange={p.onOpenChange}
    >
      <Popover.Trigger
        class={[
          buttonCva2(
            p.variant,
            p.size,
            classesButtonClickAnimation,
            (p.disabled || p.isDisabled?.()) && classesDisabledDirectly,
            typeof p.class === "string" ? p.class : undefined,
          ),
          typeof p.class === "string" ? undefined : p.class,
        ]}
      >
        {p.icon && <Icon path={p.icon} class={buttonIconCva(p.variant, p.buttonChildren && "mr-2", p.iconClass)} />}
        {p.buttonChildren}
        {p.iconRight && (
          <Icon path={p.iconRight} class={buttonIconCva(p.variant, p.buttonChildren && "ml-2", p.iconClass)} />
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content class={classesPopoverContentMerge(p.innerClass)}>{p.children}</Popover.Content>
      </Popover.Portal>
    </Popover>
  )
}
