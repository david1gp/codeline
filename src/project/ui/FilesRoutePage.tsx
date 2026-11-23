import { useContext } from "solid-js"
import { apiFetchContext } from "../../ui/apiFetchContext.js"
import { FilesPage } from "./FilesPage.js"
import { filesScreenViewCreate } from "./filesScreenViewCreate.js"

export function FilesRoutePage() {
  const fetcher = useContext(apiFetchContext) ?? undefined
  const state = filesScreenViewCreate({ fetcher })
  return <FilesPage state={state} />
}
