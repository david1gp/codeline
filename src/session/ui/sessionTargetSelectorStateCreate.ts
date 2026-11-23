import { createResultError, type Result } from "@adaptive-ds/result"
import type { Accessor } from "solid-js"
import { createEffect, createMemo, onCleanup, untrack } from "solid-js"
import * as v from "valibot"
import { type AgentDetailResponse, agentDetailResponseSchema } from "../../agents/api/agentDetailResponseSchema.js"
import type { AgentListResponse } from "../../agents/api/agentListResponseSchema.js"
import { agentDetailFetch } from "../../agents/client/agentDetailFetch.js"
import { agentListFetch } from "../../agents/client/agentListFetch.js"
import { type AgentConfiguration, agentConfigurationSchema } from "../../agents/schema/agentConfigurationSchema.js"
import { agentCreateRequestSchema } from "../../agents/schema/agentCreateRequestSchema.js"
import { agentExecutionTargetSchema } from "../../agents/schema/agentExecutionTargetSchema.js"
import { apiErrorResponseSchema } from "../../api/errors/apiErrorResponseSchema.js"
import { providerApiConnectionTestResponseSchema } from "../../providers/api/providerApiConnectionTestResponseSchema.js"
import { providerApiModelsResponseSchema } from "../../providers/api/providerApiModelsResponseSchema.js"
import type { ServerListResponse } from "../../servers/api/serverListResponseSchema.js"
import { serverListFetch } from "../../servers/client/serverListFetch.js"
import type { SessionDetailResponse } from "../api/sessionDetailResponseSchema.js"
import { sessionTargetCreateResponseSchema } from "../api/sessionTargetCreateResponseSchema.js"
import type { SessionExecutionSelection } from "../schema/sessionExecutionSelectionSchema.js"
import { sessionDetailFetch } from "../ui/sessionDetailFetch.js"
import { httpQueryAccountCacheCreate } from "../../ui/httpQueryAccountCacheCreate.js"
import { httpQueryRepresentationResolve } from "../../ui/httpQueryRepresentationResolve.js"
import { httpQueryStateCreate } from "../../ui/httpQueryStateCreate.js"
import type { SessionProjectTarget } from "./sessionProjectTarget.js"
import type { SessionTargetConfigurationView } from "./sessionTargetConfigurationView.js"
import { signalObjectCreate } from "../../ui/signalObjectCreate.js"
import { globalAgentPresetClientCreate } from "../../configuration/client/globalAgentPresetClientCreate.js"
import { globalAgentPresetResourcesResolveForPreset } from "../../configuration/globalAgentPresetResourcesResolve.js"
import { projectAgentsClientCreate } from "../../project/client/projectAgentsClientCreate.js"

type SessionTargetSelectorStatus = "loading" | "ready" | "empty" | "error"
/** Retained-data lifecycle of the server/agent representations backing this selector. */
type SessionTargetSelectorDataStatus = "offline" | "reconciling" | "ready" | "stale"
type SessionTargetSelectorFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
type SessionTargetServer = ServerListResponse["servers"][number]
type SessionTargetAgent = AgentListResponse["agents"][number]
type ConfigurableProvider = "cliproxyapi" | "multisub"
type AgentDetail = AgentDetailResponse["agent"]
type AgentDraft = {
  baseUrl: string
  generation?: AgentConfiguration["generation"]
  model: string
  name: string
  provider: ConfigurableProvider
  role: string
  secretReference: "$CLIPROXYAPI_API_KEY" | "$MULTISUB_API_KEY"
}

/** Typed command identity forwarded to session creation, mirroring the request schema. */
type SessionTargetCommandInvocation = { arguments: string; name: string }
type SessionTargetInstructionOverrides = Readonly<Record<string, string>>
type SessionTargetCreateContext = {
  agentPrompt?: string
  instructionOverrides?: SessionTargetInstructionOverrides
}

type SessionTargetSelectorStateOptions = {
  /** Scopes the shared revision/ETag cache to the signed-in application user. */
  accountId?: Accessor<string | null>
  activeProjectId?: Accessor<string | null>
  activeProjectPath?: Accessor<string | null>
  clientRequestIdCreate?: () => string
  fetch?: SessionTargetSelectorFetch
  isNewSessionRoute?: Accessor<boolean>
  isOnline?: Accessor<boolean>
  pendingProjectResourcesWait?: (target: SessionProjectTarget) => Promise<void>
  pendingProjectTargetSet?: (target: SessionProjectTarget) => void
  /** Legacy callers may supply these; preset sessions do not forward them. */
  pendingExecutionSelection?: Accessor<SessionExecutionSelection | undefined>
  pendingAgentPrompt?: Accessor<string | undefined>
  pendingInstructionOverrides?: Accessor<SessionTargetInstructionOverrides>
  pendingSkillSelection?: Accessor<
    { override: { disabledSkills: string[]; enabledSkills: string[] }; presetName: string } | undefined
  >
  selectedSessionId: Accessor<string | null>
  sessionNew?: () => void
  sessionSelect: (sessionId: string) => void
  storage?: Pick<Storage, "getItem" | "setItem">
}

const agentDraftEmpty = (): AgentDraft => ({
  baseUrl: "",
  model: "",
  name: "",
  provider: "multisub",
  role: "coding",
  secretReference: "$MULTISUB_API_KEY",
})

const sessionTargetSelectionStorageKey = "codeline.session-target-selection"

function sessionTargetSelectionRead(storage: SessionTargetSelectorStateOptions["storage"]): Record<string, string> {
  if (storage === undefined) return {}
  try {
    const value: unknown = JSON.parse(storage.getItem(sessionTargetSelectionStorageKey) ?? "null")
    if (value === null || typeof value !== "object" || Array.isArray(value)) return {}
    return Object.fromEntries(
      Object.entries(value).filter(
        ([serverId, agentId]) => typeof serverId === "string" && typeof agentId === "string",
      ),
    )
  } catch (_error) {
    return {}
  }
}

