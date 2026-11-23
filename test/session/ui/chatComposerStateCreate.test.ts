import { flush } from "solid-js"
import { expect, mock, test } from "bun:test"
import { createResult } from "@adaptive-ds/result"
import { EventType, type ModelMessage, type StreamChunk, type UIMessage } from "@tanstack/ai"
import type { ConnectConnectionAdapter, RunAgentInputContext } from "@tanstack/ai-client"
import { ChatClient } from "@tanstack/ai-client"
import { createRoot, createSignal } from "solid-js"

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T | PromiseLike<T>) => void
}

function deferredCreate<T>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve
  })
  return { promise, resolve }
}

type ChatOptions = {
  connection: ConnectConnectionAdapter
  onChunk?: (chunk: StreamChunk) => void
  onError?: (error: Error) => void
  onErrorChange?: (error: Error | undefined) => void
  onLoadingChange?: (isLoading: boolean) => void
  onMessagesChange?: (messages: Array<UIMessage>) => void
  onRunIdChange?: (runId: string | null) => void
  queue?: "drop" | "interrupt" | "queue"
  threadId: string
}

const imported = await (async () => {
  let connection: ConnectConnectionAdapter | undefined
  let connectionFactory: ((connection: ConnectConnectionAdapter) => ConnectConnectionAdapter) | undefined
  let client: ChatClient | undefined

  mock.module("../../../src/session/ui/chatAdapterCreate.js", () => ({
    chatAdapterCreate: (options: ChatOptions) => {
      const [messages, setMessages] = createSignal<Array<UIMessage>>([])
      const [isLoading, setIsLoading] = createSignal(false)
      const [runId, setRunId] = createSignal<string | null>(null)
      const selectedConnection = connection ?? connectionFactory?.(options.connection) ?? options.connection
      client = new ChatClient({
        connection: selectedConnection,
        ...(options.queue === undefined ? {} : { queue: options.queue }),
        ...(options.onChunk === undefined ? {} : { onChunk: options.onChunk }),
        ...(options.onError === undefined ? {} : { onError: options.onError }),
        ...(options.onErrorChange === undefined ? {} : { onErrorChange: options.onErrorChange }),
        onLoadingChange: setIsLoading,
        onMessagesChange: setMessages,
        onRunIdChange: setRunId,
        threadId: options.threadId,
      })
      return {
        error: () => undefined,
        isLoading,
        messages,
        queue: () => client?.getQueue() ?? [],
        cancelQueued: (id: string) => client?.cancelQueued(id),
        runId,
        sendMessage: (content: string, sendOptions?: { whenBusy?: "drop" | "interrupt" | "queue" }) =>
          client?.sendMessage(content, undefined, sendOptions) ?? Promise.resolve(),
        stop: () => client?.stop(),
      }
    },
  }))

  const imported = await import("../../../src/session/ui/chatComposerStateCreate.js")
  return {
    chatComposerStateCreate: imported.chatComposerStateCreate,
    client: () => client,
    setConnection: (next: ConnectConnectionAdapter | undefined) => {
      connection = next
    },
    setConnectionFactory: (next: ((connection: ConnectConnectionAdapter) => ConnectConnectionAdapter) | undefined) => {
      connectionFactory = next
    },
  }
})()

function textFromMessage(message: UIMessage | ModelMessage): string {
  if ("content" in message && typeof message.content === "string") return message.content
  if (!("parts" in message) || !Array.isArray(message.parts)) return ""
  return message.parts
    .filter(
      (part): part is { content: string; type: "text" } => part.type === "text" && typeof part.content === "string",
    )
    .map((part) => part.content)
    .join("")
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
    status: 200,
  })
}

function runStarted(runContext: RunAgentInputContext): StreamChunk {
  return {
    runId: runContext.runId,
    threadId: runContext.threadId,
    timestamp: 1,
    type: EventType.RUN_STARTED,
  }
}

