import { flush, runWithOwner } from "solid-js"
import { expect, mock, test } from "bun:test"
import * as solidRuntime from "solid-js"
import { createRoot } from "solid-js"

const { providerModelSelectorStateCreate } = await import(
  "../../../src/providers/ui/providerModelSelectorStateCreate.js"
)
const { httpQueryCacheCreate } = await import("../../../src/ui/httpQueryCacheCreate.js")

const catalogRevision = 1
const etag = (value: string) => `"${value}"`
const response = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json", ETag: etag("catalog-1"), ...headers },
    status,
  })
const catalogModel = (
  providerId: string,
  id: string,
  options: { enabled?: boolean; efforts?: string[]; selectable?: boolean } = {},
) => ({
  capabilities: { input: ["text"], output: ["text"], tools: true },
  cost: [],
  enabled: options.enabled ?? true,
  id,
  limit: { context: 1000, output: 100 },
  name: `${providerId} ${id}`,
  providerId,
  reasoning: true,
  selectable: options.selectable ?? true,
  status: "active",
  variants: (options.efforts ?? ["medium"]).map((effort) => ({ effort, id: effort })),
})
const catalogProvider = (id: string, models: unknown[], enabled = true) => ({
  enabled,
  id,
  models,
  name: `Provider ${id}`,
})
const sessionDetail = (sessionId: string) => ({
  agent: { id: "agent-1" },
  etag: etag("session-1"),
  revision: 3,
  schemaVersion: "session-v1",
  server: { id: "server-1" },
  session: {
    archivedAt: null,
    createdAt: "2026-08-22T00:00:00.000Z",
    id: sessionId,
    metadata: {},
    parentSessionId: null,
    pinned: false,
    primaryAgentId: "agent-1",
    projectPath: "~",
    revision: 3,
    serverId: "server-1",
    title: "Session",
    updatedAt: "2026-08-22T00:00:00.000Z",
  },
})
const agentDetail = (provider: "cliproxyapi" | "multisub" | "deterministic", model: string, revision = 2) => ({
  agent: {
    configuration:
      provider === "deterministic"
        ? { model, provider }
        : {
            apiKey: provider === "multisub" ? "$MULTISUB_API_KEY" : "$CLIPROXYAPI_API_KEY",
            baseUrl: "https://provider.test/v1",
            model,
            provider,
          },
    id: "agent-1",
    name: "Agent",
    role: "primary",
    serverId: "server-1",
  },
  etag: etag(`agent-${revision}`),
  revision,
  schemaVersion: "agent-v2",
})

let accountSequence = 0
const accountIdCreate = () => {
  accountSequence += 1
  const id = `account-${accountSequence}`
  httpQueryCacheCreate(id).clear()
  return () => id
}

async function effectsSettle() {
  for (let index = 0; index < 20; index += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

const routedFetch =
  (handlers: { agent?: () => Response; catalog: () => Response; session?: () => Response }) =>
  async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input)
    if (url.includes("/api/providers/catalog")) return handlers.catalog()
    if (url.includes("/agents/")) return handlers.agent?.() ?? response({ error: "unavailable" }, 500)
    if (url.includes("/api/sessions/")) return handlers.session?.() ?? response(sessionDetail("session-1"))
    return response({ error: "x" }, 500)
  }

