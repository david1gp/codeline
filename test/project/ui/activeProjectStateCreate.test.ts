import { flush } from "solid-js"
import { expect, test } from "bun:test"
import { createRoot } from "solid-js"
import { activeProjectStateCreate } from "../../../src/project/ui/activeProjectStateCreate.js"

test("active project defaults to home and accepts a confirmed project", () => {
  const root = createRoot((dispose) => ({ dispose, state: activeProjectStateCreate() }))

  flush()
  expect(root.state.project()).toEqual({ id: null, label: "Home", path: "~" })
  root.state.projectActivate({ label: "Codeline", path: "/workspace/codeline" })
  flush()
  expect(root.state.project()).toEqual({ label: "Codeline", path: "/workspace/codeline" })
  root.dispose()
})