function toolBatchChunks(
  runContext: RunAgentInputContext,
  releaseSecondResult: Promise<void>,
): AsyncIterable<StreamChunk> {
  return (async function* () {
    yield runStarted(runContext)
    yield {
      index: 0,
      timestamp: 2,
      toolCallId: "tool-1",
      toolCallName: "echo",
      toolName: "echo",
      type: EventType.TOOL_CALL_START,
    } as StreamChunk
    yield {
      delta: '{"value":"first"}',
      timestamp: 3,
      toolCallId: "tool-1",
      type: EventType.TOOL_CALL_ARGS,
    } as StreamChunk
    yield {
      timestamp: 4,
      toolCallId: "tool-1",
      toolName: "echo",
      type: EventType.TOOL_CALL_END,
    } as StreamChunk
    yield {
      index: 1,
      timestamp: 5,
      toolCallId: "tool-2",
      toolCallName: "echo",
      toolName: "echo",
      type: EventType.TOOL_CALL_START,
    } as StreamChunk
    yield {
      delta: '{"value":"second"}',
      timestamp: 6,
      toolCallId: "tool-2",
      type: EventType.TOOL_CALL_ARGS,
    } as StreamChunk
    yield {
      timestamp: 7,
      toolCallId: "tool-2",
      toolName: "echo",
      type: EventType.TOOL_CALL_END,
    } as StreamChunk
    yield {
      content: "first result",
      messageId: "assistant-tool-batch",
      timestamp: 8,
      toolCallId: "tool-1",
      type: EventType.TOOL_CALL_RESULT,
    } as StreamChunk
    await releaseSecondResult
    yield {
      content: "second result",
      messageId: "assistant-tool-batch",
      timestamp: 9,
      toolCallId: "tool-2",
      type: EventType.TOOL_CALL_RESULT,
    } as StreamChunk
    yield {
      finishReason: "stop",
      outcome: { type: "success" },
      runId: runContext.runId,
      threadId: runContext.threadId,
      timestamp: 10,
      type: EventType.RUN_FINISHED,
    } as StreamChunk
  })()
}

function nextRunChunks(runContext: RunAgentInputContext): AsyncIterable<StreamChunk> {
  return (async function* () {
    yield runStarted(runContext)
    yield {
      delta: "next response",
      messageId: "assistant-next-run",
      timestamp: 11,
      type: EventType.TEXT_MESSAGE_CONTENT,
    } as StreamChunk
    yield {
      finishReason: "stop",
      outcome: { type: "success" },
      runId: runContext.runId,
      threadId: runContext.threadId,
      timestamp: 12,
      type: EventType.RUN_FINISHED,
    } as StreamChunk
  })()
}

test("queues input until the current tool batch finishes and sends it in the next run context", async () => {
  const firstResultEmitted = deferredCreate<void>()
  const releaseSecondResult = deferredCreate<void>()
  const batchOrder: string[] = []
  const calls: Array<{ messages: Array<UIMessage> | Array<ModelMessage>; runContext: RunAgentInputContext }> = []
  const connection: ConnectConnectionAdapter = {
    connect(messages, _data, _signal, runContext) {
      if (runContext === undefined) throw new Error("run context is required")
      calls.push({ messages, runContext })
      if (calls.length === 1) {
        return (async function* () {
          const stream = toolBatchChunks(runContext, releaseSecondResult.promise)
          for await (const chunk of stream) {
            if (chunk.type === EventType.TOOL_CALL_RESULT && chunk.toolCallId === "tool-1") {
              batchOrder.push("first-result")
              firstResultEmitted.resolve(undefined)
            }
            if (chunk.type === EventType.TOOL_CALL_RESULT && chunk.toolCallId === "tool-2")
              batchOrder.push("second-result")
            yield chunk
          }
        })()
      }
      batchOrder.push("next-run-context")
      return nextRunChunks(runContext)
    },
  }
  imported.setConnection(connection)
  flush()

  const root = createRoot((dispose) => ({
    dispose,
    state: imported.chatComposerStateCreate({ fetcher: async () => new Response(), sessionId: "session-1" }),
  }))

  root.state.setDraft("start")
  flush()
  const firstSubmit = root.state.submit()
  await firstResultEmitted.promise
  flush()
  expect(calls).toHaveLength(1)
  expect(root.state.isBusy()).toBe(true)
  expect(root.state.activity.attemptCount()).toBe(1)

  root.state.setDraft("queued input")
  flush()
  await root.state.submit()
  flush()
  expect(calls).toHaveLength(1)
  expect(
    imported
      .client()
      ?.getQueue()
      .map((message) => message.content),
  ).toEqual(["queued input"])
  expect(
    root.state
      .transientMessages()
      .filter((message) => message.role === "user")
      .map((message) => message.content),
  ).toEqual(["start"])
  expect(batchOrder).toEqual(["first-result"])
  expect(root.state.activity.attemptCount()).toBe(1)

  releaseSecondResult.resolve(undefined)
  await firstSubmit

  flush()
  expect(batchOrder).toEqual(["first-result", "second-result", "next-run-context"])
  expect(imported.client()?.getQueue()).toEqual([])
  expect(calls[0]?.runContext.runId).not.toBe(calls[1]?.runContext.runId)
  expect(calls[0]?.messages.filter((message) => message.role === "user").map(textFromMessage)).toEqual(["start"])
  expect(calls[1]?.messages.filter((message) => message.role === "user").map(textFromMessage)).toEqual([
    "start",
    "queued input",
  ])

  root.dispose()
})

