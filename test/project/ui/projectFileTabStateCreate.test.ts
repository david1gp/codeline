import { flush } from "solid-js"
import { expect, test } from "bun:test"
import { projectFileTabStateCreate } from "../../../src/project/ui/projectFileTabStateCreate.js"

test("opens and selects file tabs without changing their opening order", () => {
  const state = projectFileTabStateCreate()

  expect(state.tabOpen("src/index.ts").success).toBe(true)
  flush()
  expect(state.tabOpen("README.md").success).toBe(true)
  flush()
  expect(state.tabOpen("src/index.ts").success).toBe(true)
  flush()

  expect(state.tabs().map((tab) => tab.path)).toEqual(["src/index.ts", "README.md"])
  expect(state.activePath()).toBe("src/index.ts")

  const selected = state.tabSelect("README.md")
  flush()
  expect(selected.success).toBe(true)
  expect(state.tabs().map((tab) => tab.path)).toEqual(["src/index.ts", "README.md"])
  expect(state.activePath()).toBe("README.md")
})

test("closes tabs and deterministically falls back to the previous tab or first remaining tab", () => {
  const state = projectFileTabStateCreate()
  state.tabOpen("a.ts")
  flush()
  state.tabOpen("b.ts")
  flush()
  state.tabOpen("c.ts")
  flush()

  flush()
  expect(state.tabClose("b.ts").success).toBe(true)
  flush()
  expect(state.tabs().map((tab) => tab.path)).toEqual(["a.ts", "c.ts"])
  expect(state.activePath()).toBe("c.ts")

  expect(state.tabClose("c.ts").success).toBe(true)
  flush()
  expect(state.activePath()).toBe("a.ts")
  expect(state.tabClose("a.ts").success).toBe(true)
  flush()
  expect(state.tabs()).toEqual([])
  expect(state.activePath()).toBeNull()

  state.tabOpen("first.ts")
  flush()
  state.tabOpen("second.ts")
  flush()
  state.tabSelect("first.ts")
  flush()
  flush()
  expect(state.tabClose("first.ts").success).toBe(true)
  flush()
  expect(state.activePath()).toBe("second.ts")
})

test("returns Result errors and leaves state unchanged for invalid or unopened paths", () => {
  const state = projectFileTabStateCreate()
  state.tabOpen("src/index.ts")
  flush()

  const invalid = state.tabOpen("../outside.ts")
  flush()
  expect(invalid.success).toBe(false)
  const unopened = state.tabSelect("README.md")
  flush()
  expect(unopened.success).toBe(false)
  const missingClose = state.tabClose("README.md")
  flush()
  expect(missingClose.success).toBe(false)

  expect(state.tabs().map((tab) => tab.path)).toEqual(["src/index.ts"])
  expect(state.activePath()).toBe("src/index.ts")
})

test("keeps a display mode per file without changing tab order or selection", () => {
  const state = projectFileTabStateCreate()
  state.tabOpen("README.md")
  flush()
  state.tabOpen("notes.md")
  flush()

  flush()
  expect(state.tabDisplayModeSelect("README.md", "preview").success).toBe(true)
  flush()
  expect(state.tabs()).toEqual([
    { path: "README.md", displayMode: "preview" },
    { path: "notes.md", displayMode: "source" },
  ])
  expect(state.activePath()).toBe("notes.md")

  state.tabSelect("README.md")
  flush()
  flush()
  expect(state.tabs()[0]?.displayMode).toBe("preview")
  expect(state.tabDisplayModeSelect("missing.md", "preview").success).toBe(false)
  flush()
})
