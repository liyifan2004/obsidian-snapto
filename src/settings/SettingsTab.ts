import {
  App,
  Plugin,
  PluginSettingTab,
  type Setting,
  type SettingDefinition,
  type SettingDefinitionItem,
} from "obsidian";
import { t } from "../i18n";
import type { MatchLevel, SceneId } from "../types";
import {
  ACTION_VALUES,
  DELAY_MAX_MS,
  DELAY_MIN_MS,
  LEVEL_VALUES,
  MODIFIERS,
  NUMBER_DISPLAY_VALUES,
  POLICY_VALUES,
  SCENE_IDS,
  type SnapToSettings,
} from "./DefaultSettings";
import { readSettingByKey, sceneControlKey, writeSettingByKey } from "./SettingControls";

export interface SettingsHost {
  settings: SnapToSettings;
  saveSettings(): Promise<void>;
  /** Called after a change that needs live surfaces re-synced. */
  onSettingsChanged(): void;
}

const LEVEL_LABELS: Record<MatchLevel, () => string> = {
  exact: () => t("levelExact"),
  normalized: () => t("levelNormalized"),
  prefix: () => t("levelPrefix"),
  contains: () => t("levelContains"),
  fuzzy: () => t("levelFuzzy"),
};

function optionsFor<V extends string>(
  values: readonly V[],
  label: (value: V) => string,
): Record<string, string> {
  const options: Record<string, string> = {};
  for (const value of values) options[value] = label(value);
  return options;
}

/** Scene captions live here so the settings page owns its own vocabulary. */
function sceneLabels(scene: SceneId): { name: string; desc: string } {
  switch (scene) {
    case "quick-switcher":
      return { name: t("sceneQuickSwitcher"), desc: t("sceneQuickSwitcherDesc") };
    case "command-palette":
      return { name: t("sceneCommandPalette"), desc: t("sceneCommandPaletteDesc") };
    case "plugin-modal":
      return { name: t("scenePluginModal"), desc: t("scenePluginModalDesc") };
    case "editor-suggest":
      return { name: t("sceneEditorSuggest"), desc: t("sceneEditorSuggestDesc") };
    default:
      return { name: t("scenePopoverSuggest"), desc: t("scenePopoverSuggestDesc") };
  }
}

/**
 * A group's opening paragraph.
 *
 * Declarative groups have a heading but no description slot, so the intro is a
 * control-less row that shows the text as its description. It is kept out of
 * settings search: it explains the group, it is not a setting.
 */
function intro(text: string): SettingDefinition {
  return {
    name: text,
    searchable: false,
    render: (setting: Setting) => {
      setting.setName("");
      setting.setDesc(text);
    },
  };
}

function validateDelay(value: number): string | void {
  if (!Number.isFinite(value) || value < DELAY_MIN_MS || value > DELAY_MAX_MS) {
    return t("delayInvalid", { min: DELAY_MIN_MS, max: DELAY_MAX_MS });
  }
  return undefined;
}

