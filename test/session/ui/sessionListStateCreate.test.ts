import { flush } from "solid-js"
import { afterAll, expect, mock, test } from "bun:test"
import * as solidRuntime from "solid-js"
import { createRoot, createSignal } from "solid-js"

mock.module("#ui/utils/createSignalObject.js", () => ({
  createSignalObject: <T>(value: T) => {
    const [get, set] = createSignal<T>(() => value)
    return { get, set }
  },
}))

const environment = Bun.env as Record<string, string | undefined>
const previousPageSize = environment.VITE_SESSIONS_SIDEBAR_PAGE_SIZE
environment.VITE_SESSIONS_SIDEBAR_PAGE_SIZE = "2"
const { sessionListStateCreate } = await import("../../../src/session/ui/sessionListStateCreate.js")

afterAll(() => {
  if (previousPageSize === undefined) delete environment.VITE_SESSIONS_SIDEBAR_PAGE_SIZE
  else environment.VITE_SESSIONS_SIDEBAR_PAGE_SIZE = previousPageSize
})

const navigation = {
  isNewSessionRoute: () => false,
  selectedSessionId: () => null,
  selectSession: (_sessionId: string) => {},
  clearSession: () => {},
  startNewSession: () => {},
}

const windowNavigation = {
  innerWidth: 1440,
  location: { href: "https://codeline.test/sessions" },
  history: { replaceState: () => {} },
  addEventListener: () => {},
  removeEventListener: () => {},
}
Object.defineProperty(globalThis, "window", { configurable: true, value: windowNavigation })

function session(id: string, updatedAt: string) {
  return {
    archivedAt: null,
    createdAt: updatedAt,
    id,
    metadata: {},
    parentSessionId: null,
    pinned: false,
    primaryAgentId: "agent-1",
    projectPath: "~",
    revision: 1,
    serverId: "server-1",
    title: id,
    updatedAt,
  }
}

function pageResponse(sessions: ReturnType<typeof session>[], nextCursor: string | null) {
  return Response.json({
    asOfCursor: "cursor-as-of",
    etag: '"session-list"',
    nextCursor,
    revision: 1,
    schemaVersion: "session-list.v3",
    sessions,
  })
}

async function tick() {
  for (let index = 0; index < 8; index += 1) await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
}

test("session list loads one HTTP page at a time until the cursor is exhausted", async () => {
  const requests: string[] = []
  const root = createRoot((rootDispose) => ({
    rootDispose,
    state: sessionListStateCreate(() => navigation, undefined, {
      fetcher: async (input) => {
        const url = String(input)
        requests.push(url)
        if (url.includes("cursor=page-2")) return pageResponse([session("older", "2026-08-20T00:00:00.000Z")], null)
        return pageResponse(
          [session("new", "2026-08-23T00:00:00.000Z"), session("cursor", "2026-08-22T00:00:00.000Z")],
          "page-2",
        )
      },
    }),
  }))

  flush()
  expect(root.state.isLoading()).toBe(true)
  await tick()

  flush()
  expect(requests).toEqual(["/api/sessions?includeArchived=0&limit=2"])
  expect(root.state.isLoading()).toBe(false)
  expect(root.state.sidebar.canLoadMore()).toBe(true)
  expect(root.state.sidebar.activeRows().map((row) => row.session.id)).toEqual(["new", "cursor"])

  root.state.sidebar.loadMore()
  root.state.sidebar.loadMore()
  flush()
  expect(root.state.sidebar.isLoadingMore()).toBe(true)
  await tick()

  flush()
  expect(requests.at(-1)).toBe("/api/sessions?cursor=page-2&includeArchived=0&limit=2")
  expect(requests).toHaveLength(2)
  expect(root.state.sidebar.isLoadingMore()).toBe(false)
  expect(root.state.sidebar.canLoadMore()).toBe(false)
  expect(root.state.sidebar.activeRows().map((row) => row.session.id)).toEqual(["new", "cursor", "older"])
  expect(root.state.isEmpty()).toBe(false)
  root.rootDispose()
})

