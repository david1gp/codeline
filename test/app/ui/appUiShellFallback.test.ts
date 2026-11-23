import { expect, test } from "bun:test"
import { appCreate } from "../../../src/app/appCreate.js"
import { appKnownRouteResolve } from "../../../src/app/appKnownRouteResolve.js"

const app = appCreate({ uiShellPath: "./index.html" })

test("known application, demo, and simulation paths resolve to the UI shell", async () => {
  const paths = [
    "/",
    "/explorer/",
    "/notes",
    "/notes/new/",
    "/login",
    "/notes/note-1",
    "/notes/note-1/?session=selected",
    "/sessions",
    "/sessions/recent/",
    "/sessions/pinned?session=selected",
    "/sessions/projects",
    "/sessions/search?search=term",
    "/sessions/selected?tab=pinned",
    "/sessions/new?tab=projects",
    "/settings",
    "/demo",
    "/demo/screens/conversation/",
    "/demo/screens/written-files",
    "/demo/components",
    "/demo/config",
    "/demo/buttons?buttonDialog=open",
    "/demo/chatarea",
    "/demo/screens/workspace-screen",
    "/demo/screens/session-completed",
    "/demo/screens/session-generating",
    "/demo/components/session-list/",
    "/simulate",
    "/simulate/streaming/",
    "/simulate/retry-success",
  ]

  for (const path of paths) {
    const response = await app.request(`http://codeline.test${path}`)

    expect(response.status).toBe(200)
    expect(response.headers.get("Content-Type")).toContain("text/html")
  }
})

test("known-route resolution rejects unknown paths and malformed parameter paths", () => {
  expect(appKnownRouteResolve("/unknown")).toBe(false)
  expect(appKnownRouteResolve("/demo/unknown")).toBe(false)
  expect(appKnownRouteResolve("/demo/chatarea")).toBe(true)
  expect(appKnownRouteResolve("/demo/config")).toBe(true)
  expect(appKnownRouteResolve("/demo/screens/note-workspace-screen")).toBe(true)
  expect(appKnownRouteResolve("/demo/screens/session-completed")).toBe(true)
  expect(appKnownRouteResolve("/demo/screens/session-generating")).toBe(true)
  expect(appKnownRouteResolve("/demo/components/theme-switcher")).toBe(true)
  expect(appKnownRouteResolve("/demo/screens/unknown-specimen")).toBe(false)
  expect(appKnownRouteResolve("/demo/components/session-list/extra")).toBe(false)
  expect(appKnownRouteResolve("/simulate")).toBe(true)
  expect(appKnownRouteResolve("/simulate/")).toBe(true)
  expect(appKnownRouteResolve("/simulate/retry-success/")).toBe(true)
  expect(appKnownRouteResolve("/simulate/unknown")).toBe(false)
  expect(appKnownRouteResolve("/notes/")).toBe(true)
  expect(appKnownRouteResolve("/notes/one/two")).toBe(false)
  expect(appKnownRouteResolve("/sessions")).toBe(true)
  expect(appKnownRouteResolve("/sessions-legacy")).toBe(true)
  expect(appKnownRouteResolve("/sessions-legacy/new")).toBe(true)
  expect(appKnownRouteResolve("/sessions-legacy/unknown-id")).toBe(true)
  expect(appKnownRouteResolve("/sessions/")).toBe(true)
  expect(appKnownRouteResolve("/sessions/search/")).toBe(true)
  expect(appKnownRouteResolve("/sessions/unknown-id")).toBe(true)
  expect(appKnownRouteResolve("/sessions/a/b")).toBe(false)
  expect(appKnownRouteResolve("/sessions-legacy/a/b")).toBe(false)
  expect(appKnownRouteResolve("/sessions/recent/extra")).toBe(false)
  expect(appKnownRouteResolve("/login")).toBe(true)
  expect(appKnownRouteResolve("/login/extra")).toBe(false)
  expect(appKnownRouteResolve("/api/health")).toBe(false)
})

test("unknown server paths remain JSON 404 responses", async () => {
  for (const path of ["/unknown", "/demo/unknown", "/simulate/unknown", "/api/unknown", "/assets/unknown.js"]) {
    const response = await app.request(`http://codeline.test${path}`)
    const body = await response.json()

    expect(response.status).toBe(404)
    expect(response.headers.get("Content-Type")).toContain("application/json")
    expect(body.error.code).toBe("not_found")
  }
})

test("health and readiness remain non-HTML responses", async () => {
  const healthResponse = await app.request("http://codeline.test/health")
  const readinessResponse = await app.request("http://codeline.test/ready")

  expect(healthResponse.headers.get("Content-Type")).toContain("application/json")
  expect(readinessResponse.status).toBe(503)
  expect(readinessResponse.headers.get("Content-Type")).toContain("application/json")
})
