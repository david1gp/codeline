import { useContext } from "solid-js"
import { apiFetchContext } from "../../ui/apiFetchContext.js"
import { NotesPage } from "./NotesPage.js"
import { notesPageStateCreate } from "./notesPageStateCreate.js"

export function NotesRoutePage() {
  const fetcher = useContext(apiFetchContext) ?? undefined
  const state = notesPageStateCreate({ fetcher })
  return <NotesPage state={state} />
}
