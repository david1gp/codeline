import { flush, runWithOwner } from "solid-js"
import { expect, test } from "bun:test"
import { createRoot } from "solid-js"
import * as v from "valibot"
import { providerModelSelectionStateCreate } from "../../../src/providers/providerModelSelectionStateCreate.js"
import { providerModelSelectionPersistenceSchema } from "../../../src/providers/schema/providerModelSelectionPersistenceSchema.js"

const deterministicConfiguration = (model: string) => ({ provider: "deterministic" as const, model })
const remoteConfiguration = (provider: "cliproxyapi" | "multisub", model: string) => ({
  apiKey: provider === "cliproxyapi" ? ("$CLIPROXYAPI_API_KEY" as const) : ("$MULTISUB_API_KEY" as const),
  baseUrl: "https://provider.test/v1",
  model,
  provider,
})

test("model selection uses a valid configured model and falls back to discovery order", () => {
  const dispose = createRoot((rootDispose) => {
    const models = () => [{ id: "first" }, { id: "second" }]
    const configured = providerModelSelectionStateCreate(() => deterministicConfiguration("second"), models)
    runWithOwner(null, flush)
    expect(configured.selectedModel()).toBe("second")

    const unavailable = providerModelSelectionStateCreate(() => deterministicConfiguration("missing"), models)
    runWithOwner(null, flush)
    expect(unavailable.selectedModel()).toBe("first")
    return rootDispose
  })
  flush()
  dispose()
})

test("selection deterministically follows discovery changes and reports no selection when empty", () => {
  const dispose = createRoot((rootDispose) => {
    let discovered = [{ id: "configured" }, { id: "other" }]
    const state = providerModelSelectionStateCreate(
      () => deterministicConfiguration("configured"),
      () => discovered,
    )
    runWithOwner(null, flush)
    expect(state.selectedModel()).toBe("configured")

    discovered = [{ id: "replacement" }, { id: "another" }]
    runWithOwner(null, flush)
    expect(state.selectedModel()).toBe("replacement")
    discovered = []
    runWithOwner(null, flush)
    expect(state.selectedModel()).toBeNull()
    return rootDispose
  })
  flush()
  dispose()
})

test("persisted selections are scoped by provider and invalid choices are rejected", () => {
  const dispose = createRoot((rootDispose) => {
    let configuration = remoteConfiguration("cliproxyapi", "configured")
    const initialPersistence = {
      selections: [
        { model: "codex-model", provider: "multisub" as const },
        { model: "cli-model", provider: "cliproxyapi" as const },
      ],
    }
    const state = providerModelSelectionStateCreate(
      () => configuration,
      () => [{ id: "configured" }, { id: "cli-model" }, { id: "codex-model" }],
      initialPersistence,
    )
    runWithOwner(null, flush)
    expect(state.selectedModel()).toBe("cli-model")
    expect(state.persistedSelection()).toEqual({ model: "cli-model", provider: "cliproxyapi" })
    expect(state.modelSelect("cliproxyapi", "missing")).toBe(false)
    expect(state.selectedModel()).toBe("cli-model")
    expect(runWithOwner(null, () => state.modelSelect("cliproxyapi", "configured"))).toBe(true)
    runWithOwner(null, flush)
    expect(state.persistence()).toEqual({
      selections: [
        { model: "codex-model", provider: "multisub" },
        { model: "configured", provider: "cliproxyapi" },
      ],
      selectedProvider: "cliproxyapi",
    })
    configuration = remoteConfiguration("multisub", "configured")
    runWithOwner(null, flush)
    expect(state.selectedModel()).toBe("configured")
    expect(state.persistedSelection()).toBeNull()
    return rootDispose
  })
  flush()
  dispose()
})

test("persisted selection is absent when the provider model is not discovered", () => {
  const dispose = createRoot((rootDispose) => {
    const state = providerModelSelectionStateCreate(
      () => deterministicConfiguration("configured"),
      () => [{ id: "configured" }],
      { selections: [{ provider: "deterministic", model: "missing" }] },
    )
    runWithOwner(null, flush)
    expect(state.selectedModel()).toBe("configured")
    expect(state.persistedSelection()).toBeNull()
    return rootDispose
  })
  flush()
  dispose()
})

test("persistence is validated and remains JSON serializable", () => {
  const dispose = createRoot((rootDispose) => {
    const state = providerModelSelectionStateCreate(
      () => deterministicConfiguration("configured"),
      () => [{ id: "configured" }],
      { selections: [{ provider: "unknown", model: "secret" }] },
    )
    runWithOwner(null, flush)
    expect(state.persistence()).toEqual({ selections: [] })
    expect(JSON.parse(JSON.stringify(state.persistence()))).toEqual(state.persistence())
    expect(v.safeParse(providerModelSelectionPersistenceSchema, state.persistence()).success).toBe(true)
    return rootDispose
  })
  flush()
  dispose()
})
