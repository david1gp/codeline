import { flush, runWithOwner } from "solid-js"
import { expect, test } from "bun:test"
import { createRoot } from "solid-js"
import { sessionNavigationStateCreate } from "../../../src/session/ui/sessionNavigationStateCreate.js"
import { sessionSidebarRouteStateCreate } from "../../../src/session/ui/sessionSidebarRouteStateCreate.js"
import { signalObjectCreate } from "../../../src/ui/signalObjectCreate.js"

function navigationCreate(initialUrl: string) {
  let href = new URL(initialUrl).href
  const listeners = new Set<() => void>()
  const pushedUrls: string[] = []

  return {
    location: {
      get href() {
        return href
      },
    },
    history: {
      pushState: (_state: unknown, _title: string, url?: string | URL | null) => {
        if (url === undefined || url === null) return
        href = new URL(url, href).href
        pushedUrls.push(href)
      },
    },
    addEventListener: (_type: "popstate", listener: () => void) => void listeners.add(listener),
    removeEventListener: (_type: "popstate", listener: () => void) => void listeners.delete(listener),
    emitPopstate: () => {
      listeners.forEach((listener) => {
        listener()
      })
    },
    pushedUrls,
    get href() {
      return href
    },
    listenerCount: () => listeners.size,
  }
}

test("session navigation parses, pushes, clears, and reloads from the session URL", () => {
  const navigation = navigationCreate("https://codeline.test/sessions/first?tab=recent&mode=active#chat")
  const dispose = createRoot((rootDispose) => {
    const state = sessionNavigationStateCreate(navigation)

    runWithOwner(null, flush)
    expect(state.selectedSessionId()).toBe("first")
    runWithOwner(null, () => state.selectSession("second"))
    runWithOwner(null, flush)
    runWithOwner(null, flush)
    expect(state.selectedSessionId()).toBe("second")
    expect(navigation.href).toBe("https://codeline.test/sessions/second?tab=recent&mode=active#chat")
    expect(navigation.pushedUrls).toHaveLength(1)

    return rootDispose
  })
  flush()

  dispose()
  flush()
  expect(navigation.listenerCount()).toBe(0)

  const reloadDispose = createRoot((rootDispose) => {
    const reloaded = sessionNavigationStateCreate(navigation)
    runWithOwner(null, flush)
    expect(reloaded.selectedSessionId()).toBe("second")

    runWithOwner(null, () => reloaded.clearSession())
    runWithOwner(null, flush)
    expect(reloaded.selectedSessionId()).toBeNull()
    expect(navigation.href).toBe("https://codeline.test/sessions?tab=recent&mode=active#chat")

    return rootDispose
  })
  flush()
  reloadDispose()
  flush()
  expect(navigation.listenerCount()).toBe(0)
})

test("session navigation follows browser back and forward popstate changes", () => {
  const navigation = navigationCreate("https://codeline.test/sessions/first?tab=pinned")
  const dispose = createRoot((rootDispose) => {
    const state = sessionNavigationStateCreate(navigation)
    runWithOwner(null, flush)
    expect(navigation.listenerCount()).toBe(1)

    runWithOwner(null, () =>
      navigation.history.pushState(null, "", "https://codeline.test/sessions/second?tab=projects"),
    )
    runWithOwner(null, flush)
    runWithOwner(null, () => navigation.emitPopstate())
    runWithOwner(null, flush)
    expect(state.selectedSessionId()).toBe("second")

    runWithOwner(null, () => navigation.history.pushState(null, "", "https://codeline.test/sessions?tab=search"))
    runWithOwner(null, flush)
    runWithOwner(null, () => navigation.emitPopstate())
    runWithOwner(null, flush)
    expect(state.selectedSessionId()).toBeNull()

    return rootDispose
  })
  flush()

  dispose()
  flush()
  expect(navigation.listenerCount()).toBe(0)
})

