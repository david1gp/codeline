import { useContext } from "solid-js"
import { apiFetchContext } from "../../ui/apiFetchContext.js"
import { NewNotePage } from "./NewNotePage.js"
import { newNotePageStateCreate } from "./newNotePageStateCreate.js"

export function NewNoteRoutePage() {
  const fetcher = useContext(apiFetchContext) ?? undefined
  const state = newNotePageStateCreate({ fetcher })
  return <NewNotePage state={state} />
}
