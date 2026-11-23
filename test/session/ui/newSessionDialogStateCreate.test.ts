import { flush } from "solid-js"
import { expect, mock, test } from "bun:test"
import * as solidRuntime from "solid-js"
import { createRoot, createSignal } from "solid-js"

const { activeProjectStateCreate } = await import("../../../src/project/ui/activeProjectStateCreate.js")
const { newSessionDialogStateCreate } = await import("../../../src/session/ui/newSessionDialogStateCreate.js")
import type { SessionTargetSelectorState } from "../../../src/session/ui/sessionTargetSelectorStateCreate.js"
const { signalObjectCreate } = await import("../../../src/ui/signalObjectCreate.js")

test("confirming an existing project hands off without creating a session", () => {
  const createdProjectPaths: string[] = []
  const newSessionStarts: number[] = []
  const root = createRoot((dispose) => {
    const activeProject = activeProjectStateCreate()
    const projectPathOverride = signalObjectCreate<string | null>(null)
    const sessionTarget = {
      canCreateSession: () => true,
      isCreatingSession: () => false,
      sessionCreateErrorMessage: () => undefined,
      selectedSessionId: () => null,
      sessionCreateStart: async (projectPath?: string) => {
        createdProjectPaths.push(projectPath ?? "")
        return "session-id"
      },
      sessionCreateStatus: () => "idle" as const,
      sessionNew: () => newSessionStarts.push(1),
    } as unknown as SessionTargetSelectorState
    return {
      dispose,
      projectPathOverride,
      state: newSessionDialogStateCreate({
        activeProject,
        projectPathOverride,
        projects: () => [{ projectLabel: "Codeline", projectPath: "/workspace/codeline" }],
        sessionTarget,
      }),
    }
  })
  flush()

  root.state.openChange(true)
  flush()
  root.state.projectChange("/workspace/codeline")
  flush()
  expect(root.state.primaryActionLabel()).toBe("Use project")
  root.state.formSubmit({ preventDefault: () => undefined } as SubmitEvent)

  flush()
  expect(createdProjectPaths).toEqual([])
  expect(root.state.open()).toBe(false)
  expect(root.projectPathOverride.get()).toBe("/workspace/codeline")
  expect(newSessionStarts).toHaveLength(1)
  root.dispose()
  flush()
})

test("new project selection opens the project dialog and selects the confirmed path", () => {
  const createdProjectPaths: string[] = []
  const root = createRoot((dispose) => {
    const activeProject = activeProjectStateCreate()
    const projectPathOverride = signalObjectCreate<string | null>(null)
    return {
      activeProject,
      dispose,
      state: newSessionDialogStateCreate({
        activeProject,
        projectPathOverride,
        projects: () => [],
        sessionTarget: {
          canCreateSession: () => true,
          isCreatingSession: () => false,
          sessionCreateErrorMessage: () => undefined,
          selectedSessionId: () => null,
          sessionCreateStart: async (projectPath?: string) => {
            createdProjectPaths.push(projectPath ?? "")
            return "session-id"
          },
          sessionCreateStatus: () => "idle" as const,
        } as unknown as SessionTargetSelectorState,
      }),
    }
  })
  flush()

  root.state.openChange(true)
  flush()
  root.state.projectChange(root.state.newProjectOptionValue)
  flush()
  // Selecting "New project" only renames the primary action; the project form is
  // not shown until the primary action is submitted.
  flush()
  expect(root.state.newProjectOpen()).toBe(false)
  expect(root.state.open()).toBe(true)
  expect(root.state.selectedProjectPath()).toBe(root.state.newProjectOptionValue)
  expect(root.state.primaryActionLabel()).toBe("New Project")
  root.state.formSubmit({ preventDefault: () => undefined } as SubmitEvent)
  flush()
  expect(createdProjectPaths).toEqual([])
  // The single dialog swaps to the project form while staying open (one modal only).
  flush()
  expect(root.state.newProjectOpen()).toBe(true)
  expect(root.state.open()).toBe(true)
  expect(root.state.dialogTitle()).toBe("New Project")
  // Confirming a project closes the project form and selects the confirmed path.
  root.activeProject.projectActivate({ label: "New", path: "/workspace/new" })
  flush()
  root.state.projectConfirmed("/workspace/new")
  flush()
  expect(root.state.newProjectOpen()).toBe(false)
  expect(root.state.open()).toBe(true)
  expect(root.state.dialogTitle()).toBe("New Session")
  expect(root.state.selectedProjectPath()).toBe("/workspace/new")

  root.dispose()
  flush()
})

