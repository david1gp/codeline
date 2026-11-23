import { flush } from "solid-js"
import { expect, mock, test } from "bun:test"
import * as solidRuntime from "solid-js"
import { createRoot } from "solid-js"
import type { GlobalAgentPresetDocument } from "../../../src/configuration/globalAgentPresetDocumentSchema.js"
import type { ProviderApiAgentsResponse } from "../../../src/providers/api/providerApiAgentsResponseSchema.js"

type DragConfig = {
  dragHandle?: string
  draggable: (child: HTMLElement) => boolean
  onDragstart: () => void
  onTransfer: (data: never) => void
  onDragend: (data: never) => void
}
const dragConfigs = new Map<object, DragConfig>()
mock.module("@formkit/drag-and-drop", () => ({
  dragAndDrop: ({ parent, config }: { parent: object; config: DragConfig }) => {
    dragConfigs.set(parent, config)
  },
  tearDown: (parent: object) => {
    dragConfigs.delete(parent)
  },
  parents: new Map(),
}))
const { globalAgentPresetEditorStateCreate } = await import(
  "../../../src/configuration/ui/globalAgentPresetEditorStateCreate.js"
)
const { globalAgentPresetClientCreate } = await import(
  "../../../src/configuration/client/globalAgentPresetClientCreate.js"
)
const { globalAgentPresetDocumentDefaults } = await import(
  "../../../src/configuration/globalAgentPresetDocumentDefaults.js"
)
const agentsClient = {
  list: async () => ({
    success: true as const,
    data: {
      agents: [
        { id: "reviewer", enabled: true, mode: "subagent" as const },
        { id: "disabled", enabled: false, mode: "subagent" as const },
        { id: "primary", enabled: true, mode: "primary" as const, provider: "multisub", model: "gpt-6" },
      ],
    } as ProviderApiAgentsResponse,
  }),
}
const catalogs = {} as never
const catalogFetch = async () =>
  ({
    success: true as const,
    data: {
      status: 200 as const,
      data: {
        revision: "1",
        providers: [
          {
            id: "multisub",
            name: "Multisub",
            enabled: true,
            models: [
              { id: "gpt-6", name: "GPT 6", providerId: "multisub", selectable: true },
              { id: "hidden", name: "Hidden", providerId: "multisub", selectable: false },
            ],
          },
        ],
      },
    },
  }) as never
const presetState = (
  client: ReturnType<typeof globalAgentPresetClientCreate>,
  agents = agentsClient,
  models = catalogFetch,
) => globalAgentPresetEditorStateCreate(undefined, client, catalogs, agents, models)
const presetCreate = async (state: ReturnType<typeof presetState>) => {
  await state.entryCreate()
  await state.entryRename()
}
const resourceCatalogs = {
  skills: { list: async () => ({ success: true as const, data: { skills: ["review", "future"] } }) },
  commands: { list: async () => ({ success: true as const, data: { commands: ["test", "build"] } }) },
} as never

function fixture() {
  let persisted: GlobalAgentPresetDocument = globalAgentPresetDocumentDefaults()
  let fail = false
  const requests: string[] = []
  const client = globalAgentPresetClientCreate(async (input, init) => {
    requests.push(`${init?.method} ${input}`)
    if (init?.method === "PUT") {
      if (fail) return Response.json({ error: { code: "bad_request", message: "Save failed" } }, { status: 400 })
      persisted = JSON.parse(init.body as string)
    }
    return Response.json(persisted)
  })
  return {
    client,
    requests,
    get: () => persisted,
    fail: (value: boolean) => {
      fail = value
    },
  }
}

