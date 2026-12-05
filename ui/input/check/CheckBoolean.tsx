import { mdiCheckboxBlankCircleOutline } from "@adaptive-ds/mdi/mdiCheckboxBlankCircleOutline.js"
import { mdiCheckboxMarkedCircle } from "@adaptive-ds/mdi/mdiCheckboxMarkedCircle.js"
import { cn } from "cn"
import { ButtonIcon } from "#ui/interactive/button/ButtonIcon.jsx"
import { buttonVariant } from "#ui/interactive/button/buttonCva.js"
import type { SignalObject } from "#ui/utils/createSignalObject.js"
import type { MayHaveButtonVariant } from "#ui/utils/MayHaveButtonVariant.js"
import type { MayHaveClass } from "#ui/utils/MayHaveClass.js"
import type { MayHaveDisabled } from "#ui/utils/MayHaveDisabled.js"
import type { MayHaveId } from "#ui/utils/MayHaveId.js"
import type { MayHaveInnerClass } from "#ui/utils/MayHaveInnerClass.js"

export interface CheckBooleanProps
  extends MayHaveId,
    MayHaveButtonVariant,
    MayHaveClass,
    MayHaveInnerClass,
    MayHaveDisabled {
  valueSignal: SignalObject<boolean>
  valueText: (value: boolean) => string
  optionClass?: string
}

/** Two-button boolean selector showing both options side by side. */
export function CheckBoolean(p: CheckBooleanProps) {
  const currentValue = () => p.valueSignal.get()

  return (
    <div
      id={p.id}
      class={cn(
        "group border border-input bg-[var(--input-bg,#fff)] dark:bg-[var(--input-bg,#2e2f33)]", // surface
        "px-2 py-2",
        "ring-offset-background",
        "rounded-md",
        "focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
        "flex flex-col justify-center gap-1", // layout
        p.class,
      )}
    >
      <div class="flex gap-2">
        <ButtonIcon
          role="option"
          aria-selected={currentValue() ? "false" : "true"}
          icon={!currentValue() ? mdiCheckboxMarkedCircle : mdiCheckboxBlankCircleOutline}
          onClick={() => p.valueSignal.set(false)}
          variant={!currentValue() ? (p.variant ?? buttonVariant.filled) : buttonVariant.outline}
          class={cn("justify-start text-left", p.innerClass, p.optionClass)}
          disabled={p.disabled}
        >
          {p.valueText(false)}
        </ButtonIcon>

        <ButtonIcon
          role="option"
          aria-selected={currentValue() ? "true" : "false"}
          icon={currentValue() ? mdiCheckboxMarkedCircle : mdiCheckboxBlankCircleOutline}
          onClick={() => p.valueSignal.set(true)}
          variant={currentValue() ? (p.variant ?? buttonVariant.filled) : buttonVariant.outline}
          class={cn("justify-start text-left", p.innerClass, p.optionClass)}
          disabled={p.disabled}
        >
          {p.valueText(true)}
        </ButtonIcon>
      </div>
    </div>
  )
}
