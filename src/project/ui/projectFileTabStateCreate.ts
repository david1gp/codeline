import { signalObjectCreate } from "../../ui/signalObjectCreate.js"
import { createResult, createResultError, type Result } from "@adaptive-ds/result"
import { projectPathValidate } from "../actions/projectPathValidate.js"

type ProjectFileTab = {
  displayMode: "preview" | "source"
  path: string
}

function projectFileTabPathResolve(relativePath: string, op: string): Result<string> {
  const path = projectPathValidate(relativePath)
  if (!path.success) return createResultError(op, path.errorMessage)
  if (path.data.normalizedPath === "") return createResultError(op, "A file path is required")
  return createResult(path.data.normalizedPath)
}

export function projectFileTabStateCreate() {
  const tabs = signalObjectCreate<readonly ProjectFileTab[]>([])
  const activePath = signalObjectCreate<string | null>(null)

  const tabOpen = (relativePath: string): Result<ProjectFileTab> => {
    const op = "projectFileTabOpen"
    const path = projectFileTabPathResolve(relativePath, op)
    if (!path.success) return path

    const existing = tabs.get().find((tab) => tab.path === path.data)
    if (existing) {
      activePath.set(existing.path)
      return createResult(existing)
    }

    const tab = { displayMode: "source" as const, path: path.data }
    tabs.set([...tabs.get(), tab])
    activePath.set(tab.path)
    return createResult(tab)
  }

  const tabSelect = (relativePath: string): Result<void> => {
    const op = "projectFileTabSelect"
    const path = projectFileTabPathResolve(relativePath, op)
    if (!path.success) return path
    if (!tabs.get().some((tab) => tab.path === path.data)) {
      return createResultError(op, "The file tab is not open")
    }

    activePath.set(path.data)
    return createResult(undefined)
  }

  const tabClose = (relativePath: string): Result<{ activePath: string | null; wasActive: boolean }> => {
    const op = "projectFileTabClose"
    const path = projectFileTabPathResolve(relativePath, op)
    if (!path.success) return path

    const currentTabs = tabs.get()
    const closedIndex = currentTabs.findIndex((tab) => tab.path === path.data)
    if (closedIndex < 0) return createResultError(op, "The file tab is not open")

    const remainingTabs = currentTabs.filter((tab) => tab.path !== path.data)
    tabs.set(remainingTabs)
    const previousActive = activePath.get()
    const wasActive = previousActive === path.data
    const nextActive = wasActive ? ((remainingTabs[closedIndex - 1] ?? remainingTabs[0])?.path ?? null) : previousActive
    if (wasActive) activePath.set(nextActive)
    return createResult({ activePath: nextActive, wasActive })
  }

  const tabDisplayModeSelect = (relativePath: string, displayMode: "preview" | "source"): Result<void> => {
    const op = "projectFileTabDisplayModeSelect"
    const path = projectFileTabPathResolve(relativePath, op)
    if (!path.success) return path

    const currentTabs = tabs.get()
    if (!currentTabs.some((tab) => tab.path === path.data)) {
      return createResultError(op, "The file tab is not open")
    }

    tabs.set(currentTabs.map((tab) => (tab.path === path.data ? { ...tab, displayMode } : tab)))
    return createResult(undefined)
  }

  return {
    activePath: activePath.get,
    tabClose,
    tabDisplayModeSelect,
    tabOpen,
    tabSelect,
    tabs: tabs.get,
  }
}