test("set editor persists named sets, default selection and overlapping memberships without deleting resources", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: globalAgentPresetEditorStateCreate("tools", server.client) }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    flush()
    expect(state.selectedNames()).toContain("bash")
    flush()
    await state.membershipChange("bash", false)
    flush()
    expect(state.selectedNames()).not.toContain("bash")
    expect(server.get().categories.tools.sets[0]?.includeNewResources).toBe(false)
    flush()
    await state.entryCreate()
    const second = state.activeSet()!
    flush()
    await state.membershipChange("read", true)
    flush()
    expect(server.get().categories.tools.sets[0]?.resourceNames).toContain("read")
    expect(state.selectedId()).toBe(second.id)
    flush()
    await state.defaultChoose()
    flush()
    expect(server.get().categories.tools.defaultSetId).toBe(second.id)
    flush()
    await state.entryDelete()
    flush()
    expect(state.error()).toContain("Choose another default")
    state.select("default-tools")
    flush()
    await state.entryDelete()
    flush()
    expect(server.get().categories.tools.sets).toHaveLength(1)
    expect(server.requests).toContain("PUT /api/global/agent-presets")
  } finally {
    root.dispose()
    flush()
  }
})

test("preset editor persists multiple set references, individual subagents and baseline fields; failed writes keep state", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: presetState(server.client) }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    await presetCreate(state)
    state.nameInput({ currentTarget: { value: "Review" } } as never)
    flush()
    state.agentInput({ currentTarget: { value: "primary" } } as never)
    flush()
    state.modelInput({ currentTarget: { value: "multisub/gpt-6" } } as never)
    flush()
    await state.entryRename()
    flush()
    await state.presetMembershipChange("skillSetIds", "default-skills", true)
    flush()
    await state.presetMembershipChange("toolSetIds", "default-tools", true)
    flush()
    await state.presetMembershipChange("subagentNames", "reviewer", true)
    flush()
    await state.presetMembershipChange("subagentNames", "reviewer", true)
    flush()
    expect(state.activePreset()).toMatchObject({
      name: "Review",
      executionAgentId: "primary",
      modelId: "multisub/gpt-6",
      subagentNames: ["reviewer"],
      skillSetIds: ["default-skills"],
      toolSetIds: ["default-tools"],
    })
    server.fail(true)
    flush()
    await state.presetMembershipChange("skillSetIds", "default-skills", false)
    flush()
    expect(state.error()).toBe("Save failed")
    expect(state.activePreset()?.skillSetIds).toEqual(["default-skills"])
    server.fail(false)
    flush()
    await state.entryDelete()
    flush()
    expect(server.get().presets).toEqual([])
  } finally {
    root.dispose()
    flush()
  }
})

test("new presets prefill a selectable catalog model and primary agent without storing a placeholder", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: presetState(server.client) }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    flush()
    await state.entryCreate()
    flush()
    expect(state.executionAgentId()).toBe("primary")
    expect(state.modelId()).toBe("multisub/gpt-6")
    expect(state.modelOptions()).toEqual([{ id: "multisub/gpt-6", label: "Multisub / GPT 6", providerId: "multisub" }])
    expect(server.get().presets).toEqual([])
    flush()
    await state.entryRename()
    flush()
    expect(server.get().presets[0]).toMatchObject({ executionAgentId: "primary", modelId: "multisub/gpt-6" })
  } finally {
    root.dispose()
    flush()
  }
})

