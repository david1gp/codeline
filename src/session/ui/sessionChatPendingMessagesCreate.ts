import { createMemo } from "solid-js"
import type { TransientActivity } from "./transientMessageActivitiesResolve.js"
import type { TransientMessage } from "./transientMessagesResolve.js"

type SessionChatPendingMessageView = {
  readonly activities: ReadonlyArray<TransientActivity> | undefined
  readonly content: string
  readonly id: string
  readonly isStreaming: boolean
  readonly role: "assistant" | "user"
}

type SessionChatPendingMessagesOptions = {
  isBusy: () => boolean
  messages: () => ReadonlyArray<TransientMessage>
  runId: () => string | null | undefined
}

export function sessionChatPendingMessagesCreate(options: SessionChatPendingMessagesOptions) {
  const entries = new Map<string, SessionChatPendingMessageView>()
  const byId = createMemo(() => {
    const messages = new Map<string, TransientMessage>()
    for (const message of options.messages()) if (!messages.has(message.id)) messages.set(message.id, message)
    return messages
  })
  const pendingMessages = createMemo<ReadonlyArray<SessionChatPendingMessageView>>(() => {
    const messages = byId()
    const views: SessionChatPendingMessageView[] = []
    for (const [id, message] of messages) {
      const view = entries.get(id) ?? sessionChatPendingMessageViewCreate(id, () => byId().get(id) ?? message, options)
      entries.set(id, view)
      views.push(view)
    }
    for (const id of entries.keys()) if (!messages.has(id)) entries.delete(id)
    return views
  })
  return { pendingMessages }
}

function sessionChatPendingMessageViewCreate(
  id: string,
  current: () => TransientMessage,
  options: SessionChatPendingMessagesOptions,
): SessionChatPendingMessageView {
  return {
    get activities() {
      return current().activities
    },
    get content() {
      return current().content
    },
    id,
    get isStreaming() {
      const next = current()
      const runId = options.runId()
      return (
        options.isBusy() &&
        next.role === "assistant" &&
        runId !== null &&
        runId !== undefined &&
        next.id === `assistant-${runId}`
      )
    },
    get role() {
      return current().role
    },
  }
}
