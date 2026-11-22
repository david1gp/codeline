import type { Component } from "solid-js"
import { omit } from "solid-js"
import { classesDisabledModifier } from "#ui/classes/classesDisabledModifier.js"
import { classMerge } from "#ui/utils/classMerge.js"
import { type ComponentProps } from "@solidjs/web";

/** Styled native multiline textarea element. */
export const Textarea: Component<ComponentProps<"textarea">> = (p) => {
  const rest = omit(p, "class")
  return (
    <textarea
      class={classMerge(
        "flex", // layout
        "min-h-[80px] w-full", // sizing
        // "bg-transparent", // background
        "bg-gray-50 dark:bg-gray-700", // bg
        "rounded-md border border-input", // borders
        "placeholder:text-muted-foreground", // typography
        "px-3 py-2", // spacing
        "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background", // focus states
        classesDisabledModifier, // disabled
        p.class,
      )}
      {...rest}
    />
  )
}