test("session navigation parses canonical selected and reserved new routes", () => {
  const navigation = navigationCreate("https://codeline.test/sessions/selected?tab=pinned")
  const dispose = createRoot((rootDispose) => {
    const state = sessionNavigationStateCreate(navigation)
    runWithOwner(null, flush)
    expect(state.selectedSessionId()).toBe("selected")

    runWithOwner(null, () => navigation.history.pushState(null, "", "https://codeline.test/sessions/new?tab=pinned"))
    runWithOwner(null, flush)
    runWithOwner(null, () => navigation.emitPopstate())
    runWithOwner(null, flush)
    expect(state.selectedSessionId()).toBeNull()

    return rootDispose
  })
  flush()

  dispose()
})

test("session navigation enters the canonical new route before selecting the created session", () => {
  const navigation = navigationCreate("https://codeline.test/sessions/selected?tab=pinned#chat")
  const dispose = createRoot((rootDispose) => {
    const state = sessionNavigationStateCreate(navigation)

    runWithOwner(null, () => state.startNewSession())
    runWithOwner(null, flush)
    runWithOwner(null, flush)
    expect(state.selectedSessionId()).toBeNull()
    expect(state.isNewSessionRoute()).toBe(true)
    expect(navigation.href).toBe("https://codeline.test/sessions/new?tab=pinned#chat")

    runWithOwner(null, () => state.selectSession("created"))
    runWithOwner(null, flush)
    expect(state.selectedSessionId()).toBe("created")
    expect(state.isNewSessionRoute()).toBe(false)
    expect(navigation.href).toBe("https://codeline.test/sessions/created?tab=pinned#chat")

    return rootDispose
  })
  flush()

  dispose()
})

test("legacy session selection and new-session navigation stay in the legacy route family", () => {
  const navigation = navigationCreate("https://codeline.test/sessions-legacy?tab=projects#chat")
  const dispose = createRoot((rootDispose) => {
    const state = sessionNavigationStateCreate(navigation)

    runWithOwner(null, () => state.selectSession("legacy-selected"))
    runWithOwner(null, flush)
    runWithOwner(null, flush)
    expect(navigation.href).toBe("https://codeline.test/sessions-legacy/legacy-selected?tab=projects#chat")
    runWithOwner(null, () => state.startNewSession())
    runWithOwner(null, flush)
    expect(navigation.href).toBe("https://codeline.test/sessions-legacy/new?tab=projects#chat")
    expect(state.isNewSessionRoute()).toBe(true)

    return rootDispose
  })
  flush()
  dispose()
})

test("session sidebar reads the router URL after session selection navigation", async () => {
  const href = signalObjectCreate("https://codeline.test/sessions?tab=recent")
  const root = createRoot((dispose) => {
    const navigation = sessionNavigationStateCreate({
      location: {
        get href() {
          return href.get()
        },
      },
      history: { pushState: () => undefined },
      navigate: (nextHref) => href.set(new URL(nextHref, href.get()).href),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })
    const sidebar = sessionSidebarRouteStateCreate({
      href: href.get,
      navigate: (nextHref) => href.set(new URL(nextHref, href.get()).href),
      storage: null,
    })

    return { dispose, navigation, sidebar }
  })
  flush()

  root.navigation.selectSession("selected")
  flush()
  await new Promise((resolve) => setTimeout(resolve, 0))
  root.sidebar.selectTab("pinned")

  flush()
  expect(href.get()).toBe("https://codeline.test/sessions/selected?tab=pinned")
  root.dispose()
  flush()
})

test("session navigation reserves a new session while preserving the active tab", () => {
  const navigation = navigationCreate("https://codeline.test/sessions?tab=projects")
  const dispose = createRoot((rootDispose) => {
    const state = sessionNavigationStateCreate(navigation)

    runWithOwner(null, () => state.startNewSession())
    runWithOwner(null, flush)
    runWithOwner(null, () => state.startNewSession())

    runWithOwner(null, flush)
    expect(navigation.href).toBe("https://codeline.test/sessions/new?tab=projects")
    expect(navigation.pushedUrls).toEqual(["https://codeline.test/sessions/new?tab=projects"])

    return rootDispose
  })
  flush()

  dispose()
})
