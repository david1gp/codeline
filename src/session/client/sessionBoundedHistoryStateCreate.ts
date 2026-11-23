import type { IDBPDatabase } from "idb"
import { createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import { httpQueryStateCreate } from "../../ui/httpQueryStateCreate.js"
import { signalObjectCreate } from "../../ui/signalObjectCreate.js"
import type { SessionBoundedHistoryPage } from "../api/sessionBoundedHistoryPageSchema.js"
import type { SessionBoundedSnapshot } from "../api/sessionBoundedSnapshotSchema.js"
import type { SessionSemanticStep } from "../api/sessionSemanticStepSchema.js"
import { sessionCacheDatabaseConfig } from "../storage/sessionCacheDatabaseConfig.js"
import { sessionCacheDatabaseOpen } from "../storage/sessionCacheDatabaseOpen.js"
import type { SessionCacheDatabaseSchema } from "../storage/sessionCacheDatabaseSchema.js"
import { sessionCacheHistoryPageRead } from "../storage/sessionCacheHistoryPageRead.js"
import { sessionCacheHistoryPageWrite } from "../storage/sessionCacheHistoryPageWrite.js"
import { sessionCacheSnapshotRead } from "../storage/sessionCacheSnapshotRead.js"
import { sessionCacheSnapshotReplace } from "../storage/sessionCacheSnapshotReplace.js"
import { sessionBoundedHistoryPageFetch } from "./sessionBoundedHistoryPageFetch.js"
import { sessionBoundedSnapshotFetch } from "./sessionBoundedSnapshotFetch.js"
import type { SessionCacheStatus } from "./sessionCacheStatus.js"

type SessionBoundedHistoryStateOptions = {
  database?: IDBPDatabase<SessionCacheDatabaseSchema>
  enabled?: () => boolean
  fetch?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  isOnline?: () => boolean
  maximumBytes?: number
  maximumEntries?: number
  now?: () => number
  sessionId: () => string | null
  userId?: () => string | null
}

type OlderHistoryState = {
  steps: readonly SessionHistoryStateStep[]
  cursor: string | null
  status: "error" | "idle" | "loading"
  errorMessage?: string
  resnapshotRequired?: boolean
}

/**
 * The public semantic-step schema still calls this field `sequence`. Within
 * bounded history state it is the immutable session-local timeline position.
 * Keeping that distinction here avoids renaming the existing wire schema.
 */
type SessionHistoryStateStep = {
  readonly id: SessionSemanticStep["id"]
  readonly position: SessionSemanticStep["sequence"]
  readonly value: SessionSemanticStep
}

const sessionBoundedHistoryDefaultMaximumEntries = sessionCacheDatabaseConfig.limits.maxHistoryEntriesPerSession
const sessionBoundedHistoryDefaultMaximumBytes =
  sessionCacheDatabaseConfig.limits.maxHistoryEntriesPerSession * sessionCacheDatabaseConfig.limits.maxHistoryEntryBytes
const sessionSemanticStepTextEncoder = new TextEncoder()

function sessionSemanticStepKey(step: SessionSemanticStep): string {
  return step.id
}

function sessionHistoryStateStepCreate(step: SessionSemanticStep, position = step.sequence): SessionHistoryStateStep {
  return {
    id: sessionSemanticStepKey(step),
    position,
    value: position === step.sequence ? step : { ...step, sequence: position },
  }
}

function sessionHistoryStateStepCompare(left: SessionHistoryStateStep, right: SessionHistoryStateStep): number {
  return left.position - right.position || left.id.localeCompare(right.id)
}

function sessionHistoryStateStepsCreate(steps: readonly SessionSemanticStep[]): readonly SessionHistoryStateStep[] {
  const byId = new Map<string, SessionHistoryStateStep>()
  for (const step of steps) {
    const id = sessionSemanticStepKey(step)
    const existing = byId.get(id)
    byId.set(id, sessionHistoryStateStepCreate(step, existing?.position ?? step.sequence))
  }
  return [...byId.values()].sort(sessionHistoryStateStepCompare)
}

function sessionHistoryStateStepsReplace(
  current: readonly SessionHistoryStateStep[],
  replacement: readonly SessionHistoryStateStep[],
): readonly SessionHistoryStateStep[] {
  const byId = new Map(current.map((step) => [step.id, step]))
  for (const step of replacement) {
    const existing = byId.get(step.id)
    byId.set(step.id, existing === undefined ? step : sessionHistoryStateStepCreate(step.value, existing.position))
  }
  return [...byId.values()].sort(sessionHistoryStateStepCompare)
}

function sessionHistoryStateStepsUnion(
  current: readonly SessionHistoryStateStep[],
  additions: readonly SessionHistoryStateStep[],
): readonly SessionHistoryStateStep[] {
  const byId = new Map(current.map((step) => [step.id, step]))
  for (const step of additions) {
    if (!byId.has(step.id)) byId.set(step.id, step)
  }
  return [...byId.values()].sort(sessionHistoryStateStepCompare)
}

function sessionHistoryStateStepsWithinBounds(
  steps: readonly SessionHistoryStateStep[],
  maximumEntries: number,
  maximumBytes: number,
): boolean {
  let serializedBytes = 0
  for (const step of steps) {
    // Match session cache accounting: serialized JSON UTF-8 bytes only.
    serializedBytes += sessionSemanticStepTextEncoder.encode(JSON.stringify(step.value)).byteLength
    if (serializedBytes > maximumBytes) return false
  }
  return steps.length <= maximumEntries
}

/**
 * Owns one bounded selected-session snapshot and pages backward at its fixed
 * watermark. A changed watermark or cursor cycle discards assembled pages and
 * falls back to a new authoritative bounded snapshot rather than mixing views.
 */
export function sessionBoundedHistoryStateCreate(options: SessionBoundedHistoryStateOptions) {
  const maximumBytesCandidate = options.maximumBytes ?? sessionBoundedHistoryDefaultMaximumBytes
  const maximumEntriesCandidate = options.maximumEntries ?? sessionBoundedHistoryDefaultMaximumEntries
  const maximumBytes =
    Number.isSafeInteger(maximumBytesCandidate) && maximumBytesCandidate > 0
      ? maximumBytesCandidate
      : sessionBoundedHistoryDefaultMaximumBytes
  const maximumEntries =
    Number.isSafeInteger(maximumEntriesCandidate) && maximumEntriesCandidate > 0
      ? maximumEntriesCandidate
      : sessionBoundedHistoryDefaultMaximumEntries
  const selectedSessionKey = () => {
    const sessionId = options.sessionId()
    if (sessionId === null) return undefined
    return `${options.userId?.() ?? ""}\u0000${sessionId}`
  }
  const sessionIdFromKey = (key: string): string => key.slice(key.indexOf("\u0000") + 1)
  const remoteEnabled = () => (options.enabled?.() ?? true) && (options.isOnline?.() ?? true)
  const query = httpQueryStateCreate({
    enabled: remoteEnabled,
    key: selectedSessionKey,
    load: (key, signal) =>
      sessionBoundedSnapshotFetch(sessionIdFromKey(key), {
        ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
        signal,
      }),
  })
  const cacheRequest = createMemo(() => {
    const sessionId = options.sessionId()
    const userId = options.userId?.()
    return sessionId === null || !userId ? undefined : { sessionId, userId }
  })
  const cacheEntry = signalObjectCreate<
    | {
        request: NonNullable<ReturnType<typeof cacheRequest>>
        snapshot?: SessionBoundedSnapshot
        status: "error" | "ready"
      }
    | undefined
  >(undefined)
  const currentCacheEntry = createMemo(() => {
    const entry = cacheEntry.get()
    return entry?.request === cacheRequest() ? entry : undefined
  })
  const cacheReadStatus = createMemo(() =>
    cacheRequest() === undefined ? "ready" : (currentCacheEntry()?.status ?? "loading"),
  )
  const loadedCursors = new Set<string>()
  let pageController: AbortController | undefined
  let generation = 0
  let databaseOpen: ReturnType<typeof sessionCacheDatabaseOpen> | undefined
  let snapshotPersistence: Promise<void> | undefined
  let authoritativeRefresh: Promise<void> | undefined
  let authoritativeRefreshTrailing: "active" | "pending" | undefined
  let disposed = false

  const databaseResolve = async (): Promise<IDBPDatabase<SessionCacheDatabaseSchema> | undefined> => {
    if (options.database !== undefined) return options.database
    databaseOpen ??= sessionCacheDatabaseOpen()
    const opened = await databaseOpen
    return opened.success ? opened.data : undefined
  }

  const onlineSnapshot = () => {
    if (!remoteEnabled()) return undefined
    const snapshot = query.data()
    const sessionId = options.sessionId()
    return snapshot?.session.id === sessionId ? snapshot : undefined
  }

  const selectedSnapshot = createMemo(() => {
    const snapshot = onlineSnapshot() ?? currentCacheEntry()?.snapshot
    const sessionId = options.sessionId()
    return snapshot?.session.id === sessionId ? snapshot : undefined
  })

  const olderHistoryInitial = (snapshot: SessionBoundedSnapshot | undefined): OlderHistoryState => ({
    steps: [],
    cursor: snapshot?.olderCursor ?? null,
    status: "idle",
  })
  // Pagination is editable only within one snapshot. A replacement resets it in the same frame.
  const [olderHistory, setOlderHistory] = createSignal(() => olderHistoryInitial(selectedSnapshot()))
  const snapshotVersion = createMemo<number>((previous) => (previous ?? 0) + (selectedSnapshot() === undefined ? 0 : 1))
  const cancelOlderRead = () => {
    generation += 1
    pageController?.abort()
    pageController = undefined
    loadedCursors.clear()
  }
  createEffect(selectedSnapshot, cancelOlderRead)

  createEffect(cacheRequest, (request) => {
    if (request === undefined) return
    let active = true
    void (async () => {
      const database = await databaseResolve()
      if (!active) return
      if (database === undefined) {
        cacheEntry.set({ request, status: "error" })
        return
      }
      const read = await sessionCacheSnapshotRead(database, request)
      if (!active) return
      cacheEntry.set(read.success ? { request, snapshot: read.data, status: "ready" } : { request, status: "error" })
    })()
    return () => {
      active = false
    }
  })

  createEffect(
    () => {
      const request = cacheRequest()
      const snapshot = onlineSnapshot()
      if (request === undefined || snapshot === undefined) return undefined
      return { request, snapshot, storedAt: options.now?.() ?? Date.now() }
    },
    (input) => {
      if (input === undefined) return
      const { request, snapshot, storedAt } = input
      let active = true
      snapshotPersistence = (async () => {
        const database = await databaseResolve()
        if (database === undefined) return
        const replaced = await sessionCacheSnapshotReplace(database, { snapshot, storedAt, userId: request.userId })
        if (active && replaced.success) cacheEntry.set({ request, snapshot, status: "ready" })
      })()
      return () => {
        active = false
      }
    },
  )

  onCleanup(() => {
    disposed = true
    authoritativeRefreshTrailing = undefined
    pageController?.abort()
    if (options.database === undefined) void databaseOpen?.then((opened) => opened.success && opened.data.close())
  })

  const authoritativeResnapshot = (message?: string): Promise<void> => {
    if (disposed) return Promise.resolve()
    if (authoritativeRefresh !== undefined) {
      if (authoritativeRefreshTrailing === undefined) authoritativeRefreshTrailing = "pending"
      return authoritativeRefresh
    }
    cancelOlderRead()
    const initial = olderHistoryInitial(selectedSnapshot())
    setOlderHistory(
      message === undefined
        ? initial
        : { ...initial, status: "error", errorMessage: message, resnapshotRequired: true },
    )
    const refresh = (async () => {
      await query.refresh()
      if (disposed) return
      if (authoritativeRefreshTrailing !== "pending") return
      authoritativeRefreshTrailing = "active"
      await query.refresh()
    })()
    authoritativeRefresh = refresh
    void refresh.then(
      () => {
        if (authoritativeRefresh !== refresh) return
        authoritativeRefresh = undefined
        authoritativeRefreshTrailing = undefined
      },
      () => {
        if (authoritativeRefresh !== refresh) return
        authoritativeRefresh = undefined
        authoritativeRefreshTrailing = undefined
      },
    )
    return refresh
  }

  const olderPageApply = (page: Pick<SessionBoundedHistoryPage, "nextCursor" | "semanticSteps">): boolean => {
    const nextOlderSteps = sessionHistoryStateStepsReplace(
      olderHistory().steps,
      sessionHistoryStateStepsCreate(page.semanticSteps),
    )
    const visibleSteps = sessionHistoryStateStepsUnion(
      sessionHistoryStateStepsCreate(selectedSnapshot()?.semanticSteps ?? []),
      nextOlderSteps,
    )
    if (!sessionHistoryStateStepsWithinBounds(visibleSteps, maximumEntries, maximumBytes)) {
      authoritativeResnapshot("The bounded history retention limit was reached. It is being reloaded.")
      return false
    }
    setOlderHistory((previous) => ({ ...previous, steps: nextOlderSteps, cursor: page.nextCursor }))
    return true
  }

  const loadOlder = async (): Promise<void> => {
    const snapshot = selectedSnapshot()
    const sessionId = options.sessionId()
    const { cursor, status } = olderHistory()
    if (snapshot === undefined || sessionId === null || cursor === null || status === "loading") return
    if (loadedCursors.has(cursor)) {
      authoritativeResnapshot("The history cursor repeated. The conversation is being reloaded.")
      return
    }

    const activeGeneration = generation
    const controller = new AbortController()
    pageController?.abort()
    pageController = controller
    setOlderHistory((previous) => ({ ...previous, status: "loading", errorMessage: undefined }))

    const userId = options.userId?.() ?? null
    let cachedPage: SessionBoundedHistoryPage | undefined
    if (userId !== null) {
      const database = await databaseResolve()
      if (database !== undefined && !controller.signal.aborted && activeGeneration === generation) {
        const read = await sessionCacheHistoryPageRead(database, { requestCursor: cursor, sessionId, userId })
        if (
          read.success &&
          read.data !== undefined &&
          read.data.throughPosition === snapshot.throughPosition &&
          selectedSnapshot() === snapshot
        ) {
          cachedPage = read.data
          if (!olderPageApply(read.data)) return
          loadedCursors.add(cursor)
          setOlderHistory((previous) => ({ ...previous, status: "idle" }))
        }
      }
    }
    if (controller.signal.aborted || activeGeneration !== generation || selectedSnapshot() !== snapshot) return
    if (!remoteEnabled()) {
      pageController = undefined
      if (cachedPage === undefined) {
        setOlderHistory((previous) => ({
          ...previous,
          status: "error",
          errorMessage: "Older history is not available in the offline cache.",
        }))
      }
      return
    }

    const result = await sessionBoundedHistoryPageFetch(sessionId, cursor, {
      ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      signal: controller.signal,
    })
    if (controller.signal.aborted || activeGeneration !== generation || selectedSnapshot() !== snapshot) return
    pageController = undefined
    if (!result.success) {
      if (cachedPage !== undefined) {
        setOlderHistory((previous) => ({ ...previous, status: "idle" }))
        return
      }
      if (result.statusCode === 400 || result.code === "invalid_response") {
        authoritativeResnapshot("Older history no longer matches this conversation. It is being reloaded.")
        return
      }
      setOlderHistory((previous) => ({ ...previous, status: "error", errorMessage: result.errorMessage }))
      return
    }
    if (result.data.throughPosition !== snapshot.throughPosition) {
      authoritativeResnapshot("The conversation changed while older history was loading. It is being reloaded.")
      return
    }

    if (!olderPageApply(result.data)) return
    loadedCursors.add(cursor)
    setOlderHistory((previous) => ({ ...previous, status: "idle", errorMessage: undefined }))
    if (userId !== null) {
      await snapshotPersistence
      const database = await databaseResolve()
      if (database !== undefined && activeGeneration === generation && selectedSnapshot() === snapshot) {
        await sessionCacheHistoryPageWrite(database, {
          page: result.data,
          requestCursor: cursor,
          sessionId,
          storedAt: options.now?.() ?? Date.now(),
          userId,
        })
      }
    }
  }

  const semanticSteps = (): readonly SessionSemanticStep[] => {
    const recent = sessionHistoryStateStepsCreate(selectedSnapshot()?.semanticSteps ?? [])
    return sessionHistoryStateStepsUnion(recent, olderHistory().steps).map((step) => step.value)
  }

  const cacheStatus = (): SessionCacheStatus => {
    if (cacheReadStatus() === "loading") return "loading"
    if (onlineSnapshot() !== undefined) return "ready"
    if (!(options.isOnline?.() ?? true)) return selectedSnapshot() === undefined ? "ready" : "offline"
    if (query.isLoading() && selectedSnapshot() !== undefined) return "revalidating"
    if (cacheReadStatus() === "error" || query.isError()) return "error"
    return "ready"
  }

  return {
    cacheStatus,
    errorMessage: query.errorMessage,
    hasMore: () => olderHistory().cursor !== null,
    isError: query.isError,
    isLoading: query.isLoading,
    isOlderError: () => olderHistory().status === "error",
    isOlderLoading: () => olderHistory().status === "loading",
    isRefreshing: () => query.isLoading() && selectedSnapshot() !== undefined,
    hasCachedSnapshot: () => currentCacheEntry()?.snapshot !== undefined,
    hasOnlineSnapshot: () => onlineSnapshot() !== undefined,
    latestAnswer: () => selectedSnapshot()?.latestAnswer ?? null,
    loadOlder,
    olderErrorMessage: () => olderHistory().errorMessage,
    refresh: () => authoritativeResnapshot(),
    retry: query.retry,
    retryOlder: () => {
      if (olderHistory().resnapshotRequired) {
        query.retry()
        return
      }
      void loadOlder()
    },
    semanticSteps,
    snapshot: selectedSnapshot,
    snapshotVersion,
    state: () => selectedSnapshot()?.state,
    throughPosition: () => selectedSnapshot()?.throughPosition,
  }
}