export class SnapToSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly host: Plugin & SettingsHost,
  ) {
    super(app, host);
  }

  getControlValue(key: string): unknown {
    return readSettingByKey(this.host.settings, key);
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if (!writeSettingByKey(this.host.settings, key, value)) return;
    this.host.onSettingsChanged();
    await this.host.saveSettings();
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        type: "group",
        heading: t("headingGeneral"),
        items: [
          intro(t("generalDesc")),
          {
            name: t("autoMatchName"),
            desc: t("autoMatchDesc"),
            control: { type: "toggle", key: "autoMatchEnabled" },
          },
          {
            name: t("signalsName"),
            desc: t("signalsDesc"),
            control: { type: "toggle", key: "showSignals" },
          },
          {
            name: t("autoMatchActionName"),
            desc: t("autoMatchActionDesc"),
            control: {
              type: "dropdown",
              key: "autoMatchAction",
              options: optionsFor(ACTION_VALUES, (value) =>
                value === "highlight" ? t("autoMatchHighlight") : t("autoMatchConfirm"),
              ),
            },
          },
          {
            name: t("notifyAutoConfirmName"),
            desc: t("notifyAutoConfirmDesc"),
            control: { type: "toggle", key: "notifyAutoConfirm" },
          },
          {
            name: t("delayName"),
            desc: t("delayDesc"),
            control: {
              type: "number",
              key: "delayMs",
              min: DELAY_MIN_MS,
              max: DELAY_MAX_MS,
              step: 100,
              validate: validateDelay,
            },
          },
          {
            name: t("matchLevelName"),
            desc: t("matchLevelDesc"),
            control: {
              type: "dropdown",
              key: "matchLevel",
              options: optionsFor(LEVEL_VALUES, (value) => LEVEL_LABELS[value]()),
            },
          },
          {
            name: t("conflictName"),
            desc: t("conflictDesc"),
            control: {
              type: "dropdown",
              key: "conflictPolicy",
              options: optionsFor(POLICY_VALUES, (value) => {
                switch (value) {
                  case "unique":
                    return t("conflictUnique");
                  case "first":
                    return t("conflictFirst");
                  case "last":
                    return t("conflictLast");
                  default:
                    return t("conflictNone");
                }
              }),
            },
          },
        ],
      },
      {
        type: "group",
        heading: t("headingQuickSelect"),
        items: [
          {
            name: t("numberDisplayName"),
            desc: t("numberDisplayDesc"),
            control: {
              type: "dropdown",
              key: "numberDisplay",
              options: optionsFor(NUMBER_DISPLAY_VALUES, (value) => {
                switch (value) {
                  case "off":
                    return t("numberDisplayOff");
                  case "on-modifier":
                    return t("numberDisplayOnModifier");
                  case "always":
                    return t("numberDisplayAlways");
                  default:
                    return t("numberDisplayKeysOnly");
                }
              }),
            },
          },
          {
            name: t("modifierName"),
            desc: t("modifierDesc"),
            control: {
              type: "dropdown",
              key: "modifier",
              options: optionsFor(MODIFIERS, (value) => {
                switch (value) {
                  case "Mod":
                    return t("modifierMod");
                  case "Ctrl":
                    return t("modifierCtrl");
                  case "Alt":
                    return t("modifierAlt");
                  default:
                    return t("modifierMeta");
                }
              }),
            },
          },
          {
            name: t("requireShiftName"),
            desc: t("requireShiftDesc"),
            control: { type: "toggle", key: "requireShift" },
          },
        ],
      },
      {
        type: "group",
        heading: t("headingScenes"),
        items: [
          intro(t("scenesDesc")),
          ...SCENE_IDS.map((scene) => {
            const labels = sceneLabels(scene);
            return {
              name: labels.name,
              desc: labels.desc,
              control: { type: "toggle" as const, key: sceneControlKey(scene) },
            };
          }),
        ],
      },
      {
        type: "group",
        heading: t("headingMatching"),
        items: [
          intro(t("matchingDesc")),
          {
            name: t("normalizeWidthName"),
            desc: t("normalizeWidthDesc"),
            control: { type: "toggle", key: "normalizeWidth" },
          },
          {
            name: t("ignoreCaseName"),
            desc: t("ignoreCaseDesc"),
            control: { type: "toggle", key: "ignoreCase" },
          },
          {
            name: t("ignoreSeparatorsName"),
            desc: t("ignoreSeparatorsDesc"),
            control: { type: "toggle", key: "ignoreSeparators" },
          },
        ],
      },
      {
        type: "group",
        heading: t("headingAdvanced"),
        items: [
          {
            name: t("debugName"),
            desc: t("debugDesc"),
            control: { type: "toggle", key: "debug" },
          },
        ],
      },
    ];
  }
}
