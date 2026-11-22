import type { Component, Element as JSXElement } from "solid-js"

export type RouteComponent = Component<any> | (() => JSXElement)

export type RouteObject = {
  path: string | string[]
  component: RouteComponent
}

export type RouteConfig = RouteObject[]