test("does not reuse command tokens after an error flushes later queued sends", async () => {
  imported.setConnection(undefined)
  flush()

  const firstSnapshotRequested = deferredCreate<void>()
  const releaseFirstSnapshot = deferredCreate<void>()
  const requestBodies: Array<Record<string, unknown>> = []
  let postCount = 0
  let snapshotCount = 0
  let composerState!: ReturnType<typeof imported.chatComposerStateCreate>
  let currentCommand: { arguments: string; name: string } | undefined
  let lateSubmit: Promise<void> | undefined
  let errorObserved = false

  imported.setConnectionFactory((base) => ({
    connect(messages, data, signal, runContext) {
      const stream = base.connect(messages, data, signal, runContext)
      return (async function* () {
        for await (const chunk of stream) {
          yield chunk
          if (!errorObserved && chunk.type === EventType.RUN_ERROR) {
            errorObserved = true
            composerState.setDraft("/late")
            flush()
            lateSubmit = composerState.submit()
          }
        }
      })()
    },
  }))
  flush()

  const root = createRoot((dispose) => {
    composerState = imported.chatComposerStateCreate({
      command: {
        errorMessage: () => undefined,
        invocation: () => currentCommand,
      },
      fetcher: async (_input, init) => {
        if (init?.method === "POST") {
          postCount += 1
          requestBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
          return jsonResponse({ runId: `run-${postCount}`, sessionId: "session-1" })
        }

        snapshotCount += 1
        if (snapshotCount === 1) {
          firstSnapshotRequested.resolve(undefined)
          await releaseFirstSnapshot.promise
          return jsonResponse({ lastSequence: 1, partialText: "", status: "failed" })
        }
        return jsonResponse({ lastSequence: 2, partialText: "", status: "succeeded" })
      },
      sessionId: "session-1",
    })
    return { dispose, state: composerState }
  })

  currentCommand = { arguments: "", name: "first" }
  root.state.setDraft("/first")
  flush()
  const firstSubmit = root.state.submit()
  await firstSnapshotRequested.promise

  currentCommand = { arguments: "", name: "queued" }
  root.state.setDraft("/queued")
  flush()
  await root.state.submit()
  flush()
  expect(
    imported
      .client()
      ?.getQueue()
      .map((message) => message.content),
  ).toEqual(["/queued"])

  releaseFirstSnapshot.resolve(undefined)
  await firstSubmit
  const queuedAfterError = lateSubmit
  if (queuedAfterError === undefined) throw new Error("the error wrapper did not submit the late message")
  await queuedAfterError

  currentCommand = { arguments: "", name: "later" }
  root.state.setDraft("/later")
  flush()
  await root.state.submit()

  flush()
  expect(requestBodies.map((body) => body.command)).toEqual([
    { arguments: "", name: "first" },
    { arguments: "", name: "later" },
  ])

  root.dispose()
  imported.setConnectionFactory(undefined)
  flush()
})

