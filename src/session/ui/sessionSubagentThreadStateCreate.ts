import { createEffect, untrack } from "solid-js"
import type { SessionChildConversationLink } from "./sessionChildConversationLink.js"
import { signalObjectCreate } from "../../ui/signalObjectCreate.js"

type SessionSubagentThreadStateOptions = {
  rightPanelClose: () => void
  rightPanelShow: () => void
  sessionId: () => string | null
}

export function sessionSubagentThreadStateCreate(options: SessionSubagentThreadStateOptions) {
  const selected = signalObjectCreate<SessionChildConversationLink | undefined>(undefined)
  let previousSessionId = untrack(options.sessionId)

  createEffect(options.sessionId, (currentSessionId) => {
    if (currentSessionId === previousSessionId) return
    previousSessionId = currentSessionId
    if (untrack(selected.get) === undefined) return
    selected.set(undefined)
    options.rightPanelClose()
  })

  return {
    close: () => {
      selected.set(undefined)
      options.rightPanelClose()
    },
    open: (delegation: SessionChildConversationLink) => {
      selected.set(delegation)
      options.rightPanelShow()
    },
    selected: selected.get,
  }
}