test("unavailable agent or model keeps a required draft unsaved until valid choices are selected", async () => {
  const server = fixture()
  const unavailableAgents = { list: async () => ({ success: true as const, data: { agents: [] } }) }
  const unavailableCatalog = async () =>
    ({ success: false as const, op: "providerCatalogFetch", errorMessage: "Catalog unavailable" }) as never
  const root = createRoot((dispose) => ({
    dispose,
    state: presetState(server.client, unavailableAgents, unavailableCatalog),
  }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    flush()
    await state.entryCreate()
    flush()
    expect(state.fieldsValid()).toBe(false)
    expect(state.executionAgentId()).toBe("")
    expect(state.modelId()).toBe("")
    expect(state.catalogError()).toBe("Catalog unavailable")
    flush()
    await state.entryRename()
    flush()
    expect(server.get().presets).toEqual([])
    expect(server.requests.filter((request) => request.startsWith("PUT"))).toEqual([])
    flush()
    await state.presetMembershipChange("toolSetIds", "default-tools", true)
    flush()
    expect(server.get().presets).toEqual([])
    state.agentInput({ currentTarget: { value: "made-up" } } as never)
    flush()
    state.modelInput({ currentTarget: { value: "default" } } as never)
    flush()
    expect(state.fieldsValid()).toBe(false)
  } finally {
    root.dispose()
    flush()
  }
})

test("preset creation and subsequent edits retain explicitly chosen agent, model and set memberships", async () => {
  const server = fixture()
  const choices = {
    list: async () => ({
      success: true as const,
      data: {
        agents: [
          { id: "first", enabled: true, mode: "primary" as const, provider: "multisub", model: "one" },
          { id: "second", enabled: true, mode: "primary" as const, provider: "multisub", model: "two" },
        ],
      },
    }),
  }
  const models = async () =>
    ({
      success: true as const,
      data: {
        status: 200 as const,
        data: {
          revision: "1",
          providers: [
            {
              id: "multisub",
              name: "Multisub",
              enabled: true,
              models: [
                { id: "one", name: "One", providerId: "multisub", selectable: true },
                { id: "two", name: "Two", providerId: "multisub", selectable: true },
              ],
            },
          ],
        },
      },
    }) as never
  const root = createRoot((dispose) => ({ dispose, state: presetState(server.client, choices, models) }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    flush()
    await state.entryCreate()
    state.agentInput({ currentTarget: { value: "second" } } as never)
    flush()
    state.modelInput({ currentTarget: { value: "multisub/two" } } as never)
    flush()
    await state.entryRename()
    flush()
    await state.presetMembershipChange("skillSetIds", "default-skills", true)
    flush()
    expect(server.get().presets[0]).toMatchObject({
      executionAgentId: "second",
      modelId: "multisub/two",
      skillSetIds: ["default-skills"],
    })
    state.agentInput({ currentTarget: { value: "first" } } as never)
    flush()
    state.modelInput({ currentTarget: { value: "multisub/one" } } as never)
    flush()
    await state.entryRename()
    flush()
    expect(server.get().presets[0]).toMatchObject({
      executionAgentId: "first",
      modelId: "multisub/one",
      skillSetIds: ["default-skills"],
    })
  } finally {
    root.dispose()
    flush()
  }
})

test("preset model choices follow the execution agent provider and reject incompatible or unavailable selections", async () => {
  const server = fixture()
  const choices = {
    list: async () => ({
      success: true as const,
      data: {
        agents: [
          { id: "alpha", enabled: true, mode: "primary" as const, provider: "cliproxyapi", model: "a" },
          { id: "beta", enabled: true, mode: "primary" as const, provider: "multisub", model: "b" },
          { id: "offline", enabled: true, mode: "primary" as const, provider: "missing", model: "nope" },
          { id: "unresolved", enabled: true, mode: "primary" as const },
        ],
      },
    }),
  }
  const models = async () =>
    ({
      success: true as const,
      data: {
        status: 200 as const,
        data: {
          revision: "1",
          providers: [
            {
              id: "multisub",
              name: "Multisub",
              enabled: true,
              models: [{ id: "b", name: "B", providerId: "multisub", selectable: true }],
            },
            {
              id: "cliproxyapi",
              name: "Proxy",
              enabled: true,
              models: [
                { id: "a", name: "A", providerId: "cliproxyapi", selectable: true },
                { id: "off", name: "Off", providerId: "cliproxyapi", selectable: false },
              ],
            },
          ],
        },
      },
    }) as never
  const root = createRoot((dispose) => ({ dispose, state: presetState(server.client, choices as never, models) }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    flush()
    await state.entryCreate()
    flush()
    expect(state.modelId()).toBe("cliproxyapi/a")
    expect(state.modelOptions().map((item) => item.id)).toEqual(["cliproxyapi/a"])
    state.modelInput({ currentTarget: { value: "multisub/b" } } as never)
    flush()
    expect(state.fieldsValid()).toBe(false)
    flush()
    await state.entryRename()
    flush()
    expect(server.get().presets).toEqual([])
    state.agentInput({ currentTarget: { value: "beta" } } as never)
    flush()
    expect(state.modelId()).toBe("multisub/b")
    flush()
    await state.entryRename()
    flush()
    expect(server.get().presets[0]).toMatchObject({ executionAgentId: "beta", modelId: "multisub/b" })
    state.agentInput({ currentTarget: { value: "offline" } } as never)
    flush()
    expect(state.modelOptions()).toEqual([])
    expect(state.modelBlockedReason()).toContain("No selectable models")
    expect(state.fieldsValid()).toBe(false)
    flush()
    await state.entryRename()
    flush()
    expect(server.get().presets[0]?.executionAgentId).toBe("beta")
    state.agentInput({ currentTarget: { value: "unresolved" } } as never)
    flush()
    expect(state.modelBlockedReason()).toContain("no available provider")
    state.agentInput({ currentTarget: { value: "deleted" } } as never)
    flush()
    expect(state.modelBlockedReason()).toContain("available execution agent")
    expect(server.requests.filter((request) => request.startsWith("PUT"))).toHaveLength(1)
  } finally {
    root.dispose()
    flush()
  }
})

test("subagent sets and presets accept only enabled subagent IDs from the global catalog", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({
    dispose,
    set: globalAgentPresetEditorStateCreate("subagents", server.client, catalogs, agentsClient),
    preset: presetState(server.client),
  }))
  flush()
  try {
    flush()
    await root.set.load()
    flush()
    await root.preset.load()
    flush()
    expect(root.set.availableNames()).toEqual(["reviewer"])
    expect(await root.set.membershipChange("disabled", true)).toBe(false)
    expect(await root.set.membershipChange("made-up", true)).toBe(false)
    expect(server.get().categories.subagents.sets[0]?.resourceNames).toEqual([])
    flush()
    await root.set.membershipChange("reviewer", true)
    flush()
    expect(root.set.selectedNames()).toEqual(["reviewer"])
    await presetCreate(root.preset)
    flush()
    await root.preset.presetMembershipChange("subagentNames", "primary", true)
    flush()
    expect(server.get().presets[0]?.subagentNames).toEqual([])
    flush()
    await root.preset.presetMembershipChange("subagentNames", "reviewer", true)
    flush()
    expect(server.get().presets[0]?.subagentNames).toEqual(["reviewer"])
  } finally {
    root.dispose()
    flush()
  }
})

test("checkbox removal in default skill and subagent sets preserves dynamic inclusion and restores excluded names", async () => {
  for (const category of ["skills", "subagents"] as const) {
    const server = fixture()
    const root = createRoot((dispose) => ({
      dispose,
      state: globalAgentPresetEditorStateCreate(category, server.client, resourceCatalogs, agentsClient),
    }))
    flush()
    try {
      const state = root.state
      flush()
      await state.load()
      const setId = `default-${category}`
      const removed = category === "skills" ? "review" : "reviewer"
      flush()
      expect(state.selectedNames()).toContain(removed)
      flush()
      await state.membershipChange(removed, false)
      flush()
      expect(state.selectedNames()).not.toContain(removed)
      expect(state.activeSet()).toMatchObject({
        includeNewResources: true,
        resourceNames: [],
        excludedResourceNames: [removed],
      })
      expect(state.availableNames()).toContain(removed)
      if (category === "skills") expect(state.selectedNames()).toContain("future")
      flush()
      await state.membershipChange(removed, true)
      flush()
      expect(state.selectedNames()).toContain(removed)
      expect(server.get().categories[category].sets[0]!.excludedResourceNames).toEqual([])
      flush()
      await state.memberDropOutside(removed, setId)
      flush()
      expect(state.selectedNames()).not.toContain(removed)
      expect(state.activeSet()?.includeNewResources).toBe(true)
      flush()
      await state.catalogAssign(removed, setId)
      flush()
      expect(state.selectedNames()).toContain(removed)
    } finally {
      root.dispose()
      flush()
    }
  }
})

test("default command checkbox and move remove only membership; future commands remain dynamic", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({
    dispose,
    state: globalAgentPresetEditorStateCreate("commands", server.client, resourceCatalogs),
  }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    flush()
    await state.membershipChange("test", false)
    flush()
    expect(state.selectedNames()).toEqual(["build"])
    expect(state.activeSet()).toMatchObject({ includeAllResources: true, excludedResourceNames: ["test"] })
    flush()
    await state.membershipChange("test", true)
    flush()
    expect(state.selectedNames()).toEqual(["test", "build"])
    flush()
    await state.entryCreate()
    const target = state.selectedId()!
    state.transferRequest("test", "default-commands", target)
    flush()
    expect(await state.transferConfirm("move")).toBe(true)
    expect(server.get().categories.commands.sets[0]).toMatchObject({
      includeAllResources: true,
      excludedResourceNames: ["test"],
    })
    expect(state.selectedNames()).toEqual(["test"])
    expect(state.availableNames()).toContain("test")
    state.select("default-commands")
    flush()
    expect(state.selectedNames()).toEqual(["build"])
    flush()
    await state.memberDropOutside("build", "default-commands")
    flush()
    expect(state.activeSet()).toMatchObject({ includeAllResources: true, excludedResourceNames: ["test", "build"] })
    flush()
    await state.catalogAssign("build", "default-commands")
    flush()
    expect(state.selectedNames()).toEqual(["build"])
  } finally {
    root.dispose()
    flush()
  }
})

