import type { StreamChunk } from "@tanstack/ai"
import { ChatClient } from "@tanstack/ai-client"
import { createChatDevtoolsBridge } from "@tanstack/ai-client/devtools"
import { createSignal, onSettled } from "solid-js"

/** Solid 2 port of the Codeline-used subset of TanStack AI Solid useChat 0.16.2 (MIT).
 * The composer is keyed by thread, so each owner attaches exactly one core client.
 */
export function chatAdapterCreate(options: {
  connection: NonNullable<ConstructorParameters<typeof ChatClient>[0]["connection"]>
  forwardedProps: Record<string, unknown>
  onChunk: (chunk: StreamChunk) => void
  onError: (error: Error) => void
  queue: "queue"
  threadId: string
}) {
  const [messages, setMessages] = createSignal<ReturnType<ChatClient["getMessages"]>>([])
  const [isLoading, setIsLoading] = createSignal(false)
  const [error, setError] = createSignal<Error>()
  const [queue, setQueue] = createSignal<ReturnType<ChatClient["getQueue"]>>([])
  const [runId, setRunId] = createSignal<string | null>(null)
  const client = new ChatClient({
    ...options,
    devtoolsBridgeFactory: createChatDevtoolsBridge,
    devtools: { framework: "solid", hookName: "useChat", outputKind: "chat" },
    onMessagesChange: setMessages,
    onLoadingChange: setIsLoading,
    onErrorChange: setError,
    onQueueChange: setQueue,
    onRunIdChange: setRunId,
  })

  onSettled(() => {
    client.attach()
    client.mountDevtools()
    setMessages(client.getMessages())
    setRunId(client.getCurrentRunId())
    return () => {
      client.detach()
      client.stop()
      client.dispose()
    }
  })

  return {
    messages,
    isLoading: () => isLoading(),
    error,
    queue,
    runId,
    cancelQueued: (id: string) => client.cancelQueued(id),
    sendMessage: async (content: string) => {
      try {
        await client.sendMessage(content)
      } finally {
        setRunId(client.getCurrentRunId())
      }
    },
    stop: () => client.stop(),
  }
}