test("an existing project handoff navigates even when the current session's target cannot create", () => {
  const [selectedSessionId] = createSignal<string | null>("session-id")
  const newSessionStarts: number[] = []
  const root = createRoot((dispose) => {
    const activeProject = activeProjectStateCreate()
    const projectPathOverride = signalObjectCreate<string | null>(null)
    const state = newSessionDialogStateCreate({
      activeProject,
      projectPathOverride,
      projects: () => [],
      sessionTarget: {
        canCreateSession: () => false,
        isCreatingSession: () => false,
        sessionCreateErrorMessage: () => undefined,
        selectedSessionId,
        sessionCreateStart: async () => "session-id",
        sessionCreateStatus: () => "creating" as const,
        sessionNew: () => newSessionStarts.push(1),
      } as unknown as SessionTargetSelectorState,
    })
    return {
      activeProject,
      dispose,
      state,
    }
  })
  flush()

  root.state.openChange(true)
  flush()
  root.state.projectChange("~")
  flush()
  expect(root.state.primaryActionLabel()).toBe("Use project")
  expect(root.state.canCreateSession()).toBe(true)
  root.state.formSubmit({ preventDefault: () => undefined } as SubmitEvent)

  flush()
  expect(root.state.open()).toBe(false)
  expect(root.state.newProjectOpen()).toBe(false)
  expect(selectedSessionId()).toBe("session-id")
  expect(newSessionStarts).toHaveLength(1)
  root.dispose()
  flush()
})

test("the selected project handoff does not change the active project", () => {
  const activeProject = activeProjectStateCreate({ label: "Active", path: "/workspace/active" })
  const projectPathOverride = signalObjectCreate<string | null>(null)
  const createdProjectPaths: string[] = []
  const sessionTarget = {
    canCreateSession: () => true,
    isCreatingSession: () => false,
    sessionCreateErrorMessage: () => undefined,
    selectedSessionId: () => null,
    sessionCreateStart: async (projectPath?: string) => {
      createdProjectPaths.push(projectPath ?? "")
      return "session-id"
    },
    sessionCreateStatus: () => "idle" as const,
  } as unknown as SessionTargetSelectorState
  const { state, dispose } = createRoot((dispose) => ({
    state: newSessionDialogStateCreate({
      activeProject,
      projectPathOverride,
      projects: () => [{ projectLabel: "Other", projectPath: "/workspace/other" }],
      sessionTarget,
    }),
    dispose,
  }))
  flush()

  state.openChange(true)
  flush()
  expect(projectPathOverride.get()).toBe("/workspace/active")
  state.projectChange("/workspace/other")
  flush()
  expect(projectPathOverride.get()).toBe("/workspace/other")
  state.formSubmit({ preventDefault: () => undefined } as SubmitEvent)
  flush()
  expect(createdProjectPaths).toEqual([])
  expect(activeProject.project().path).toBe("/workspace/active")
  expect(projectPathOverride.get()).toBe("/workspace/other")
  dispose()
})

test("opening a controlled dialog snapshots the project defaults without untracked reads", () => {
  const [open, setOpen] = createSignal(false)
  const [projects, setProjects] = createSignal([{ projectLabel: "First", projectPath: "/first" }])
  const projectPathOverride = signalObjectCreate<string | null>(null)
  const warn = console.warn
  const diagnostics: string[] = []
  console.warn = (message, ...args) => {
    if (String(message).includes("[STRICT_READ_UNTRACKED]")) diagnostics.push(String(message))
    else warn(message, ...args)
  }
  const root = createRoot((dispose) => ({
    dispose,
    state: newSessionDialogStateCreate({
      activeProject: activeProjectStateCreate({ label: "First", path: "/first" }),
      open,
      projects,
      projectPathOverride,
      sessionTarget: { canCreateSession: () => true } as SessionTargetSelectorState,
    }),
  }))
  try {
    flush()
    setOpen(true)
    flush()
    expect(root.state.open()).toBe(true)
    expect(projectPathOverride.get()).toBe("/first")
    setProjects([{ projectLabel: "Second", projectPath: "/second" }])
    flush()
    expect(projectPathOverride.get()).toBe("/first")
    expect(diagnostics).toEqual([])
  } finally {
    root.dispose()
    console.warn = warn
  }
})

