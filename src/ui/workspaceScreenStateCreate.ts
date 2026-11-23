import { onCleanup, onSettled, useContext } from "solid-js"
import { activeProjectStateCreate } from "../project/ui/activeProjectStateCreate.js"
import { filesScreenViewCreate } from "../project/ui/filesScreenViewCreate.js"
import { projectRegistryStateCreate } from "../project/ui/projectRegistryStateCreate.js"
import { providerModelSelectorStateCreate } from "../providers/ui/providerModelSelectorStateCreate.js"
import type { SessionDetailSourceFactory } from "../session/client/sessionDetailSourceFactory.js"
import { chatCommandCatalogStateCreate } from "../session/ui/chatCommandCatalogStateCreate.js"
import { selectedSessionStateCreate } from "../session/ui/selectedSessionStateCreate.js"
import { sessionDrawerContext } from "../session/ui/sessionDrawerContext.js"
import { sessionListStateCreate } from "../session/ui/sessionListStateCreate.js"
import {
  type SessionNavigationState,
  sessionNavigationStateCreate,
} from "../session/ui/sessionNavigationStateCreate.js"
import type { SessionProjectIdOverride } from "../session/ui/sessionProjectIdOverride.js"
import type { SessionProjectPathOverride } from "../session/ui/sessionProjectPathOverride.js"
import type { SessionProjectTarget } from "../session/ui/sessionProjectTarget.js"
import { sessionResourceSelectorStateCreate } from "../session/ui/sessionResourceSelectorStateCreate.js"
import type { SessionSidebarRouteState } from "../session/ui/sessionSidebarRouteStateCreate.js"
import { sessionTargetSelectorStateCreate } from "../session/ui/sessionTargetSelectorStateCreate.js"
import { applicationAccountContext } from "./applicationAccountContext.js"
import { applicationNavigationContext } from "./applicationNavigationContext.js"
import { applicationShellContext } from "./applicationShellContext.js"
import { applicationShellStateCreate } from "./applicationShellStateCreate.js"
import { appShellContext } from "./appShellContext.js"
import { eventFeedCoordinatorContext } from "./eventFeedCoordinatorContext.js"
import { signalObjectCreate } from "./signalObjectCreate.js"
import { workspacePageStateCreate } from "./workspacePageStateCreate.js"
import type { WorkspaceScreenView } from "./workspaceScreenView.js"
import { workspaceSessionNewOpen } from "./workspaceSessionNewOpen.js"

type WorkspaceScreenStateOptions = {
  eventSourceFactory?: SessionDetailSourceFactory
  fetcher?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
}