test("session list revalidates the first page without clearing retained rows", async () => {
  let attempt = 0
  const root = createRoot((rootDispose) => ({
    rootDispose,
    state: sessionListStateCreate(() => navigation, undefined, {
      fetcher: async () => {
        attempt += 1
        return pageResponse([session(attempt === 1 ? "old" : "fresh", `2026-08-${attempt + 22}T00:00:00.000Z`)], null)
      },
    }),
  }))

  await tick()
  flush()
  expect(root.state.sidebar.activeRows().map((row) => row.session.id)).toEqual(["old"])

  root.state.revalidate()
  flush()
  expect(root.state.sidebar.activeRows().map((row) => row.session.id)).toEqual(["old"])
  await tick()

  flush()
  expect(attempt).toBe(2)
  expect(root.state.sidebar.activeRows().map((row) => row.session.id)).toEqual(["fresh"])
  root.rootDispose()
})

test("session list surfaces first-page failures and retries them", async () => {
  let attempt = 0
  const root = createRoot((rootDispose) => ({
    rootDispose,
    state: sessionListStateCreate(() => navigation, undefined, {
      fetcher: async () => {
        attempt += 1
        if (attempt === 1)
          return Response.json({ error: { code: "internal_server_error", message: "failed" } }, { status: 500 })
        return pageResponse([session("new", "2026-08-23T00:00:00.000Z")], null)
      },
    }),
  }))

  await tick()
  flush()
  expect(root.state.isError()).toBe(true)
  expect(root.state.isLoading()).toBe(false)

  root.state.retry()
  flush()
  await tick()

  flush()
  expect(attempt).toBe(2)
  expect(root.state.isError()).toBe(false)
  expect(root.state.sidebar.canLoadMore()).toBe(false)
  expect(root.state.sidebar.activeRows().map((row) => row.session.id)).toEqual(["new"])
  root.rootDispose()
})

test("session list renames and deletes selected sessions through conditional HTTP requests", async () => {
  const requests: Array<{ ifMatch: string | null; method: string; url: string }> = []
  const root = createRoot((rootDispose) => ({
    rootDispose,
    state: sessionListStateCreate(() => navigation, undefined, {
      fetcher: async (input, init) => {
        const url = String(input)
        const method = init?.method ?? "GET"
        const headers = new Headers(init?.headers)
        requests.push({ ifMatch: headers.get("If-Match"), method, url })

        if (url === "/api/sessions?includeArchived=0&limit=2")
          return pageResponse([session("new", "2026-08-23T00:00:00.000Z")], null)
        if (method === "GET")
          return Response.json({
            agent: { id: "agent-1" },
            etag: '"session-etag"',
            revision: 1,
            schemaVersion: "session.v1",
            server: { id: "server-1" },
            session: session("new", "2026-08-23T00:00:00.000Z"),
          })
        if (method === "DELETE") return Response.json({ deleted: true, session: { id: "new", revision: 2 } })
        return Response.json({
          agent: { id: "agent-1" },
          etag: '"session-etag-2"',
          revision: 2,
          schemaVersion: "session.v1",
          server: { id: "server-1" },
          session: { ...session("new", "2026-08-23T00:00:00.000Z"), revision: 2, title: "Renamed" },
        })
      },
    }),
  }))

  await tick()
  root.state.actions.sessionRenameOpen("new")
  flush()
  root.state.actions.draftChange("  Renamed  ")
  flush()
  await root.state.actions.sessionRenameSubmit()

  flush()
  expect(requests.at(-2)).toEqual({ ifMatch: null, method: "GET", url: "/api/sessions/new" })
  expect(requests.at(-1)).toEqual({ ifMatch: '"session-etag"', method: "PATCH", url: "/api/sessions/new" })
  expect(root.state.actions.errorMessage()).toBe(null)

  await root.state.actions.sessionDeleteImmediate("new")
  flush()
  expect(requests.at(-1)).toEqual({ ifMatch: '"session-etag"', method: "DELETE", url: "/api/sessions/new" })
  root.rootDispose()
})

test("session list rejects invalid rename titles before issuing a request", async () => {
  const requests: string[] = []
  const root = createRoot((rootDispose) => ({
    rootDispose,
    state: sessionListStateCreate(() => navigation, undefined, {
      fetcher: async (input) => {
        requests.push(String(input))
        return pageResponse([session("new", "2026-08-23T00:00:00.000Z")], null)
      },
    }),
  }))

  await tick()
  requests.length = 0
  root.state.actions.sessionRenameOpen("new")
  flush()
  root.state.actions.draftChange("   ")
  flush()
  await root.state.actions.sessionRenameSubmit()

  flush()
  expect(requests).toEqual([])
  expect(root.state.actions.errorMessage()).toBe("Enter a session title.")
  root.rootDispose()
})

