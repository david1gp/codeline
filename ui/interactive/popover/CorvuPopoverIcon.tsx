import Popover, { type TriggerProps } from "@corvu-next/popover"
import { type Component, omit } from "solid-js"
import { applyRef } from "@solidjs/web"
import { classesDisabledDirectly } from "#ui/classes/classesDisabledDirectly.js"
import { type ButtonCvaProps, buttonCvaIconOnly } from "#ui/interactive/button/buttonCva.js"
import { buttonIconCva } from "#ui/interactive/button/buttonIconCva.js"
import { classesButtonClickAnimation } from "#ui/interactive/button/classesButtonClickAnimation.js"
import { classesPopoverContentMerge } from "#ui/interactive/popover/classesPopoverContent.js"
import { Icon } from "#ui/static/icon/Icon.jsx"
import type { HasIcon } from "#ui/utils/HasIcon.js"
import type { HasTitle } from "#ui/utils/HasTitle.js"
import type { MayHaveChildren } from "#ui/utils/MayHaveChildren.js"
import type { MayHaveInnerClass } from "#ui/utils/MayHaveInnerClass.js"
import { isLoading, type MayHaveIsLoading } from "#ui/utils/MayHaveIsLoading.js"
import { type ComponentProps } from "@solidjs/web"

export interface CorvuPopoverIconProps
  extends Omit<ComponentProps<"button">, "title" | "ref" | "type">,
    ButtonCvaProps,
    HasIcon,
    HasTitle,
    MayHaveInnerClass,
    MayHaveChildren,
    MayHaveIsLoading,
    Pick<TriggerProps, "ref" | "type"> {
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

/** Popover anchored to an icon-only trigger button. */
export const CorvuPopoverIcon: Component<CorvuPopoverIconProps> = (p) => {
  const rest = omit(
    p,
    "variant",
    "size",
    "class",
    "isLoading",
    "disabled",
    "title",
    "icon",
    "iconClass",
    "innerClass",
    "children",
    "open",
    "onOpenChange",
    "ref",
  )
  let trigger: HTMLButtonElement | undefined
  const triggerElement = () => trigger

  return (
    <Popover
      floatingOptions={{
        offset: 8,
        flip: true,
        shift: true,
      }}
      open={p.open}
      onOpenChange={p.onOpenChange}
      finalFocusEl={triggerElement()}
    >
      <Popover.Trigger
        ref={(element) => {
          trigger = element
          const ref = p.ref
          if (typeof ref === "function" || Array.isArray(ref)) applyRef(ref, element)
        }}
        class={[
          buttonCvaIconOnly(
            p.variant,
            isLoading(p),
            Boolean(p.disabled),
            classesButtonClickAnimation,
            typeof p.class === "string" ? p.class : undefined,
          ),
          typeof p.class === "string" ? undefined : p.class,
        ]}
        title={p.title}
        {...rest}
      >
        <Icon
          path={p.icon}
          class={buttonIconCva(
            p.variant,
            isLoading(p) && "animate-spin-faster",
            p.disabled && classesDisabledDirectly,
            p.iconClass,
          )}
        />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content class={classesPopoverContentMerge(p.innerClass)}>{p.children}</Popover.Content>
      </Popover.Portal>
    </Popover>
  )
}
