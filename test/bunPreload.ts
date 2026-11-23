import { mock } from "bun:test"
import * as solidJsxRuntime from "./solidJsxRuntime.js"

// Bun's browser condition selects the HTML-entity decoder that requires a
// document. Use the package's environment-neutral decoder for DOM-less tests.
const decoder = await import(new URL("./index.js", import.meta.resolve("decode-named-character-reference")).href)
mock.module("decode-named-character-reference", () => decoder)

Bun.plugin({
  name: "solid-jsx-runtime",
  setup(build) {
    // Bun loads TSX lazily in state and route tests; Solid's JSX entries
    // expect its compiler rather than Bun's automatic JSX runtime.
    build.module("@solidjs/web/jsx-dev-runtime", () => ({ loader: "object", exports: solidJsxRuntime }))
    build.module("@solidjs/web/jsx-runtime", () => ({ loader: "object", exports: solidJsxRuntime }))
  },
})
