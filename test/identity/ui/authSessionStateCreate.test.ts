import { flush } from "solid-js"
import { expect, test } from "bun:test"
import { createRoot } from "solid-js"
import { authLogoutStateCreate } from "../../../src/identity/ui/authLogoutStateCreate.js"
import { authReturnPathResolve } from "../../../src/identity/ui/authReturnPathResolve.js"
import { authSessionStateCreate } from "../../../src/identity/ui/authSessionStateCreate.js"

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test("the protected bootstrap requests a no-store same-origin session before exposing a user ID", async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = []
  const root = createRoot((dispose) => ({
    dispose,
    state: authSessionStateCreate({
      fetcher: async (input, init) => {
        requests.push({ url: String(input), init })
        return Response.json({ authenticated: true, displayName: "User One", userId: "oidc:user-1" })
      },
    }),
  }))

  flush()
  expect(root.state.status()).toBe("loading")
  expect(root.state.userId()).toBeUndefined()

  await tick()
  flush()
  expect(requests[0]?.url).toBe("/api/auth/session")
  expect(requests[0]?.init?.cache).toBe("no-store")
  expect(requests[0]?.init?.credentials).toBe("same-origin")
  expect(root.state.status()).toBe("signed-in")
  expect(root.state.displayName()).toBe("User One")
  expect(root.state.userId()).toBe("oidc:user-1")
  root.dispose()
})

test("a 401 bootstrap yields the signed-out state with no user ID", async () => {
  const root = createRoot((dispose) => ({
    dispose,
    state: authSessionStateCreate({
      fetcher: async () => Response.json({ error: { code: "unauthorized", message: "no" } }, { status: 401 }),
    }),
  }))

  await tick()
  flush()
  expect(root.state.status()).toBe("signed-out")
  expect(root.state.userId()).toBeUndefined()
  root.dispose()
})

test("a browser-offline session fetch rejection uses the offline state without an identity", async () => {
  const root = createRoot((dispose) => ({
    dispose,
    state: authSessionStateCreate({
      fetcher: async () => {
        throw new TypeError("Failed to fetch")
      },
      isOnline: () => false,
    }),
  }))

  await tick()
  flush()
  expect(root.state.status()).toBe("offline")
  expect(root.state.displayName()).toBeUndefined()
  expect(root.state.userId()).toBeUndefined()
  root.dispose()
})

test("an offline 503 session response uses the offline state", async () => {
  const root = createRoot((dispose) => ({
    dispose,
    state: authSessionStateCreate({
      fetcher: async () => new Response(null, { status: 503 }),
      isOnline: () => false,
    }),
  }))

  await tick()
  flush()
  expect(root.state.status()).toBe("offline")
  root.dispose()
})

test("an online 503 session response stays an error", async () => {
  const root = createRoot((dispose) => ({
    dispose,
    state: authSessionStateCreate({
      fetcher: async () => new Response(null, { status: 503 }),
      isOnline: () => true,
    }),
  }))

  await tick()
  flush()
  expect(root.state.status()).toBe("error")
  root.dispose()
})

test("a non-network session failure stays an error even when the browser is offline", async () => {
  const root = createRoot((dispose) => ({
    dispose,
    state: authSessionStateCreate({
      fetcher: async () => new Response(null, { status: 500 }),
      isOnline: () => false,
    }),
  }))

  await tick()
  flush()
  expect(root.state.status()).toBe("error")
  expect(root.state.userId()).toBeUndefined()
  root.dispose()
})

test("an online session fetch rejection stays an error", async () => {
  const root = createRoot((dispose) => ({
    dispose,
    state: authSessionStateCreate({
      fetcher: async () => {
        throw new TypeError("Failed to fetch")
      },
      isOnline: () => true,
    }),
  }))

  await tick()
  flush()
  expect(root.state.status()).toBe("error")
  root.dispose()
})