test("drag assignment copies by default, confirms moves, cancels without mutation and deduplicates names", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: globalAgentPresetEditorStateCreate("tools", server.client) }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    flush()
    await state.entryCreate()
    const target = state.activeSet()!.id
    const before = server.requests.length
    state.transferRequest("bash", "default-tools", target)
    flush()
    expect(state.pendingMove()).toMatchObject({ resource: "bash", targetId: target })
    state.transferCancel()
    flush()
    expect(server.requests).toHaveLength(before)
    expect(server.get().categories.tools.sets[1]?.resourceNames).toEqual([])
    state.transferRequest("bash", "default-tools", target)
    flush()
    flush()
    await state.transferConfirm("copy")
    flush()
    expect(state.pendingMove()).toBeUndefined()
    expect(state.selectedNames()).toContain("bash")
    expect(server.get().categories.tools.sets[0]?.includeNewResources).toBe(false)
    state.transferRequest("bash", "default-tools", target)
    flush()
    flush()
    await state.transferConfirm("move")
    flush()
    expect(server.get().categories.tools.sets[0]?.resourceNames).not.toContain("bash")
    expect(server.get().categories.tools.sets[1]?.resourceNames).toEqual(["bash"])
    flush()
    await state.catalogAssign("bash", target)
    flush()
    expect(server.get().categories.tools.sets[1]?.resourceNames).toEqual(["bash"])
    flush()
    await state.memberDropOutside("bash", target)
    flush()
    expect(server.get().categories.tools.sets[1]?.resourceNames).toEqual([])
    expect(state.availableNames()).toContain("bash")
  } finally {
    root.dispose()
    flush()
  }
})

