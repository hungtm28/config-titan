export function shouldReplaceEditorDraft(dirty: boolean, saving: boolean) {
  return !dirty && !saving;
}