export function workspaceScreenStateCreate(
  navigation: SessionNavigationState = sessionNavigationStateCreate(),
  sidebarRoute?: SessionSidebarRouteState,
  options: WorkspaceScreenStateOptions = {},
): WorkspaceScreenView {
  const shell = useContext(applicationShellContext) ?? applicationShellStateCreate()
  const appShell = useContext(appShellContext) ?? undefined
  const applicationNavigation = useContext(applicationNavigationContext) ?? undefined
  const eventFeed = useContext(eventFeedCoordinatorContext) ?? undefined
  const activeProject = appShell?.activeProject ?? activeProjectStateCreate()
  const drawer = useContext(sessionDrawerContext) ?? workspacePageStateCreate()
  const account = useContext(applicationAccountContext) ?? undefined
  const pwa = appShell?.pwa
  const projectRegistry =
    appShell?.projectRegistry ??
    projectRegistryStateCreate({
      accountId: () => account?.userId() ?? null,
      fetch: options.fetcher,
    })
  const unregisterProjectRegistryEventFeed = eventFeed?.registerRunLifecycle(() => projectRegistry.refresh())
  if (unregisterProjectRegistryEventFeed !== undefined) onCleanup(unregisterProjectRegistryEventFeed)
  // `~` is a valid session reference, but it is not necessarily a project in the
  // configured discovery roots. Path-based project reads must wait for a confirmed path.
  const discoveredProjectPathResolve = (path: string | null) => (path === "~" ? null : path)
  const pendingProjectTargetState = signalObjectCreate<SessionProjectTarget | null>(null)
  const projectPathOverrideState = signalObjectCreate<string | null>(null)
  const projectPathOverride: SessionProjectPathOverride = {
    get: projectPathOverrideState.get,
    set: (value) => {
      pendingProjectTargetState.set(null)
      projectPathOverrideState.set(value)
    },
  }
  const projectIdOverrideState = signalObjectCreate<string | null>(null)
  const newSessionDialogOpenState = signalObjectCreate(false)
  const projectCreateOpenState = signalObjectCreate(false)
  const projectIdOverride: SessionProjectIdOverride = {
    get: projectIdOverrideState.get,
    set: (value) => {
      pendingProjectTargetState.set(null)
      projectIdOverrideState.set(value)
    },
  }
  const pendingProjectTargetSet = (target: SessionProjectTarget) => {
    pendingProjectTargetState.set(target)
    projectIdOverrideState.set(target.kind === "registered" ? target.projectId : null)
    projectPathOverrideState.set(target.kind === "path" ? target.projectPath : null)
  }
  // The dialog owns the pending project choice through this shared signal. Every
  // pre-session consumer must derive from it so inspection/context reads and the
  // create request cannot silently use different projects.
  const pendingSessionProjectId = () => {
    const target = pendingProjectTargetState.get()
    if (target?.kind === "registered") return target.projectId
    if (target?.kind === "path") return null
    return projectIdOverride.get() ?? activeProject.project().id ?? null
  }
  const pendingSessionProjectPath = () => {
    const target = pendingProjectTargetState.get()
    if (target?.kind === "path") return target.projectPath
    if (target?.kind === "registered") return null
    return pendingSessionProjectId() === null ? (projectPathOverride.get() ?? activeProject.project().path) : null
  }
  const pendingSessionInspectionProjectPath = () => discoveredProjectPathResolve(pendingSessionProjectPath())
  // The target selector consumes the pending resource selection, and the resource
  // selector consumes the selected target. Both sides read through accessors, so the
  // target selector is referenced lazily instead of creating a construction cycle.
  let sessionTargetSelector: ReturnType<typeof sessionTargetSelectorStateCreate> | undefined
  const sessionResourceSelector = sessionResourceSelectorStateCreate({
    fetch: options.fetcher,
    isOnline: () => pwa?.status() !== "offline",
    pendingProjectTarget: pendingProjectTargetState.get,
    projectId: pendingSessionProjectId,
    projectPath: () => (navigation.selectedSessionId() === null ? pendingSessionInspectionProjectPath() : null),
    projectRegistry,
    selectedAgentId: () => sessionTargetSelector?.selectedAgentId() ?? null,
    selectedServerId: () => sessionTargetSelector?.selectedServerId() ?? null,
    selectedSessionId: navigation.selectedSessionId,
  })
  sessionTargetSelector = sessionTargetSelectorStateCreate({
    accountId: () => account?.userId() ?? null,
    activeProjectId: pendingSessionProjectId,
    activeProjectPath: pendingSessionProjectPath,
    isOnline: () => pwa?.status() !== "offline",
    isNewSessionRoute: navigation.isNewSessionRoute,
    pendingProjectResourcesWait: () => sessionResourceSelector.waitForPendingResources(),
    pendingProjectTargetSet,
    pendingAgentPrompt: sessionResourceSelector.agentPrompt,
    pendingInstructionOverrides: sessionResourceSelector.instructionOverrides,
    selectedSessionId: navigation.selectedSessionId,
    sessionNew: navigation.startNewSession,
    sessionSelect: navigation.selectSession,
  })
  // The composer's slash-command catalog is project-scoped and shared by the
  // pre-session and existing-session composers, so one discovery read backs both.
  // An open session is scoped to the project it was created in, not to whichever
  // project the sidebar currently highlights, because that is the project whose
  // commands the server will expand for it. Only the pre-session composer follows
  // the active project, which is the project its session would be created in.
  // Interpolation availability follows the primary agent's effective bash tool.
  // The catalog and the selected-session state are mutually dependent, so the
  // session's project is read lazily instead of creating a construction cycle.
  let selectedSessionProjectPath: () => string | null = () => null
  const commandCatalog = chatCommandCatalogStateCreate({
    allowedGlobalCommandNames: (names) =>
      navigation.selectedSessionId() === null ? sessionTargetSelector!.allowedGlobalCommandNames(names) : undefined,
    ...(options.fetcher === undefined ? {} : { fetch: options.fetcher }),
    isBashEnabled: () => sessionResourceSelector.agentTools().some((entry) => entry.isPrimary && entry.bash),
    isOnline: () => pwa?.status() !== "offline",
    projectId: () => (navigation.selectedSessionId() === null ? pendingSessionProjectId() : null),
    projectPath: () =>
      navigation.selectedSessionId() === null
        ? pendingSessionInspectionProjectPath()
        : discoveredProjectPathResolve(selectedSessionProjectPath()),
  })
  const providerModelSelector = providerModelSelectorStateCreate({
    accountId: () => account?.userId() ?? null,
    agentId: sessionTargetSelector.selectedAgentId,
    isOnline: () => pwa?.status() !== "offline",
    sessionId: navigation.selectedSessionId,
  })
  const selectedSessionState = selectedSessionStateCreate({
    codelineExecution: providerModelSelector.codelineExecution,
    commandCatalog,
    eventSourceFactory: options.eventSourceFactory,
    navigation: () => navigation,
    rightPanelClose: shell.rightPanelClose,
    rightPanelShow: shell.rightPanelShow,
    sessionCreateErrorMessage: sessionTargetSelector.sessionCreateErrorMessage,
    sessionCreateStart: sessionTargetSelector.sessionCreateStart,
    sessionTargetAvailable: sessionTargetSelector.canCreateSession,
  })
  selectedSessionProjectPath = () => selectedSessionState.session()?.projectPath ?? null
  const sessionList = sessionListStateCreate(() => navigation, sidebarRoute, { fetcher: options.fetcher })
  onSettled(() => {
    const workspaceActionsUnregister = applicationNavigation?.workspaceActions.register({
      folderCreateOpen: sessionList.actions.folderCreateOpen,
      projectCreateOpen: () => projectCreateOpenState.set(true),
      sessionNew: (projectId) => {
        workspaceSessionNewOpen(projectId, {
          newSessionDialogOpen: newSessionDialogOpenState,
          pendingProjectTarget: pendingProjectTargetState,
          projectIdOverride: projectIdOverrideState,
          projectPathOverride: projectPathOverrideState,
        })
      },
    })
    shell.rightPanelEnable()
    return () => {
      workspaceActionsUnregister?.()
      shell.rightPanelDisable()
    }
  })
  onCleanup(drawer.sessionDrawerClose)

  return {
    activeProject,
    drawer,
    files: filesScreenViewCreate({ fetcher: options.fetcher, projectRegistry }),
    projectIdOverride,
    projectCreateOpen: projectCreateOpenState.get,
    projectCreateOpenChange: projectCreateOpenState.set,
    projectPathOverride,
    projectRegistry,
    newSessionDialogOpen: newSessionDialogOpenState.get,
    newSessionDialogOpenChange: newSessionDialogOpenState.set,
    providerModelSelector,
    selectedSession: selectedSessionState,
    sessionList,
    sessionResourceSelector,
    sessionTargetSelector,
    shell,
  }
}
