import { useSearchParams } from "@solidjs/router"
import { literal, safeParse } from "valibot"

const openDialogParam = literal("open")

export function buttonsDemoStateCreate() {
  const [searchParams, searchParamsSet] = useSearchParams()

  return {
    dialogOpen: () => safeParse(openDialogParam, searchParams.buttonDialog).success,
    dialogOpenChange: (open: boolean) =>
      searchParamsSet({ buttonDialog: open ? "open" : undefined }, { replace: true }),
  }
}
