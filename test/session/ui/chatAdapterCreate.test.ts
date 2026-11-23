import { expect, test } from "bun:test"
import { EventType, type StreamChunk } from "@tanstack/ai"
import { createRoot, flush } from "solid-js"
import { chatAdapterCreate } from "../../../src/session/ui/chatAdapterCreate.js"

test("the Solid 2 adapter publishes chat messages and finishes a local streamed turn", async () => {
  const chunks: string[] = []
  const { chat, dispose } = createRoot((dispose) => ({
    dispose,
    chat: chatAdapterCreate({
      connection: {
        async *connect(_messages, _data, _signal, context): AsyncGenerator<StreamChunk> {
          if (context === undefined) throw new Error("Expected run context")
          const run = { runId: context.runId, threadId: context.threadId }
          yield { ...run, timestamp: 1, type: EventType.RUN_STARTED }
          yield {
            delta: "Fixture answer",
            messageId: "fixture-assistant",
            timestamp: 2,
            type: EventType.TEXT_MESSAGE_CONTENT,
          }
          yield {
            ...run,
            finishReason: "stop",
            outcome: { type: "success" },
            timestamp: 3,
            type: EventType.RUN_FINISHED,
          }
        },
      },
      forwardedProps: {},
      onChunk: (chunk) => chunks.push(chunk.type),
      onError: (error) => {
        throw error
      },
      queue: "queue",
      threadId: "fixture-session",
    }),
  }))
  try {
    flush()
    expect(chat.isLoading()).toBe(false)
    await chat.sendMessage("Fixture prompt")
    flush()
    expect(chat.messages().map((message) => message.role)).toEqual(["user", "assistant"])
    expect(chat.messages()[1]?.parts).toContainEqual({ type: "text", content: "Fixture answer" })
    expect(chunks).toContain(EventType.RUN_FINISHED)
    expect(chat.isLoading()).toBe(false)
    expect(chat.error()).toBeUndefined()
  } finally {
    dispose()
  }
})
