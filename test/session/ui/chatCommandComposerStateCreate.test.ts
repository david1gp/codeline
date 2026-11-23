import { flush } from "solid-js"
import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { createRoot, createSignal } from "solid-js"
import type { CommandInspectionSnapshot } from "../../../src/commands/api/commandInspectionSnapshotSchema.js"
import { chatCommandComposerStateCreate } from "../../../src/session/ui/chatCommandComposerStateCreate.js"
import { chatCommandDraftParse } from "../../../src/session/ui/chatCommandDraftParse.js"
import { chatCommandKeyDownHandle } from "../../../src/session/ui/chatCommandKeyDownHandle.js"
import type { ChatCommandCatalogSource } from "../../../src/session/ui/chatCommandView.js"

const digest = `sha256-${createHash("sha256").update("template").digest("hex")}`

function commandCreate(
  name: string,
  template: string,
  overrides: Partial<CommandInspectionSnapshot> = {},
): CommandInspectionSnapshot {
  return {
    name,
    path: `.agents/commands/${name}.md`,
    precedence: 1,
    size: template.length,
    source: "project",
    template,
    templateDigest: digest,
    validation: "valid",
    ...overrides,
  }
}

const commands = [
  commandCreate("review", "Review $1 and $2."),
  commandCreate("git/commit", "Commit $ARGUMENTS", { description: "Commit staged work" }),
  commandCreate("audit", "Run the audit."),
  commandCreate("release", "Release !`git describe`.", {
    agent: "releaser",
    model: "cliproxyapi/opus",
    source: "global",
    subtask: true,
  }),
]

function stateCreate(
  options: {
    catalog?: readonly CommandInspectionSnapshot[]
    isBashEnabled?: boolean
    status?: ChatCommandCatalogSource["status"]
    errorMessage?: string
    initialDraft?: string
    allowedGlobalCommandNames?: (names: readonly string[]) => readonly string[] | undefined
  } = {},
) {
  const [draft, setDraft] = createSignal(options.initialDraft ?? "")
  let retries = 0
  const catalog: ChatCommandCatalogSource = {
    allowedGlobalCommandNames: options.allowedGlobalCommandNames,
    commands: () => options.catalog ?? commands,
    errorMessage: () => options.errorMessage,
    isBashEnabled: () => options.isBashEnabled ?? true,
    retry: () => {
      retries += 1
    },
    status: options.status ?? (() => "ready"),
  }
  let state: ReturnType<typeof chatCommandComposerStateCreate> | undefined
  const dispose = createRoot((rootDispose) => {
    state = chatCommandComposerStateCreate({
      catalog,
      draft,
      draftUpdate: setDraft,
      idPrefix: "test-command",
    })
    return rootDispose
  })
  return { dispose, draft, retryCount: () => retries, setDraft, state: state! }
}

test("preset command filtering retains project commands and same-name project overrides", () => {
  const localOverride = commandCreate("release", "Project release")
  const { dispose, setDraft, state } = stateCreate({
    allowedGlobalCommandNames: () => ["audit"],
    catalog: [
      commandCreate("audit", "Global audit", { source: "global" }),
      commandCreate("secret", "Global secret", { source: "global" }),
      commandCreate("release", "Global release", { source: "global" }),
      localOverride,
      commandCreate("local", "Project local"),
    ],
  })
  setDraft("/")
  flush()
  expect(state.suggestions().map(({ name }) => name)).toEqual(["audit", "local", "release"])
  setDraft("/secret ")
  flush()
  expect(state.errorMessage()).toContain("could not be found")
  expect(state.invocation()).toBeUndefined()
  setDraft("/release ")
  flush()
  expect(state.preview()).toMatchObject({ source: "project", expandedText: "Project release" })
  expect(state.invocation()).toEqual({ arguments: "", name: "release" })
  dispose()
})

test("slash suggestions react to changed preset command membership", () => {
  const [allowed, setAllowed] = createSignal<readonly string[]>(["audit"])
  const { dispose, setDraft, state } = stateCreate({
    allowedGlobalCommandNames: () => allowed(),
    catalog: [
      commandCreate("audit", "Audit", { source: "global" }),
      commandCreate("release", "Release", { source: "global" }),
    ],
  })
  setDraft("/")
  flush()
  expect(state.suggestions().map(({ name }) => name)).toEqual(["audit"])
  setAllowed(["release"])
  flush()
  expect(state.suggestions().map(({ name }) => name)).toEqual(["release"])
  dispose()
})

