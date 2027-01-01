import type { SuggestionContext } from "./SuggestionContext";

export const PROMPT_HINT_CLASS = "snapto-instruction";
export const PROMPT_HINT_ALWAYS_CLASS = "is-always";

export interface PromptHintOptions {
  enabled: boolean;
  alwaysVisible: boolean;
  command: string;
  purpose: string;
}

/**
 * Adds one row to the host's native prompt instruction line.
 *
 * The native line is the place Obsidian already uses for "keys available right
 * now", so the chord belongs there instead of a new persistent element. The
 * row is only present while the list has selectable results: showing a shortcut
 * for an empty list would promise something the key cannot do.
 */
export class PromptHintRenderer {
  private readonly hints = new Map<string, HTMLElement>();

  apply(context: SuggestionContext, options: PromptHintOptions): void {
    if (!options.enabled) {
      this.clear(context);
      return;
    }
    const host = this.instructionsHost(context);
    if (!host) {
      this.clear(context);
      return;
    }

    let hint = this.hints.get(context.id);
    if (!hint || !hint.isConnected || hint.parentElement !== host) {
      hint?.remove();
      hint = createDiv({ cls: `prompt-instruction ${PROMPT_HINT_CLASS}` });
      hint.createSpan({ cls: "prompt-instruction-command", text: options.command });
      hint.createSpan({ text: options.purpose });
      host.appendChild(hint);
      this.hints.set(context.id, hint);
    } else {
      const spans = hint.querySelectorAll<HTMLElement>("span");
      const commandEl = spans[0];
      const purposeEl = spans[1];
      if (commandEl && commandEl.textContent !== options.command) commandEl.setText(options.command);
      if (purposeEl && purposeEl.textContent !== options.purpose) purposeEl.setText(options.purpose);
    }
    hint.toggleClass(PROMPT_HINT_ALWAYS_CLASS, options.alwaysVisible);
  }

  clear(context: SuggestionContext): void {
    const hint = this.hints.get(context.id);
    if (hint) hint.remove();
    this.hints.delete(context.id);
  }

  clearAll(): void {
    for (const hint of this.hints.values()) hint.remove();
    this.hints.clear();
  }

  /**
   * The native `.prompt-instructions` element that belongs to this surface.
   *
   * Suggest modals keep it as a direct child of `.prompt`; popover suggesters
   * keep it beside the suggestion container. Walking up a few ancestors finds
   * both without depending on which host rendered it first.
   */
  private instructionsHost(context: SuggestionContext): HTMLElement | null {
    let node: HTMLElement | null = context.containerEl;
    for (let depth = 0; depth < 4 && node; depth += 1) {
      const direct = node.querySelector<HTMLElement>(":scope > .prompt-instructions");
      if (direct) return direct;
      node = node.parentElement;
    }
    return null;
  }
}
