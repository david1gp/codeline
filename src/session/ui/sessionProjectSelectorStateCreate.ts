import { createEffect, untrack, useContext } from "solid-js"
import type { ProjectRegistryApiProject } from "../../project/api/projectRegistryApiProjectSchema.js"
import type { ActiveProjectState } from "../../project/ui/activeProjectStateCreate.js"
import { activeProjectStateCreate } from "../../project/ui/activeProjectStateCreate.js"
import { appShellContext } from "../../ui/appShellContext.js"
import type { SessionResourceSelectorView } from "./sessionResourceSelectorView.js"
import { signalObjectCreate } from "../../ui/signalObjectCreate.js"

type SessionProjectSelectorStateOptions = {
  activeProject?: () => ActiveProjectState | undefined
  resources: () => SessionResourceSelectorView
}

/**
 * Owns the controlled New Project dialog outside the dismissing popover and selects
 * its confirmed project after the shared registry refresh makes it available.
 */
export function sessionProjectSelectorStateCreate(options: SessionProjectSelectorStateOptions) {
  const appShell = useContext(appShellContext) ?? undefined
  const fallbackActiveProject = activeProjectStateCreate()
  const newProjectOpen = signalObjectCreate(false)
  // A confirmed project only becomes selectable once the shared registry lists it.
  let pendingProjectId: string | null = null

  const resources = () => options.resources()

  createEffect(
    () => {
      const state = resources()
      return { state, projects: state.projects() }
    },
    ({ state, projects }) => {
      if (pendingProjectId === null || !projects.some((project) => project.id === pendingProjectId)) return
      const id = pendingProjectId
      pendingProjectId = null
      untrack(() => state.projectSelect(id))
    },
  )

  return {
    activeProject: (): ActiveProjectState =>
      options.activeProject?.() ?? appShell?.activeProject ?? fallbackActiveProject,
    newProjectConfirmed: (_projectPath: string, project?: ProjectRegistryApiProject) => {
      newProjectOpen.set(false)
      if (project === undefined) return
      const state = resources()
      if (state.projects().some(({ id }) => id === project.id)) state.projectSelect(project.id)
      else pendingProjectId = project.id
    },
    newProjectOpen: newProjectOpen.get,
    newProjectOpenChange: (nextOpen: boolean) => newProjectOpen.set(nextOpen),
    newProjectStart: () => newProjectOpen.set(true),
  }
}

export type SessionProjectSelectorState = ReturnType<typeof sessionProjectSelectorStateCreate>