function sessionTargetSelectionStorageResolve(
  storage: SessionTargetSelectorStateOptions["storage"],
): SessionTargetSelectorStateOptions["storage"] {
  if (storage !== undefined) return storage
  try {
    return globalThis.localStorage
  } catch (_error) {
    return undefined
  }
}

function agentDraftFromDetail(agent: AgentDetail): AgentDraft | null {
  const configuration = agent.configuration
  if (configuration.provider === "deterministic") return null
  return {
    baseUrl: configuration.baseUrl,
    generation: configuration.generation,
    model: configuration.model,
    name: agent.name,
    provider: configuration.provider,
    role: agent.role,
    secretReference: configuration.provider === "multisub" ? "$MULTISUB_API_KEY" : "$CLIPROXYAPI_API_KEY",
  }
}

function agentDraftConfiguration(draft: AgentDraft): AgentConfiguration {
  const generation = draft.generation === undefined ? {} : { generation: draft.generation }
  if (draft.provider === "cliproxyapi") {
    return {
      apiKey: "$CLIPROXYAPI_API_KEY",
      baseUrl: draft.baseUrl,
      model: draft.model,
      provider: draft.provider,
      ...generation,
    }
  }
  return {
    apiKey: "$MULTISUB_API_KEY",
    baseUrl: draft.baseUrl,
    model: draft.model,
    provider: draft.provider,
    ...generation,
  }
}

function apiErrorMessageResolve(body: unknown, fallback: string): string {
  const parsed = v.safeParse(apiErrorResponseSchema, body)
  return parsed.success ? parsed.output.error.message : fallback
}

