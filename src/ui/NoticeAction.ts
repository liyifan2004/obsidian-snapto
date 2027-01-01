import { Notice } from "obsidian";

/**
 * Show a notice with one text action button, e.g. Undo after a state change.
 *
 * Light, reversible actions get a notice plus Undo instead of a confirmation
 * dialog: the action already happened, and the undo is one click away.
 */
export function showUndoNotice(message: string, undoLabel: string, onUndo: () => void): void {
  const notice = new Notice(message);
  const button = notice.messageEl.createEl("button", {
    cls: "snapto-notice-action",
    text: undoLabel,
    attr: { type: "button" },
  });
  button.addEventListener("click", (evt) => {
    evt.preventDefault();
    notice.hide();
    onUndo();
  });
}
