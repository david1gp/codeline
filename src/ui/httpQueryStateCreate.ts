import type { Result } from "@adaptive-ds/result"
import { createEffect, createMemo, onCleanup, untrack } from "solid-js"
import type { ApiEtag } from "../api/schema/apiEtagSchema.js"
import type { ApiRevision } from "../api/schema/apiRevisionSchema.js"
import type { httpQueryCacheCreate } from "./httpQueryCacheCreate.js"
import { signalObjectCreate } from "./signalObjectCreate.js"

type HttpQueryLoadResponse<T> = { data: T; etag: ApiEtag; revision: ApiRevision; status: 200 } | { status: 304 }
type HttpQueryCache = ReturnType<typeof httpQueryCacheCreate>
type HttpQueryRequest = { key: string | undefined; version: number }
type HttpQueryOutcome<T> = {
  request: HttpQueryRequest
  data: T | undefined
  error?: string
}

type HttpQueryStateOptions<T> = {
  cache?: HttpQueryCache
  enabled?: () => boolean
  /** Re-runs whenever the returned key changes. Return undefined to stay idle. */
  key: () => string | undefined
  load: (
    key: string,
    signal: AbortSignal,
    cached: ReturnType<HttpQueryCache["get"]> | undefined,
  ) => Promise<Result<T | HttpQueryLoadResponse<T>>>
}

function httpQueryLoadResponseResolve<T>(value: T | HttpQueryLoadResponse<T>): HttpQueryLoadResponse<T> | undefined {
  if (typeof value !== "object" || value === null || !("status" in value)) return undefined
  if (value.status === 304) return { status: 304 }
  if (value.status !== 200 || !("data" in value) || !("etag" in value) || !("revision" in value)) return undefined
  return value as HttpQueryLoadResponse<T>
}

/** Retains data across revalidation, but never presents one key's result or status under another key. */
export function httpQueryStateCreate<T>(options: HttpQueryStateOptions<T>) {
  const version = signalObjectCreate(0)
  const activeKey = createMemo(() => ((options.enabled?.() ?? true) ? options.key() : undefined))
  const activeRequest = createMemo<HttpQueryRequest>(() => ({
    key: activeKey(),
    version: version.get(),
  }))
  const outcome = signalObjectCreate<HttpQueryOutcome<T> | undefined>(undefined)
  const currentStatus = createMemo(() => {
    const request = activeRequest()
    if (request.key === undefined) return "idle"
    const value = outcome.get()
    if (value?.request !== request) return "unknown"
    return value.error === undefined ? "complete" : "error"
  })
  const currentData = createMemo(() => {
    const { key } = activeRequest()
    if (key === undefined) return undefined
    const value = outcome.get()
    return value?.request.key === key ? value.data : options.cache?.get<T>(key)?.data
  })

  let disposed = false
  let pendingRefresh: { promise: Promise<void>; resolve: () => void } | undefined
  createEffect(activeRequest, (request) => {
    const requested = pendingRefresh
    pendingRefresh = undefined
    const { key } = request
    if (key === undefined) {
      requested?.resolve()
      return
    }
    const controller = new AbortController()
    const cached = options.cache?.get<T>(key)
    const previous = untrack(currentData)
    const finish = () => requested?.resolve()
    const publish = (data: T | undefined, error?: string) => {
      if (!controller.signal.aborted) outcome.set({ request, data, error })
    }
    const load = async () => {
      try {
        const result = await options.load(key, controller.signal, cached)
        if (controller.signal.aborted) return
        if (!result.success) {
          publish(previous, result.errorMessage)
          return
        }
        const response = httpQueryLoadResponseResolve(result.data)
        if (response?.status === 304) {
          if (cached === undefined) publish(previous, "The conditional response has no cached representation.")
          else publish(cached.data)
          return
        }
        if (response?.status === 200) {
          const replaced = options.cache?.replace(key, response)
          publish(replaced === false ? (options.cache?.get<T>(key)?.data ?? previous) : response.data)
          return
        }
        publish(result.data as T)
      } catch {
        publish(previous, "The request failed.")
      } finally {
        finish()
      }
    }
    void untrack(load)
    return () => {
      controller.abort()
      finish()
    }
  })

  onCleanup(() => {
    disposed = true
    pendingRefresh?.resolve()
    pendingRefresh = undefined
  })
  const reload = (): Promise<void> => {
    if (disposed) return Promise.resolve()
    if (pendingRefresh !== undefined) return pendingRefresh.promise
    let resolve!: () => void
    const promise = new Promise<void>((completionResolve) => {
      resolve = completionResolve
    })
    pendingRefresh = { promise, resolve }
    version.set((previous) => previous + 1)
    return promise
  }
  const invalidate = (revision: ApiRevision) => {
    const key = options.key()
    if (key === undefined) return false
    const changed = options.cache?.invalidate(key, revision) ?? true
    if (changed) void reload()
    return changed
  }

  return {
    data: currentData,
    errorMessage: () => (currentStatus() === "error" ? outcome.get()?.error : undefined),
    invalidate,
    isComplete: () => currentStatus() === "complete",
    isError: () => currentStatus() === "error",
    isIdle: () => currentStatus() === "idle",
    isLoading: () => currentStatus() === "unknown",
    refresh: reload,
    retry: reload,
    status: currentStatus,
  }
}