test("sends queued command invocations to provider requests in FIFO order", async () => {
  imported.setConnection(undefined)
  flush()

  const firstSnapshotRequested = deferredCreate<void>()
  const releaseFirstSnapshot = deferredCreate<void>()
  const requestBodies: Array<Record<string, unknown>> = []
  let postCount = 0
  let snapshotCount = 0
  let currentCommand: { arguments: string; name: string } | undefined

  imported.setConnectionFactory((base) => ({
    connect(messages, data, signal, runContext) {
      return base.connect(messages, data, signal, runContext)
    },
  }))
  flush()

  const root = createRoot((dispose) => ({
    dispose,
    state: imported.chatComposerStateCreate({
      command: {
        errorMessage: () => undefined,
        invocation: () => currentCommand,
      },
      fetcher: async (_input, init) => {
        if (init?.method === "POST") {
          postCount += 1
          requestBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
          return jsonResponse({ runId: `run-${postCount}`, sessionId: "session-1" })
        }

        snapshotCount += 1
        if (snapshotCount === 1) {
          firstSnapshotRequested.resolve(undefined)
          await releaseFirstSnapshot.promise
        }
        return jsonResponse({ lastSequence: snapshotCount, partialText: "", status: "succeeded" })
      },
      sessionId: "session-1",
    }),
  }))

  currentCommand = { arguments: "first args", name: "first" }
  root.state.setDraft("/first")
  flush()
  const firstSubmit = root.state.submit()
  await firstSnapshotRequested.promise

  currentCommand = { arguments: "second args", name: "second" }
  root.state.setDraft("/second")
  flush()
  await root.state.submit()

  currentCommand = { arguments: "third args", name: "third" }
  root.state.setDraft("/third")
  flush()
  await root.state.submit()

  flush()
  expect(
    imported
      .client()
      ?.getQueue()
      .map((message) => message.content),
  ).toEqual(["/second", "/third"])

  releaseFirstSnapshot.resolve(undefined)
  await firstSubmit

  flush()
  expect(requestBodies.map((body) => body.command)).toEqual([
    { arguments: "first args", name: "first" },
    { arguments: "second args", name: "second" },
    { arguments: "third args", name: "third" },
  ])
  expect(imported.client()?.getQueue()).toEqual([])

  root.dispose()
  imported.setConnectionFactory(undefined)
  flush()
})

test("removes the exact manual compaction prompt after terminal success", async () => {
  imported.setConnection(undefined)
  flush()
  imported.setConnectionFactory(undefined)
  flush()

  const snapshotEntered = deferredCreate<void>()
  const releaseSnapshot = deferredCreate<void>()
  const root = createRoot((dispose) => ({
    dispose,
    state: imported.chatComposerStateCreate({
      fetcher: async (_input, init) => {
        if (init?.method === "POST") return jsonResponse({ runId: "run-success", sessionId: "session-1" })
        snapshotEntered.resolve(undefined)
        await releaseSnapshot.promise
        return jsonResponse({ lastSequence: 1, partialText: "", status: "succeeded" })
      },
      sessionId: "session-1",
    }),
  }))

  root.state.setDraft("  /compact \n")
  flush()
  const submitted = root.state.submit()
  await snapshotEntered.promise
  flush()
  expect(root.state.transientMessages().map((message) => message.content)).toEqual(["/compact"])

  releaseSnapshot.resolve(undefined)
  await submitted
  flush()
  expect(root.state.transientMessages()).toEqual([])
  root.dispose()
})

test("removes the exact manual compaction prompt after terminal failure", async () => {
  imported.setConnection(undefined)
  flush()
  imported.setConnectionFactory(undefined)
  flush()

  const root = createRoot((dispose) => ({
    dispose,
    state: imported.chatComposerStateCreate({
      fetcher: async (_input, init) => {
        if (init?.method === "POST") return jsonResponse({ runId: "run-failure", sessionId: "session-1" })
        return jsonResponse({
          failure: { code: "compaction_failed", message: "Compaction failed." },
          lastSequence: 1,
          partialText: "",
          status: "failed",
        })
      },
      sessionId: "session-1",
    }),
  }))

  root.state.setDraft("/compact")
  flush()
  await root.state.submit()
  flush()
  expect(root.state.transientMessages().filter((message) => message.role === "user")).toEqual([])
  root.dispose()
})

