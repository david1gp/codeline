/** Tailwind v4 default font sizes in rem; `text-*` utilities read these through CSS variables. */
const textSizes = {
  xs: 0.75,
  sm: 0.875,
  base: 1,
  lg: 1.125,
  xl: 1.25,
  "2xl": 1.5,
  "3xl": 1.875,
  "4xl": 2.25,
}

/**
 * Inline style that scales all Tailwind `text-*` sizes inside the element by `scale`.
 * Only font sizes change (line heights are ratios); spacing and icons keep their size.
 */
export function appFontScaleStyle(scale: number): Record<string, string> {
  const style: Record<string, string> = { "font-size": `${scale}rem` }
  for (const [name, rem] of Object.entries(textSizes)) style[`--text-${name}`] = `${rem * scale}rem`
  return style
}
