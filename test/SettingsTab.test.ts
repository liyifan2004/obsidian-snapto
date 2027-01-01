import { describe, expect, it, vi } from "vitest";
import type {
  App,
  Setting,
  SettingDefinitionControl,
  SettingDefinitionGroup,
  SettingDefinitionItem,
  SettingDefinitionRender,
} from "obsidian";
import { t } from "../src/i18n";
import { normalizeSettings } from "../src/settings/DefaultSettings";
import { SnapToSettingTab } from "../src/settings/SettingsTab";

function makeTab() {
  const settings = normalizeSettings(null);
  const onSettingsChanged = vi.fn();
  const saveSettings = vi.fn(async () => {});
  const host = { settings, onSettingsChanged, saveSettings };
  const tab = new SnapToSettingTab({} as App, host as never);
  return { tab, settings, onSettingsChanged, saveSettings };
}

function groupsOf(definitions: SettingDefinitionItem[]): SettingDefinitionGroup[] {
  return definitions.filter(
    (item): item is SettingDefinitionGroup => "items" in item && item.type === "group",
  );
}

function controlsOf(group: SettingDefinitionGroup): SettingDefinitionControl[] {
  const controls: SettingDefinitionControl[] = [];
  for (const item of group.items ?? []) {
    if ("control" in item && item.control) controls.push(item);
  }
  return controls;
}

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
        const render = (item as SettingDefinitionRender).render;
        if (typeof render !== "function") continue;
        const setting = { setName: vi.fn(), setDesc: vi.fn() };
        render(setting as unknown as Setting, {} as never);
        for (const call of setting.setDesc.mock.calls) intros.push(String(call[0]));
      }
    }

    expect(intros).toEqual([t("generalDesc"), t("scenesDesc"), t("matchingDesc")]);
  });

  it("exposes one control per top-level setting and per scene", () => {
    const { tab } = makeTab();
    const keys = groupsOf(tab.getSettingDefinitions()).flatMap((group) =>
      controlsOf(group).map((definition) => definition.control.key),
    );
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

  it("rejects an idle delay outside its range with an inline message", () => {
    const { tab } = makeTab();
    const definitions = groupsOf(tab.getSettingDefinitions()).flatMap(controlsOf);
    const delay = definitions.find((definition) => definition.control.key === "delayMs");

    expect(delay?.control.type).toBe("number");
    if (!delay || delay.control.type !== "number") return;
    const validate = delay.control.validate;

    expect(validate).toBeTypeOf("function");
    expect(validate?.(5)).toBe(t("delayInvalid", { min: 200, max: 5000 }));
    expect(validate?.(1000)).toBeUndefined();
  });

  it("keeps the English fuzzy label in line with the subsequence matcher", () => {
    const { tab } = makeTab();
    const definitions = groupsOf(tab.getSettingDefinitions()).flatMap(controlsOf);
    const level = definitions.find((definition) => definition.control.key === "matchLevel");

    expect(level?.control.type).toBe("dropdown");
    if (!level || level.control.type !== "dropdown") return;

    expect(level.control.options.fuzzy).toBe("Fuzzy (characters in order, gaps allowed)");
  });
});
