import { flush, runWithOwner } from "solid-js"
import { expect, mock, test } from "bun:test"
import * as solidRuntime from "solid-js"
import { createRenderEffect, createRoot, createSignal } from "solid-js"
import type { SessionProjectTarget } from "../../../src/session/ui/sessionProjectTarget.js"

const { sessionTargetSelectorStateCreate } = await import("../../../src/session/ui/sessionTargetSelectorStateCreate.js")

/** Every representation is returned with the revision/ETag metadata the typed clients require. */
const representation = <T extends object>(body: T, revision = 1) => ({
  ...body,
  etag: `"${revision}"`,
  revision,
  schemaVersion: "v2",
})

const response = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init)

let accountSequence = 0
/** Each test uses its own account so the shared revision/ETag cache never leaks between cases. */
const accountIdCreate = () => {
  accountSequence += 1
  return () => `example-account-${accountSequence}`
}

/** The typed session shell read returns the complete `GET /api/sessions/:sessionId` representation. */
const sessionDetail = (sessionId: string, target: { primaryAgentId: string; serverId: string }, revision = 1) =>
  representation(
    {
      agent: { id: target.primaryAgentId },
      server: { id: target.serverId },
      session: {
        archivedAt: null,
        createdAt: "2026-08-22T10:00:00.000Z",
        id: sessionId,
        metadata: {},
        parentSessionId: null,
        pinned: false,
        primaryAgentId: target.primaryAgentId,
        projectPath: "~",
        revision,
        serverId: target.serverId,
        title: "Example session",
        updatedAt: "2026-08-22T10:00:00.000Z",
      },
    },
    revision,
  )

const servers = representation({
  servers: [
    { id: "example-server-local", name: "Example Local Server" },
    { id: "example-server-remote", name: "Example Remote Server" },
  ],
})
const agentsByServer: Record<string, unknown> = {
  "example-server-local": representation({
    agents: [
      {
        id: "example-agent-local",
        name: "Example Coding Agent",
        parentAgentId: null,
        role: "primary",
        serverId: "example-server-local",
      },
      {
        id: "example-agent-local-review",
        name: "Example Review Agent",
        parentAgentId: null,
        role: "primary",
        serverId: "example-server-local",
      },
      {
        id: "example-agent-local-subagent",
        name: "Example Subagent",
        parentAgentId: "example-agent-local",
        role: "subagent",
        serverId: "example-server-local",
      },
    ],
  }),
  "example-server-remote": representation({
    agents: [
      {
        id: "example-agent-remote",
        name: "Example Remote Agent",
        parentAgentId: null,
        role: "primary",
        serverId: "example-server-remote",
      },
    ],
  }),
}
const agentDetails: Record<string, unknown> = {
  "example-agent-local": representation({
    agent: {
      configuration: {
        apiKey: "$MULTISUB_API_KEY",
        baseUrl: "https://codex.example.com/v1",
        model: "codex-model",
        provider: "multisub",
      },
      id: "example-agent-local",
      name: "Example Coding Agent",
      role: "primary",
      serverId: "example-server-local",
    },
  }),
  "example-agent-local-review": representation({
    agent: {
      configuration: {
        apiKey: "$CLIPROXYAPI_API_KEY",
        baseUrl: "https://cli.example.com/v1",
        model: "review-model",
        provider: "cliproxyapi",
      },
      id: "example-agent-local-review",
      name: "Example Review Agent",
      role: "primary",
      serverId: "example-server-local",
    },
  }),
  "example-agent-remote": representation({
    agent: {
      configuration: {
        apiKey: "$MULTISUB_API_KEY",
        baseUrl: "https://remote.example.com/v1",
        model: "remote-model",
        provider: "multisub",
      },
      id: "example-agent-remote",
      name: "Example Remote Agent",
      role: "primary",
      serverId: "example-server-remote",
    },
  }),
}

const globalPresets = {
  version: 1,
  categories: Object.fromEntries(
    ["skills", "commands", "tools", "subagents"].map((key) => [
      key,
      {
        defaultSetId: `default-${key}`,
        sets: [
          {
            id: `default-${key}`,
            name: "Default",
            resourceNames: [],
            includeNewResources: true,
            includeAllResources: key === "commands",
          },
        ],
      },
    ]),
  ),
  presets: [
    {
      id: "review",
      name: "Review",
      executionAgentId: "example-agent-local-review",
      modelId: "review-default",
      skillSetIds: [],
      commandSetIds: [],
      toolSetIds: [],
      subagentSetIds: [],
      subagentNames: [],
    },
  ],
}

test("the no-agent workspace and create form become available in the same frame", async () => {
  const frames: Array<{ status: string; creating: boolean }> = []
  const root = createRoot((dispose) => {
    const state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) =>
        String(input) === "/api/servers/example-server-local/agents"
          ? response(representation({ agents: [] }))
          : fetchDefaultCreate([])(input, init),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    createRenderEffect(
      () => {
        const configuration = state.configurationReadiness()
        return { status: configuration.status, creating: configuration.isCreatingAgent }
      },
      (frame) => {
        frames.push(frame)
      },
    )
    return { dispose, state }
  })
  try {
    flush()
    await effectsSettle()
    flush()
    expect(frames.at(-1)).toEqual({ status: "no-agent", creating: true })
    expect(frames).not.toContainEqual({ status: "no-agent", creating: false })
  } finally {
    root.dispose()
  }
})