test("dropping sets into a preset assigns each reference only once", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: presetState(server.client) }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    await presetCreate(state)
    flush()
    expect(await state.presetDrop("tools", "default-tools")).toBe(true)
    expect(await state.presetDrop("tools", "default-tools")).toBe(false)
    expect(state.activePreset()?.toolSetIds).toEqual(["default-tools"])
    flush()
    await state.presetMemberDropOutside("tools:default-tools")
    flush()
    expect(state.activePreset()?.toolSetIds).toEqual([])
    expect(server.get().categories.tools.sets).toHaveLength(1)
  } finally {
    root.dispose()
    flush()
  }
})

test("FormKit member chips attach after rendering and route transfers through the Copy/Move dialog", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: globalAgentPresetEditorStateCreate("tools", server.client) }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    flush()
    await state.entryCreate()
    const targetId = state.activeSet()!.id
    const source = {} as HTMLElement
    const target = {} as HTMLElement
    state.dragListAttach(source, "set", "default-tools", () => ["bash"])
    flush()
    state.dragListAttach(target, "set", targetId, () => [])
    flush()
    expect(dragConfigs.has(source)).toBe(false)
    await Promise.resolve()
    const config = dragConfigs.get(source)!
    flush()
    expect(config.dragHandle).toBeUndefined()
    expect(
      config.draggable({ hasAttribute: (name: string) => name === "data-drag-member" } as unknown as HTMLElement),
    ).toBe(true)
    const transfer = {
      sourceParent: { el: source },
      targetParent: { el: target },
      draggedNodes: [{ data: { value: "bash" } }],
    } as never
    config.onTransfer(transfer)
    flush()
    expect(state.pendingMove()).toMatchObject({ resource: "bash", sourceId: "default-tools", targetId })
    state.transferCancel()
    flush()
    expect(server.get().categories.tools.sets[1]?.resourceNames).toEqual([])
    config.onTransfer(transfer)
    flush()
    flush()
    await state.transferConfirm("copy")
    flush()
    expect(server.get().categories.tools.sets[1]?.resourceNames).toEqual(["bash"])
  } finally {
    root.dispose()
    flush()
    dragConfigs.clear()
  }
})

