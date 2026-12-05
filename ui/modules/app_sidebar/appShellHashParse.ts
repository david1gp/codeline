import type { AppSidebarNavGroup } from "#ui/modules/app_sidebar/AppSidebarNavGroup.js"

/** Resolve both area-qualified routes and the original single-segment routes. */
export function appShellHashParse(
  hash: string,
  groups: AppSidebarNavGroup[],
  areas?: readonly { id: string }[],
): { area?: string; item?: string } | undefined {
  const slug = (value: string) => value.toLowerCase().replaceAll(" ", "-")
  const parts = hash.replace(/^#\/?/, "").split("/")
  if (!parts[0] || parts.length > 2) return undefined
  const area = parts.length === 2 ? areas?.find((entry) => slug(entry.id) === parts[0])?.id : undefined
  if (parts.length === 2 && !area) return undefined
  const itemSlug = parts.length === 2 ? parts[1] : parts[0]
  const item = groups.flatMap((group) => group.items).find((entry) => slug(entry.id ?? entry.label) === itemSlug)
  return { area, item: item ? (item.id ?? item.label) : undefined }
}
