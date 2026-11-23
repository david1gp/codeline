import { untrack } from "solid-js"
import { buttonVariant } from "#ui/interactive/button/buttonCva.js"
import { CorvuDialog } from "#ui/interactive/dialog/CorvuDialog.jsx"
import type { ProjectRegistryApiProject } from "../api/projectRegistryApiProjectSchema.js"
import type { ProjectRegistryState } from "./projectRegistryState.js"
import type { ActiveProjectState } from "./activeProjectStateCreate.js"
import { applicationIcon } from "../../ui/applicationIcon.js"
import { NewProjectForm } from "./NewProjectForm.js"
import { newProjectDialogStateCreate } from "./newProjectDialogStateCreate.js"
import { type JSX } from "@solidjs/web"

export function NewProjectDialog(props: {
  activeProject: ActiveProjectState
  buttonClass?: string
  buttonChildren?: JSX.Element
  idPrefix: string
  onProjectConfirmed?: (projectPath: string, project?: ProjectRegistryApiProject) => void
  onOpenChange?: (open: boolean) => void
  open?: () => boolean
  projectRegistry?: ProjectRegistryState
}) {
  const state = newProjectDialogStateCreate({
    get activeProject() {
      return props.activeProject
    },
    idPrefix: untrack(() => props.idPrefix),
    onProjectConfirmed: (path, project) => props.onProjectConfirmed?.(path, project),
    open: () => props.open?.(),
    get projectRegistry() {
      return props.projectRegistry
    },
  })

  return (
    <CorvuDialog
      title="New Project"
      description="Select an existing folder. Codeline will not create a directory."
      buttonChildren={props.buttonChildren ?? "New Project"}
      class={props.buttonClass ?? "h-8 w-full justify-start px-2 text-xs font-normal text-faint"}
      icon={applicationIcon.projectCreate}
      iconClass="size-4"
      innerClass="w-[min(92vw,36rem)]"
      open={state.open()}
      onOpenChange={(open) => {
        state.openChange(open)
        props.onOpenChange?.(open)
      }}
      variant={buttonVariant.ghost}
    >
      <NewProjectForm state={state} />
    </CorvuDialog>
  )
}
