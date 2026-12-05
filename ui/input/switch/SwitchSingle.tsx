import { For } from "solid-js"
import { ttt } from "#ui/i18n/ttt.js"
import { classArr } from "#ui/utils/classArr.js"
import type { SignalObject } from "#ui/utils/createSignalObject.js"
import type { HasGetOptions } from "#ui/utils/HasGetOptions.js"
import type { HasValueSignalString } from "#ui/utils/HasValueSignalString.js"
import type { MayHaveValueText } from "#ui/utils/HasValueText.js"
import type { MayHaveClass } from "#ui/utils/MayHaveClass.js"
import type { MayHaveDisabled } from "#ui/utils/MayHaveDisabled.js"
import type { MayHaveId } from "#ui/utils/MayHaveId.js"

/**
 * https://github.com/radix-ui/primitives/blob/main/packages/react/radio-group/src/Radio.tsx
 */
export interface SwitchSingleProps
  extends HasValueSignalString,
    HasGetOptions,
    MayHaveValueText,
    MayHaveId,
    MayHaveDisabled,
    MayHaveClass {
  texts?: SwitchSingleTexts
}

export type SwitchSingleTexts = {
  noEntries: string
}

/** Segmented radio-group switch selecting one value. */
export function SwitchSingle(p: SwitchSingleProps) {
  const filled = true
  const texts = () => p.texts ?? { noEntries: ttt("No entries") }

  return (
    <div
      id={p.id}
      role="radiogroup"
      data-disabled={p.disabled}
      class={classArr(
        "flex flex-wrap gap-2",
        // "grid gap-2 rounded-md p-2",
        filled && "bg-[var(--input-bg,#fff)] dark:bg-[var(--input-bg,#2e2f33)]", // bg
        filled && "border border-input", // border
        p.class,
      )}
    >
      <For each={p.getOptions()} fallback={<NoItems texts={texts()} />}>
        {(item) => (
          <Option
            item={item}
            valueSignal={p.valueSignal}
            disabled={p.disabled}
            filled={filled}
            valueText={p.valueText}
          />
        )}
      </For>
    </div>
  )
}

interface NoItemsProps extends MayHaveClass {
  texts: SwitchSingleTexts
}

function NoItems(p: NoItemsProps) {
  return <div class={p.class}>{p.texts.noEntries}</div>
}

interface Option2Props extends MayHaveClass {
  item: string
  valueSignal: SignalObject<string>
  filled: boolean
  valueText?: (value: string) => string
  disabled?: boolean
}

function Option(p: Option2Props) {
  return (
    <label
      data-checked={isChecked(p)}
      data-state={isChecked(p) ? "checked" : "unchecked"}
      data-disabled={p.disabled}
      class={classArr(
        "select-none", // interaction
        p.disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer", // disabled
        "rounded-sm",
        "px-3 py-2 text-center",
        "border", // option outline
        isChecked(p)
          ? "border-blue-500 bg-blue-500 text-white"
          : "border-input bg-[var(--input-bg,#fff)] dark:bg-[var(--input-bg,#2e2f33)]", // surface
        !p.disabled && !isChecked(p) && "hover:bg-slate-50 dark:hover:bg-neutral-900", // hover
        "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-500", // keyboard focus
        "flex gap-2",
        p.class,
      )}
    >
      <input
        type="radio"
        class="peer sr-only"
        value={p.item}
        checked={isChecked(p)}
        disabled={p.disabled}
        onChange={() => optionToggle(p)}
      />
      {getText(p)}
    </label>
  )
}

function optionToggle(p: Option2Props) {
  if (p.valueSignal.get() === p.item) return
  p.valueSignal.set(p.item)
}

function isChecked(p: Option2Props) {
  return p.item === p.valueSignal.get()
}

function getText(p: Option2Props): string {
  return p.valueText ? p.valueText(p.item) : p.item
}