test("a draft is only a command while it starts with a slash", () => {
  flush()
  expect(chatCommandDraftParse("/review alpha")).toEqual({
    argumentsText: "alpha",
    isNameComplete: true,
    token: "review",
  })
  expect(chatCommandDraftParse("  /rev")).toEqual({ argumentsText: "", isNameComplete: false, token: "rev" })
  expect(chatCommandDraftParse("/")).toEqual({ argumentsText: "", isNameComplete: false, token: "" })
  expect(chatCommandDraftParse("/review first\nsecond")).toMatchObject({ argumentsText: "first\nsecond" })
  expect(chatCommandDraftParse("review")).toBeUndefined()
  expect(chatCommandDraftParse("prose\n/review")).toBeUndefined()
})

test("suggestions filter and rank by exact, prefix, substring, and trailing segment", () => {
  const { dispose, setDraft, state } = stateCreate()

  flush()
  expect(state.isCommandDraft()).toBe(false)
  expect(state.suggestions()).toEqual([])

  setDraft("/re")
  flush()
  expect(state.isCommandDraft()).toBe(true)
  expect(state.isSuggesting()).toBe(true)
  expect(state.suggestions().map(({ name }) => name)).toEqual(["release", "review"])

  setDraft("/commit")
  flush()
  expect(state.suggestions().map(({ name }) => name)).toEqual(["git/commit"])

  setDraft("/")
  flush()
  expect(state.suggestions().map(({ name }) => name)).toEqual(["audit", "git/commit", "release", "review"])

  setDraft("/zzz")
  flush()
  expect(state.suggestions()).toEqual([])
  expect(state.statusMessage()).toBe('No command matches "zzz".')

  dispose()
})

test("suggestions carry the metadata the list renders and close once the name is complete", () => {
  const { dispose, setDraft, state } = stateCreate()

  setDraft("/rel")
  flush()
  expect(state.suggestions()[0]).toMatchObject({
    agent: "releaser",
    model: "cliproxyapi/opus",
    name: "release",
    source: "global",
    subtask: true,
  })
  expect(state.isSuggestionHighlighted("release")).toBe(true)

  // Once a separator is typed the detail preview replaces the list.
  setDraft("/release ")
  flush()
  expect(state.isSuggesting()).toBe(false)
  expect(state.suggestions()).toEqual([])
  expect(state.preview()?.name).toBe("release")

  dispose()
})

test("keyboard navigation moves, wraps, jumps to edges, and completes the highlighted command", () => {
  const { dispose, draft, setDraft, state } = stateCreate()
  const highlightedName = () => state.suggestions().find(({ name }) => state.isSuggestionHighlighted(name))?.name
  setDraft("/")

  flush()
  expect(highlightedName()).toBe("audit")
  state.highlightMove(1)
  flush()
  expect(highlightedName()).toBe("git/commit")
  state.highlightMove(-1)
  flush()
  expect(highlightedName()).toBe("audit")
  // Moving up from the first entry wraps to the last.
  state.highlightMove(-1)
  flush()
  expect(highlightedName()).toBe("review")

  state.highlightEdge("first")
  flush()
  expect(state.highlightedOptionId()).toBe("test-command-option-audit")
  state.highlightEdge("last")
  flush()
  expect(state.highlightedOptionId()).toBe("test-command-option-review")

  state.select()
  flush()
  expect(draft()).toBe("/review ")

  dispose()
})

test("pointer highlighting and selection preserve the typed arguments", () => {
  const { dispose, draft, setDraft, state } = stateCreate()
  setDraft("/re")
  flush()

  state.highlightSet("review")
  flush()
  expect(state.highlightedOptionId()).toBe("test-command-option-review")
  // An unknown name never moves the highlight.
  state.highlightSet("missing")
  flush()
  expect(state.highlightedOptionId()).toBe("test-command-option-review")

  // Selection rewrites only the command token and keeps the typed arguments.
  setDraft("/rev alpha beta")
  flush()
  state.select("review")
  flush()
  expect(draft()).toBe("/review alpha beta")

  state.select("missing")
  flush()
  expect(draft()).toBe("/review alpha beta")

  dispose()
})

