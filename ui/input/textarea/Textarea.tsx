import { cn } from "cn"
import type { Component } from "solid-js"
import { omit } from "solid-js"
import { classesDisabledModifier } from "#ui/classes/classesDisabledModifier.js"
import { classesInputSurface } from "#ui/input/input/classesInputSurface.js"
import { type ComponentProps } from "@solidjs/web"

/** Styled native multiline textarea element. */
export const Textarea: Component<ComponentProps<"textarea">> = (p) => {
  const rest = omit(p, "class")
  return (
    <textarea
      class={cn(
        "flex", // layout
        "min-h-[80px] w-full", // sizing
        classesInputSurface, // surface
        "rounded-md border", // borders
        "placeholder:text-muted-foreground", // typography
        "px-3 py-2", // spacing
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ring-offset-background", // focus states
        classesDisabledModifier, // disabled
        p.class,
      )}
      {...rest}
    />
  )
}
