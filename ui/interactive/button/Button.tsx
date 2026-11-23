import type { Component } from "solid-js"
import { omit } from "solid-js"
import { classesDisabledDirectly } from "#ui/classes/classesDisabledDirectly.js"
import { type ButtonCvaProps, buttonCva2 } from "#ui/interactive/button/buttonCva.js"
import { classesButtonClickAnimation } from "#ui/interactive/button/classesButtonClickAnimation.js"
import { type ComponentProps } from "@solidjs/web"

export interface ButtonProps extends ComponentProps<"button">, ButtonCvaProps {}

/** Primary clickable button with variant and size styling and a click animation. */
export const Button: Component<ButtonProps> = (p) => {
  const rest = omit(p, "variant", "size", "class", "type")
  return (
    <button
      class={[
        buttonCva2(
          p.variant,
          p.size,
          classesButtonClickAnimation,
          p.disabled && classesDisabledDirectly,
          typeof p.class === "string" ? p.class : undefined,
        ),
        typeof p.class === "string" ? undefined : p.class,
      ]}
      type={p.type ?? "button"}
      {...rest}
    />
  )
}
