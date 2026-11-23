import { flush } from "solid-js"
import { expect, test } from "bun:test"
import { demoChatAreaStateCreate } from "../../../src/ui/demo/demoChatAreaStateCreate.js"

test("chat area collapses only after upward conversation movement and preserves its draft", () => {
  const state = demoChatAreaStateCreate()
  state.draftUpdate("Keep this draft while I inspect the timeline")
  flush()

  state.conversationScroll(200)
  flush()
  state.conversationScroll(225)
  flush()
  flush()
  expect(state.collapsed()).toBe(false)

  state.conversationScroll(216)
  flush()
  flush()
  expect(state.collapsed()).toBe(false)
  state.conversationScroll(205)
  flush()

  flush()
  expect(state.collapsed()).toBe(true)
  expect(state.draft()).toBe("Keep this draft while I inspect the timeline")

  state.composerExpand()
  flush()
  flush()
  expect(state.collapsed()).toBe(false)
  expect(state.draft()).toBe("Keep this draft while I inspect the timeline")
})

test("chat area blurs an active composer when upward movement collapses it", () => {
  const state = demoChatAreaStateCreate()
  let blurCount = 0
  state.composerElementSet({ blur: () => blurCount++ } as unknown as HTMLTextAreaElement)
  flush()

  state.conversationScroll(200)
  flush()
  state.conversationScroll(180)
  flush()

  flush()
  expect(state.collapsed()).toBe(true)
  expect(blurCount).toBe(1)
})

test("chat area keeps Shift+Enter native and submits with Enter", () => {
  const state = demoChatAreaStateCreate()
  state.draftUpdate("Keyboard-ready draft")
  flush()
  let prevented = false

  state.keyDownHandle({
    isComposing: false,
    key: "Enter",
    preventDefault: () => {
      prevented = true
    },
    shiftKey: true,
  } as KeyboardEvent)
  flush()
  flush()
  expect(prevented).toBe(false)
  expect(state.draft()).toBe("Keyboard-ready draft")

  state.keyDownHandle({
    isComposing: false,
    key: "Enter",
    preventDefault: () => {
      prevented = true
    },
    shiftKey: false,
  } as KeyboardEvent)
  flush()
  flush()
  expect(prevented).toBe(true)
  expect(state.draft()).toBe("")
  expect(state.status()).toContain("no request was sent")
})