export function sessionTargetSelectorStateCreate(options: SessionTargetSelectorStateOptions) {
  const fetchImplementation = options.fetch ?? globalThis.fetch
  const clientRequestIdCreate = options.clientRequestIdCreate ?? (() => crypto.randomUUID())
  const storage = sessionTargetSelectionStorageResolve(options.storage)
  const activeProjectId = options.activeProjectId ?? (() => null)
  const activeProjectPath = options.activeProjectPath ?? (() => "~")
  const projectAgentsClient = projectAgentsClientCreate(fetchImplementation)
  const projectAgentsQuery = httpQueryStateCreate({
    enabled: () => options.selectedSessionId() === null && activeProjectId() !== null,
    key: () =>
      options.selectedSessionId() === null && activeProjectId() !== null
        ? `${options.accountId?.() ?? ""}/api/project/agents?project=${encodeURIComponent(activeProjectId()!)}`
        : undefined,
    load: async (_key, signal) => {
      const projectId = untrack(activeProjectId)
      if (projectId === null) return createResultError("projectAgentsList", "Select a project.")
      const result = await projectAgentsClient.list(projectId, signal)
      if (!result.success) return result
      return { ...result, data: { ...result.data, projectId } }
    },
  })
  const savedSelections = sessionTargetSelectionRead(storage)
  const projectAgents = () =>
    options.selectedSessionId() === null && projectAgentsQuery.data()?.projectId === activeProjectId()
      ? projectAgentsQuery.data()
      : undefined
  const selectableAgents = () => {
    const local = projectAgents()
    if (activeProjectId() !== null && local === undefined) return []
    const overrides = (local?.agents ?? []).filter(
      ({ id, enabled, mode }) => local?.projectAgentIds.includes(id) && enabled && mode === "primary",
    )
    const shadowed = new Set(local?.projectAgentIds ?? [])
    return [
      ...agents().filter(({ id }) => !shadowed.has(id)),
      ...overrides.map(({ id, description }) => ({
        id,
        name: description || id,
        parentAgentId: null,
        role: "primary" as const,
        serverId: selectedServerId.get() ?? "",
      })),
    ]
  }
  const selectedServerId = signalObjectCreate<string | null>(null)
  const selectedAgentId = signalObjectCreate<string | null>(null)
  const sessionCreateStatus = signalObjectCreate<"idle" | "creating" | "error">("idle")
  const sessionCreateErrorMessage = signalObjectCreate<string | undefined>(undefined)
  const agentDetail = signalObjectCreate<AgentDetail | null>(null)
  const agentDraft = signalObjectCreate<AgentDraft>(agentDraftEmpty())
  const agentCreateMode = signalObjectCreate(false)
  const configurationErrorMessage = signalObjectCreate<string | null>(null)
  const models = signalObjectCreate<v.InferOutput<typeof providerApiModelsResponseSchema>["models"]>([])
  const modelsStatus = signalObjectCreate<"idle" | "loading" | "success" | "error">("idle")
  const connectionTest = signalObjectCreate<v.InferOutput<typeof providerApiConnectionTestResponseSchema> | null>(null)
  const connectionTestStatus = signalObjectCreate<"idle" | "testing" | "success" | "error">("idle")
  const saveStatus = signalObjectCreate<"idle" | "saving" | "success" | "error">("idle")
  const selectedPresetId = signalObjectCreate<string | null>(null)
  const modelOverride = signalObjectCreate<string | null>(null)
  const presetClient = globalAgentPresetClientCreate(fetchImplementation)
  const presetQuery = httpQueryStateCreate({
    enabled: () => options.selectedSessionId() === null,
    key: () => (options.selectedSessionId() === null ? "/api/global/agent-presets" : undefined),
    load: async () => presetClient.get(),
  })
  const presets = () => presetQuery.data()?.presets ?? []
  const selectedPreset = () => presets().find((preset) => preset.id === selectedPresetId.get()) ?? null
  const selectedModelId = () =>
    modelOverride.get() ??
    selectedPreset()?.modelId ??
    (projectAgents()?.projectAgentIds.includes(selectedAgentId.get() ?? "")
      ? undefined
      : agentDetail.get()?.id === selectedAgentId.get()
        ? agentDetail.get()?.configuration.model
        : undefined) ??
    ""
  const presetAgentUnavailable = () =>
    selectedPreset() !== null && selectedPreset()?.executionAgentId !== selectedAgentId.get()
  const presetSelect = (id: string) => {
    const preset = id === "" ? undefined : presets().find((candidate) => candidate.id === id)
    if (id !== "" && preset === undefined) return
    selectedPresetId.set(id === "" ? null : id)
    modelOverride.set(null)
    if (preset === undefined) return
    const agent = selectableAgents().find((candidate) => candidate.id === preset.executionAgentId)
    if (agent !== undefined) selectedAgentIdSet(agent.id)
    if (agent !== undefined) return
    void (async () => {
      for (const server of servers()) {
        if (server.id === selectedServerId.get()) continue
        const result = await agentListFetch(server.id, { fetch: fetchImplementation })
        if (isDisposed || selectedPresetId.get() !== id) return
        if (!result.success || result.data === undefined) continue
        if (
          !result.data.agents.some(
            (candidate) =>
              candidate.id === preset.executionAgentId &&
              candidate.parentAgentId === null &&
              candidate.role === "primary",
          )
        )
          continue
        selectedServerIdSet(server.id)
        return
      }
    })()
  }

  // The pending create intent keeps one client request id so that a retry after an ambiguous
  // failure stays idempotent on the server until the create succeeds or the target changes.
  let pendingCreateKey: string | null = null
  let pendingCreateRequestId: string | null = null
  let sessionCreateGeneration = 0
  let sessionCreateInFlight: {
    generation: number
    key: string
    promise: Promise<string | null>
  } | null = null
  let latestSessionCreateProject: { explicit: boolean; key: string } | null = null
  let isDisposed = false
  const sessionCreateTargetInvalidate = () => {
    sessionCreateGeneration += 1
    if (sessionCreateStatus.get() === "creating") sessionCreateStatus.set("idle")
    sessionCreateErrorMessage.set(undefined)
  }
  const selectedServerIdSet = (serverId: string | null) => {
    const changed = selectedServerId.get() !== serverId
    selectedServerId.set(serverId)
    if (changed) sessionCreateTargetInvalidate()
  }
  const selectedAgentIdSet = (agentId: string | null) => {
    const changed = selectedAgentId.get() !== agentId
    selectedAgentId.set(agentId)
    if (changed) sessionCreateTargetInvalidate()
  }
  const alternativeAgentSelect = (agentId: string) => {
    if (!selectableAgents().some((agent) => agent.id === agentId)) return
    selectedPresetId.set(null)
    modelOverride.set(null)
    selectedAgentIdSet(agentId)
    agentSelectionPersist(agentId)
    sessionCreateErrorClear()
  }
  const alternativeServerSelect = (serverId: string) => {
    if (!servers().some((server) => server.id === serverId)) return
    selectedPresetId.set(null)
    modelOverride.set(null)
    selectedServerIdSet(serverId)
    sessionCreateErrorClear()
  }
  onCleanup(() => {
    isDisposed = true
  })

  // Reads go through the typed clients and the shared account-scoped revision/ETag cache so a
  // retained representation stays rendered while a revalidation or a failure is reported separately.
  const accountCache = httpQueryAccountCacheCreate(() => options.accountId?.() ?? null)

  const serverQuery = httpQueryStateCreate<ServerListResponse>({
    cache: accountCache.cache,
    key: () => accountCache.keyCreate("/api/servers"),
    load: async (_key, signal) =>
      httpQueryRepresentationResolve(await serverListFetch({ fetch: fetchImplementation, signal })),
  })

  const agentListQuery = httpQueryStateCreate<AgentListResponse>({
    cache: accountCache.cache,
    key: () => {
      const serverId = selectedServerId.get()
      return serverId === null
        ? undefined
        : accountCache.keyCreate(`/api/servers/${encodeURIComponent(serverId)}/agents`)
    },
    load: async (_key, signal) => {
      const serverId = untrack(() => selectedServerId.get()) ?? ""
      return httpQueryRepresentationResolve(await agentListFetch(serverId, { fetch: fetchImplementation, signal }))
    },
  })

  const agentDetailQuery = httpQueryStateCreate<AgentDetailResponse>({
    cache: accountCache.cache,
    key: () => {
      const serverId = selectedServerId.get()
      const agentId = selectedAgentId.get()
      if (
        serverId === null ||
        agentId === null ||
        agentCreateMode.get() ||
        (options.selectedSessionId() === null && projectAgents()?.projectAgentIds.includes(agentId))
      )
        return undefined
      return accountCache.keyCreate(
        `/api/servers/${encodeURIComponent(serverId)}/agents/${encodeURIComponent(agentId)}`,
      )
    },
    load: async (_key, signal) => {
      const serverId = untrack(() => selectedServerId.get()) ?? ""
      const agentId = untrack(() => selectedAgentId.get()) ?? ""
      const result = await agentDetailFetch(serverId, agentId, { fetch: fetchImplementation, signal })
      if (result.success && result.data === undefined) {
        return createResultError("agentDetailFetch", "The selected agent could not be loaded.")
      }
      return httpQueryRepresentationResolve(result as Result<AgentDetailResponse>)
    },
  })

  const servers = createMemo<SessionTargetServer[]>(() => serverQuery.data()?.servers ?? [])
  const agents = createMemo<SessionTargetAgent[]>(() =>
    (agentListQuery.data()?.agents ?? []).filter((agent) => agent.parentAgentId === null && agent.role === "primary"),
  )
  const serverStatus = createMemo<SessionTargetSelectorStatus>(() => {
    const list = serverQuery.data()?.servers
    if (list === undefined) return serverQuery.isError() ? "error" : "loading"
    return list.length === 0 ? "empty" : "ready"
  })
  const agentStatus = createMemo<SessionTargetSelectorStatus>(() => {
    if (selectedServerId.get() === null) {
      const status = serverStatus()
      return status === "ready" ? "loading" : status
    }
    if (agentListQuery.data() === undefined) return agentListQuery.isError() ? "error" : "loading"
    return agents().length > 0 || selectableAgents().length > 0 ? "ready" : "empty"
  })
  const agentDetailStatus = createMemo(() => {
    if (agentDetailQuery.isIdle()) return "idle"
    if (agentDetailQuery.data()?.agent !== undefined) return "ready"
    return agentDetailQuery.isError() ? "error" : "loading"
  })

  createEffect(
    () => [serverQuery.data()?.servers, serverQuery.isError(), serverQuery.errorMessage()] as const,
    ([list, isError, error]) => {
      if (list === undefined) {
        if (!isError) {
          return
        }
        configurationErrorMessage.set(error ?? "Servers could not be loaded.")
        return
      }

      // A retained list stays selectable while its revalidation fails; the stale data status reports it.
      configurationErrorMessage.set(isError ? (error ?? "Servers could not be loaded.") : null)
      if (list.length === 0) {
        untrack(() => selectedServerIdSet(null))
        return
      }
      untrack(() => {
        const current = selectedServerId.get()
        if (current === null || !list.some((server) => server.id === current)) {
          selectedServerIdSet(list[0]?.id ?? null)
        }
      })
    },
  )

  createEffect(
    () => {
      const serverId = selectedServerId.get()
      return serverId === null
        ? ({ serverId } as const)
        : ({
            serverId,
            list: agentListQuery.data()?.agents,
            isError: agentListQuery.isError(),
            error: agentListQuery.errorMessage(),
          } as const)
    },
    (input) => {
      const { serverId } = input
      if (serverId === null) {
        untrack(() => selectedAgentIdSet(null))
        return
      }

      const { list, isError, error } = input
      if (list === undefined) {
        if (!isError) {
          return
        }
        configurationErrorMessage.set(error ?? "Execution agents could not be loaded.")
        return
      }

      configurationErrorMessage.set(isError ? (error ?? "Execution agents could not be loaded.") : null)
      const primaryAgents = list.filter((agent) => agent.parentAgentId === null && agent.role === "primary")
      if (primaryAgents.length === 0) {
        const localPrimaries = untrack(selectableAgents)
        if (localPrimaries.length > 0) {
          untrack(() => selectedAgentIdSet(localPrimaries[0]?.id ?? null))
          agentCreateMode.set(false)
          return
        }
        untrack(() => selectedAgentIdSet(null))
        agentCreateMode.set(true)
        agentDraft.set(agentDraftEmpty())
        return
      }
      untrack(() => {
        const current = selectedAgentId.get()
        const saved = savedSelections[serverId]
        if (
          current === null ||
          ![...primaryAgents, ...(projectAgents()?.agents ?? [])].some((agent) => agent.id === current)
        ) {
          selectedAgentIdSet(
            (saved !== undefined && primaryAgents.some((agent) => agent.id === saved) ? saved : primaryAgents[0]?.id) ??
              null,
          )
        }
        agentCreateMode.set(false)
      })
    },
  )

  createEffect(
    () => [selectedPreset(), selectableAgents()] as const,
    ([preset, available]) => {
      if (preset === null || available.length === 0 || untrack(selectedAgentId.get) === preset.executionAgentId) return
      if (available.some((agent) => agent.id === preset.executionAgentId)) {
        untrack(() => selectedAgentIdSet(preset.executionAgentId))
      }
    },
  )

  createEffect(
    () => {
      if (options.selectedSessionId() !== null || activeProjectId() === null || projectAgents() === undefined) return
      return selectableAgents()
    },
    (available) => {
      if (available === undefined || available.length === 0) return
      if (untrack(agentCreateMode.get)) {
        agentCreateMode.set(false)
      }
      if (!available.some(({ id }) => id === untrack(selectedAgentId.get))) {
        untrack(() => selectedAgentIdSet(available[0]?.id ?? null))
      }
    },
  )

  createEffect(
    () => {
      if (
        selectedServerId.get() === null ||
        selectedAgentId.get() === null ||
        agentCreateMode.get() ||
        (options.selectedSessionId() === null && projectAgents()?.projectAgentIds.includes(selectedAgentId.get() ?? ""))
      )
        return undefined
      return {
        detail: agentDetailQuery.data()?.agent,
        isError: agentDetailQuery.isError(),
        error: agentDetailQuery.errorMessage(),
      }
    },
    (state) => {
      if (state === undefined) {
        agentDetail.set(null)
        return
      }
      const { detail, isError, error } = state
      if (detail === undefined) {
        if (!isError) {
          return
        }
        configurationErrorMessage.set(error ?? "The selected agent could not be loaded.")
        return
      }

      agentDetail.set(detail)
      const draft = agentDraftFromDetail(detail)
      if (draft !== null) agentDraft.set(draft)
      configurationErrorMessage.set(
        draft === null
          ? "Deterministic agents can be selected, but only Multisub and CLIProxyAPI agents can be edited here."
          : null,
      )
    },
  )

  // The persisted target of an opened session is read through the typed session client and the
  // shared account-scoped revision/ETag cache, so a retained shell restores the selection at once.
  const sessionDetailQuery = httpQueryStateCreate<SessionDetailResponse>({
    cache: accountCache.cache,
    key: () => {
      const sessionId = options.selectedSessionId()
      return sessionId === null ? undefined : accountCache.keyCreate(`/api/sessions/${encodeURIComponent(sessionId)}`)
    },
    load: async (_key, signal) =>
      httpQueryRepresentationResolve(
        await sessionDetailFetch(untrack(() => options.selectedSessionId()) ?? "", {
          fetch: fetchImplementation,
          signal,
        }),
      ),
  })

  createEffect(sessionDetailQuery.data, (detail) => {
    // A failed or pending read leaves the pending selection usable instead of clearing it.
    if (detail === undefined || isDisposed) return
    untrack(() => {
      selectedServerIdSet(detail.session.serverId)
      selectedAgentIdSet(detail.session.primaryAgentId)
    })
  })

  const pendingTarget = () => {
    const result = v.safeParse(agentExecutionTargetSchema, {
      agentId: selectedAgentId.get() ?? "",
      serverId: selectedServerId.get() ?? "",
    })
    return result.success ? result.output : null
  }

  // Preset and model choices participate in the create key so retrying a changed
  // selection cannot replay an earlier session creation.
  const pendingResourceSelectionKey = () =>
    JSON.stringify({
      globalAgentPresetId: selectedPresetId.get(),
      modelId: selectedModelId(),
    })

  const pendingCreateContext = (): SessionTargetCreateContext => {
    const prompt = options.pendingAgentPrompt?.()
    const overrides = options.pendingInstructionOverrides?.() ?? {}
    return {
      ...(prompt === undefined ? {} : { agentPrompt: prompt }),
      ...(Object.keys(overrides).length === 0 ? {} : { instructionOverrides: overrides }),
    }
  }

  const pendingCreateContextKey = () => {
    const context = pendingCreateContext()
    return JSON.stringify({
      ...(context.agentPrompt === undefined ? {} : { agentPrompt: context.agentPrompt }),
      ...(context.instructionOverrides === undefined
        ? {}
        : {
            instructionOverrides: Object.fromEntries(
              Object.entries(context.instructionOverrides).sort(([left], [right]) => left.localeCompare(right)),
            ),
          }),
    })
  }

  const sessionCreateProjectResolve = (target?: SessionProjectTarget) => {
    if (target?.kind === "registered") return { projectId: target.projectId, projectPath: undefined }
    if (target?.kind === "path") return { projectId: null, projectPath: target.projectPath }
    const projectId = activeProjectId()
    return { projectId, projectPath: projectId === null ? activeProjectPath() : undefined }
  }

  const sessionCreateProjectKeyResolve = (project: { projectId: string | null; projectPath?: string | null }) =>
    `${project.projectId ?? ""}\u0000${project.projectPath ?? ""}`

  // A command is part of the create request body, so it participates in the create key.
  // Two different commands must never replay one another's idempotent create response.
  const sessionCreateKeyResolve = (
    target: { agentId: string; serverId: string },
    project: { projectId: string | null; projectPath?: string | null },
    command?: SessionTargetCommandInvocation,
  ) =>
    `${target.serverId}/${target.agentId}/${project.projectId ?? ""}/${project.projectPath ?? ""}/${pendingResourceSelectionKey()}/${pendingCreateContextKey()}/${
      command === undefined ? "" : JSON.stringify(command)
    }`

  const pendingCreateRequestIdResolve = (
    target: { agentId: string; serverId: string },
    project: { projectId: string | null; projectPath?: string | null },
    command?: SessionTargetCommandInvocation,
  ) => {
    const key = sessionCreateKeyResolve(target, project, command)
    if (pendingCreateKey !== key || pendingCreateRequestId === null) {
      pendingCreateKey = key
      pendingCreateRequestId = clientRequestIdCreate()
    }
    return pendingCreateRequestId
  }

  const sessionCreateErrorClear = () => {
    if (sessionCreateStatus.get() === "error") sessionCreateStatus.set("idle")
    sessionCreateErrorMessage.set(undefined)
  }

  const configurationOperationReset = () => {
    configurationErrorMessage.set(null)
    models.set([])
    modelsStatus.set("idle")
    connectionTest.set(null)
    connectionTestStatus.set("idle")
    if (saveStatus.get() !== "saving") saveStatus.set("idle")
  }

  const agentDraftChange = (change: Partial<AgentDraft>) => {
    agentDraft.set({ ...agentDraft.get(), ...change })
    configurationOperationReset()
  }

  const agentSelectionPersist = (agentId: string) => {
    const serverId = selectedServerId.get()
    if (serverId === null) return
    savedSelections[serverId] = agentId
    try {
      storage?.setItem(sessionTargetSelectionStorageKey, JSON.stringify(savedSelections))
    } catch (_error) {
      // The in-memory selection remains useful when browser storage is unavailable.
    }
  }

  const agentConfigurationParse = () => {
    const result = v.safeParse(agentConfigurationSchema, agentDraftConfiguration(agentDraft.get()))
    if (result.success) return result.output
    configurationErrorMessage.set("Enter a valid base URL and model before contacting the provider.")
    return null
  }

  const providerRequestStart = async (operation: "models" | "connection-test") => {
    const serverId = selectedServerId.get()
    const configuration = agentConfigurationParse()
    if (serverId === null || configuration === null || isDisposed) return

    configurationErrorMessage.set(null)
    if (operation === "models") modelsStatus.set("loading")
    if (operation === "connection-test") connectionTestStatus.set("testing")
    const selectedId = agentCreateMode.get() ? null : selectedAgentId.get()
    const agentPath = selectedId === null ? "agents" : `agents/${encodeURIComponent(selectedId)}`
    try {
      const response = await fetchImplementation(
        `/api/servers/${encodeURIComponent(serverId)}/${agentPath}/${operation}`,
        {
          body: JSON.stringify({ configuration }),
          headers: { "content-type": "application/json" },
          method: "POST",
        },
      )
      const body: unknown = await response.json()
      if (isDisposed) return
      if (operation === "models") {
        const parsed = v.safeParse(providerApiModelsResponseSchema, body)
        if (!response.ok || !parsed.success) {
          configurationErrorMessage.set(apiErrorMessageResolve(body, "Models could not be discovered."))
          modelsStatus.set("error")
          return
        }
        models.set(parsed.output.models)
        modelsStatus.set("success")
        return
      }

      const parsed = v.safeParse(providerApiConnectionTestResponseSchema, body)
      if (!response.ok || !parsed.success) {
        configurationErrorMessage.set(apiErrorMessageResolve(body, "The provider connection test failed."))
        connectionTestStatus.set("error")
        return
      }
      connectionTest.set(parsed.output)
      connectionTestStatus.set(parsed.output.ok ? "success" : "error")
      if (!parsed.output.ok) {
        configurationErrorMessage.set(`The provider is reachable, but model ${parsed.output.model} is unavailable.`)
      }
    } catch (_error) {
      if (isDisposed) return
      configurationErrorMessage.set("The provider request failed. Check the connection and try again.")
      if (operation === "models") modelsStatus.set("error")
      if (operation === "connection-test") connectionTestStatus.set("error")
    }
  }

  const agentSave = async () => {
    const serverId = selectedServerId.get()
    if (serverId === null || saveStatus.get() === "saving" || isDisposed) return
    const draft = agentDraft.get()
    const request = v.safeParse(agentCreateRequestSchema, {
      configuration: agentDraftConfiguration(draft),
      name: draft.name,
      role: draft.role,
    })
    if (!request.success) {
      configurationErrorMessage.set("Complete the name, role, base URL, and model with valid values before saving.")
      saveStatus.set("error")
      return
    }

    const selectedId = agentCreateMode.get() ? null : selectedAgentId.get()
    if (selectedId === null && !agentCreateMode.get()) return
    const path =
      selectedId === null
        ? `/api/servers/${encodeURIComponent(serverId)}/agents`
        : `/api/servers/${encodeURIComponent(serverId)}/agents/${encodeURIComponent(selectedId)}`
    saveStatus.set("saving")
    configurationErrorMessage.set(null)
    try {
      const response = await fetchImplementation(path, {
        body: JSON.stringify(request.output),
        headers: { "content-type": "application/json" },
        method: selectedId === null ? "POST" : "PATCH",
      })
      const body: unknown = await response.json()
      if (isDisposed) return
      const parsed = v.safeParse(agentDetailResponseSchema, body)
      if (!response.ok || !parsed.success) {
        configurationErrorMessage.set(apiErrorMessageResolve(body, "The agent configuration could not be saved."))
        saveStatus.set("error")
        return
      }
      selectedAgentIdSet(parsed.output.agent.id)
      agentDetail.set(parsed.output.agent)
      agentCreateMode.set(false)
      const savedDraft = agentDraftFromDetail(parsed.output.agent)
      if (savedDraft !== null) agentDraft.set(savedDraft)
      saveStatus.set("success")
      agentListQuery.refresh()
      agentDetailQuery.refresh()
    } catch (_error) {
      if (!isDisposed) {
        configurationErrorMessage.set("The agent configuration could not be saved. Check the connection and try again.")
        saveStatus.set("error")
      }
    }
  }

  const targetQueries = [serverQuery, agentListQuery, agentDetailQuery] as const

  const targetRevalidate = () => {
    for (const query of targetQueries) query.refresh()
    projectAgentsQuery.refresh()
  }

  /**
   * Retained-data lifecycle of the selector representations. Retained rows stay rendered while a
   * revalidation is in flight (`reconciling`) or failed (`stale`); offline wins over both because
   * no revalidation can settle without a network.
   */
  const dataStatus = (): SessionTargetSelectorDataStatus => {
    if (options.isOnline?.() === false) return "offline"
    const hasRetained = servers().length > 0 || agents().length > 0
    if (targetQueries.some((query) => query.isError())) return hasRetained ? "stale" : "reconciling"
    if (hasRetained && targetQueries.some((query) => query.isLoading() && query.data() !== undefined))
      return "reconciling"
    if (!hasRetained && targetQueries.some((query) => query.isLoading())) return "reconciling"
    return "ready"
  }

  const configurationStatus = createMemo<SessionTargetConfigurationView["status"]>(() => {
    const server = serverStatus()
    if (server === "loading") return "loading"
    if (server === "error") return "server-error"
    if (server === "empty") return "no-server"
    const agent = agentStatus()
    const detail = agentDetailStatus()
    if (agent === "loading" || detail === "loading") return "loading"
    if (agent === "error" || detail === "error") return "agent-error"
    return agent === "empty" ? "no-agent" : "ready"
  })
  const configurationReadiness = (): SessionTargetConfigurationView => {
    const retry = () => {
      if (serverStatus() === "error" || serverStatus() === "empty") {
        serverQuery.retry()
        return
      }
      if (agentStatus() === "error" || agentStatus() === "empty") {
        agentListQuery.retry()
        return
      }
      if (agentDetailStatus() === "error") agentDetailQuery.retry()
    }

    return {
      get agents() {
        return agents()
      },
      agentCreateBegin: () => {
        if (selectedServerId.get() === null) return
        agentCreateMode.set(true)
        agentDraft.set(agentDraftEmpty())
        configurationOperationReset()
      },
      agentSelect: (agentId: string) => {
        if (!agents().some((agent) => agent.id === agentId)) return
        agentCreateMode.set(false)
        selectedAgentIdSet(agentId)
        agentSelectionPersist(agentId)
        configurationOperationReset()
        sessionCreateErrorClear()
      },
      get connectionTest() {
        return connectionTest.get()
      },
      connectionTestStart: () => providerRequestStart("connection-test"),
      get connectionTestStatus() {
        return connectionTestStatus.get()
      },
      get draft() {
        return agentDraft.get()
      },
      draftBaseUrlChange: (baseUrl: string) => agentDraftChange({ baseUrl }),
      draftModelChange: (model: string) => agentDraftChange({ model }),
      draftNameChange: (name: string) => agentDraftChange({ name }),
      draftProviderChange: (provider: ConfigurableProvider) => {
        agentDraftChange({
          provider,
          secretReference: provider === "multisub" ? "$MULTISUB_API_KEY" : "$CLIPROXYAPI_API_KEY",
        })
      },
      draftRoleChange: (role: string) => agentDraftChange({ role }),
      get errorMessage() {
        return configurationErrorMessage.get()
      },
      get isConfigurableAgent() {
        return (
          agentCreateMode.get() ||
          agentDetail.get()?.configuration.provider === "cliproxyapi" ||
          agentDetail.get()?.configuration.provider === "multisub"
        )
      },
      get isCreatingAgent() {
        return agentCreateMode.get()
      },
      get models() {
        return models.get()
      },
      modelsDiscover: () => providerRequestStart("models"),
      get modelsStatus() {
        return modelsStatus.get()
      },
      retry,
      save: agentSave,
      get saveStatus() {
        return saveStatus.get()
      },
      get selectedAgentId() {
        return selectedAgentId.get()
      },
      get selectedServerId() {
        return selectedServerId.get()
      },
      serverSelect: (serverId: string) => {
        if (!servers().some((server) => server.id === serverId)) return
        selectedServerIdSet(serverId)
        configurationOperationReset()
        sessionCreateErrorClear()
      },
      get servers() {
        return servers()
      },
      sessionCreateStart,
      sessionCreateErrorMessage: sessionCreateErrorMessage.get() ?? null,
      get sessionCreateStatus() {
        return sessionCreateStatus.get()
      },
      get status() {
        return configurationStatus()
      },
    }
  }

  const sessionCreateStart = (
    projectTarget?: SessionProjectTarget,
    command?: SessionTargetCommandInvocation,
  ): Promise<string | null> => {
    if (projectTarget !== undefined) options.pendingProjectTargetSet?.(projectTarget)
    const target = pendingTarget()
    const project = sessionCreateProjectResolve(projectTarget)
    if (
      target === null ||
      isDisposed ||
      (projectTarget === undefined &&
        activeProjectId() !== null &&
        !selectableAgents().some(({ id }) => id === target.agentId))
    )
      return Promise.resolve(null)
    if (presetAgentUnavailable()) {
      sessionCreateErrorMessage.set("The preset execution agent is not available on this server.")
      sessionCreateStatus.set("error")
      return Promise.resolve(null)
    }
    if (selectedPreset() !== null && selectedModelId().trim() === "") {
      sessionCreateErrorMessage.set("Enter a model for this preset before creating a conversation.")
      sessionCreateStatus.set("error")
      return Promise.resolve(null)
    }
    if (project.projectId === null && (project.projectPath === null || project.projectPath === undefined)) {
      sessionCreateErrorMessage.set("Select a project before creating a conversation.")
      sessionCreateStatus.set("error")
      return Promise.resolve(null)
    }

    const projectKey = sessionCreateProjectKeyResolve(project)
    if (latestSessionCreateProject?.key !== projectKey) {
      if (latestSessionCreateProject !== null) sessionCreateTargetInvalidate()
      latestSessionCreateProject = { explicit: projectTarget !== undefined, key: projectKey }
    }
    const key = sessionCreateKeyResolve(target, project, command)
    const generation = sessionCreateGeneration
    const existing = sessionCreateInFlight
    if (existing?.key === key && existing.generation === generation) return existing.promise

    const requiresNewSessionRoute =
      options.isNewSessionRoute !== undefined && (options.isNewSessionRoute() || options.sessionNew !== undefined)
    sessionCreateStatus.set("creating")
    let taskCancelled = false
    const sessionCreateIsCurrent = () => {
      const currentTarget = pendingTarget()
      return (
        !isDisposed &&
        !taskCancelled &&
        sessionCreateInFlight?.promise === task &&
        sessionCreateGeneration === generation &&
        options.selectedSessionId() === null &&
        currentTarget?.agentId === target.agentId &&
        currentTarget.serverId === target.serverId &&
        sessionCreateKeyResolve(target, project, command) === key &&
        latestSessionCreateProject?.key === projectKey &&
        (latestSessionCreateProject.explicit && options.pendingProjectTargetSet === undefined
          ? true
          : sessionCreateProjectKeyResolve(sessionCreateProjectResolve()) === projectKey) &&
        (!requiresNewSessionRoute || options.isNewSessionRoute?.() === true)
      )
    }
    // Register before navigation: entering /new can synchronously trigger the automatic-create effect.
    const task = Promise.resolve().then(async () => {
      if (taskCancelled) return null
      try {
        if (projectTarget !== undefined && options.pendingProjectResourcesWait !== undefined) {
          await options.pendingProjectResourcesWait(projectTarget)
          if (!sessionCreateIsCurrent()) return null
        }
        const clientRequestId = pendingCreateRequestIdResolve(target, project, command)
        const createContext = pendingCreateContext()
        const response = await fetchImplementation("/api/sessions", {
          body: JSON.stringify({
            clientRequestId,
            // Command identity is validated and expanded on the server, which captures
            // the resulting agent/model/subtask overrides in the immutable selection.
            ...(command === undefined ? {} : { command }),
            ...(selectedPresetId.get() === null ? {} : { globalAgentPresetId: selectedPresetId.get() }),
            ...(selectedModelId() === "" ? {} : { modelId: selectedModelId() }),
            ...(createContext.agentPrompt === undefined ? {} : { agentPrompt: createContext.agentPrompt }),
            ...(createContext.instructionOverrides === undefined
              ? {}
              : { instructionOverrides: createContext.instructionOverrides }),
            primaryAgentId: target.agentId,
            ...(project.projectId === null ? {} : { projectId: project.projectId }),
            ...(project.projectPath === null || project.projectPath === undefined
              ? {}
              : { projectPath: project.projectPath }),
            serverId: target.serverId,
            title: "New session",
          }),
          headers: { "content-type": "application/json" },
          method: "POST",
        })
        const body: unknown = await response.json()
        if (!sessionCreateIsCurrent()) return null
        const parsed = v.safeParse(sessionTargetCreateResponseSchema, body)
        if (!response.ok || !parsed.success) {
          sessionCreateErrorMessage.set(
            apiErrorMessageResolve(
              body,
              "The conversation could not be created. Check the selected agent and try again.",
            ),
          )
          sessionCreateStatus.set("error")
          return null
        }
        pendingCreateKey = null
        pendingCreateRequestId = null
        sessionCreateErrorMessage.set(undefined)
        options.sessionSelect(parsed.output.session.id)
        sessionCreateStatus.set("idle")
        return parsed.output.session.id
      } catch (_error) {
        if (sessionCreateIsCurrent()) {
          sessionCreateErrorMessage.set("The conversation could not be created. Check the connection and try again.")
          sessionCreateStatus.set("error")
        }
        return null
      }
    })
    sessionCreateInFlight = { generation, key, promise: task }
    void task.finally(() => {
      if (sessionCreateInFlight?.promise !== task) return
      sessionCreateInFlight = null
      if (!isDisposed && sessionCreateStatus.get() === "creating") sessionCreateStatus.set("idle")
    })
    try {
      options.sessionNew?.()
    } catch (error) {
      if (sessionCreateInFlight?.promise === task) {
        taskCancelled = true
        sessionCreateInFlight = null
        sessionCreateGeneration += 1
        sessionCreateStatus.set("idle")
      }
      throw error
    }
    return task
  }

  const sessionNewInProject = (projectTarget: SessionProjectTarget) => {
    options.pendingProjectTargetSet?.(projectTarget)
    options.sessionNew?.()
  }

  // Entering /new no longer creates a session on its own. The pre-session workspace must
  // stay mutable so the preset and model can be resolved before creation, and a
  // session created eagerly here would capture an immutable default selection instead.
  return {
    agents: selectableAgents,
    alternativeAgentSelect,
    alternativeServerSelect,
    agentSelect: (agentId: string) => {
      if (!selectableAgents().some((agent) => agent.id === agentId)) return
      agentCreateMode.set(false)
      selectedAgentIdSet(agentId)
      agentSelectionPersist(agentId)
      configurationOperationReset()
      sessionCreateErrorClear()
    },
    agentsReload: () => {
      agentListQuery.refresh()
    },
    agentStatus: () => agentStatus(),
    dataStatus,
    canCreateSession: () =>
      pendingTarget() !== null &&
      (activeProjectId() === null || projectAgents() !== undefined) &&
      (activeProjectId() === null || selectableAgents().some(({ id }) => id === selectedAgentId.get())) &&
      !presetAgentUnavailable() &&
      (selectedPreset() === null || selectedModelId().trim() !== "") &&
      (activeProjectId() !== null || activeProjectPath() !== null) &&
      sessionCreateStatus.get() !== "creating",
    configurationReadiness,
    isCreatingSession: () => sessionCreateStatus.get() === "creating",
    pendingTarget,
    presets,
    allowedGlobalCommandNames: (discoveredNames: readonly string[]) => {
      const preset = selectedPreset()
      const document = presetQuery.data()
      if (preset === null || document === undefined) return undefined
      return globalAgentPresetResourcesResolveForPreset(document, "commands", preset.id, discoveredNames) ?? []
    },
    presetStatus: () =>
      presetQuery.isError() ? ("error" as const) : presetQuery.isLoading() ? ("loading" as const) : ("ready" as const),
    presetErrorMessage: () => presetQuery.errorMessage(),
    presetRetry: () => presetQuery.retry(),
    projectAgentsErrorMessage: () => (activeProjectId() === null ? null : projectAgentsQuery.errorMessage()),
    projectAgentsRetry: () => projectAgentsQuery.retry(),
    selectedPresetId: selectedPresetId.get,
    presetAgentUnavailable,
    presetSelect,
    selectedModelId,
    modelChange: (model: string) => {
      modelOverride.set(model)
      sessionCreateTargetInvalidate()
    },
    selectedAgentId: selectedAgentId.get,
    selectedAgentName: () =>
      selectableAgents().find((agent) => agent.id === selectedAgentId.get())?.name ?? "Local execution agent",
    selectedSessionId: options.selectedSessionId,
    selectedServerId: selectedServerId.get,
    servers: () => servers(),
    serverSelect: (serverId: string) => {
      if (!servers().some((server) => server.id === serverId)) return
      selectedServerIdSet(serverId)
      configurationOperationReset()
      sessionCreateErrorClear()
    },
    serversReload: () => {
      serverQuery.refresh()
    },
    serverStatus: () => serverStatus(),
    targetRevalidate,
    sessionNew: options.sessionNew,
    sessionNewInProject,
    sessionCreateStart,
    sessionCreateErrorMessage: sessionCreateErrorMessage.get,
    sessionCreateStatus: sessionCreateStatus.get,
  }
}

export type SessionTargetSelectorState = ReturnType<typeof sessionTargetSelectorStateCreate>
