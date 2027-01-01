import type { SceneId } from "../types";
import {
  ACTION_VALUES,
  DELAY_MAX_MS,
  DELAY_MIN_MS,
  LEVEL_VALUES,
  MODIFIERS,
  NUMBER_DISPLAY_VALUES,
  POLICY_VALUES,
  pickEnum,
  type SnapToSettings,
} from "./DefaultSettings";

/**
 * Which property of `SnapToSettings` a declarative control edits.
 *
 * Most controls map to a top-level property with the same name. Scene switches
 * live inside `settings.scenes[scene].enabled`, so they get a namespaced key
 * that the read and write helpers below resolve.
 *
 * The read and write sides live together on purpose: a key that one side knows
 * and the other does not is a control that renders but never saves.
 */

const SCENE_PREFIX = "scene:";

export function sceneControlKey(scene: SceneId): string {
  return `${SCENE_PREFIX}${scene}`;
}

const BOOLEAN_KEYS = [
  "autoMatchEnabled",
  "notifyAutoConfirm",
  "showSignals",
  "requireShift",
  "normalizeWidth",
  "ignoreCase",
  "ignoreSeparators",
  "debug",
] as const;

type BooleanKey = (typeof BOOLEAN_KEYS)[number];

function sceneFromKey(key: string): SceneId | null {
  if (!key.startsWith(SCENE_PREFIX)) return null;
  return key.slice(SCENE_PREFIX.length) as SceneId;
}

/** Current value of a declarative control, or `undefined` for an unknown key. */
export function readSettingByKey(settings: SnapToSettings, key: string): unknown {
  const scene = sceneFromKey(key);
  if (scene !== null) return settings.scenes[scene]?.enabled;
  return (settings as unknown as Record<string, unknown>)[key];
}

/**
 * Apply a control value to settings.
 *
 * Returns `false` when the key is unknown or the value has the wrong shape, so
 * the caller skips saving. Enum values are checked against the allowed list;
 * the delay is clamped to its range as a second line of defence behind the
 * control's own `validate`.
 */
export function writeSettingByKey(
  settings: SnapToSettings,
  key: string,
  value: unknown,
): boolean {
  const scene = sceneFromKey(key);
  if (scene !== null) {
    const entry = settings.scenes[scene];
    if (!entry || typeof value !== "boolean") return false;
    entry.enabled = value;
    return true;
  }

  if ((BOOLEAN_KEYS as readonly string[]).includes(key)) {
    if (typeof value !== "boolean") return false;
    settings[key as BooleanKey] = value;
    return true;
  }

  switch (key) {
    case "autoMatchAction":
      settings.autoMatchAction = pickEnum(
        value,
        ACTION_VALUES,
        settings.autoMatchAction,
      );
      return true;
    case "conflictPolicy":
      settings.conflictPolicy = pickEnum(
        value,
        POLICY_VALUES,
        settings.conflictPolicy,
      );
      return true;
    case "matchLevel":
      settings.matchLevel = pickEnum(value, LEVEL_VALUES, settings.matchLevel);
      return true;
    case "numberDisplay":
      settings.numberDisplay = pickEnum(
        value,
        NUMBER_DISPLAY_VALUES,
        settings.numberDisplay,
      );
      return true;
    case "modifier":
      settings.modifier = pickEnum(value, MODIFIERS, settings.modifier);
      return true;
    case "delayMs":
      if (typeof value !== "number" || !Number.isFinite(value)) return false;
      settings.delayMs = Math.min(DELAY_MAX_MS, Math.max(DELAY_MIN_MS, Math.round(value)));
      return true;
    default:
      return false;
  }
}
