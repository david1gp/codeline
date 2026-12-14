import { expect, test } from "bun:test"
import { e2eTargetResolve } from "../../e2e/e2eTargetResolve.js"

const env = { E2E_PREVIEW_ORIGIN: "https://preview.example.test" }

test("preview is the default and production is explicit", () => {
  expect(e2eTargetResolve(undefined, env)).toMatchObject({ target: "preview", origin: env.E2E_PREVIEW_ORIGIN })
  expect(e2eTargetResolve("production", env)).toMatchObject({
    target: "production",
    origin: "https://codeline-preview.david-siewert.com",
  })
})

test("preview rejects the production origin and obsolete targets", () => {
  expect(() => e2eTargetResolve(undefined, { PUBLIC_ORIGIN: "https://codeline-preview.david-siewert.com" })).toThrow(
    "Preview origin matches production",
  )
  expect(() => e2eTargetResolve("dev", env)).toThrow("Specify production or preview")
})
