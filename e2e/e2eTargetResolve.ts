import { e2eOriginGet } from "./e2eOriginGet.js"

export function e2eTargetResolve(mode: string | undefined, env: NodeJS.ProcessEnv) {
  const target = mode ?? "preview"
  if (target !== "production" && target !== "preview") throw new Error("Specify production or preview target")
  const productionOrigin = "https://codeline-preview.david-siewert.com"
  const previewOrigin = e2eOriginGet(
    env.E2E_PREVIEW_ORIGIN ?? env.PUBLIC_ORIGIN ?? (target === "production" ? productionOrigin : undefined),
    "E2E_PREVIEW_ORIGIN",
  )
  const origin = target === "production" ? productionOrigin : previewOrigin
  if (target === "preview" && origin === productionOrigin)
    throw new Error("Preview origin matches production; set E2E_PREVIEW_ORIGIN to a non-production HTTPS origin")
  if (!origin.startsWith("https://") || new URL(origin).origin !== origin)
    throw new Error("The selected E2E origin must be an HTTPS origin")
  return { target, origin, productionOrigin, previewOrigin } as const
}