test("the key handler consumes navigation, completion, and dismissal while suggesting", () => {
  const { dispose, draft, setDraft, state } = stateCreate()
  setDraft("/rev")
  flush()

  const eventCreate = (key: string, shiftKey = false) => {
    let prevented = false
    return {
      event: {
        isComposing: false,
        key,
        preventDefault: () => {
          prevented = true
        },
        shiftKey,
      } as KeyboardEvent,
      wasPrevented: () => prevented,
    }
  }

  for (const key of ["ArrowDown", "ArrowUp", "Home", "End"]) {
    const { event, wasPrevented } = eventCreate(key)
    flush()
    expect(chatCommandKeyDownHandle(event, state)).toBe(true)
    flush()
    expect(wasPrevented()).toBe(true)
  }

  const enter = eventCreate("Enter")
  flush()
  expect(chatCommandKeyDownHandle(enter.event, state)).toBe(true)
  flush()
  expect(draft()).toBe("/review ")

  // After completion the list is closed, so Enter falls through to submission.
  const submitEnter = eventCreate("Enter")
  flush()
  expect(chatCommandKeyDownHandle(submitEnter.event, state)).toBe(false)
  flush()
  expect(submitEnter.wasPrevented()).toBe(false)

  setDraft("/rev")
  flush()
  const shiftEnter = eventCreate("Enter", true)
  flush()
  expect(chatCommandKeyDownHandle(shiftEnter.event, state)).toBe(false)
  flush()
  const composing = { isComposing: true, key: "Enter", preventDefault: () => undefined } as KeyboardEvent
  flush()
  expect(chatCommandKeyDownHandle(composing, state)).toBe(false)
  flush()

  const escapeEvent = eventCreate("Escape")
  flush()
  expect(chatCommandKeyDownHandle(escapeEvent.event, state)).toBe(true)
  flush()
  expect(state.isSuggesting()).toBe(false)
  // Continuing to type reopens the list instead of leaving it dismissed.
  setDraft("/revi")
  flush()
  expect(state.isSuggesting()).toBe(true)

  dispose()
})

test("the preview renders the locally expanded text, placeholders, and shell interpolation flag", () => {
  const { dispose, setDraft, state } = stateCreate()

  setDraft('/review alpha "beta gamma"')
  flush()
  expect(state.preview()).toMatchObject({
    argumentsText: 'alpha "beta gamma"',
    declaredPlaceholders: ["1", "2"],
    expandedText: "Review alpha and beta gamma.",
    hasShellInterpolation: false,
    name: "review",
    source: "project",
    subtask: false,
    templateDigest: digest,
  })

  setDraft("/git/commit tidy up")
  flush()
  expect(state.preview()).toMatchObject({
    declaredPlaceholders: ["ARGUMENTS"],
    description: "Commit staged work",
    expandedText: "Commit tidy up",
  })

  setDraft("/audit the parser")
  flush()
  expect(state.preview()).toMatchObject({
    declaredPlaceholders: [],
    expandedText: "Run the audit.\n\nthe parser",
  })

  setDraft("/release now")
  flush()
  expect(state.preview()).toMatchObject({ hasShellInterpolation: true, subtask: true })

  dispose()
})

test("validation messages are deterministic for empty, malformed, and unknown commands", () => {
  const { dispose, setDraft, state } = stateCreate()

  setDraft("plain prose")
  flush()
  expect(state.errorMessage()).toBeUndefined()

  setDraft("/")
  flush()
  expect(state.errorMessage()).toBe("Type a command name after the slash.")

  setDraft("/Review")
  flush()
  expect(state.errorMessage()).toContain("is not a valid command name")

  setDraft("/rev")
  flush()
  // A prefix with matches is still being typed, so it is not an error yet.
  flush()
  expect(state.errorMessage()).toBeUndefined()

  setDraft("/nope ")
  flush()
  expect(state.errorMessage()).toBe('The command "/nope" could not be found in this project.')

  setDraft('/review "unterminated')
  flush()
  expect(state.errorMessage()).toContain("unterminated quote")

  dispose()
})

