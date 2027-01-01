import type { SuggestionContext } from "./SuggestionContext";

export const AUTO_TARGET_CLASS = "snapto-auto-target";
const FLASH_MS = 900;

/**
 * Briefly marks the row auto match moved the highlight to.
 *
 * The marker is a plugin-owned class on the row; the visible bar is painted by
 * an inset shadow so the row's layout does not change while it animates. The
 * class is removed after the animation, or earlier when the row is marked again.
 */
export class RowSignal {
  private readonly timers = new Map<HTMLElement, number>();

  flash(context: SuggestionContext, index: number): void {
    const row = context.getSelectableRows().find((pair) => pair.index === index)?.row;
    if (!row) return;
    this.clearRow(row);
    row.addClass(AUTO_TARGET_CLASS);
    const win = row.ownerDocument.defaultView;
    if (!win) {
      row.removeClass(AUTO_TARGET_CLASS);
      return;
    }
    const timer = win.setTimeout(() => {
      this.timers.delete(row);
      row.removeClass(AUTO_TARGET_CLASS);
    }, FLASH_MS);
    this.timers.set(row, timer);
  }

  clear(): void {
    for (const [row, timer] of this.timers) {
      row.ownerDocument.defaultView?.clearTimeout(timer);
      row.removeClass(AUTO_TARGET_CLASS);
    }
    this.timers.clear();
  }

  private clearRow(row: HTMLElement): void {
    const timer = this.timers.get(row);
    if (timer !== undefined) {
      row.ownerDocument.defaultView?.clearTimeout(timer);
      this.timers.delete(row);
    }
    row.removeClass(AUTO_TARGET_CLASS);
  }
}