test("removes the exact manual compaction prompt when authoritative reload completes", async () => {
  imported.setConnection(undefined)
  flush()
  imported.setConnectionFactory(undefined)
  flush()

  const [reloadVersion, reloadVersionSet] = createSignal(0)
  const snapshotEntered = deferredCreate<void>()
  const releaseSnapshot = deferredCreate<void>()
  const root = createRoot((dispose) => ({
    dispose,
    state: imported.chatComposerStateCreate({
      authoritativeReloadVersion: reloadVersion,
      fetcher: async (_input, init) => {
        if (init?.method === "POST") return jsonResponse({ runId: "run-reload", sessionId: "session-1" })
        snapshotEntered.resolve(undefined)
        await releaseSnapshot.promise
        return jsonResponse({ lastSequence: 1, partialText: "", status: "succeeded" })
      },
      sessionId: "session-1",
    }),
  }))

  root.state.setDraft("/compact")
  flush()
  const submitted = root.state.submit()
  await snapshotEntered.promise
  flush()
  expect(root.state.transientMessages().map((message) => message.content)).toEqual(["/compact"])

  reloadVersionSet(1)
  flush()
  expect(root.state.transientMessages()).toEqual([])
  releaseSnapshot.resolve(undefined)
  await submitted
  root.dispose()
})

test("keeps ordinary optimistic prompts available for existing reconciliation", async () => {
  imported.setConnection(undefined)
  flush()
  imported.setConnectionFactory(undefined)
  flush()

  const snapshotEntered = deferredCreate<void>()
  const releaseSnapshot = deferredCreate<void>()
  const root = createRoot((dispose) => ({
    dispose,
    state: imported.chatComposerStateCreate({
      fetcher: async (_input, init) => {
        if (init?.method === "POST") return jsonResponse({ runId: "run-ordinary", sessionId: "session-1" })
        snapshotEntered.resolve(undefined)
        await releaseSnapshot.promise
        return jsonResponse({ lastSequence: 1, partialText: "", status: "succeeded" })
      },
      sessionId: "session-1",
    }),
  }))

  root.state.setDraft("ordinary prompt")
  flush()
  const submitted = root.state.submit()
  await snapshotEntered.promise
  flush()
  expect(root.state.transientMessages().map((message) => message.content)).toEqual(["ordinary prompt"])

  releaseSnapshot.resolve(undefined)
  await submitted
  flush()
  expect(root.state.transientMessages().map((message) => message.content)).toEqual(["ordinary prompt"])
  root.dispose()
})

test("steers a queued message to drain next without aborting the active run", async () => {
  const release = deferredCreate<void>()
  const calls: Array<{ messages: Array<UIMessage> | Array<ModelMessage>; runContext: RunAgentInputContext }> = []
  const connection: ConnectConnectionAdapter = {
    connect(messages, _data, _signal, runContext) {
      if (runContext === undefined) throw new Error("run context is required")
      calls.push({ messages, runContext })
      if (calls.length === 1) {
        return (async function* () {
          yield runStarted(runContext)
          await release.promise
          yield {
            finishReason: "stop",
            outcome: { type: "success" },
            runId: runContext.runId,
            threadId: runContext.threadId,
            timestamp: 12,
            type: EventType.RUN_FINISHED,
          } as StreamChunk
        })()
      }
      return nextRunChunks(runContext)
    },
  }
  imported.setConnection(connection)
  flush()

  const root = createRoot((dispose) => ({
    dispose,
    state: imported.chatComposerStateCreate({ fetcher: async () => new Response(), sessionId: "session-1" }),
  }))

  root.state.setDraft("start")
  flush()
  const firstSubmit = root.state.submit()
  for (let attempt = 0; attempt < 200 && !root.state.isBusy(); attempt += 1)
    await new Promise((resolve) => setTimeout(resolve, 5))
  flush()
  expect(root.state.isBusy()).toBe(true)

  root.state.setDraft("first queued")
  flush()
  await root.state.submit()
  root.state.setDraft("second queued")
  flush()
  await root.state.submit()
  flush()
  expect(root.state.queuedMessages().map((message) => message.content)).toEqual(["first queued", "second queued"])

  const second = root.state.queuedMessages()[1]
  if (second === undefined) throw new Error("second queued message is missing")
  await root.state.steerQueuedMessage(second.id)
  // Promoted to the front; the active run was never aborted.
  flush()
  expect(root.state.queuedMessages().map((message) => message.content)).toEqual(["second queued", "first queued"])
  expect(calls).toHaveLength(1)

  release.resolve(undefined)
  await firstSubmit
  for (let attempt = 0; attempt < 200 && calls.length < 3; attempt += 1)
    await new Promise((resolve) => setTimeout(resolve, 10))
  flush()
  expect(calls).toHaveLength(3)
  expect(
    calls[1]?.messages
      .filter((message) => message.role === "user")
      .map(textFromMessage)
      .at(-1),
  ).toBe("second queued")
  expect(
    calls[2]?.messages
      .filter((message) => message.role === "user")
      .map(textFromMessage)
      .at(-1),
  ).toBe("first queued")
  root.dispose()
})