test("a controlled dialog closes after project handoff without clearing its pending project", () => {
  const [dialogOpen, setDialogOpen] = createSignal(false)
  const activeProject = activeProjectStateCreate()
  const projectPathOverride = signalObjectCreate<string | null>(null)
  const newSessionStarts: number[] = []
  const { state, dispose } = createRoot((dispose) => ({
    state: newSessionDialogStateCreate({
      activeProject,
      onOpenChange: setDialogOpen,
      open: dialogOpen,
      projectPathOverride,
      projects: () => [{ projectLabel: "Other", projectPath: "/workspace/other" }],
      sessionTarget: {
        canCreateSession: () => true,
        isCreatingSession: () => false,
        sessionCreateErrorMessage: () => undefined,
        selectedSessionId: () => null,
        sessionCreateStart: async () => "session-id",
        sessionCreateStatus: () => "idle" as const,
        sessionNew: () => newSessionStarts.push(1),
      } as unknown as SessionTargetSelectorState,
    }),
    dispose,
  }))
  flush()

  state.openChange(true)
  flush()
  state.projectChange("/workspace/other")
  flush()
  state.formSubmit({ preventDefault: () => undefined } as SubmitEvent)

  flush()
  expect(dialogOpen()).toBe(false)
  expect(projectPathOverride.get()).toBe("/workspace/other")
  expect(newSessionStarts).toHaveLength(1)
  dispose()
})

test("New Session lists registered projects with 0 sessions and sets projectIdOverride", () => {
  const activeProject = activeProjectStateCreate({
    id: "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc1",
    label: "Active",
    path: "/workspace/active",
  })
  const projectPathOverride = signalObjectCreate<string | null>(null)
  const projectIdOverride = signalObjectCreate<string | null>(null)
  const newSessionStarts: number[] = []

  const registeredProjects = [
    {
      available: true,
      faviconUrl: null,
      id: "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc1",
      label: "Active",
      parentFolder: null,
    },
    {
      available: true,
      faviconUrl: null,
      id: "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc2",
      label: "Zero Session Project",
      parentFolder: null,
    },
    {
      available: false,
      faviconUrl: null,
      id: "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc3",
      label: "Unavailable Project",
      parentFolder: null,
    },
  ]

  const mockRegistry = {
    availableProjects: () => registeredProjects.filter((p) => p.available),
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
    refresh: () => undefined,
    retry: () => undefined,
    status: () => "ready" as const,
  }

  const { state, dispose } = createRoot((dispose) => ({
    state: newSessionDialogStateCreate({
      activeProject,
      projectIdOverride,
      projectPathOverride,
      projectRegistry: mockRegistry,
      sessionTarget: {
        canCreateSession: () => true,
        isCreatingSession: () => false,
        sessionCreateErrorMessage: () => undefined,
        selectedSessionId: () => null,
        sessionCreateStart: async () => "session-id",
        sessionCreateStatus: () => "idle" as const,
        sessionNew: () => newSessionStarts.push(1),
      } as unknown as SessionTargetSelectorState,
    }),
    dispose,
  }))
  flush()

  state.openChange(true)
  flush()
  expect(state.projects()).toHaveLength(3)
  expect(state.projects().find((project) => project.id === "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc3")?.disabled).toBe(true)
  expect(state.selectedProjectId()).toBe("0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc1")

  // Selecting available project with 0 sessions
  state.projectChange("0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc2")
  flush()
  expect(state.selectedProjectId()).toBe("0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc2")
  expect(projectIdOverride.get()).toBe("0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc2")
  expect(projectPathOverride.get()).toBeNull()
  expect(state.canCreateSession()).toBe(true)

  // Selecting unavailable project is prevented / cannot create session
  state.projectChange("0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc3")
  flush()
  expect(state.selectedProjectId()).toBe("0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc2")

  // Confirming selection hands off with projectIdOverride
  state.formSubmit({ preventDefault: () => undefined } as SubmitEvent)
  flush()
  expect(projectIdOverride.get()).toBe("0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc2")
  expect(projectPathOverride.get()).toBeNull()
  expect(newSessionStarts).toHaveLength(1)
  expect(state.open()).toBe(false)
  dispose()
})

