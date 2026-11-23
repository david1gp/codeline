import { flush, runWithOwner } from "solid-js"
import { expect, mock, test } from "bun:test"
import { createRoot, createSignal } from "solid-js"

const { sessionChatPendingMessagesCreate } = await import("../../../src/session/ui/sessionChatPendingMessagesCreate.js")

type Message = {
  content: string
  id: string
  role: "assistant" | "user"
}

function messageCreate(id: string, role: Message["role"], content: string): Message {
  return { content, id, role }
}

test("reuses pending message views by ID through immutable updates, removal, and reorder", () => {
  createRoot((dispose) => {
    const [messages, messagesSet] = createSignal<ReadonlyArray<Message>>([
      messageCreate("user-1", "user", "first"),
      messageCreate("assistant-run-1", "assistant", "reply"),
      messageCreate("user-2", "user", "second"),
    ])
    const state = sessionChatPendingMessagesCreate({
      isBusy: () => true,
      messages,
      runId: () => "run-1",
    })

    const first = state.pendingMessages()
    runWithOwner(null, () =>
      messagesSet([
        messageCreate("user-1", "user", "updated first"),
        messageCreate("assistant-run-1", "assistant", "updated reply"),
        messageCreate("user-2", "user", "updated second"),
      ]),
    )
    runWithOwner(null, flush)
    const updated = state.pendingMessages()

    runWithOwner(null, flush)
    expect(updated[0]).toBe(first[0])
    expect(updated[1]).toBe(first[1])
    expect(updated[2]).toBe(first[2])
    expect(updated[0]?.content).toBe("updated first")
    expect(updated[1]?.content).toBe("updated reply")

    runWithOwner(null, () =>
      messagesSet([
        messageCreate("user-2", "user", "updated second again"),
        messageCreate("assistant-run-1", "assistant", "updated reply again"),
      ]),
    )
    runWithOwner(null, flush)
    const reordered = state.pendingMessages()

    runWithOwner(null, flush)
    expect(reordered).toEqual([first[2]!, first[1]!])
    expect(reordered[0]?.content).toBe("updated second again")
    expect(reordered[1]?.content).toBe("updated reply again")

    runWithOwner(null, () => messagesSet([messageCreate("user-1", "user", "first again")]))
    runWithOwner(null, flush)
    const readded = state.pendingMessages()
    runWithOwner(null, flush)
    expect(readded[0]).not.toBe(first[0])

    dispose()
  })
})

test("streams only the active assistant message and clears streaming when inactive", () => {
  createRoot((dispose) => {
    const [messages, messagesSet] = createSignal<ReadonlyArray<Message>>([
      messageCreate("assistant-run-1", "assistant", "active"),
      messageCreate("assistant-run-2", "assistant", "other"),
      messageCreate("user-1", "user", "prompt"),
    ])
    const [runId, runIdSet] = createSignal<string | null>("run-1")
    const [isBusy, isBusySet] = createSignal(true)
    const state = sessionChatPendingMessagesCreate({ isBusy, messages, runId })

    const pending = state.pendingMessages()
    runWithOwner(null, flush)
    expect(pending.map((message) => message.isStreaming)).toEqual([true, false, false])

    runWithOwner(null, () => isBusySet(false))
    runWithOwner(null, flush)
    runWithOwner(null, flush)
    expect(pending.map((message) => message.isStreaming)).toEqual([false, false, false])

    runWithOwner(null, () => isBusySet(true))
    runWithOwner(null, flush)
    runWithOwner(null, () => runIdSet("run-2"))
    runWithOwner(null, flush)
    runWithOwner(null, flush)
    expect(pending.map((message) => message.isStreaming)).toEqual([false, true, false])

    runWithOwner(null, () => messagesSet([messageCreate("assistant-run-2", "assistant", "new active")]))
    runWithOwner(null, flush)
    const next = state.pendingMessages()
    runWithOwner(null, flush)
    expect(next[0]?.isStreaming).toBe(true)

    runWithOwner(null, () => runIdSet(null))
    runWithOwner(null, flush)
    runWithOwner(null, flush)
    expect(next[0]?.isStreaming).toBe(false)

    dispose()
  })
})
