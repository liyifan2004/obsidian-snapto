import { Platform } from "obsidian";
import type { ModifierKey } from "../settings/DefaultSettings";

/**
 * Labels for the number shortcut chord.
 *
 * One source for the settings page, the prompt hint line and the notices, so
 * the chord shown to the user is always the chord that was registered.
 */
export function modifierSymbol(modifier: ModifierKey): string {
  const mac = Platform.isMacOS;
  switch (modifier) {
    case "Ctrl":
      return mac ? "⌃" : "Ctrl";
    case "Alt":
      return mac ? "⌥" : "Alt";
    case "Meta":
      return mac ? "⌘" : "Meta";
    default:
      return mac ? "⌘" : "Ctrl";
  }
}

/** The chord as separate keys, ending in the digit range. */
export function chordTokens(modifier: ModifierKey, requireShift: boolean): string[] {
  const mac = Platform.isMacOS;
  const tokens = [modifierSymbol(modifier)];
  if (requireShift) tokens.push(mac ? "⇧" : "Shift");
  tokens.push("1–9");
  return tokens;
}

/** The chord as one string, e.g. `⌘⇧1–9` on macOS or `Ctrl+Shift+1–9` elsewhere. */
export function chordText(modifier: ModifierKey, requireShift: boolean): string {
  const tokens = chordTokens(modifier, requireShift);
  return tokens.join(Platform.isMacOS ? "" : "+");
}

/** `Mod` plus a single key, e.g. `⌘O` on macOS or `Ctrl+O` elsewhere. */
export function modShortcut(key: string): string {
  const primary = modifierSymbol("Mod");
  return Platform.isMacOS ? `${primary}${key}` : `${primary}+${key}`;
}