test("New Session when active project is unavailable selects first available project and allows creation", () => {
  const activeProject = activeProjectStateCreate({
    id: "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc4",
    label: "Unavailable",
    path: "/workspace/unavailable",
  })
  const projectPathOverride = signalObjectCreate<string | null>(null)
  const projectIdOverride = signalObjectCreate<string | null>(null)
  const newSessionStarts: number[] = []

  const registeredProjects = [
    {
      available: false,
      faviconUrl: null,
      id: "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc4",
      label: "Unavailable Project",
      parentFolder: null,
    },
    {
      available: true,
      faviconUrl: null,
      id: "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc5",
      label: "Available Project",
      parentFolder: null,
    },
  ]

  const mockRegistry = {
    availableProjects: () => registeredProjects.filter((p) => p.available),
    errorMessage: () => undefined,
    isEmpty: () => false,
    isError: () => false,
    isLoading: () => false,
    openCodeImport: async () => ({ success: true as const, data: { importedCount: 0 } }),
    projectFind: (id: string) => registeredProjects.find((p) => p.id === id),
    projectOpenCodeImport: async () => ({ success: true as const, data: { importedCount: 0 } }),
    projectRegister: async () => ({ success: true as const, data: { project: registeredProjects[1]! } }),
    projectRemove: async () => ({ success: true as const, data: undefined }),
    projectRename: async () => ({ success: true as const, data: { project: registeredProjects[1]! } }),
    projects: () => registeredProjects,
    refresh: () => undefined,
    retry: () => undefined,
    status: () => "ready" as const,
  }

  const { state, dispose } = createRoot((dispose) => ({
    state: newSessionDialogStateCreate({
      activeProject,
      projectIdOverride,
      projectPathOverride,
      projectRegistry: mockRegistry,
      sessionTarget: {
        canCreateSession: () => true,
        isCreatingSession: () => false,
        sessionCreateErrorMessage: () => undefined,
        selectedSessionId: () => null,
        sessionCreateStart: async () => "session-id",
        sessionCreateStatus: () => "idle" as const,
        sessionNew: () => newSessionStarts.push(1),
      } as unknown as SessionTargetSelectorState,
    }),
    dispose,
  }))
  flush()

  state.openChange(true)
  flush()
  expect(state.projects()).toHaveLength(2)
  expect(state.selectedProjectId()).toBe("0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc5")
  expect(projectIdOverride.get()).toBe("0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc5")
  expect(state.canCreateSession()).toBe(true)
  dispose()
})

test("New Session with empty registry defaults to new project option", () => {
  const activeProject = activeProjectStateCreate()
  const projectPathOverride = signalObjectCreate<string | null>(null)
  const projectIdOverride = signalObjectCreate<string | null>(null)

  const mockRegistry = {
    availableProjects: () => [],
    errorMessage: () => undefined,
    isEmpty: () => true,
    isError: () => false,
    isLoading: () => false,
    openCodeImport: async () => ({ success: true as const, data: { importedCount: 0 } }),
    projectFind: () => undefined,
    projectOpenCodeImport: async () => ({ success: true as const, data: { importedCount: 0 } }),
    projectRegister: async () => ({
      success: true as const,
      data: {
        project: {
          available: true,
          faviconUrl: null,
          id: "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc6",
          label: "Brand New",
          parentFolder: null,
        },
      },
    }),
    projectRemove: async () => ({ success: true as const, data: undefined }),
    projectRename: async () => ({
      success: true as const,
      data: {
        project: {
          available: true,
          faviconUrl: null,
          id: "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc6",
          label: "Brand New",
          parentFolder: null,
        },
      },
    }),
    projects: () => [],
    refresh: () => undefined,
    retry: () => undefined,
    status: () => "empty" as const,
  }

  const { state, dispose } = createRoot((dispose) => ({
    state: newSessionDialogStateCreate({
      activeProject,
      projectIdOverride,
      projectPathOverride,
      projectRegistry: mockRegistry,
      sessionTarget: {
        canCreateSession: () => true,
        isCreatingSession: () => false,
        sessionCreateErrorMessage: () => undefined,
        selectedSessionId: () => null,
        sessionCreateStart: async () => "session-id",
        sessionCreateStatus: () => "idle" as const,
      } as unknown as SessionTargetSelectorState,
    }),
    dispose,
  }))
  flush()

  state.openChange(true)
  flush()
  expect(state.projects()).toHaveLength(0)
  expect(state.selectedProjectId()).toBe(state.newProjectOptionValue)
  expect(state.primaryActionLabel()).toBe("New Project")

  // Submitting opens new project form
  state.formSubmit({ preventDefault: () => undefined } as SubmitEvent)
  flush()
  expect(state.newProjectOpen()).toBe(true)

  // Confirming new project registers and sets projectIdOverride
  state.projectConfirmed("/workspace/brand-new", {
    available: true,
    faviconUrl: null,
    id: "0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc6",
    label: "Brand New",
    parentFolder: null,
  })
  flush()
  expect(state.newProjectOpen()).toBe(false)
  expect(projectIdOverride.get()).toBe("0198e6b5-8c2a-7b1d-9e4f-2a6c8d0e1fc6")
  expect(projectPathOverride.get()).toBeNull()
  dispose()
})
