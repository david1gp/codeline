import { flush } from "solid-js"
import { expect, mock, test } from "bun:test"
import * as solidRuntime from "solid-js"
import { createRoot, createSignal } from "solid-js"

const { projectAvatarStateCreate } = await import("./projectAvatarStateCreate.js")

test("project avatar falls back after a favicon error and retries a replacement URL", () => {
  const root = createRoot((dispose) => {
    const [faviconUrl, faviconUrlSet] = createSignal<string | null>("/favicon.ico?revision=1")
    const state = projectAvatarStateCreate({ faviconUrl, name: () => "Codeline" })
    return { dispose, faviconUrlSet, state }
  })

  flush()
  expect(root.state.showFavicon()).toBe(true)
  root.state.faviconError()
  flush()
  expect(root.state.showFavicon()).toBe(false)
  expect(root.state.letter()).toBe("C")

  root.faviconUrlSet("/favicon.ico?revision=2")
  flush()
  expect(root.state.showFavicon()).toBe(true)
  root.dispose()
})