test("session list projects tab merges registered projects with 0 sessions", async () => {
  const projectId = "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fab"
  const registeredProjects = [
    { available: true, faviconUrl: null, id: projectId, label: "Empty Registered Project", parentFolder: null },
  ]
  const mockRegistry = {
    availableProjects: () => registeredProjects,
    errorMessage: () => undefined,
    isEmpty: () => false,
    isError: () => false,
    isLoading: () => false,
    openCodeImport: async () => ({ success: true as const, data: { importedCount: 0 } }),
    projectFind: (id: string) => registeredProjects.find((p) => p.id === id),
    projectOpenCodeImport: async () => ({ success: true as const, data: { importedCount: 0 } }),
    projectRegister: async () => ({ success: true as const, data: { project: registeredProjects[0]! } }),
    projectRemove: async () => ({ success: true as const, data: undefined }),
    projectRename: async () => ({ success: true as const, data: { project: registeredProjects[0]! } }),
    projects: () => registeredProjects,
    refresh: () => {},
    retry: () => {},
    status: () => "ready" as const,
  }

  const root = createRoot((rootDispose) => ({
    rootDispose,
    state: sessionListStateCreate(() => navigation, undefined, {
      fetcher: async () => pageResponse([session("session-1", "2026-08-23T00:00:00.000Z")], null),
      projectRegistry: mockRegistry,
    }),
  }))

  await tick()
  root.state.sidebar.selectTab("projects")
  flush()
  expect(root.state.isEmpty()).toBe(false)
  const groups = root.state.sidebar.projectGroups()
  flush()
  expect(groups.length).toBe(2)
  expect(groups[0]?.projectLabel).toBe("Home")
  expect(groups[0]?.sessions).toHaveLength(1)
  expect(groups[1]?.projectLabel).toBe("Empty Registered Project")
  expect(groups[1]?.sessions).toHaveLength(0)
  expect(groups[1]?.projectId).toBe(projectId)
  root.rootDispose()
})

test("session list projects tab organizes folders and uncategorized projects", async () => {
  const folderId = "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fac"
  const projectId1 = "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fad"
  const projectId2 = "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fae"

  const registeredProjects = [
    {
      available: true,
      faviconUrl: null,
      folderId,
      id: projectId1,
      label: "Foldered Project",
      parentFolder: { id: folderId, label: "Work" },
    },
    {
      available: true,
      faviconUrl: null,
      folderId: null,
      id: projectId2,
      label: "Uncategorized Project",
      parentFolder: null,
    },
  ]
  const folders = [
    {
      active: true,
      id: folderId,
      label: "Work",
      unseenEnded: false,
    },
  ]

  const mockRegistry = {
    availableProjects: () => registeredProjects,
    errorMessage: () => undefined,
    folderCreate: async () => ({ success: true as const, data: { folder: folders[0]! } }),
    folderFind: (id: string) => folders.find((f) => f.id === id),
    folderRemove: async () => ({ success: true as const, data: undefined }),
    folderRename: async () => ({ success: true as const, data: { folder: folders[0]! } }),
    folders: () => folders,
    isEmpty: () => false,
    isError: () => false,
    isLoading: () => false,
    openCodeImport: async () => ({ success: true as const, data: { importedCount: 0 } }),
    projectFind: (id: string) => registeredProjects.find((p) => p.id === id),
    projectMove: async () => ({ success: true as const, data: { project: registeredProjects[0]! } }),
    projectOpenCodeImport: async () => ({ success: true as const, data: { importedCount: 0 } }),
    projectRegister: async () => ({ success: true as const, data: { project: registeredProjects[0]! } }),
    projectRemove: async () => ({ success: true as const, data: undefined }),
    projectRename: async () => ({ success: true as const, data: { project: registeredProjects[0]! } }),
    projects: () => registeredProjects,
    refresh: () => {},
    retry: () => {},
    status: () => "ready" as const,
  }

  const root = createRoot((rootDispose) => ({
    rootDispose,
    state: sessionListStateCreate(() => navigation, undefined, {
      fetcher: async () => pageResponse([], null),
      projectRegistry: mockRegistry,
    }),
  }))

  await tick()
  root.state.sidebar.selectTab("projects")
  flush()
  expect(root.state.sidebar.folders()).toHaveLength(1)
  expect(root.state.sidebar.folders()[0]?.label).toBe("Work")
  expect(root.state.sidebar.folders()[0]?.projects).toHaveLength(1)
  expect(root.state.sidebar.folders()[0]?.projects[0]?.projectId).toBe(projectId1)

  expect(root.state.sidebar.uncategorizedProjects()).toHaveLength(1)
  expect(root.state.sidebar.uncategorizedProjects()[0]?.projectId).toBe(projectId2)

  // Test disclosure
  flush()
  expect(root.state.disclosure.isFolderOpen(folderId)).toBe(true)
  root.state.disclosure.folderToggle(folderId, false)
  flush()
  expect(root.state.disclosure.isFolderOpen(folderId, false)).toBe(false)
  // Force open when descendant selected
  flush()
  expect(root.state.disclosure.isFolderOpen(folderId, true)).toBe(true)
  root.rootDispose()
})

