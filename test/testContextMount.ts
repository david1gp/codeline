import { type Context, createRenderEffect } from "solid-js"
import { createComponent, type JSX } from "@solidjs/web"

/** Keep a Solid 2 provider's lazy children observed for the lifetime of the test root. */
export function testContextMount<T>(context: Context<T>, value: T, setup: () => JSX.Element): void {
  const children: unknown = createComponent(context, {
    value,
    get children() {
      return setup()
    },
  })
  createRenderEffect(
    () => (typeof children === "function" ? children() : children),
    () => {},
  )
}