test("global preset prefills the execution agent and model, and a model override is sent on creation", async () => {
  const requests: Record<string, unknown>[] = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      activeProjectPath: () => "/example",
      fetch: async (input, init) => {
        if (String(input) === "/api/global/agent-presets") return response(globalPresets)
        if (String(input) === "/api/sessions") requests.push(JSON.parse(String(init?.body)))
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  flush()
  expect(state?.presets().map(({ id }) => id)).toEqual(["review"])
  state?.presetSelect("review")
  flush()
  expect(state?.selectedAgentId()).toBe("example-agent-local-review")
  expect(state?.selectedModelId()).toBe("review-default")
  state?.modelChange("review-custom")
  flush()
  await state?.sessionCreateStart()
  flush()
  expect(requests[0]).toMatchObject({
    globalAgentPresetId: "review",
    modelId: "review-custom",
    primaryAgentId: "example-agent-local-review",
  })
  expect(requests[0]).not.toHaveProperty("skillSelection")
  expect(requests[0]).not.toHaveProperty("executionSelection")
  state?.presetSelect("")
  flush()
  await effectsSettle()
  flush()
  expect(state?.selectedModelId()).toBe("review-model")
  dispose()
})

test("selecting a preset on another server switches to its execution agent", async () => {
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: (input, init) =>
        String(input) === "/api/global/agent-presets"
          ? Promise.resolve(
              response({
                ...globalPresets,
                presets: [
                  {
                    ...globalPresets.presets[0],
                    id: "remote",
                    executionAgentId: "example-agent-remote",
                    modelId: "remote-preset",
                  },
                ],
              }),
            )
          : fetchDefaultCreate([])(input, init),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  state?.presetSelect("remote")
  flush()
  await effectsSettle()
  flush()
  expect(state?.pendingTarget()).toEqual({ agentId: "example-agent-remote", serverId: "example-server-remote" })
  expect(state?.selectedModelId()).toBe("remote-preset")
  dispose()
})

test("an unavailable preset agent blocks creation until an explicit alternative clears the preset", async () => {
  const bodies: Record<string, unknown>[] = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        if (String(input) === "/api/global/agent-presets")
          return response({
            ...globalPresets,
            presets: [{ ...globalPresets.presets[0], executionAgentId: "missing-agent" }],
          })
        if (String(input) === "/api/sessions" && init?.method === "POST") bodies.push(JSON.parse(String(init.body)))
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  state?.presetSelect("review")
  flush()
  await effectsSettle()
  flush()
  expect(state?.presetAgentUnavailable()).toBe(true)
  expect(state?.canCreateSession()).toBe(false)
  expect(await state?.sessionCreateStart()).toBeNull()
  expect(bodies).toEqual([])
  state?.alternativeAgentSelect("example-agent-local")
  flush()
  await effectsSettle()
  flush()
  expect(state?.selectedPresetId()).toBeNull()
  expect(state?.selectedModelId()).toBe("codex-model")
  await state?.sessionCreateStart()
  flush()
  expect(bodies).toEqual([expect.objectContaining({ primaryAgentId: "example-agent-local" })])
  expect(bodies[0]).not.toHaveProperty("globalAgentPresetId")
  dispose()
})

test("a preset model can be replaced explicitly without changing the preset agent or command membership", async () => {
  const bodies: Record<string, unknown>[] = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        if (String(input) === "/api/global/agent-presets")
          return response({
            ...globalPresets,
            categories: {
              ...globalPresets.categories,
              commands: {
                defaultSetId: "default-commands",
                sets: [
                  {
                    id: "default-commands",
                    name: "Default",
                    resourceNames: ["allowed"],
                    excludedResourceNames: ["excluded"],
                    includeNewResources: false,
                    includeAllResources: false,
                  },
                ],
              },
            },
            presets: [{ ...globalPresets.presets[0], commandSetIds: ["default-commands"] }],
          })
        if (String(input) === "/api/sessions" && init?.method === "POST") bodies.push(JSON.parse(String(init.body)))
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  state?.presetSelect("review")
  flush()
  expect(state?.allowedGlobalCommandNames(["allowed", "excluded"])).toEqual(["allowed"])
  state?.modelChange("")
  flush()
  expect(state?.canCreateSession()).toBe(false)
  await state?.sessionCreateStart()
  flush()
  expect(bodies).toEqual([])
  state?.modelChange("review-alternative")
  flush()
  await state?.sessionCreateStart()
  flush()
  expect(bodies).toEqual([
    expect.objectContaining({
      globalAgentPresetId: "review",
      modelId: "review-alternative",
      primaryAgentId: "example-agent-local-review",
    }),
  ])
  dispose()
})

async function effectsSettle() {
  for (let index = 0; index < 12; index += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

test("project agent picker includes local primaries, replaces same-name globals, and resets on project switch", async () => {
  const requests: Record<string, unknown>[] = []
  const [projectId, projectSelect] = createSignal("project-one")
  const fetchDefault = fetchDefaultCreate([])
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      activeProjectId: projectId,
      fetch: (input, init) => {
        const url = String(input)
        if (url === "/api/global/agent-presets") return Promise.resolve(response(globalPresets))
        if (url === "/api/project/agents?project=project-one")
          return Promise.resolve(
            response({
              agents: [
                { id: "example-agent-local", mode: "primary", enabled: true, description: "Project override" },
                { id: "only-here", mode: "primary", enabled: true, description: "Project only" },
                { id: "helper", mode: "subagent", enabled: true },
              ],
              projectAgentIds: ["example-agent-local", "only-here", "helper"],
            }),
          )
        if (url === "/api/project/agents?project=project-two")
          return Promise.resolve(response({ agents: [], projectAgentIds: [] }))
        if (url === "/api/sessions") requests.push(JSON.parse(String(init?.body)))
        return fetchDefault(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  flush()
  expect(state?.agents().map(({ id }) => id)).toEqual([
    "example-agent-local-review",
    "example-agent-local",
    "only-here",
  ])
  expect(state?.agents().find(({ id }) => id === "example-agent-local")?.name).toBe("Project override")
  state?.alternativeAgentSelect("only-here")
  flush()
  expect(state?.selectedAgentId()).toBe("only-here")
  await state?.sessionCreateStart()
  flush()
  expect(requests[0]).toMatchObject({ primaryAgentId: "only-here", projectId: "project-one" })
  projectSelect("project-two")
  flush()
  await effectsSettle()
  flush()
  expect(state?.agents().map(({ id }) => id)).not.toContain("only-here")
  expect(state?.selectedAgentId()).not.toBe("only-here")
  expect(state?.agents().find(({ id }) => id === "example-agent-local")?.name).toBe("Example Coding Agent")
  state?.presetSelect("review")
  flush()
  state?.modelChange("custom-review")
  flush()
  await state?.sessionCreateStart()
  flush()
  expect(requests[1]).toMatchObject({
    globalAgentPresetId: "review",
    modelId: "custom-review",
    projectId: "project-two",
  })
  dispose()
})

test("project-only primary remains selectable when the server has no registered agents", async () => {
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      activeProjectId: () => "empty-server-project",
      fetch: (input, init) => {
        const url = String(input)
        if (url === "/api/project/agents?project=empty-server-project")
          return Promise.resolve(
            response({
              agents: [{ id: "project-primary", mode: "primary", enabled: true }],
              projectAgentIds: ["project-primary"],
            }),
          )
        if (url === "/api/servers/example-server-local/agents")
          return Promise.resolve(response(representation({ agents: [] })))
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  flush()
  expect(state?.agentStatus()).toBe("ready")
  expect(state?.agents().map(({ id }) => id)).toEqual(["project-primary"])
  expect(state?.pendingTarget()).toEqual({ agentId: "project-primary", serverId: "example-server-local" })
  expect(state?.canCreateSession()).toBe(true)
  dispose()
})

function fetchDefaultCreate(requests: string[], overrides: Record<string, () => Response> = {}) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    requests.push(`${init?.method ?? "GET"} ${url}`)
    const override = overrides[url]
    if (override !== undefined) return override()
    if (url.startsWith("/api/project/agents?project=")) return response({ agents: [], projectAgentIds: [] })
    if (url === "/api/servers") return response(servers)
    const agentMatch = /^\/api\/servers\/([^/]+)\/agents$/.exec(url)
    if (agentMatch?.[1] !== undefined) {
      return response(agentsByServer[decodeURIComponent(agentMatch[1])] ?? representation({ agents: [] }))
    }
    const agentDetailMatch = /^\/api\/servers\/[^/]+\/agents\/([^/]+)$/.exec(url)
    if (agentDetailMatch?.[1] !== undefined) {
      return response(agentDetails[decodeURIComponent(agentDetailMatch[1])] ?? {}, {
        status: agentDetails[decodeURIComponent(agentDetailMatch[1])] === undefined ? 404 : 200,
      })
    }
    const sessionMatch = /^\/api\/sessions\/([^/]+)$/.exec(url)
    if (sessionMatch?.[1] !== undefined) {
      return response(
        sessionDetail(decodeURIComponent(sessionMatch[1]), {
          primaryAgentId: "example-agent-remote",
          serverId: "example-server-remote",
        }),
      )
    }
    return response({ created: true, session: { id: "created-session" } }, { status: 201 })
  }
}

test("state loads agents from the deterministic default server", async () => {
  const requests: string[] = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate(requests),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  flush()
  expect(state?.serverStatus()).toBe("ready")
  expect(state?.agentStatus()).toBe("ready")
  expect(state?.servers()).toHaveLength(2)
  expect(state?.agents()).toHaveLength(2)
  expect(state?.agents().map((agent) => agent.id)).not.toContain("example-agent-local-subagent")
  expect(state?.selectedServerId()).toBe("example-server-local")
  expect(state?.selectedAgentId()).toBe("example-agent-local")
  expect(state?.pendingTarget()).toEqual({ agentId: "example-agent-local", serverId: "example-server-local" })
  expect(state?.configurationReadiness()).toMatchObject({
    agents: [
      { id: "example-agent-local", name: "Example Coding Agent" },
      { id: "example-agent-local-review", name: "Example Review Agent" },
    ],
    selectedAgentId: "example-agent-local",
    status: "ready",
  })
  expect(requests).toContain("GET /api/servers")
  expect(requests).toContain("GET /api/servers/example-server-local/agents")
  dispose()
})

test("state restores and persists the last used agent", async () => {
  const values = new Map([
    ["codeline.session-target-selection", JSON.stringify({ "example-server-local": "example-agent-local-review" })],
  ])
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate([]),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
      storage,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  flush()
  expect(state?.selectedAgentId()).toBe("example-agent-local-review")
  state?.agentSelect("example-agent-local")
  flush()
  expect(JSON.parse(values.get("codeline.session-target-selection") ?? "null")).toEqual({
    "example-server-local": "example-agent-local",
  })
  dispose()
})

test("hidden server selection remains available for session creation", async () => {
  const requests: string[] = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate(requests),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  state?.serverSelect("example-server-remote")
  flush()
  await effectsSettle()
  await state?.sessionCreateStart()

  flush()
  expect(state?.pendingTarget()).toEqual({ agentId: "example-agent-remote", serverId: "example-server-remote" })
  expect(requests).toContain("POST /api/sessions")
  dispose()
})

test("workspace target controls hide server selection while retaining agent selection", async () => {
  const source = await Bun.file(new URL("../../../src/session/ui/SessionTargetSelector.tsx", import.meta.url)).text()

  flush()
  expect(source).toContain('aria-label="Agent for a new session"')
  expect(source).not.toContain("serverSelect")
  expect(source).not.toContain("selectedServerId")
})

test("selecting another server reloads its agents without creating a session", async () => {
  const requests: string[] = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate(requests),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  state?.serverSelect("example-server-remote")
  flush()
  await effectsSettle()

  flush()
  expect(state?.selectedServerId()).toBe("example-server-remote")
  expect(state?.selectedAgentId()).toBe("example-agent-remote")
  expect(requests.filter((request) => request.startsWith("POST"))).toEqual([])
  dispose()
})

test("an unknown server or agent selection is rejected", async () => {
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate([]),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  state?.serverSelect("unknown-server")
  flush()
  state?.agentSelect("unknown-agent")
  flush()
  expect(state?.selectedServerId()).toBe("example-server-local")
  expect(state?.selectedAgentId()).toBe("example-agent-local")
  dispose()
})

test("creating a session posts the selected target once and navigates", async () => {
  const requests: string[] = []
  const bodies: string[] = []
  const selected: string[] = []
  const navigation: string[] = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      clientRequestIdCreate: () => "deterministic-request",
      fetch: async (input, init) => {
        if (init?.method === "POST") bodies.push(String(init.body))
        return fetchDefaultCreate(requests)(input, init)
      },
      selectedSessionId: () => null,
      sessionNew: () => navigation.push("new"),
      sessionSelect: (sessionId) => {
        navigation.push("select")
        selected.push(sessionId)
      },
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  state?.agentSelect("example-agent-local-review")
  flush()
  const first = state?.sessionCreateStart()
  const duplicate = state?.sessionCreateStart()
  await Promise.all([first, duplicate])
  await effectsSettle()

  flush()
  expect(requests.filter((request) => request === "POST /api/sessions")).toHaveLength(1)
  expect(JSON.parse(bodies[0] ?? "{}")).toEqual({
    clientRequestId: "deterministic-request",
    primaryAgentId: "example-agent-local-review",
    projectPath: "~",
    serverId: "example-server-local",
    title: "New session",
  })
  expect(selected).toEqual(["created-session"])
  expect(navigation).toEqual(["new", "select"])
  expect(state?.sessionCreateStatus()).toBe("idle")
  dispose()
})

test("the new-session route leaves the pre-session selection mutable instead of creating a blank session", async () => {
  const requests: string[] = []
  const [selectedSessionId, setSelectedSessionId] = createSignal<string | null>(null)
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate(requests),
      isNewSessionRoute: () => true,
      selectedSessionId,
      sessionSelect: setSelectedSessionId,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  // The session must not exist until the resource selection has been resolved, because
  // creation captures that selection into an immutable snapshot.
  flush()
  expect(requests.filter((request) => request === "POST /api/sessions")).toHaveLength(0)
  expect(selectedSessionId()).toBeNull()
  expect(state?.sessionCreateStatus()).toBe("idle")
  expect(state?.canCreateSession()).toBe(true)

  await state?.sessionCreateStart()

  flush()
  expect(requests.filter((request) => request === "POST /api/sessions")).toHaveLength(1)
  expect(selectedSessionId()).toBe("created-session")
  dispose()
})

test("concurrent first-message creations share one in-flight request", async () => {
  const requests: string[] = []
  const gate = deferredCreate<void>()
  const [selectedSessionId, setSelectedSessionId] = createSignal<string | null>(null)
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        requests.push(`${init?.method ?? "GET"} ${String(input)}`)
        if (String(input) === "/api/sessions" && init?.method === "POST") {
          await gate.promise
          return response({ created: true, session: { id: "created-session" } }, { status: 201 })
        }
        return fetchDefaultCreate([])(input, init)
      },
      isNewSessionRoute: () => true,
      selectedSessionId,
      sessionSelect: setSelectedSessionId,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  const fallback = state?.sessionCreateStart()
  const duplicate = state?.sessionCreateStart()
  flush()
  expect(fallback).toBe(duplicate as Promise<string | null>)
  await new Promise((resolve) => setTimeout(resolve, 0))
  flush()
  expect(requests.filter((request) => request === "POST /api/sessions")).toHaveLength(1)
  gate.resolve()
  await Promise.all([fallback, duplicate])
  await effectsSettle()

  flush()
  expect(selectedSessionId()).toBe("created-session")
  expect(requests.filter((request) => request === "POST /api/sessions")).toHaveLength(1)
  dispose()
})

test("creation does not re-trigger after the route leaves the new-session view", async () => {
  const requests: string[] = []
  const selectionStatuses: string[] = []
  const [isNewSessionRoute, setIsNewSessionRoute] = createSignal(true)
  const [selectedSessionId, setSelectedSessionId] = createSignal<string | null>(null)
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate(requests),
      isNewSessionRoute,
      selectedSessionId,
      sessionSelect: (sessionId) => {
        selectionStatuses.push(state?.sessionCreateStatus() ?? "missing")
        runWithOwner(null, () => setSelectedSessionId(sessionId))
        runWithOwner(null, flush)
        runWithOwner(null, () => setIsNewSessionRoute(false))
        runWithOwner(null, flush)
      },
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  flush()
  expect(requests.filter((request) => request === "POST /api/sessions")).toHaveLength(0)

  await state?.sessionCreateStart()

  flush()
  expect(requests.filter((request) => request === "POST /api/sessions")).toHaveLength(1)
  expect(selectionStatuses).toEqual(["creating"])
  expect(selectedSessionId()).toBe("created-session")
  await effectsSettle()
  flush()
  expect(requests.filter((request) => request === "POST /api/sessions")).toHaveLength(1)
  dispose()
})

test("a send-triggered new-session route does not create a second session", async () => {
  const requests: string[] = []
  const navigation: string[] = []
  const selected: string[] = []
  const [isNewSessionRoute, setIsNewSessionRoute] = createSignal(false)
  const [selectedSessionId, setSelectedSessionId] = createSignal<string | null>(null)
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  let routeCreation: Promise<string | null> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate(requests),
      isNewSessionRoute,
      selectedSessionId,
      sessionNew: () => {
        navigation.push("new")
        runWithOwner(null, () => setIsNewSessionRoute(true))
        runWithOwner(null, flush)
        routeCreation = state?.sessionCreateStart()
      },
      sessionSelect: (sessionId) => {
        navigation.push("select")
        selected.push(sessionId)
        runWithOwner(null, () => setSelectedSessionId(sessionId))
        runWithOwner(null, flush)
      },
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  const sendCreation = state?.sessionCreateStart()
  await sendCreation
  await effectsSettle()

  flush()
  expect(routeCreation).toBeDefined()
  expect(routeCreation).toBe(sendCreation)
  expect(requests.filter((request) => request === "POST /api/sessions")).toHaveLength(1)
  expect(navigation).toEqual(["new", "select"])
  expect(selected).toEqual(["created-session"])
  expect(selectedSessionId()).toBe("created-session")
  dispose()
})

test("a failed new-session navigation cancels deferred creation", async () => {
  const requests: string[] = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate(requests),
      selectedSessionId: () => null,
      sessionNew: () => {
        throw new Error("navigation failed")
      },
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  flush()
  expect(() => state?.sessionCreateStart()).toThrow("navigation failed")
  await effectsSettle()

  flush()
  expect(requests.filter((request) => request === "POST /api/sessions")).toHaveLength(0)
  expect(state?.sessionCreateStatus()).toBe("idle")
  dispose()
})

test("a stale create result cannot select a session after the target changes", async () => {
  const gates: Array<ReturnType<typeof deferredCreate<void>>> = []
  const selected: string[] = []
  const [selectedSessionId, setSelectedSessionId] = createSignal<string | null>(null)
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        if (String(input) === "/api/sessions" && init?.method === "POST") {
          const gate = deferredCreate<void>()
          gates.push(gate)
          await gate.promise
          const body = JSON.parse(String(init.body)) as { primaryAgentId: string }
          return response({ created: true, session: { id: `created-${body.primaryAgentId}` } }, { status: 201 })
        }
        return fetchDefaultCreate([])(input, init)
      },
      isNewSessionRoute: () => true,
      selectedSessionId,
      sessionSelect: (sessionId) => {
        selected.push(sessionId)
        runWithOwner(null, () => setSelectedSessionId(sessionId))
        runWithOwner(null, flush)
      },
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  void state?.sessionCreateStart()
  await effectsSettle()
  flush()
  expect(gates).toHaveLength(1)

  state?.agentSelect("example-agent-local-review")
  flush()
  await effectsSettle()
  void state?.sessionCreateStart()
  await effectsSettle()
  flush()
  expect(gates).toHaveLength(2)

  gates[0]?.resolve()
  await effectsSettle()
  flush()
  expect(selected).toEqual([])
  expect(selectedSessionId()).toBeNull()

  gates[1]?.resolve()
  await effectsSettle()
  flush()
  expect(selected).toEqual(["created-example-agent-local-review"])
  expect(selectedSessionId()).toBe("created-example-agent-local-review")
  dispose()
})

test("an overlapping create with a different project only selects the newest session", async () => {
  const gates: Array<ReturnType<typeof deferredCreate<void>>> = []
  const selected: string[] = []
  const [selectedSessionId, setSelectedSessionId] = createSignal<string | null>(null)
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        if (String(input) === "/api/sessions" && init?.method === "POST") {
          const gate = deferredCreate<void>()
          gates.push(gate)
          await gate.promise
          const body = JSON.parse(String(init.body)) as { projectPath: string }
          return response({ created: true, session: { id: `created-${body.projectPath}` } }, { status: 201 })
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId,
      sessionSelect: (sessionId) => {
        selected.push(sessionId)
        runWithOwner(null, () => setSelectedSessionId(sessionId))
        runWithOwner(null, flush)
      },
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  const first = state?.sessionCreateStart({ kind: "path", projectPath: "/workspace/first" })
  const second = state?.sessionCreateStart({ kind: "path", projectPath: "/workspace/second" })
  await effectsSettle()
  flush()
  expect(gates).toHaveLength(2)

  gates[1]?.resolve()
  flush()
  expect(await second).toBe("created-/workspace/second")
  expect(selected).toEqual(["created-/workspace/second"])

  gates[0]?.resolve()
  flush()
  expect(await first).toBeNull()
  expect(selected).toEqual(["created-/workspace/second"])
  dispose()
})

test("session creation requires and sends the active project", async () => {
  const bodies: unknown[] = []
  let projectPath: string | null = null
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      activeProjectPath: () => projectPath,
      fetch: async (input, init) => {
        if (String(input) === "/api/sessions" && init?.method === "POST") bodies.push(JSON.parse(String(init.body)))
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  flush()
  expect(state?.canCreateSession()).toBe(false)
  await state?.sessionCreateStart()
  flush()
  expect(state?.sessionCreateErrorMessage()).toBe("Select a project before creating a conversation.")
  expect(bodies).toEqual([])

  projectPath = "/workspace/codeline"
  flush()
  expect(state?.canCreateSession()).toBe(true)
  await state?.sessionCreateStart()
  flush()
  expect(bodies).toEqual([expect.objectContaining({ projectPath: "/workspace/codeline" })])
  dispose()
})

test("a failed create reports an error without navigating", async () => {
  const selected: string[] = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate([], {
        "/api/sessions": () => response({ error: { code: "not_found", message: "missing" } }, { status: 404 }),
      }),
      selectedSessionId: () => null,
      sessionSelect: (sessionId) => selected.push(sessionId),
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  await state?.sessionCreateStart()
  flush()
  expect(state?.sessionCreateStatus()).toBe("error")
  expect(selected).toEqual([])
  dispose()
})

test("server errors surface a retry that reloads the list", async () => {
  const requests: string[] = []
  let failing = true
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        const url = String(input)
        requests.push(url)
        if (url === "/api/servers" && failing) {
          return response({ error: { code: "internal_server_error", message: "no" } }, { status: 500 })
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  flush()
  expect(state?.serverStatus()).toBe("error")
  expect(state?.canCreateSession()).toBe(false)
  expect(state?.configurationReadiness().status).toBe("server-error")

  failing = false
  state?.configurationReadiness().retry()
  flush()
  await effectsSettle()

  flush()
  expect(state?.serverStatus()).toBe("ready")
  expect(state?.selectedServerId()).toBe("example-server-local")
  expect(state?.configurationReadiness().status).toBe("ready")
  expect(requests.filter((url) => url === "/api/servers")).toHaveLength(2)
  dispose()
})

test("agent errors surface a readiness retry that restores the executable target", async () => {
  const requests: string[] = []
  let failing = true
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        const url = String(input)
        requests.push(url)
        const agentMatch = /^\/api\/servers\/([^/]+)\/agents$/.exec(url)
        if (agentMatch?.[1] === "example-server-local" && failing) {
          return response({ error: { code: "internal_server_error", message: "no" } }, { status: 500 })
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  flush()
  expect(state?.agentStatus()).toBe("error")
  expect(state?.canCreateSession()).toBe(false)
  expect(state?.configurationReadiness().status).toBe("agent-error")

  failing = false
  state?.configurationReadiness().retry()
  flush()
  await effectsSettle()

  flush()
  expect(state?.agentStatus()).toBe("ready")
  expect(state?.configurationReadiness().status).toBe("ready")
  expect(state?.canCreateSession()).toBe(true)
  expect(requests.filter((url) => url === "/api/servers/example-server-local/agents")).toHaveLength(2)
  dispose()
})

test("the readiness contract owns agent choice and rejects unknown agents", async () => {
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate([]),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  const configuration = state?.configurationReadiness()
  configuration?.agentSelect("example-agent-local-review")
  flush()
  await effectsSettle()

  flush()
  expect(state?.configurationReadiness()).toMatchObject({
    selectedAgentId: "example-agent-local-review",
    status: "ready",
  })
  expect(state?.pendingTarget()).toEqual({ agentId: "example-agent-local-review", serverId: "example-server-local" })

  configuration?.agentSelect("unknown-agent")
  flush()
  expect(state?.configurationReadiness().selectedAgentId).toBe("example-agent-local-review")
  dispose()
})

test("an empty server list keeps the selector empty and blocks creation", async () => {
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate([], { "/api/servers": () => response(representation({ servers: [] })) }),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  flush()
  expect(state?.serverStatus()).toBe("empty")
  expect(state?.agentStatus()).toBe("empty")
  expect(state?.pendingTarget()).toBeNull()
  expect(state?.canCreateSession()).toBe(false)
  expect(state?.configurationReadiness()).toMatchObject({ agents: [], selectedAgentId: null, status: "no-server" })
  dispose()
})

test("an invalid response body is rejected as an error", async () => {
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate([], { "/api/servers": () => response({ servers: [{ id: "" }] }) }),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  flush()
  expect(state?.serverStatus()).toBe("error")
  dispose()
})

test("workspace configuration loads an editable agent and uses persisted-agent provider APIs", async () => {
  const requests: string[] = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        const url = String(input)
        requests.push(`${init?.method ?? "GET"} ${url}`)
        if (url.endsWith("/models")) {
          return response({ models: [{ id: "codex-model" }, { id: "codex-next", name: "Codex Next" }] })
        }
        if (url.endsWith("/connection-test")) {
          return response({
            discoveredModelCount: 2,
            model: "codex-model",
            modelAvailable: true,
            ok: true,
            provider: "multisub",
          })
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  flush()
  expect(state?.configurationReadiness().draft).toMatchObject({
    baseUrl: "https://codex.example.com/v1",
    model: "codex-model",
    name: "Example Coding Agent",
    provider: "multisub",
    secretReference: "$MULTISUB_API_KEY",
  })

  await state?.configurationReadiness().modelsDiscover()
  await state?.configurationReadiness().connectionTestStart()

  flush()
  expect(requests).toContain("POST /api/servers/example-server-local/agents/example-agent-local/models")
  expect(requests).toContain("POST /api/servers/example-server-local/agents/example-agent-local/connection-test")
  expect(state?.configurationReadiness().models.map((model) => model.id)).toEqual(["codex-model", "codex-next"])
  expect(state?.configurationReadiness().connectionTestStatus).toBe("success")
  dispose()
})

test("workspace configuration updates an agent with only the fixed provider secret reference", async () => {
  let updateBody: unknown
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        const url = String(input)
        if (url === "/api/servers/example-server-local/agents/example-agent-local" && init?.method === "PATCH") {
          updateBody = JSON.parse(String(init.body))
          return response(
            representation({
              agent: {
                configuration: {
                  apiKey: "$CLIPROXYAPI_API_KEY",
                  baseUrl: "https://cli-updated.example.com/v1",
                  model: "cli-model",
                  provider: "cliproxyapi",
                },
                id: "example-agent-local",
                name: "Updated agent",
                role: "review",
                serverId: "example-server-local",
              },
            }),
          )
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  const configuration = state?.configurationReadiness()
  configuration?.draftNameChange("Updated agent")
  flush()
  configuration?.draftRoleChange("review")
  flush()
  configuration?.draftProviderChange("cliproxyapi")
  flush()
  configuration?.draftBaseUrlChange("https://cli-updated.example.com/v1")
  flush()
  configuration?.draftModelChange("cli-model")
  flush()
  await state?.configurationReadiness().save()

  flush()
  expect(updateBody).toEqual({
    configuration: {
      apiKey: "$CLIPROXYAPI_API_KEY",
      baseUrl: "https://cli-updated.example.com/v1",
      model: "cli-model",
      provider: "cliproxyapi",
      tools: { bash: false, webfetch: false },
    },
    name: "Updated agent",
    role: "review",
  })
  expect(JSON.stringify(updateBody)).not.toContain("secret-key")
  dispose()
})

test("an agent-less server exposes creation and surfaces provider API errors", async () => {
  let created = false
  let createBody: unknown
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        const url = String(input)
        if (url === "/api/servers/example-server-local/agents" && (init?.method ?? "GET") === "GET") {
          return response(
            created
              ? representation(
                  {
                    agents: [
                      {
                        id: "created-agent",
                        name: "Created agent",
                        parentAgentId: null,
                        role: "primary",
                        serverId: "example-server-local",
                      },
                    ],
                  },
                  2,
                )
              : representation({ agents: [] }),
          )
        }
        if (url === "/api/servers/example-server-local/agents/models") {
          return response(
            { error: { code: "internal_server_error", message: "Gateway unavailable." } },
            { status: 500 },
          )
        }
        if (url === "/api/servers/example-server-local/agents" && init?.method === "POST") {
          createBody = JSON.parse(String(init.body))
          created = true
          return response(
            representation({
              agent: {
                ...(createBody as { name: string; role: string }),
                configuration: (createBody as { configuration: unknown }).configuration,
                id: "created-agent",
                serverId: "example-server-local",
              },
            }),
            { status: 201 },
          )
        }
        if (url === "/api/servers/example-server-local/agents/created-agent") {
          return response(
            representation({
              agent: {
                ...(createBody as { name: string; role: string }),
                configuration: (createBody as { configuration: unknown }).configuration,
                id: "created-agent",
                serverId: "example-server-local",
              },
            }),
          )
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  flush()
  expect(state?.configurationReadiness().status).toBe("no-agent")
  const configuration = state?.configurationReadiness()
  configuration?.draftNameChange("Created agent")
  flush()
  configuration?.draftBaseUrlChange("https://codex-created.example.com/v1")
  flush()
  configuration?.draftModelChange("created-model")
  flush()
  await state?.configurationReadiness().modelsDiscover()
  flush()
  expect(state?.configurationReadiness().errorMessage).toBe("Gateway unavailable.")

  await state?.configurationReadiness().save()
  await effectsSettle()
  flush()
  expect((createBody as { configuration: { apiKey: string } }).configuration.apiKey).toBe("$MULTISUB_API_KEY")
  expect(state?.selectedAgentId()).toBe("created-agent")
  expect(state?.configurationReadiness().status).toBe("ready")
  dispose()
})

function deferredCreate<T>() {
  let resolve: (value: T) => void = () => undefined
  const promise = new Promise<T>((innerResolve) => {
    resolve = innerResolve
  })
  return { promise, resolve }
}

test("a late agent response for a superseded server cannot overwrite the current agents", async () => {
  const gates = new Map<string, ReturnType<typeof deferredCreate<void>>>()
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        const url = String(input)
        const agentMatch = /^\/api\/servers\/([^/]+)\/agents$/.exec(url)
        if (agentMatch?.[1] !== undefined) {
          const gate = deferredCreate<void>()
          gates.set(decodeURIComponent(agentMatch[1]), gate)
          await gate.promise
        }
        if (String(input) === "/api/servers/example-server-local/agents") {
          return response({ error: { code: "internal_server_error", message: "stale" } }, { status: 500 })
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  // The first server's agent request is still in flight while the selection moves on.
  flush()
  expect(gates.has("example-server-local")).toBe(true)
  expect(state?.agentStatus()).toBe("loading")
  state?.serverSelect("example-server-remote")
  flush()
  await effectsSettle()
  flush()
  expect(gates.has("example-server-remote")).toBe(true)

  // The superseded response lands last and must be ignored entirely.
  gates.get("example-server-remote")?.resolve()
  await effectsSettle()
  flush()
  expect(state?.selectedAgentId()).toBe("example-agent-remote")
  expect(state?.agents().map((agent) => agent.id)).toEqual(["example-agent-remote"])
  expect(state?.configurationReadiness().status).toBe("ready")

  gates.get("example-server-local")?.resolve()
  await effectsSettle()
  flush()
  expect(state?.selectedServerId()).toBe("example-server-remote")
  expect(state?.selectedAgentId()).toBe("example-agent-remote")
  expect(state?.agents().map((agent) => agent.id)).toEqual(["example-agent-remote"])
  expect(state?.agentStatus()).toBe("ready")
  dispose()
})

test("a late server response from a superseded reload cannot overwrite the current servers", async () => {
  const gates: Array<ReturnType<typeof deferredCreate<void>>> = []
  const bodies = [{ servers: [{ id: "stale-server", name: "Stale Server" }] }, servers]
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        const url = String(input)
        if (url === "/api/servers") {
          const gate = deferredCreate<void>()
          gates.push(gate)
          const body = bodies[gates.length - 1] ?? servers
          await gate.promise
          return response(body)
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  flush()
  expect(gates).toHaveLength(1)
  expect(state?.serverStatus()).toBe("loading")

  state?.serversReload()
  flush()
  await effectsSettle()
  flush()
  expect(gates).toHaveLength(2)

  // The newer reload settles first, then the superseded first request settles.
  gates[1]?.resolve()
  await effectsSettle()
  flush()
  expect(state?.servers().map((server) => server.id)).toEqual(["example-server-local", "example-server-remote"])

  gates[0]?.resolve()
  await effectsSettle()
  flush()
  expect(state?.servers().map((server) => server.id)).toEqual(["example-server-local", "example-server-remote"])
  expect(state?.selectedServerId()).toBe("example-server-local")
  expect(state?.serverStatus()).toBe("ready")
  dispose()
})

test("the agent state mirrors the server state while servers are loading or failing", async () => {
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate([], {
        "/api/servers": () => response({ error: { code: "internal_server_error", message: "no" } }, { status: 500 }),
      }),
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  expect(state?.configurationReadiness().status).toBe("loading")
  expect(state?.serverStatus()).toBe("loading")
  expect(state?.agentStatus()).toBe("loading")

  await effectsSettle()
  flush()
  expect(state?.serverStatus()).toBe("error")
  expect(state?.agentStatus()).toBe("error")
  expect(state?.configurationReadiness().status).toBe("server-error")
  dispose()
})

test("a retry after an ambiguous failure reuses the client request id until the target changes", async () => {
  const bodies: string[] = []
  let created = 0
  let failing = true
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      clientRequestIdCreate: () => {
        created += 1
        return `request-${created}`
      },
      fetch: async (input, init) => {
        if (String(input) === "/api/sessions" && init?.method === "POST") {
          bodies.push(String(init.body))
          if (failing) return response({ error: { code: "conflict", message: "unclear" } }, { status: 500 })
          return response({ created: true, session: { id: "created-session" } }, { status: 201 })
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  await state?.sessionCreateStart()
  flush()
  expect(state?.sessionCreateStatus()).toBe("error")
  await state?.sessionCreateStart()

  const requestIds = bodies.map((body) => (JSON.parse(body) as { clientRequestId: string }).clientRequestId)
  flush()
  expect(requestIds).toEqual(["request-1", "request-1"])

  // Changing the target starts a new intent with a fresh id.
  failing = false
  state?.agentSelect("example-agent-local-review")
  flush()
  expect(state?.sessionCreateStatus()).toBe("idle")
  await state?.sessionCreateStart()
  const afterChange = bodies.map((body) => (JSON.parse(body) as { clientRequestId: string }).clientRequestId)
  flush()
  expect(afterChange).toEqual(["request-1", "request-1", "request-2"])
  dispose()
})

test("a create that settles after disposal neither navigates nor updates state", async () => {
  const selected: string[] = []
  const gate = deferredCreate<void>()
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        if (String(input) === "/api/sessions" && init?.method === "POST") {
          await gate.promise
          return response({ created: true, session: { id: "created-session" } }, { status: 201 })
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: (sessionId) => selected.push(sessionId),
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  const pending = state?.sessionCreateStart()
  dispose()
  gate.resolve()
  await pending
  await effectsSettle()

  flush()
  expect(selected).toEqual([])
  expect(state?.sessionCreateStatus()).toBe("creating")
})

test("an existing session uses its persisted target without overwriting new-session choices", async () => {
  const requests: string[] = []
  const [selectedSessionId, setSelectedSessionId] = createSignal<string | null>(null)
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate(requests),
      selectedSessionId,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  flush()
  expect(state?.selectedServerId()).toBe("example-server-local")
  state?.agentSelect("example-agent-local-review")
  flush()
  expect(state?.selectedAgentId()).toBe("example-agent-local-review")

  setSelectedSessionId("example-session-remote-1")
  flush()
  await effectsSettle()
  flush()
  expect(state?.selectedServerId()).toBe("example-server-remote")
  expect(state?.selectedAgentId()).toBe("example-agent-remote")
  expect(requests.filter((request) => request.startsWith("POST"))).toEqual([])
  expect(requests).toContain("GET /api/sessions/example-session-remote-1")

  setSelectedSessionId(null)
  flush()
  await effectsSettle()
  flush()
  expect(state?.selectedServerId()).toBe("example-server-local")
  expect(state?.selectedAgentId()).toBe("example-agent-local-review")
  dispose()
})

test("the shared account-scoped cache serves a second selector without a repeated request", async () => {
  const accountId = accountIdCreate()
  const requests: string[] = []
  const fetcher = fetchDefaultCreate(requests)
  let first: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const disposeFirst = createRoot((rootDispose) => {
    first = sessionTargetSelectorStateCreate({
      accountId,
      fetch: fetcher,
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  flush()
  expect(first?.serverStatus()).toBe("ready")
  disposeFirst()

  let second: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const disposeSecond = createRoot((rootDispose) => {
    second = sessionTargetSelectorStateCreate({
      accountId,
      fetch: fetcher,
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()

  // The cached representation renders before the revalidation settles.
  flush()
  expect(second?.servers().map((server) => server.id)).toEqual(["example-server-local", "example-server-remote"])
  await effectsSettle()
  flush()
  expect(second?.serverStatus()).toBe("ready")
  disposeSecond()
})

test("a different account never reuses another account's cached servers", async () => {
  const requests: string[] = []
  const fetcher = fetchDefaultCreate(requests)
  const disposeFirst = createRoot((rootDispose) => {
    sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetcher,
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  disposeFirst()

  let second: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const disposeSecond = createRoot((rootDispose) => {
    second = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetcher,
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  expect(second?.servers()).toEqual([])
  await effectsSettle()
  flush()
  expect(second?.serverStatus()).toBe("ready")
  disposeSecond()
})

test("a failed revalidation retains the cached servers and reports the stale data status", async () => {
  const accountId = accountIdCreate()
  let failing = false
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === "/api/servers" && failing) {
      return response({ error: { code: "internal_server_error", message: "no" } }, { status: 500 })
    }
    return fetchDefaultCreate([])(input, init)
  }
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId,
      fetch: fetcher,
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()
  flush()
  expect(state?.dataStatus()).toBe("ready")

  failing = true
  state?.targetRevalidate()
  flush()
  await effectsSettle()

  flush()
  expect(state?.servers().map((server) => server.id)).toEqual(["example-server-local", "example-server-remote"])
  expect(state?.serverStatus()).toBe("ready")
  expect(state?.dataStatus()).toBe("stale")
  dispose()
})

test("the data status reports reconciling while a first load is in flight and offline when the tab is offline", async () => {
  const gate = deferredCreate<void>()
  let isOnline = true
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: async (input, init) => {
        if (String(input) === "/api/servers") await gate.promise
        return fetchDefaultCreate([])(input, init)
      },
      isOnline: () => isOnline,
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })

  flush()
  expect(state?.dataStatus()).toBe("reconciling")
  isOnline = false
  flush()
  expect(state?.dataStatus()).toBe("offline")

  isOnline = true
  gate.resolve()
  await effectsSettle()
  flush()
  expect(state?.dataStatus()).toBe("ready")
  dispose()
})

test("sessionCreateStart forwards only the registered projectId when one is provided", async () => {
  const requests: Array<{ body?: string; url: string }> = []
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const projectId = "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fac"
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      activeProjectId: () => projectId,
      activeProjectPath: () => "/workspace/registered",
      fetch: async (input, init) => {
        const url = String(input)
        if (url === "/api/sessions" && init?.method === "POST") {
          requests.push({ body: init.body === undefined ? undefined : String(init.body), url })
          return response({ created: true, session: { id: "created-session-123" } })
        }
        return fetchDefaultCreate([])(input, init)
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()

  await effectsSettle()
  const createdId = await state?.sessionCreateStart()
  flush()
  expect(createdId).toBe("created-session-123")
  expect(requests).toHaveLength(1)
  const parsedBody = JSON.parse(requests[0]?.body ?? "{}")
  flush()
  expect(parsedBody.projectId).toBe(projectId)
  expect(parsedBody).not.toHaveProperty("projectPath")
  dispose()
})

test("sessionNewInProject selects a pending project without creating a session", async () => {
  const requests: string[] = []
  const pendingTargets: SessionProjectTarget[] = []
  let newSessionCount = 0
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      fetch: fetchDefaultCreate(requests),
      pendingProjectTargetSet: (target) => pendingTargets.push(target),
      selectedSessionId: () => null,
      sessionNew: () => {
        newSessionCount += 1
      },
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()

  await effectsSettle()
  state?.sessionNewInProject({ kind: "registered", projectId: "sidebar-project" })

  flush()
  expect(pendingTargets).toEqual([{ kind: "registered", projectId: "sidebar-project" }])
  expect(newSessionCount).toBe(1)
  expect(requests.some((request) => request === "POST /api/sessions")).toBe(false)
  expect(state?.sessionCreateStatus()).toBe("idle")
  dispose()
})

test("explicit project row targets replace the active project and wait for shared resources", async () => {
  const bodies: Array<Record<string, unknown>> = []
  const targets: Array<{ kind: string; projectId?: string; projectPath?: string }> = []
  let activeProjectId: string | null = "active-project"
  let activeProjectPath = "/workspace/active"
  let gate = deferredCreate<void>()
  let state: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = sessionTargetSelectorStateCreate({
      accountId: accountIdCreate(),
      activeProjectId: () => activeProjectId,
      activeProjectPath: () => activeProjectPath,
      fetch: async (input, init) => {
        if (String(input) === "/api/sessions" && init?.method === "POST") {
          bodies.push(JSON.parse(String(init.body)))
          return response({ created: true, session: { id: `created-${bodies.length}` } }, { status: 201 })
        }
        return fetchDefaultCreate([])(input, init)
      },
      pendingProjectResourcesWait: async (target) => {
        targets.push(target)
        await gate.promise
      },
      pendingProjectTargetSet: (target) => {
        activeProjectId = target.kind === "registered" ? target.projectId : null
        activeProjectPath = target.kind === "path" ? target.projectPath : "~"
      },
      selectedSessionId: () => null,
      sessionSelect: () => undefined,
    })
    return rootDispose
  })
  flush()
  await effectsSettle()

  const registered = state?.sessionCreateStart({ kind: "registered", projectId: "other-project" })
  await new Promise((resolve) => setTimeout(resolve, 0))
  flush()
  expect(targets).toEqual([{ kind: "registered", projectId: "other-project" }])
  expect(bodies).toHaveLength(0)
  gate.resolve()
  await registered

  flush()
  expect(bodies[0]).toMatchObject({ projectId: "other-project" })
  expect(bodies[0]).not.toHaveProperty("projectPath")

  gate = deferredCreate<void>()
  const pathTarget = state?.sessionCreateStart({ kind: "path", projectPath: "/workspace/path-target" })
  await new Promise((resolve) => setTimeout(resolve, 0))
  flush()
  expect(targets[1]).toEqual({ kind: "path", projectPath: "/workspace/path-target" })
  expect(bodies).toHaveLength(1)
  gate.resolve()
  await pathTarget

  flush()
  expect(bodies[1]).toMatchObject({ projectPath: "/workspace/path-target" })
  expect(bodies[1]).not.toHaveProperty("projectId")
  dispose()
})