test("catalog selection groups and sorts providers and models while excluding unsupported choices", async () => {
  const requests: string[] = []
  const dispose = createRoot((rootDispose) => {
    const state = providerModelSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        requests.push(String(input))
        return routedFetch({
          agent: () => response(agentDetail("multisub", "shared")),
          catalog: () =>
            response({
              providers: [
                catalogProvider("multisub", [
                  catalogModel("multisub", "zeta"),
                  catalogModel("multisub", "shared", { efforts: ["high", "medium"] }),
                  catalogModel("multisub", "disabled", { enabled: false, selectable: false }),
                ]),
                catalogProvider("unsupported", [catalogModel("unsupported", "hidden")]),
                catalogProvider("cliproxyapi", [catalogModel("cliproxyapi", "shared")]),
              ],
              revision: catalogRevision,
            }),
        })(input, init)
      },
      isOnline: () => true,
      sessionId: () => "session/one",
    })
    void effectsSettle().then(() => {
      runWithOwner(null, flush)
      expect(state.status()).toBe("ready")
      expect(state.dataStatus()).toBe("ready")
      expect(state.groups().map((group) => group.id)).toEqual(["cliproxyapi", "multisub"])
      expect(state.groups()[1]?.models.map((model) => model.id)).toEqual(["shared", "zeta"])
      expect(state.models().filter((model) => model.id === "shared")).toHaveLength(2)
      expect(state.selectedProvider()).toBe("multisub")
      expect(state.selectedModel()).toBe("shared")
      expect(state.effortOptions()).toEqual(["high", "medium"])
      expect(state.codelineExecution()).toBeNull()
      runWithOwner(null, () => state.modelSelect("cliproxyapi", "shared"))
      runWithOwner(null, flush)
      runWithOwner(null, flush)
      expect(state.selectedProvider()).toBe("cliproxyapi")
      expect(state.codelineExecution()).toBeNull()
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  flush()
  expect(requests.some((url) => url.includes("/api/providers/catalog"))).toBe(true)
  expect(requests.some((url) => url.includes("/api/sessions/session%2Fone"))).toBe(true)
  expect(requests.some((url) => url.includes("/api/servers/server-1/agents/agent-1"))).toBe(true)
  dispose()
})

test("a conditional catalog revalidation retains the cached representation on 304", async () => {
  const accountId = accountIdCreate()
  let conditionalHeader: string | null = null
  let catalogRequests = 0
  const catalogBody = {
    providers: [catalogProvider("multisub", [catalogModel("multisub", "shared")])],
    revision: catalogRevision,
  }
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes("/api/providers/catalog")) {
      catalogRequests += 1
      const ifNoneMatch = new Headers(init?.headers).get("If-None-Match")
      if (catalogRequests > 1) {
        conditionalHeader = ifNoneMatch
        return new Response(null, { headers: { ETag: etag("catalog-1") }, status: 304 })
      }
      return response(catalogBody, 200, { ETag: etag("catalog-1") })
    }
    if (url.includes("/agents/")) return response(agentDetail("multisub", "shared"))
    return response(sessionDetail("session-1"))
  }

  const dispose = createRoot((rootDispose) => {
    const state = providerModelSelectorStateCreate({
      accountId,
      fetch: fetcher,
      isOnline: () => true,
      sessionId: () => "session-1",
    })
    void effectsSettle().then(async () => {
      runWithOwner(null, flush)
      expect(state.status()).toBe("ready")
      runWithOwner(null, () => state.refresh())
      runWithOwner(null, flush)
      await effectsSettle()
      runWithOwner(null, flush)
      expect(conditionalHeader).toBe(etag("catalog-1"))
      expect(state.status()).toBe("ready")
      expect(state.models().map((model) => model.id)).toEqual(["shared"])
      expect(state.dataStatus()).toBe("ready")
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  await effectsSettle()
  dispose()
})

test("a failed revalidation keeps retained models and reports the stale data status", async () => {
  const accountId = accountIdCreate()
  let catalogRequests = 0
  const dispose = createRoot((rootDispose) => {
    const state = providerModelSelectorStateCreate({
      accountId,
      fetch: async (input) => {
        const url = String(input)
        if (url.includes("/api/providers/catalog")) {
          catalogRequests += 1
          if (catalogRequests > 1) return response({ error: "unavailable" }, 500)
          return response(
            {
              providers: [catalogProvider("multisub", [catalogModel("multisub", "shared")])],
              revision: catalogRevision,
            },
            200,
            { ETag: etag("catalog-1") },
          )
        }
        if (url.includes("/agents/")) return response(agentDetail("multisub", "shared"))
        return response(sessionDetail("session-1"))
      },
      isOnline: () => true,
      sessionId: () => "session-1",
    })
    void effectsSettle().then(async () => {
      runWithOwner(null, flush)
      expect(state.status()).toBe("ready")
      runWithOwner(null, () => state.refresh())
      runWithOwner(null, flush)
      await effectsSettle()
      runWithOwner(null, flush)
      expect(state.models().map((model) => model.id)).toEqual(["shared"])
      expect(state.dataStatus()).toBe("stale")
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  await effectsSettle()
  dispose()
})

test("offline reporting wins over an in-flight revalidation", async () => {
  const dispose = createRoot((rootDispose) => {
    const state = providerModelSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: routedFetch({
        agent: () => response(agentDetail("multisub", "shared")),
        catalog: () =>
          response({
            providers: [catalogProvider("multisub", [catalogModel("multisub", "shared")])],
            revision: catalogRevision,
          }),
      }),
      isOnline: () => false,
      sessionId: () => "session-1",
    })
    void effectsSettle().then(() => expect(state.dataStatus()).toBe("offline"))
    return rootDispose
  })
  flush()
  await effectsSettle()
  dispose()
})

test("model changes preserve valid effort and choose a deterministic declared fallback", async () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
  const dispose = createRoot((rootDispose) => {
    const state = providerModelSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: routedFetch({
        agent: () => response(agentDetail("multisub", "alpha")),
        catalog: () =>
          response({
            providers: [
              catalogProvider("multisub", [
                catalogModel("multisub", "alpha", { efforts: ["medium", "high"] }),
                catalogModel("multisub", "beta", { efforts: ["low", "high"] }),
                catalogModel("multisub", "gamma", { efforts: ["low"] }),
              ]),
            ],
            revision: catalogRevision,
          }),
      }),
      isOnline: () => true,
      sessionId: () => "session-1",
      storage,
    })
    void effectsSettle().then(() => {
      runWithOwner(null, () => state.reasoningEffortSelect("high"))
      runWithOwner(null, flush)
      runWithOwner(null, () => state.modelSelect("multisub", "beta"))
      runWithOwner(null, flush)
      runWithOwner(null, flush)
      expect(state.selectedReasoningEffort()).toBe("high")
      runWithOwner(null, () => state.modelSelect("multisub", "gamma"))
      runWithOwner(null, flush)
      runWithOwner(null, flush)
      expect(state.selectedReasoningEffort()).toBe("low")
      runWithOwner(null, () => state.reasoningEffortSelect("xhigh"))
      runWithOwner(null, flush)
      runWithOwner(null, flush)
      expect(state.selectedReasoningEffort()).toBe("low")
      expect(JSON.parse(values.get("codeline.provider-model-selection") ?? "null")).toEqual({
        selectedProvider: "multisub",
        selections: [{ model: "gamma", provider: "multisub", reasoningEffort: "low" }],
      })
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  dispose()
})

test("legacy provider persistence migrates without losing exact provider and model identity", async () => {
  const values = new Map<string, string>([
    [
      "codeline.provider-model-selection",
      JSON.stringify({ selections: [{ model: "shared", provider: "multisub", reasoningEffort: "high" }] }),
    ],
  ])
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
  const dispose = createRoot((rootDispose) => {
    const state = providerModelSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: routedFetch({
        agent: () => response(agentDetail("multisub", "configured")),
        catalog: () =>
          response({
            providers: [
              catalogProvider("cliproxyapi", [catalogModel("cliproxyapi", "shared", { efforts: ["high"] })]),
              catalogProvider("multisub", [catalogModel("multisub", "shared", { efforts: ["high"] })]),
            ],
            revision: catalogRevision,
          }),
      }),
      isOnline: () => true,
      sessionId: () => "session-1",
      storage,
    })
    void effectsSettle().then(() => {
      runWithOwner(null, flush)
      expect(state.selectedProvider()).toBe("multisub")
      expect(state.selectedModel()).toBe("shared")
      expect(state.codelineExecution()).toEqual({
        agentId: "agent-1",
        model: "shared",
        provider: "multisub",
        reasoningEffort: "high",
      })
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  dispose()
})

test("catalog fallback chooses the first sorted selectable model when configuration is unavailable", async () => {
  const dispose = createRoot((rootDispose) => {
    const state = providerModelSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: routedFetch({
        agent: () => response(agentDetail("multisub", "missing")),
        catalog: () =>
          response({
            providers: [
              catalogProvider("multisub", [catalogModel("multisub", "zeta")]),
              catalogProvider("cliproxyapi", [catalogModel("cliproxyapi", "alpha")]),
            ],
            revision: catalogRevision,
          }),
      }),
      isOnline: () => true,
      sessionId: () => "session-1",
    })
    void effectsSettle().then(() => {
      runWithOwner(null, flush)
      expect(state.selectedProvider()).toBe("cliproxyapi")
      expect(state.selectedModel()).toBe("alpha")
      expect(state.codelineExecution()).toBeNull()
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  dispose()
})

test("selector reports an error when the catalog is unavailable", async () => {
  const dispose = createRoot((rootDispose) => {
    const state = providerModelSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: routedFetch({
        agent: () => response(agentDetail("deterministic", "configured")),
        catalog: () => response({ error: "unavailable" }, 500),
      }),
      isOnline: () => true,
      sessionId: () => "session-1",
    })
    void effectsSettle().then(() => expect(state.status()).toBe("error"))
    return rootDispose
  })
  flush()
  await effectsSettle()
  dispose()
})

test("a cloned deterministic session never receives a persisted multisub override while details are pending or resolved", async () => {
  let resolveSession!: (value: Response) => void
  let resolveAgent!: (value: Response) => void
  const session = new Promise<Response>((resolve) => {
    resolveSession = resolve
  })
  const agent = new Promise<Response>((resolve) => {
    resolveAgent = resolve
  })
  const { dispose, state } = createRoot((rootDispose) => ({
    dispose: rootDispose,
    state: providerModelSelectorStateCreate({
      accountId: accountIdCreate(),
      agentId: () => "sidebar-agent",
      fetch: async (input) => {
        const url = String(input)
        if (url.includes("/api/providers/catalog"))
          return response({
            providers: [
              catalogProvider("multisub", [catalogModel("multisub", "persisted")]),
              catalogProvider("deterministic", [catalogModel("deterministic", "fixture")]),
            ],
            revision: catalogRevision,
          })
        if (url.includes("/agents/")) return agent
        if (url.includes("/api/sessions/")) return session
        return response({ error: "unavailable" }, 500)
      },
      isOnline: () => true,
      sessionId: () => "cloned-session",
      storage: {
        getItem: () =>
          JSON.stringify({
            selectedProvider: "multisub",
            selections: [{ model: "persisted", provider: "multisub", reasoningEffort: "medium" }],
          }),
        setItem: () => {},
      },
    }),
  }))
  flush()
  await effectsSettle()
  flush()
  expect(state.status()).toBe("ready")
  expect(state.selectedProvider()).toBe("multisub")
  expect(state.codelineExecution()).toBeNull()

  resolveSession(response(sessionDetail("cloned-session")))
  await effectsSettle()
  flush()
  expect(state.codelineExecution()).toBeNull()

  resolveAgent(response(agentDetail("deterministic", "fixture")))
  await effectsSettle()
  flush()
  expect(state.provider()).toBe("deterministic")
  expect(state.selectedProvider()).toBe("multisub")
  expect(state.codelineExecution()).toBeNull()
  state.modelSelect("deterministic", "fixture")
  flush()
  expect(state.codelineExecution()).toEqual({
    agentId: "agent-1",
    model: "fixture",
    provider: "deterministic",
    reasoningEffort: "medium",
  })
  dispose()
})
