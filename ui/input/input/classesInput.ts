import { classesDisabledModifier } from "#ui/classes/classesDisabledModifier.js"
import { classesInputSurface } from "#ui/input/input/classesInputSurface.js"
import { classArr } from "#ui/utils/classArr.js"

export const classesInput = classArr(
  "inline-flex", // layout
  "w-full", // sizing
  classesInputSurface, // surface
  "border", // borders
  "rounded-md", // border radius
  "px-3 py-2", // spacing
  "placeholder:text-muted-foreground", // typography
  "file:border-0 file:bg-transparent file:font-medium", // file input styling
  "focus-visible:ring-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2", // focus states
  "dark:focus-visible:ring-offset-0", // focus dark
  classesDisabledModifier, // disabled
)