test("FormKit catalog set to preset Skill sets assigns the set ID once through both parent callbacks", async () => {
  const server = fixture()
  server.get().categories.skills.sets.push({
    id: "new-skills",
    name: "New set 1",
    resourceNames: [],
    includeNewResources: false,
    includeAllResources: false,
  })
  const root = createRoot((dispose) => ({ dispose, state: presetState(server.client) }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    await presetCreate(state)
    const source = {} as HTMLElement
    const target = {} as HTMLElement
    state.dragListAttach(source, "catalog", "skills:sets", () => ["skills:default-skills", "skills:new-skills"])
    flush()
    state.dragListAttach(target, "preset", state.selectedId()!, () => ["skills:default-skills", "skills:new-skills"])
    flush()
    await Promise.resolve()
    const before = server.requests.length
    const transfer = {
      sourceParent: { el: source },
      targetParent: { el: target },
      initialParent: { el: source },
      draggedNodes: [{ data: { value: "skills:new-skills" } }],
    } as never
    dragConfigs.get(target)!.onTransfer(transfer)
    flush()
    expect(server.requests).toHaveLength(before)
    dragConfigs.get(source)!.onTransfer(transfer)
    await new Promise((resolve) => setTimeout(resolve, 0))
    flush()
    expect(state.activePreset()?.skillSetIds).toEqual(["new-skills"])
    expect(server.get().presets[0]?.skillSetIds).toEqual(["new-skills"])
    expect(server.requests).toHaveLength(before + 1)
    dragConfigs.get(source)!.onTransfer(transfer)
    await Promise.resolve()
    flush()
    expect(server.requests).toHaveLength(before + 1)
    expect(state.pendingMove()).toBeUndefined()
  } finally {
    root.dispose()
    flush()
    dragConfigs.clear()
  }
})

test("FormKit transfers between preset category lists retain the dragged category and deduplicate membership", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: presetState(server.client) }))
  flush()
  try {
    const state = root.state
    flush()
    await state.load()
    await presetCreate(state)
    const source = {} as HTMLElement
    const target = {} as HTMLElement
    state.dragListAttach(source, "preset", state.selectedId()!, () => ["skills:default-skills"])
    flush()
    state.dragListAttach(target, "preset", state.selectedId()!, () => ["tools:default-tools"])
    flush()
    await Promise.resolve()
    const before = server.requests.length
    const transfer = {
      sourceParent: { el: source },
      targetParent: { el: target },
      initialParent: { el: source },
      draggedNodes: [{ data: { value: "skills:default-skills" } }],
    } as never
    dragConfigs.get(target)!.onTransfer(transfer)
    dragConfigs.get(source)!.onTransfer(transfer)
    await new Promise((resolve) => setTimeout(resolve, 0))
    flush()
    expect(state.activePreset()?.skillSetIds).toEqual(["default-skills"])
    expect(state.activePreset()?.toolSetIds).toEqual([])
    expect(server.get().presets[0]?.skillSetIds).toEqual(["default-skills"])
    expect(server.requests).toHaveLength(before + 1)
    dragConfigs.get(source)!.onTransfer(transfer)
    await Promise.resolve()
    flush()
    expect(server.requests).toHaveLength(before + 1)
    expect(state.pendingMove()).toBeUndefined()
  } finally {
    root.dispose()
    flush()
    dragConfigs.clear()
  }
})

