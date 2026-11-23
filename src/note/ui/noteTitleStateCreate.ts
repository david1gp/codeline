import { createEffect, createSignal, onCleanup, untrack } from "solid-js"
import { noteContentTitleDerive } from "./noteContentTitleDerive.js"

const debounceDefaultMs = 200

type NoteTitleStateOptions = {
  content: () => string
  debounceMs?: number
}

export function noteTitleStateCreate(options: NoteTitleStateOptions) {
  const delay = options.debounceMs ?? debounceDefaultMs
  const [title, titleSet] = createSignal(noteContentTitleDerive(untrack(options.content)))

  createEffect(
    () => noteContentTitleDerive(options.content()),
    (next) => {
      const timer = setTimeout(() => titleSet(next), delay)
      return () => clearTimeout(timer)
    },
  )

  return { title }
}
