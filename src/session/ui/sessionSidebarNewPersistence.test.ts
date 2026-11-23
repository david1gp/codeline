import { testContextMount } from "../../../test/testContextMount.js"
import { flush, runWithOwner } from "solid-js"
import { expect, test } from "bun:test"
import { createComponent, createRoot } from "solid-js"
import { applicationAccountContext } from "../../ui/applicationAccountContext.js"
import type { SessionListState } from "./sessionListStateCreate.js"
import { sessionSidebarNewModeRead } from "./sessionSidebarNewModeRead.js"
import { sessionSidebarNewModeWrite } from "./sessionSidebarNewModeWrite.js"
import { sessionSidebarNewOrderApply } from "./sessionSidebarNewOrderApply.js"
import { sessionSidebarNewOrderRead } from "./sessionSidebarNewOrderRead.js"
import { sessionSidebarNewOrderStorageKey } from "./sessionSidebarNewOrderStorageKey.js"
import { sessionSidebarNewOrderWrite } from "./sessionSidebarNewOrderWrite.js"
import { sessionSidebarNewStateCreate } from "./sessionSidebarNewStateCreate.js"
import { type JSX } from "@solidjs/web"

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
}

test("new sidebar preference defaults to flat and persists selected mode", () => {
  const storage = memoryStorage()

  flush()
  expect(sessionSidebarNewModeRead(storage)).toBe("flat")
  sessionSidebarNewModeWrite("projects", storage)
  flush()
  expect(sessionSidebarNewModeRead(storage)).toBe("projects")
})

test("a mode toggle survives remounting the sidebar state immediately", () => {
  const storage = memoryStorage()
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage })

  const list = (() => ({ sessions: () => [], isSelected: () => false })) as unknown as () => SessionListState
  try {
    createRoot((dispose) => {
      const state = sessionSidebarNewStateCreate(list)
      runWithOwner(null, () => state.modeChange("projects"))
      runWithOwner(null, flush)
      dispose()
    })

    createRoot((dispose) => {
      runWithOwner(null, flush)
      expect(sessionSidebarNewStateCreate(list).mode()).toBe("projects")
      dispose()
    })
  } finally {
    if (previousStorage === undefined) delete (globalThis as { localStorage?: Storage }).localStorage
    else Object.defineProperty(globalThis, "localStorage", previousStorage)
  }
})

test("sidebar order is validated and isolated by account", () => {
  const storage = memoryStorage()

  sessionSidebarNewOrderWrite("account:a", ["session-1", "session-2", "session-1"], storage)
  flush()
  expect(sessionSidebarNewOrderRead("account:a", storage)).toEqual(["session-1", "session-2"])
  expect(sessionSidebarNewOrderRead("account:b", storage)).toEqual([])

  storage.setItem(sessionSidebarNewOrderStorageKey("account:a"), "{invalid json")
  flush()
  expect(sessionSidebarNewOrderRead("account:a", storage)).toEqual([])
})

test("manual ordering survives sidebar remounts for the same account", () => {
  const storage = memoryStorage()
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage })
  const account = { userId: () => "account:ordered" }
  const list = (() => ({
    sessions: () => [{ id: "session-a" }, { id: "session-b" }, { id: "session-c" }],
    isSelected: () => false,
  })) as unknown as () => SessionListState
  const provideAccount = (children: () => void) =>
    testContextMount(applicationAccountContext, account, () => {
      children()
      return null
    })

  try {
    let state!: ReturnType<typeof sessionSidebarNewStateCreate>
    const dispose = createRoot((dispose) => {
      provideAccount(() => {
        state = sessionSidebarNewStateCreate(list)
      })
      return dispose
    })
    flush()
    state.moveBy("session-c", -2)
    flush()
    expect(state.sessions().map(({ id }) => id)).toEqual(["session-c", "session-a", "session-b"])
    dispose()
    flush()
    expect(sessionSidebarNewOrderRead("account:ordered", storage)).toEqual(["session-c", "session-a", "session-b"])

    const remountedSessions = sessionSidebarNewOrderApply(
      list().sessions(),
      sessionSidebarNewOrderRead("account:ordered"),
    )
    flush()
    expect(remountedSessions.map(({ id }) => id)).toEqual(["session-c", "session-a", "session-b"])
  } finally {
    if (previousStorage === undefined) delete (globalThis as { localStorage?: Storage }).localStorage
    else Object.defineProperty(globalThis, "localStorage", previousStorage)
  }
})

test("FormKit proposed order updates visible sessions without losing paginated saved IDs", async () => {
  const storage = memoryStorage()
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage })
  const account = { userId: () => "account:paginated" }
  sessionSidebarNewOrderWrite("account:paginated", ["session-a", "session-b", "session-hidden"], storage)
  const list = (() => ({
    sessions: () => [{ id: "session-a" }, { id: "session-b" }, { id: "session-c" }],
    isSelected: () => false,
  })) as unknown as () => SessionListState
  const provideAccount = (children: () => void) =>
    testContextMount(applicationAccountContext, account, () => {
      children()
      return null
    })

  try {
    let reorder: (() => void) | undefined
    let disposeRoot: (() => void) | undefined
    createRoot((dispose) => {
      disposeRoot = dispose
      provideAccount(() => {
        const state = sessionSidebarNewStateCreate(list)
        reorder = () => {
          state.moveToOrder(["session-b", "session-c", "session-a"])
          runWithOwner(null, flush)
          expect(state.sessions().map(({ id }) => id)).toEqual(["session-b", "session-c", "session-a"])
        }
      })
    })
    await Promise.resolve()
    reorder?.()
    disposeRoot?.()
    flush()
    expect(sessionSidebarNewOrderRead("account:paginated", storage)).toEqual([
      "session-b",
      "session-c",
      "session-a",
      "session-hidden",
    ])
  } finally {
    if (previousStorage === undefined) delete (globalThis as { localStorage?: Storage }).localStorage
    else Object.defineProperty(globalThis, "localStorage", previousStorage)
  }
})
