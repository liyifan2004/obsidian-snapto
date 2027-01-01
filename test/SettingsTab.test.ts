import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  App,
  Setting,
  SettingDefinitionControl,
  SettingDefinitionGroup,
  SettingDefinitionItem,
  SettingDefinitionPage,
  SettingDefinitionRender,
} from "obsidian";
import { t } from "../src/i18n";
import { normalizeSettings } from "../src/settings/DefaultSettings";
import { SnapToSettingTab } from "../src/settings/SettingsTab";
import { chordTokens, modShortcut } from "../src/ui/Chord";
import { Notice } from "./mocks/obsidian";

function makeTab() {
  const settings = normalizeSettings(null);
  const onSettingsChanged = vi.fn();
  const saveSettings = vi.fn(async () => {});
  const host = { settings, onSettingsChanged, saveSettings };
  const tab = new SnapToSettingTab({} as App, host as never);
  return { tab, settings, onSettingsChanged, saveSettings };
}

function isGroup(item: SettingDefinitionItem): item is SettingDefinitionGroup {
  return "type" in item && item.type === "group" && "items" in item;
}

function isPage(item: SettingDefinitionItem): item is SettingDefinitionPage {
  return "type" in item && item.type === "page";
}

/** Every group, including the ones nested inside the Advanced page. */
function groupsOf(definitions: SettingDefinitionItem[]): SettingDefinitionGroup[] {
  const groups: SettingDefinitionGroup[] = [];
  for (const item of definitions) {
    if (isGroup(item)) {
      groups.push(item);
      groups.push(...groupsOf(item.items ?? []));
    } else if (isPage(item)) {
      groups.push(...groupsOf(item.items ?? []));
    }
  }
  return groups;
}

function controlsOf(group: SettingDefinitionGroup): SettingDefinitionControl[] {
  const controls: SettingDefinitionControl[] = [];
  for (const item of group.items ?? []) {
    if ("control" in item && item.control) controls.push(item);
  }
  return controls;
}

function allControls(definitions: SettingDefinitionItem[]): SettingDefinitionControl[] {
  return groupsOf(definitions).flatMap(controlsOf);
}

function textOf(desc: unknown): string {
  if (typeof desc === "string") return desc;
  if (desc && typeof desc === "object" && "textContent" in desc) {
    return String((desc as { textContent?: string }).textContent ?? "");
  }
  return "";
}

afterEach(() => {
  Notice.messages.length = 0;
  Notice.instances.length = 0;
});