test("session list filtered tabs expose the folder hierarchy limited to matching sessions", async () => {
  const folderId = "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fbc"
  const projectId1 = "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fbd"
  const projectId2 = "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fbe"

  const registeredProjects = [
    {
      available: true,
      faviconUrl: null,
      folderId,
      id: projectId1,
      label: "Foldered Project",
      parentFolder: { id: folderId, label: "Work" },
    },
    {
      available: true,
      faviconUrl: null,
      folderId: null,
      id: projectId2,
      label: "Uncategorized Project",
      parentFolder: null,
    },
  ]
  const folders = [{ active: false, id: folderId, label: "Work", unseenEnded: false }]
  const mockRegistry = {
    availableProjects: () => registeredProjects,
    errorMessage: () => undefined,
    folderFind: (id: string) => folders.find((folder) => folder.id === id),
    folders: () => folders,
    isEmpty: () => false,
    isError: () => false,
    isLoading: () => false,
    openCodeImport: async () => ({ success: true as const, data: { importedCount: 0 } }),
    projectFind: (id: string) => registeredProjects.find((project) => project.id === id),
    projectOpenCodeImport: async () => ({ success: true as const, data: { importedCount: 0 } }),
    projectRegister: async () => ({ success: true as const, data: { project: registeredProjects[0]! } }),
    projectRemove: async () => ({ success: true as const, data: undefined }),
    projectRename: async () => ({ success: true as const, data: { project: registeredProjects[0]! } }),
    projects: () => registeredProjects,
    refresh: () => {},
    retry: () => {},
    status: () => "ready" as const,
  }

  const root = createRoot((rootDispose) => ({
    rootDispose,
    state: sessionListStateCreate(() => navigation, undefined, {
      fetcher: async () => {
        const pinnedSession = { ...session("pinned-session", "2026-08-23T00:00:00.000Z"), pinned: true }
        const plainSession = session("plain-session", "2026-08-22T00:00:00.000Z")
        return pageResponse(
          [
            Object.assign(pinnedSession, { projectId: projectId1 }),
            Object.assign(plainSession, {
              projectId: projectId2,
            }),
          ],
          null,
        )
      },
      projectRegistry: mockRegistry,
    }),
  }))

  await tick()

  root.state.sidebar.selectTab("recent")
  flush()
  expect(root.state.sidebar.folders()).toHaveLength(1)
  expect(root.state.sidebar.folders()[0]?.projects[0]?.sessions.map((row) => row.session.id)).toEqual([
    "pinned-session",
  ])
  expect(root.state.sidebar.uncategorizedProjects().map((project) => project.projectId)).toEqual([projectId2])
  expect(root.state.sidebar.showsManagementControls()).toBe(false)

  root.state.sidebar.selectTab("pinned")
  flush()
  expect(root.state.sidebar.folders()).toHaveLength(1)
  expect(root.state.sidebar.uncategorizedProjects()).toHaveLength(0)
  expect(root.state.isEmpty()).toBe(false)

  root.state.sidebar.selectTab("projects")
  flush()
  expect(root.state.sidebar.showsManagementControls()).toBe(true)
  expect(root.state.sidebar.uncategorizedProjects().map((project) => project.projectId)).toEqual([projectId2])
  root.rootDispose()
})
