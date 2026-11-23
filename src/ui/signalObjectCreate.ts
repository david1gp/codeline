import { type Accessor, createSignal, type Setter } from "solid-js"

export function signalObjectCreate<T>(value: T): { get: Accessor<T>; set: Setter<T> } {
  const [get, set] =
    typeof value === "function" ? createSignal<T>(() => value) : createSignal<T>(value as Exclude<T, Function>)
  return { get, set }
}