describe("SnapToSettingTab", () => {
  it("does not use the plugin name as the first heading", () => {
    const { tab } = makeTab();
    const first = groupsOf(tab.getSettingDefinitions())[0];

    expect(first?.heading).toBe(t("headingGeneral"));
    expect(first?.heading).not.toBe("SnapTo");
  });

  it("shows an intro paragraph for the groups that have one", () => {
    const { tab } = makeTab();
    const intros: string[] = [];

    for (const group of groupsOf(tab.getSettingDefinitions())) {
      for (const item of group.items ?? []) {
        // Intros are the control-less render rows whose name is empty; the
        // reset row also uses render and is not an intro.
        if (!("name" in item) || item.name !== "") continue;
        const render = (item as SettingDefinitionRender).render;
        if (typeof render !== "function") continue;
        const setting = { setName: vi.fn(), setDesc: vi.fn() };
        render(setting as unknown as Setting, {} as never);
        for (const call of setting.setDesc.mock.calls) intros.push(textOf(call[0]));
      }
    }

    expect(intros).toEqual([
      t("generalDesc"),
      expect.stringContaining(chordTokens("Mod", true).join(" ")),
      t("matchingDesc"),
      t("scenesDesc"),
    ]);
  });

  it("folds where SnapTo works and diagnostics into one Advanced page", () => {
    const { tab } = makeTab();
    const definitions = tab.getSettingDefinitions();
    const last = definitions[definitions.length - 1];

    expect(last && isPage(last)).toBe(true);
    if (!last || !isPage(last)) return;
    expect(last.name).toBe(t("headingAdvanced"));

    const headings = (last.items ?? []).filter(isGroup).map((group) => group.heading);
    expect(headings).toEqual([t("headingWhere"), t("headingDiagnostics")]);

    const where = (last.items ?? []).filter(isGroup).find((group) => group.heading === t("headingWhere"));
    const names = (where?.items ?? [])
      .map((item) => ("name" in item ? item.name : ""))
      .filter(Boolean);
    expect(names).toContain(t("sceneQuickSwitcher", { key: modShortcut("O") }));
    expect(names).toContain(t("sceneCommandPalette", { key: modShortcut("P") }));
  });

  it("exposes one control per top-level setting and per scene", () => {
    const { tab } = makeTab();
    const keys = allControls(tab.getSettingDefinitions()).map((definition) => definition.control.key);
    const expected = [
      "autoMatchEnabled",
      "autoMatchAction",
      "notifyAutoConfirm",
      "showSignals",
      "delayMs",
      "matchLevel",
      "conflictPolicy",
      "numberDisplay",
      "modifier",
      "requireShift",
      "scene:quick-switcher",
      "scene:command-palette",
      "scene:plugin-modal",
      "scene:editor-suggest",
      "scene:popover-suggest",
      "normalizeWidth",
      "ignoreCase",
      "ignoreSeparators",
      "debug",
    ];

    expect(keys.sort()).toEqual(expected.sort());
  });

  it("reads and writes nested scene switches through namespaced keys", async () => {
    const { tab, settings, onSettingsChanged, saveSettings } = makeTab();

    expect(tab.getControlValue("scene:quick-switcher")).toBe(true);
    await tab.setControlValue("scene:quick-switcher", false);

    expect(settings.scenes["quick-switcher"].enabled).toBe(false);
    expect(tab.getControlValue("scene:quick-switcher")).toBe(false);
    expect(onSettingsChanged).toHaveBeenCalledTimes(1);
    expect(saveSettings).toHaveBeenCalledTimes(1);
  });

  it("persists top-level controls and ignores unknown keys", async () => {
    const { tab, settings, onSettingsChanged, saveSettings } = makeTab();

    await tab.setControlValue("requireShift", false);
    expect(settings.requireShift).toBe(false);
    expect(tab.getControlValue("requireShift")).toBe(false);

    await tab.setControlValue("delayMs", 99999);
    expect(settings.delayMs).toBe(5000);

    onSettingsChanged.mockClear();
    saveSettings.mockClear();
    await tab.setControlValue("not-a-setting", "x");
    expect(onSettingsChanged).not.toHaveBeenCalled();
    expect(saveSettings).not.toHaveBeenCalled();
  });

  it("uses a bounded slider for the idle delay", () => {
    const { tab } = makeTab();
    const delay = allControls(tab.getSettingDefinitions()).find(
      (definition) => definition.control.key === "delayMs",
    );

    expect(delay?.control.type).toBe("slider");
    if (!delay || delay.control.type !== "slider") return;
    expect(delay.control.min).toBe(200);
    expect(delay.control.max).toBe(5000);
    expect(delay.control.step).toBe(100);
  });

  it("hides the auto-confirm notice switch unless confirm is active", () => {
    const { tab, settings } = makeTab();
    const find = () =>
      allControls(tab.getSettingDefinitions()).find(
        (definition) => definition.control.key === "notifyAutoConfirm",
      );
    const visible = (definition: SettingDefinitionControl | undefined): boolean => {
      const value = definition?.visible;
      return typeof value === "function" ? value() : value === true;
    };

    expect(visible(find())).toBe(false);
    settings.autoMatchAction = "confirm";
    expect(visible(find())).toBe(true);
  });

  it("renders literal examples as code and shortcuts as kbd", () => {
    const { tab } = makeTab();
    const definitions = allControls(tab.getSettingDefinitions());
    const find = (key: string) => definitions.find((definition) => definition.control.key === key);

    const ignoreCase = find("ignoreCase")?.desc;
    const separators = find("ignoreSeparators")?.desc;
    const shift = find("requireShift")?.desc;
    expect(typeof ignoreCase).not.toBe("string");
    expect(typeof separators).not.toBe("string");
    expect(typeof shift).not.toBe("string");
    if (!ignoreCase || typeof ignoreCase === "string") return;
    if (!separators || typeof separators === "string") return;
    if (!shift || typeof shift === "string") return;

    expect(Array.from(ignoreCase.querySelectorAll("code")).map((el) => el.textContent)).toEqual([
      "Note",
      "note",
    ]);
    expect(Array.from(separators.querySelectorAll("code")).map((el) => el.textContent)).toEqual([
      "my-note",
      "my note",
    ]);
    expect(Array.from(shift.querySelectorAll("kbd")).map((el) => el.textContent)).toEqual([
      ...chordTokens("Mod", true),
      ...chordTokens("Mod", false),
    ]);
  });

  it("restores defaults and offers undo", async () => {
    const { tab, settings, onSettingsChanged, saveSettings } = makeTab();
    settings.delayMs = 500;
    settings.showSignals = false;

    const definitions = tab.getSettingDefinitions();
    const general = definitions[0];
    expect(general && isGroup(general) ? general.cls : undefined).toBe("snapto-settings-general");
    const resetItem = groupsOf(definitions)
      .flatMap((group) => group.items ?? [])
      .find((item) => "name" in item && item.name === t("resetName"));
    expect(resetItem && "action" in resetItem && typeof resetItem.action).toBe("function");

    await tab.resetToDefaults();

    expect(settings.delayMs).toBe(1000);
    expect(settings.showSignals).toBe(true);
    expect(onSettingsChanged).toHaveBeenLastCalledWith();
    expect(saveSettings).toHaveBeenCalled();

    const notice = Notice.instances[Notice.instances.length - 1];
    expect(notice?.messageEl.textContent).toContain(t("resetDone"));
    const undo = notice?.messageEl.querySelector<HTMLButtonElement>(".snapto-notice-action");
    expect(undo).not.toBeNull();
    undo?.click();

    expect(settings.delayMs).toBe(500);
    expect(settings.showSignals).toBe(false);
  });

  it("re-renders the chord text when the modifier or Shift changes", async () => {
    const { tab } = makeTab();
    const update = vi.spyOn(tab, "update");
    const refresh = vi.spyOn(tab, "refreshDomState");

    await tab.setControlValue("modifier", "Alt");
    expect(update).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();

    update.mockClear();
    await tab.setControlValue("showSignals", false);
    expect(update).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("keeps the English fuzzy label in line with the subsequence matcher", () => {
    const { tab } = makeTab();
    const level = allControls(tab.getSettingDefinitions()).find(
      (definition) => definition.control.key === "matchLevel",
    );

    expect(level?.control.type).toBe("dropdown");
    if (!level || level.control.type !== "dropdown") return;

    expect(level.control.options.fuzzy).toBe("Fuzzy (characters in order, gaps allowed)");
  });
});