test("FormKit outside drop removes only the source set membership", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: globalAgentPresetEditorStateCreate("tools", server.client) }))
  flush()
  const previousDocument = globalThis.document
  const listeners = new Map<string, (event: MouseEvent) => void>()
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: (event: MouseEvent) => void) => listeners.set(name, handler),
      removeEventListener: (name: string) => listeners.delete(name),
      elementFromPoint: () => ({}),
    },
  })
  try {
    const state = root.state
    flush()
    await state.load()
    const source = { contains: () => false } as unknown as HTMLElement
    state.dragListAttach(source, "set", "default-tools", () => ["bash"])
    flush()
    await Promise.resolve()
    const config = dragConfigs.get(source)!
    // onDragstart installs the point tracker; invoke it through the actual config.
    config.onDragstart()
    flush()
    listeners.get("dragover")!({ clientX: 30, clientY: 40 } as MouseEvent)
    config.onDragend({
      parent: { el: source },
      state: { initialParent: { el: source } },
      draggedNode: { data: { value: "bash" } },
    } as never)
    flush()
    await new Promise((resolve) => setTimeout(resolve, 0))
    flush()
    expect(server.get().categories.tools.sets[0]?.resourceNames).not.toContain("bash")
    expect(state.availableNames()).toContain("bash")
  } finally {
    root.dispose()
    flush()
    dragConfigs.clear()
    Object.defineProperty(globalThis, "document", { configurable: true, value: previousDocument })
  }
})

test("FormKit category transfer keeps source membership pending Copy/Move when drag ends outside", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: globalAgentPresetEditorStateCreate("tools", server.client) }))
  flush()
  const previousDocument = globalThis.document
  const listeners = new Map<string, (event: MouseEvent) => void>()
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: (event: MouseEvent) => void) => listeners.set(name, handler),
      removeEventListener: (name: string) => listeners.delete(name),
      elementFromPoint: () => ({}),
    },
  })
  try {
    const state = root.state
    flush()
    await state.load()
    flush()
    await state.entryCreate()
    const targetId = state.selectedId()!
    const source = { contains: () => false } as unknown as HTMLElement
    const target = { contains: () => false } as unknown as HTMLElement
    state.dragListAttach(source, "set", "default-tools", () => ["bash"])
    flush()
    state.dragListAttach(target, "set", targetId, () => [])
    flush()
    await Promise.resolve()
    const config = dragConfigs.get(source)!
    const before = server.requests.length
    config.onDragstart()
    flush()
    listeners.get("dragover")!({ clientX: 30, clientY: 40 } as MouseEvent)
    config.onTransfer({
      sourceParent: { el: source },
      targetParent: { el: target },
      draggedNodes: [{ data: { value: "bash" } }],
    } as never)
    flush()
    config.onDragend({
      parent: { el: target },
      state: { initialParent: { el: source } },
      draggedNode: { data: { value: "bash" } },
    } as never)
    flush()
    await Promise.resolve()
    flush()
    expect(state.pendingMove()).toMatchObject({ sourceId: "default-tools", targetId, resource: "bash" })
    expect(server.requests).toHaveLength(before)
    expect(state.selectedNames()).toEqual([])
  } finally {
    root.dispose()
    flush()
    dragConfigs.clear()
    Object.defineProperty(globalThis, "document", { configurable: true, value: previousDocument })
  }
})

