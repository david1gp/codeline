import { flush } from "solid-js"
import { expect, test } from "bun:test"
import { createRoot } from "solid-js"
import { primaryNavigationProjectCreateStateCreate } from "./primaryNavigationProjectCreateStateCreate.js"

test("new project action opens the app-level registration dialog without workspace actions", () => {
  const root = createRoot((dispose) => ({ dispose, state: primaryNavigationProjectCreateStateCreate() }))

  flush()
  expect(root.state.dialogOpen()).toBe(false)
  root.state.open()
  flush()
  expect(root.state.dialogOpen()).toBe(true)
  root.dispose()
})
