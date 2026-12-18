import { useContext } from "solid-js"
import { apiFetchContext } from "../../ui/apiFetchContext.js"
import { NoteWorkspacePage } from "./NoteWorkspacePage.js"
import { noteRoutePageStateCreate } from "./noteRoutePageStateCreate.js"
import { noteWorkspaceScreenStateCreate } from "./noteWorkspaceScreenStateCreate.js"

export function NoteRoutePage() {
  const fetcher = useContext(apiFetchContext) ?? undefined
  const route = noteRoutePageStateCreate()
  const state = noteWorkspaceScreenStateCreate({ fetcher, noteId: route.noteId })
  return <NoteWorkspacePage state={state} />
}
