import { Checkbox } from "#ui/input/check/Checkbox.jsx"
import type { ComponentProps } from "solid-js"
import { configurationCheckboxStateCreate } from "./configurationCheckboxStateCreate.js"

/** Keeps the native input aligned when a configuration change is rejected. */
export function ConfigurationCheckbox(p: ComponentProps<typeof Checkbox>) {
  const state = configurationCheckboxStateCreate(() => p.checked)
  return (
    <div class="contents" onChange={state.restoreChecked}>
      <Checkbox {...p} />
    </div>
  )
}
