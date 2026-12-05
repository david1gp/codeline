import { createSignalObject } from "#ui/utils/createSignalObject.js"

export function appAreaSwitcherStateCreate() {
  const open = createSignalObject(false)
  return { open: open.get, setOpen: open.set }
}
