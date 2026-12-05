import { classArr } from "#ui/utils/classArr.js"

export const classesInputSurface = classArr(
  "bg-[var(--input-bg,#fff)] dark:bg-[var(--input-bg,#2e2f33)] border-input", // opaque surface and visible border
  "[&[readonly]]:border-dashed", // readonly state
  "aria-invalid:border-red-600 dark:aria-invalid:border-red-400", // error state
)
