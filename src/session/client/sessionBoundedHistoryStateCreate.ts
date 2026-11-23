import type { IDBPDatabase } from "idb"
import { createEffect, createMemo, onCleanup, untrack } from "solid-js"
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

type OlderHistoryStatus = "error" | "idle" | "loading"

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
  const cacheEntry = signalObjectCreate<
    { key: string; snapshot?: SessionBoundedSnapshot; status: "error" | "ready" } | undefined
  >(undefined)
  const currentCacheEntry = createMemo(() => {
    const entry = cacheEntry.get()
    return entry?.key === selectedSessionKey() ? entry : undefined
  })
  const cacheReadStatus = createMemo(() =>
    options.sessionId() === null || !options.userId?.() ? "ready" : (currentCacheEntry()?.status ?? "loading"),
  )
  const olderSteps = signalObjectCreate<readonly SessionHistoryStateStep[]>([])
  const nextCursor = signalObjectCreate<string | null>(null)
  const olderStatus = signalObjectCreate<OlderHistoryStatus>("idle")
  const olderErrorMessage = signalObjectCreate<string | undefined>(undefined)
  const resnapshotRequired = signalObjectCreate(false)
  const snapshotVersion = signalObjectCreate(0)
  const loadedCursors = new Set<string>()
  let installedSnapshot: SessionBoundedSnapshot | undefined
  let pageController: AbortController | undefined
  let generation = 0
  let cacheGeneration = 0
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

  const selectedSnapshot = () => {
    const snapshot = onlineSnapshot() ?? currentCacheEntry()?.snapshot
    const sessionId = options.sessionId()
    return snapshot?.session.id === sessionId ? snapshot : undefined
  }

  const pagesReset = (): void => {
    generation += 1
    pageController?.abort()
    pageController = undefined
    loadedCursors.clear()
    olderSteps.set([])
    nextCursor.set(selectedSnapshot()?.olderCursor ?? null)
  }

  createEffect(selectedSnapshot, (snapshot) => {
    if (snapshot === installedSnapshot) return
    installedSnapshot = snapshot
    untrack(pagesReset)
    olderStatus.set("idle")
    olderErrorMessage.set(undefined)
    resnapshotRequired.set(false)
    if (snapshot !== undefined) snapshotVersion.set((previous) => previous + 1)
  })

  createEffect(
    () => [options.sessionId(), options.userId?.() ?? null] as const,
    ([sessionId, userId]) => {
      const activeGeneration = ++cacheGeneration
      if (sessionId === null || userId === null) return
      const key = `${userId}\u0000${sessionId}`
      void (async () => {
        const database = await databaseResolve()
        if (activeGeneration !== cacheGeneration || database === undefined) {
          if (activeGeneration === cacheGeneration) cacheEntry.set({ key, status: "error" })
          return
        }
        const read = await sessionCacheSnapshotRead(database, { sessionId, userId })
        if (activeGeneration !== cacheGeneration) return
        cacheEntry.set(read.success ? { key, snapshot: read.data, status: "ready" } : { key, status: "error" })
      })()
    },
  )

  createEffect(
    () => [onlineSnapshot(), options.userId?.() ?? null] as const,
    ([snapshot, userId]) => {
      if (snapshot === undefined || userId === null) return
      const activeGeneration = cacheGeneration
      const sessionId = snapshot.session.id
      const persistence = (async () => {
        const database = await databaseResolve()
        if (database === undefined) return
        const replaced = await sessionCacheSnapshotReplace(database, {
          snapshot,
          storedAt: options.now?.() ?? Date.now(),
          userId,
        })
        if (
          !replaced.success ||
          activeGeneration !== cacheGeneration ||
          options.userId?.() !== userId ||
          options.sessionId() !== sessionId
        )
          return
        cacheEntry.set({ key: `${userId}\u0000${sessionId}`, snapshot, status: "ready" })
      })()
      snapshotPersistence = persistence
    },
  )

  onCleanup(() => {
    disposed = true
    cacheGeneration += 1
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
    pagesReset()
    if (message === undefined) {
      olderStatus.set("idle")
      olderErrorMessage.set(undefined)
      resnapshotRequired.set(false)
    } else {
      olderStatus.set("error")
      olderErrorMessage.set(message)
      resnapshotRequired.set(true)
    }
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
      olderSteps.get(),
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
    olderSteps.set(nextOlderSteps)
    nextCursor.set(page.nextCursor)
    return true
  }

  const loadOlder = async (): Promise<void> => {
    const snapshot = selectedSnapshot()
    const sessionId = options.sessionId()
    const cursor = nextCursor.get()
    if (snapshot === undefined || sessionId === null || cursor === null || olderStatus.get() === "loading") return
    if (loadedCursors.has(cursor)) {
      authoritativeResnapshot("The history cursor repeated. The conversation is being reloaded.")
      return
    }

    const activeGeneration = generation
    const controller = new AbortController()
    pageController?.abort()
    pageController = controller
    olderStatus.set("loading")
    olderErrorMessage.set(undefined)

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
          olderStatus.set("idle")
        }
      }
    }
    if (controller.signal.aborted || activeGeneration !== generation || selectedSnapshot() !== snapshot) return
    if (!remoteEnabled()) {
      pageController = undefined
      if (cachedPage === undefined) {
        olderStatus.set("error")
        olderErrorMessage.set("Older history is not available in the offline cache.")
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
        olderStatus.set("idle")
        return
      }
      if (result.statusCode === 400 || result.code === "invalid_response") {
        authoritativeResnapshot("Older history no longer matches this conversation. It is being reloaded.")
        return
      }
      olderStatus.set("error")
      olderErrorMessage.set(result.errorMessage)
      return
    }
    if (result.data.throughPosition !== snapshot.throughPosition) {
      authoritativeResnapshot("The conversation changed while older history was loading. It is being reloaded.")
      return
    }

    if (!olderPageApply(result.data)) return
    loadedCursors.add(cursor)
    olderStatus.set("idle")
    olderErrorMessage.set(undefined)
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
    return sessionHistoryStateStepsUnion(recent, olderSteps.get()).map((step) => step.value)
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
    hasMore: () => nextCursor.get() !== null,
    isError: query.isError,
    isLoading: query.isLoading,
    isOlderError: () => olderStatus.get() === "error",
    isOlderLoading: () => olderStatus.get() === "loading",
    isRefreshing: () => query.isLoading() && selectedSnapshot() !== undefined,
    hasCachedSnapshot: () => currentCacheEntry()?.snapshot !== undefined,
    hasOnlineSnapshot: () => onlineSnapshot() !== undefined,
    latestAnswer: () => selectedSnapshot()?.latestAnswer ?? null,
    loadOlder,
    olderErrorMessage: olderErrorMessage.get,
    refresh: () => authoritativeResnapshot(),
    retry: query.retry,
    retryOlder: () => {
      if (resnapshotRequired.get()) {
        query.retry()
        return
      }
      void loadOlder()
    },
    semanticSteps,
    snapshot: selectedSnapshot,
    snapshotVersion: snapshotVersion.get,
    state: () => selectedSnapshot()?.state,
    throughPosition: () => selectedSnapshot()?.throughPosition,
  }
}
