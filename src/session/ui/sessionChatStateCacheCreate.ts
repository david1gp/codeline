import type { Accessor } from "solid-js"
import { createRoot, getOwner, onCleanup, runWithOwner } from "solid-js"
import type { CodelineExecution } from "../../providers/schema/codelineExecutionSchema.js"
import type { ChatCommandCatalogSource } from "./chatCommandView.js"
import type { SessionChatState, sessionChatStateCreate } from "./sessionChatStateCreate.js"

type SessionChatStateCacheOptions = {
  authoritativeReloadVersion?: () => number
  chatStateCreate: typeof sessionChatStateCreate
  codelineExecution: Accessor<CodelineExecution | null>
  commandCatalog?: ChatCommandCatalogSource
  durableMessages: () => ReadonlyArray<{ content: string; role: string }>
}

/**
 * Keeps exactly one chat/composer state per selected session. Solid props are
 * getters, so the view reads the chat accessor on every render pass; without
 * this cache each read rebuilt the composer, discarded the draft, and left
 * submission permanently disabled. Selecting another session disposes the
 * previous owner root so its in-flight turn is not leaked.
 */
export function sessionChatStateCacheCreate(options: SessionChatStateCacheOptions) {
  const owner = getOwner()
  let current: { dispose: () => void; sessionId: string; state: SessionChatState } | undefined

  onCleanup(() => {
    current?.dispose()
    current = undefined
  })

  return (sessionId: string): SessionChatState => {
    const existing = current
    if (existing && existing.sessionId === sessionId) return existing.state
    existing?.dispose()
    current = runWithOwner(owner, () =>
      createRoot((dispose) => ({
        dispose,
        sessionId,
        state: options.chatStateCreate({
          ...(options.authoritativeReloadVersion === undefined
            ? {}
            : { authoritativeReloadVersion: options.authoritativeReloadVersion }),
          codelineExecution: options.codelineExecution,
          ...(options.commandCatalog === undefined ? {} : { commandCatalog: options.commandCatalog }),
          durableMessages: options.durableMessages,
          sessionId,
        }),
      })),
    )
    return current.state
  }
}