test("shell interpolation is refused locally when bash is disabled for the primary agent", () => {
  const enabled = stateCreate({ initialDraft: "/release now" })
  flush()
  expect(enabled.state.errorMessage()).toBeUndefined()
  expect(enabled.state.invocation()).toEqual({ arguments: "now", name: "release" })
  enabled.dispose()

  const disabled = stateCreate({ initialDraft: "/release now", isBashEnabled: false })
  flush()
  expect(disabled.state.errorMessage()).toContain("requires the bash tool to be enabled")
  expect(disabled.state.invocation()).toBeUndefined()
  // A command without interpolation is unaffected.
  disabled.setDraft("/audit now")
  flush()
  expect(disabled.state.errorMessage()).toBeUndefined()
  disabled.dispose()
})

test("the resolved invocation carries only the command name and raw arguments", () => {
  const { dispose, setDraft, state } = stateCreate()

  setDraft('/review alpha "beta gamma"')
  flush()
  expect(state.invocation()).toEqual({ arguments: 'alpha "beta gamma"', name: "review" })

  setDraft("/review")
  flush()
  expect(state.invocation()).toEqual({ arguments: "", name: "review" })

  setDraft("/rev")
  flush()
  expect(state.invocation()).toBeUndefined()

  setDraft("plain prose")
  flush()
  expect(state.invocation()).toBeUndefined()

  dispose()
})

test("loading, unavailable, and error catalog states suppress suggestions and surface a retry", () => {
  const loading = stateCreate({ initialDraft: "/rev", status: () => "loading" })
  flush()
  expect(loading.state.isSuggesting()).toBe(false)
  expect(loading.state.statusMessage()).toBe("Loading commands...")
  expect(loading.state.errorMessage()).toBeUndefined()
  loading.dispose()

  const unavailable = stateCreate({ initialDraft: "/rev", status: () => "unavailable" })
  flush()
  expect(unavailable.state.statusMessage()).toBe("Commands are unavailable for this conversation.")
  unavailable.dispose()

  const failed = stateCreate({
    errorMessage: "The command catalog request failed.",
    initialDraft: "/rev",
    status: () => "error",
  })
  flush()
  expect(failed.state.status()).toBe("error")
  expect(failed.state.errorMessage()).toBe("The command catalog request failed.")
  expect(failed.state.isSuggesting()).toBe(false)
  failed.state.retry()
  flush()
  expect(failed.retryCount()).toBe(1)
  failed.dispose()
})

test("listbox and option ids are namespaced by the composer prefix", () => {
  const { dispose, setDraft, state } = stateCreate()
  flush()
  expect(state.listboxId()).toBe("test-command-listbox")
  expect(state.optionId("review")).toBe("test-command-option-review")

  // The highlighted descendant is only advertised while the listbox is open.
  setDraft("/review ")
  flush()
  expect(state.highlightedOptionId()).toBeUndefined()

  dispose()
})

test("highlight moves keep every suggestion row identical while the highlight follows", () => {
  const { dispose, setDraft, state } = stateCreate()
  setDraft("/")
  flush()

  const before = state.suggestions()
  flush()
  expect(before.map(({ name }) => name)).toEqual(["audit", "git/commit", "release", "review"])
  expect(state.isSuggestionHighlighted("audit")).toBe(true)

  state.highlightMove(1)
  flush()
  const moved = state.suggestions()
  flush()
  expect(moved.map(({ name }) => name)).toEqual(["audit", "git/commit", "release", "review"])
  flush()
  for (const [index] of moved.entries()) expect(moved[index]).toBe(before[index])
  flush()
  expect(state.isSuggestionHighlighted("audit")).toBe(false)
  expect(state.isSuggestionHighlighted("git/commit")).toBe(true)

  state.highlightSet("review")
  flush()
  const pointed = state.suggestions()
  flush()
  for (const [index] of pointed.entries()) expect(pointed[index]).toBe(before[index])
  flush()
  expect(state.isSuggestionHighlighted("review")).toBe(true)

  // A narrower token reuses the surviving rows instead of rebuilding them.
  setDraft("/re")
  flush()
  const narrowed = state.suggestions()
  flush()
  expect(narrowed.map(({ name }) => name)).toEqual(["release", "review"])
  expect(narrowed[0]).toBe(before.find(({ name }) => name === "release"))
  expect(narrowed[1]).toBe(before.find(({ name }) => name === "review"))

  dispose()
})