test("graceful stop waits for the server to end the stream instead of aborting locally", async () => {
  const release = deferredCreate<void>()
  const cancelModes: Array<string | undefined> = []
  const connection: ConnectConnectionAdapter = {
    connect(messages, _data, _signal, runContext) {
      if (runContext === undefined) throw new Error("run context is required")
      return (async function* () {
        yield runStarted(runContext)
        await release.promise
        yield {
          finishReason: "stop",
          outcome: { type: "success" },
          runId: runContext.runId,
          threadId: runContext.threadId,
          timestamp: 12,
          type: EventType.RUN_FINISHED,
        } as StreamChunk
      })()
    },
  }
  imported.setConnection(connection)
  flush()

  const root = createRoot((dispose) => ({
    dispose,
    state: imported.chatComposerStateCreate({
      fetcher: async () => new Response(),
      runCancel: (async () => {
        cancelModes.push("graceful")
        return createResult({ cancelledRunIds: ["run-1"], deferred: true, signalledRunIds: [] })
      }) as never,
      sessionId: "session-1",
    }),
  }))

  root.state.setDraft("start")
  flush()
  const run = root.state.submit()
  for (let attempt = 0; attempt < 200 && !root.state.isBusy(); attempt += 1)
    await new Promise((resolve) => setTimeout(resolve, 5))
  flush()
  expect(root.state.isBusy()).toBe(true)

  await root.state.stop()
  flush()
  expect(cancelModes).toEqual(["graceful"])
  // Still streaming: the server finishes its tool boundary before ending the run.
  flush()
  expect(root.state.isStopping()).toBe(true)
  expect(root.state.isBusy()).toBe(true)

  release.resolve(undefined)
  await run
  for (let attempt = 0; attempt < 200 && root.state.isStopping(); attempt += 1)
    await new Promise((resolve) => setTimeout(resolve, 5))
  flush()
  expect(root.state.isStopping()).toBe(false)
  expect(root.state.isBusy()).toBe(false)
  root.dispose()
})

test("sends background continuations as normal turns and rejects empty text", async () => {
  const calls: Array<{ messages: Array<UIMessage> | Array<ModelMessage>; runContext: RunAgentInputContext }> = []
  const connection: ConnectConnectionAdapter = {
    connect(messages, _data, _signal, runContext) {
      if (runContext === undefined) throw new Error("run context is required")
      calls.push({ messages, runContext })
      return nextRunChunks(runContext)
    },
  }
  imported.setConnection(connection)
  flush()

  const root = createRoot((dispose) => ({
    dispose,
    state: imported.chatComposerStateCreate({ fetcher: async () => new Response(), sessionId: "session-1" }),
  }))

  flush()
  expect(await root.state.sendBackgroundContinuation("   ")).toBe(false)
  expect(calls).toHaveLength(0)
  expect(await root.state.sendBackgroundContinuation("Background task completed: done")).toBe(true)
  expect(calls).toHaveLength(1)
  root.dispose()
})
