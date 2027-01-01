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
import { chordTokens, modShortcut } from "../ui/Chord";
import { showUndoNotice } from "../ui/NoticeAction";
import {
  ACTION_VALUES,
  DELAY_MAX_MS,
  DELAY_MIN_MS,
  LEVEL_VALUES,
  MODIFIERS,
  NUMBER_DISPLAY_VALUES,
  POLICY_VALUES,
  SCENE_IDS,
  normalizeSettings,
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

interface TemplateSlot {
  kind: "code" | "kbd";
  values: string[];
}

/**
 * Build a description fragment from a template with `{name}` placeholders.
 *
 * Literal examples become `code` elements and shortcut chords become `kbd`
 * elements, using Obsidian's native inline styles instead of visible Markdown
 * backticks or plain text keys.
 */
function templateFragment(template: string, slots: Record<string, TemplateSlot>): DocumentFragment {
  const fragment = createFragment();
  const pattern = /\{(\w+)\}/g;
  let cursor = 0;
  let match: RegExpExecArray | null = pattern.exec(template);
  while (match !== null) {
    if (match.index > cursor) {
      fragment.appendChild(activeDocument.createTextNode(template.slice(cursor, match.index)));
    }
    const name = match[1] ?? "";
    const slot = slots[name];
    if (!slot) {
      fragment.appendChild(activeDocument.createTextNode(match[0]));
    } else if (slot.kind === "code") {
      for (const value of slot.values) fragment.appendChild(createEl("code", { text: value }));
    } else {
      slot.values.forEach((value, index) => {
        if (index > 0) fragment.appendChild(activeDocument.createTextNode(" "));
        fragment.appendChild(createEl("kbd", { text: value }));
      });
    }
    cursor = pattern.lastIndex;
    match = pattern.exec(template);
  }
  if (cursor < template.length) {
    fragment.appendChild(activeDocument.createTextNode(template.slice(cursor)));
  }
  return fragment;
}

/** Scene captions live here so the settings page owns its own vocabulary. */
function sceneLabels(scene: SceneId): { name: string; desc: string } {
  switch (scene) {
    case "quick-switcher":
      return {
        name: t("sceneQuickSwitcher", { key: modShortcut("O") }),
        desc: t("sceneQuickSwitcherDesc"),
      };
    case "command-palette":
      return {
        name: t("sceneCommandPalette", { key: modShortcut("P") }),
        desc: t("sceneCommandPaletteDesc"),
      };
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
function intro(content: string | DocumentFragment): SettingDefinition {
  return {
    name: "",
    searchable: false,
    render: (setting: Setting) => {
      setting.setName("");
      // A fragment is consumed when appended; clone it so a re-render of the
      // same definition does not produce an empty description.
      setting.setDesc(
        typeof content === "string" ? content : (content.cloneNode(true) as DocumentFragment),
      );
    },
  };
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
    // The chord is written into the quick-select intro and the Shift row.
    if (key === "modifier" || key === "requireShift") {
      this.update();
    }
    this.refreshDomState();
  }

  /** Restore every setting to its default, with an immediate Undo notice. */
  async resetToDefaults(): Promise<void> {
    const snapshot = normalizeSettings(this.host.settings);
    Object.assign(this.host.settings, normalizeSettings(null));
    this.host.onSettingsChanged();
    await this.host.saveSettings();
    this.update();
    this.refreshDomState();
    showUndoNotice(t("resetDone"), t("undo"), () => {
      Object.assign(this.host.settings, snapshot);
      this.host.onSettingsChanged();
      void this.host.saveSettings();
      this.update();
      this.refreshDomState();
    });
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const settings = this.host.settings;
    const onChord = chordTokens(settings.modifier, true);
    const offChord = chordTokens(settings.modifier, false);
    const currentChord = chordTokens(settings.modifier, settings.requireShift);

    return [
      {
        type: "group",
        cls: "snapto-settings-general",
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
            visible: () => this.host.settings.autoMatchAction === "confirm",
            control: { type: "toggle", key: "notifyAutoConfirm" },
          },
          {
            name: t("delayName"),
            desc: t("delayDesc"),
            control: {
              type: "slider",
              key: "delayMs",
              min: DELAY_MIN_MS,
              max: DELAY_MAX_MS,
              step: 100,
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
          {
            name: t("resetName"),
            desc: t("resetDesc"),
            action: () => {
              void this.resetToDefaults();
            },
          },
        ],
      },
      {
        type: "group",
        heading: t("headingQuickSelect"),
        items: [
          intro(templateFragment(t("quickSelectDesc"), { chord: { kind: "kbd", values: currentChord } })),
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
            desc: templateFragment(t("requireShiftDesc"), {
              on: { kind: "kbd", values: onChord },
              off: { kind: "kbd", values: offChord },
            }),
            control: { type: "toggle", key: "requireShift" },
          },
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
            desc: templateFragment(t("ignoreCaseDesc"), {
              a: { kind: "code", values: ["Note"] },
              b: { kind: "code", values: ["note"] },
            }),
            control: { type: "toggle", key: "ignoreCase" },
          },
          {
            name: t("ignoreSeparatorsName"),
            desc: templateFragment(t("ignoreSeparatorsDesc"), {
              a: { kind: "code", values: ["my-note"] },
              b: { kind: "code", values: ["my note"] },
            }),
            control: { type: "toggle", key: "ignoreSeparators" },
          },
        ],
      },
      {
        type: "page",
        name: t("headingAdvanced"),
        desc: t("advancedDesc"),
        items: [
          {
            type: "group",
            heading: t("headingWhere"),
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
            heading: t("headingDiagnostics"),
            items: [
              {
                name: t("debugName"),
                desc: t("debugDesc"),
                control: { type: "toggle", key: "debug" },
              },
            ],
          },
        ],
      },
    ];
  }
}