test("an expired session retry clears every authenticated field", async () => {
  let now = new Date("2026-08-23T00:00:00.000Z")
  const expiresAt = new Date(now.getTime() + 1_000)
  const root = createRoot((dispose) => ({
    dispose,
    state: authSessionStateCreate({
      fetcher: async () =>
        now < expiresAt
          ? Response.json({
              authenticated: true,
              displayName: "Expiring User",
              organizationId: "organization-1",
              token: "session-token",
              userId: "oidc:user-expiring",
            })
          : Response.json({ error: { code: "unauthorized", message: "Authentication is required." } }, { status: 401 }),
    }),
  }))

  await tick()
  flush()
  expect(root.state.status()).toBe("signed-in")
  now = expiresAt
  root.state.retry()
  flush()
  await tick()

  flush()
  expect(root.state.status()).toBe("signed-out")
  expect(root.state.displayName()).toBeUndefined()
  expect(root.state.organizationId()).toBeUndefined()
  expect(root.state.token()).toBeUndefined()
  expect(root.state.userId()).toBeUndefined()
  root.dispose()
})

test("a failed or invalid session response renders the error state and retries", async () => {
  let attempts = 0
  const root = createRoot((dispose) => ({
    dispose,
    state: authSessionStateCreate({
      fetcher: async () => {
        attempts += 1
        if (attempts === 1) return new Response(null, { status: 500 })
        if (attempts === 2) return Response.json({ authenticated: true })
        return Response.json({ authenticated: true, displayName: "User Two", userId: "oidc:user-2" })
      },
    }),
  }))

  await tick()
  flush()
  expect(root.state.status()).toBe("error")
  root.state.retry()
  flush()
  await tick()
  flush()
  expect(root.state.status()).toBe("error")
  expect(root.state.userId()).toBeUndefined()
  root.state.retry()
  flush()
  await tick()
  flush()
  expect(root.state.status()).toBe("signed-in")
  expect(root.state.userId()).toBe("oidc:user-2")
  root.dispose()
})

test("logout revokes the server session, clears state, and replaces navigation", async () => {
  const order: string[] = []
  const root = createRoot((dispose) => ({
    dispose,
    state: authLogoutStateCreate({
      fetcher: async (input, init) => {
        order.push(`fetch:${String(input)}:${init?.method}:${init?.credentials}:${init?.cache}`)
        return Response.json({ loggedOut: true })
      },
      navigateToLogin: () => order.push("navigate"),
      sessionClear: () => order.push("clear"),
    }),
  }))

  root.state.logout()
  await tick()
  flush()
  expect(order).toEqual(["fetch:/api/auth/logout:POST:same-origin:no-store", "clear", "navigate"])
  expect(root.state.busy()).toBe(false)
  root.dispose()
})

test("logout still clears protected state and navigates when the server request fails", async () => {
  const order: string[] = []
  const root = createRoot((dispose) => ({
    dispose,
    state: authLogoutStateCreate({
      fetcher: async () => {
        throw new Error("offline")
      },
      navigateToLogin: () => order.push("navigate"),
      sessionClear: () => order.push("clear"),
    }),
  }))

  root.state.logout()
  await tick()
  flush()
  expect(order).toEqual(["clear", "navigate"])
  root.dispose()
})

test("login return paths keep only known same-origin application routes", () => {
  flush()
  expect(authReturnPathResolve("/notes")).toBe("/notes")
  expect(authReturnPathResolve("/notes/note-1")).toBe("/notes/note-1")
  expect(authReturnPathResolve("/sessions/projects")).toBe("/sessions/projects")
  expect(authReturnPathResolve("/sessions/search?search=term#chat")).toBe("/sessions/search?search=term#chat")
  expect(authReturnPathResolve("/sessions/unknown")).toBe("/sessions/unknown")
  expect(authReturnPathResolve("/sessions/unknown?search=term")).toBe("/sessions/unknown?search=term")
  expect(authReturnPathResolve(undefined)).toBe("/")
  expect(authReturnPathResolve("")).toBe("/")
  expect(authReturnPathResolve("//evil.test/notes")).toBe("/")
  expect(authReturnPathResolve("https://evil.test/notes")).toBe("/")
  expect(authReturnPathResolve("/notes?session=1")).toBe("/notes?session=1")
  expect(authReturnPathResolve("/%2e%2e/notes")).toBe("/")
  expect(authReturnPathResolve("/unknown")).toBe("/")
  expect(authReturnPathResolve("/login")).toBe("/")
  expect(authReturnPathResolve("/login?returnTo=/sessions/search")).toBe("/")
})
