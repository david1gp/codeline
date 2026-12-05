export function configurationCheckboxStateCreate(checked: () => boolean) {
  return {
    restoreChecked(event: Event) {
      if (event.target instanceof HTMLInputElement && event.target.type === "checkbox") event.target.checked = checked()
    },
  }
}