test("FormKit outside drop unassigns an assigned preset set even after crossing another drop list", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: presetState(server.client) }))
  flush()
  const previousDocument = globalThis.document
  const listeners = new Map<string, (event: MouseEvent) => void>()
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: (event: MouseEvent) => void) => listeners.set(name, handler),
      removeEventListener: (name: string) => listeners.delete(name),
      elementFromPoint: () => ({}),
    },
  })
  try {
    const state = root.state
    flush()
    await state.load()
    await presetCreate(state)
    flush()
    await state.presetDrop("skills", "default-skills")
    const source = { contains: () => false } as unknown as HTMLElement
    const other = { contains: () => false } as unknown as HTMLElement
    state.dragListAttach(source, "preset", state.selectedId()!, () => ["skills:default-skills"])
    flush()
    state.dragListAttach(other, "preset", state.selectedId()!, () => ["skills:default-skills"])
    flush()
    await Promise.resolve()
    const config = dragConfigs.get(source)!
    const before = server.requests.length
    config.onDragstart()
    flush()
    listeners.get("pointermove")!({ clientX: 30, clientY: 40 } as MouseEvent)
    config.onTransfer({
      sourceParent: { el: source },
      targetParent: { el: other },
      draggedNodes: [{ data: { value: "skills:default-skills" } }],
    } as never)
    flush()
    config.onDragend({
      parent: { el: other },
      state: { initialParent: { el: source } },
      draggedNode: { data: { value: "skills:default-skills" } },
    } as never)
    flush()
    await new Promise((resolve) => setTimeout(resolve, 0))
    flush()
    expect(server.get().presets[0]?.skillSetIds).toEqual([])
    expect(server.get().categories.skills.sets).toHaveLength(1)
    expect(server.requests).toHaveLength(before + 1)
  } finally {
    root.dispose()
    flush()
    dragConfigs.clear()
    Object.defineProperty(globalThis, "document", { configurable: true, value: previousDocument })
  }
})

test("FormKit preset reorder across drop lists does not unassign its set", async () => {
  const server = fixture()
  const root = createRoot((dispose) => ({ dispose, state: presetState(server.client) }))
  flush()
  const previousDocument = globalThis.document
  const listeners = new Map<string, (event: MouseEvent) => void>()
  const source = { contains: () => false } as unknown as HTMLElement
  const target = { contains: (element: object) => element === hovered } as unknown as HTMLElement
  const hovered = {} as HTMLElement
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      addEventListener: (name: string, handler: (event: MouseEvent) => void) => listeners.set(name, handler),
      removeEventListener: (name: string) => listeners.delete(name),
      elementFromPoint: () => hovered,
    },
  })
  try {
    const state = root.state
    flush()
    await state.load()
    await presetCreate(state)
    flush()
    await state.presetDrop("skills", "default-skills")
    state.dragListAttach(source, "preset", state.selectedId()!, () => ["skills:default-skills"])
    flush()
    state.dragListAttach(target, "preset", state.selectedId()!, () => ["skills:default-skills"])
    flush()
    await Promise.resolve()
    const before = server.requests.length
    const config = dragConfigs.get(source)!
    config.onDragstart()
    flush()
    listeners.get("dragover")!({ clientX: 30, clientY: 40 } as MouseEvent)
    config.onTransfer({
      sourceParent: { el: source },
      targetParent: { el: target },
      draggedNodes: [{ data: { value: "skills:default-skills" } }],
    } as never)
    flush()
    config.onDragend({
      parent: { el: target },
      state: { initialParent: { el: source } },
      draggedNode: { data: { value: "skills:default-skills" } },
    } as never)
    flush()
    await Promise.resolve()
    flush()
    expect(server.get().presets[0]?.skillSetIds).toEqual(["default-skills"])
    expect(server.requests).toHaveLength(before)
  } finally {
    root.dispose()
    flush()
    dragConfigs.clear()
    Object.defineProperty(globalThis, "document", { configurable: true, value: previousDocument })
  }
})
