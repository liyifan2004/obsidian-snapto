import { afterEach, describe, expect, it, vi } from "vitest";
import SnapToPlugin from "../src/main";
import type { AutoMatchManager } from "../src/core/AutoMatchManager";
import type { SearchContextManager } from "../src/core/SearchContextManager";
import type { ShortcutManager } from "../src/core/ShortcutManager";
import type { SurfaceBinder } from "../src/core/SurfaceBinder";
import type { SnapToSettings } from "../src/settings/DefaultSettings";
import type { SuggestionContext, SuggestionListLike } from "../src/core/SuggestionContext";
import { chordText, modShortcut } from "../src/ui/Chord";
import { t } from "../src/i18n";
import { Notice, SuggestModal } from "./mocks/obsidian";

/**
 * Orchestration tests: the real plugin class, the real managers, a fake host.
 *
 * Everything else in `test/` exercises one module. The state bugs of 0.1.1 —
 * a disabled scene coming back on the next keystroke, commands ignoring the
 * scene switch — lived in `main.ts`, which had no test at all.
 */

interface Internals {
  contexts: SearchContextManager;
  shortcuts: ShortcutManager;
  autoMatch: AutoMatchManager;
  binder: SurfaceBinder;
  settings: SnapToSettings;
  onSettingsChanged(): void;
  pruneDead(): void;
}

interface FakeHandler {
  modifiers: string[] | null;
  key: string | null;
}

interface FakeScope {
  handlers: FakeHandler[];
  register(modifiers: string[] | null, key: string | null, fn: unknown): unknown;
  unregister(handler: unknown): void;
}

interface Host {
  modal: SuggestModal;
  list: SuggestionListLike;
  prompt: HTMLElement;
  instructions: HTMLElement;
  container: HTMLElement;
  scope: FakeScope;
  values: unknown[];
  committed: number[];
}

function fakeScope(): FakeScope {
  const handlers: FakeHandler[] = [];
  return {
    handlers,
    register(modifiers, key) {
      const handler: FakeHandler = { modifiers, key };
      handlers.push(handler);
      return handler;
    },
    unregister(handler) {
      const index = handlers.indexOf(handler as FakeHandler);
      if (index >= 0) handlers.splice(index, 1);
    },
  };
}

function makeHost(titles: string[], kind: "file" | "generic" = "file"): Host {
  const modalContainer = createEl("div", { cls: "modal-container" });
  document.body.appendChild(modalContainer);
  const prompt = modalContainer.createEl("div", { cls: "prompt" });
  const instructions = prompt.createEl("div", { cls: "prompt-instructions" });
  const container = prompt.createEl("div", { cls: "prompt-results" });

  const values: unknown[] = [];
  for (const title of titles) {
    const row = container.createEl("div", { cls: "suggestion-item" });
    const content = row.createEl("div", { cls: "suggestion-content" });
    content.createEl("div", { cls: "suggestion-title", text: title });
    // File-like lands on "quick-switcher"; anything else on "plugin-modal".
    values.push(kind === "file" ? { path: `notes/${title}.md`, basename: title } : { name: title });
  }

  const committed: number[] = [];
  const list: SuggestionListLike = {
    values,
    selectedItem: 0,
    containerEl: container,
    // The host keeps the selection; the fake has to as well, or a test
    // cannot tell whether the highlight actually moved.
    setSelectedItem: vi.fn((index: number) => {
      list.selectedItem = index;
    }),
    useSelectedItem: vi.fn(() => {
      committed.push(1);
      return true;
    }),
  };

  const scope = fakeScope();
  const modal = new SuggestModal();
  modal.modalEl = prompt;
  const target = modal as unknown as Record<string, unknown>;
  target.chooser = list;
  target.resultContainerEl = container;
  target.inputEl = createEl("input");
  target.scope = scope;

  return { modal, list, prompt, instructions, container, scope, values, committed };
}

async function boot(): Promise<{ plugin: SnapToPlugin; internals: Internals }> {
  const plugin = new SnapToPlugin({} as never, { id: "snapto" } as never);
  await plugin.onload();
  return { plugin, internals: plugin as unknown as Internals };
}

function badgeCount(host: Host): number {
  return host.container.querySelectorAll(".snapto-index").length;
}

/**
 * A minimal live context for command-targeting tests.
 *
 * Prompt modals no longer stack, but popovers and other surfaces can still be
 * live beside a prompt; these fakes let the selection rules be exercised
 * without opening two native prompt panels.
 */
function fakeContext(
  id: string,
  scene: "quick-switcher" | "plugin-modal",
  titles: string[],
  query: string,
): SuggestionContext & { selected: number } {
  const container = createEl("div");
  document.body.appendChild(container);
  let selected = 0;
  const context = {
    id,
    scene,
    host: {},
    containerEl: container,
    inputEl: null,
    getQuery: () => query,
    getCandidates: () => titles.map((text, index) => ({ index, text, raw: text })),
    getSelectableRows: () => titles.map((_, index) => ({ index, row: undefined })),
    getSelectedIndex: () => selected,
    setSelectedIndex: (next: number) => {
      selected = next;
    },
    commit: vi.fn(),
    commitInNewTab: vi.fn(),
    isAlive: () => container.isConnected,
    wasManuallyMoved: () => false,
    noteManualNavigation: () => {},
    get selected() {
      return selected;
    },
  };
  return context as unknown as SuggestionContext & { selected: number };
}

function command(internals: Internals, id: string) {
  const owner = internals as unknown as { commands: Array<Record<string, unknown>> };
  const found = owner.commands.find((entry) => entry.id === id);
  if (!found) throw new Error(`command not registered: ${id}`);
  return found as {
    callback?: () => void;
    checkCallback?: (checking: boolean) => boolean;
  };
}

let active: SnapToPlugin | null = null;

afterEach(() => {
  active?.onunload();
  active = null;
  document.body.textContent = "";
  Notice.messages.length = 0;
  Notice.instances.length = 0;
});

describe("plugin orchestration", () => {
  it("keeps a disabled scene disabled on the next open", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);

    host.modal.open();
    expect(internals.shortcuts.count()).toBe(1);
    expect(badgeCount(host)).toBe(2);

    internals.settings.scenes["quick-switcher"].enabled = false;
    internals.onSettingsChanged();
    expect(internals.shortcuts.count()).toBe(0);
    expect(badgeCount(host)).toBe(0);

    // The next keystroke in a popover, or a reopen, goes through bind again.
    host.modal.open();

    expect(internals.shortcuts.count()).toBe(0);
    expect(badgeCount(host)).toBe(0);
  });

  it("restores shortcuts, badges and the watcher when the scene comes back", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);

    host.modal.open();
    expect(internals.autoMatch.count()).toBe(1);

    internals.settings.scenes["quick-switcher"].enabled = false;
    internals.onSettingsChanged();
    expect(internals.shortcuts.count()).toBe(0);

    internals.settings.scenes["quick-switcher"].enabled = true;
    internals.onSettingsChanged();

    expect(internals.shortcuts.count()).toBe(1);
    expect(badgeCount(host)).toBe(2);
    expect(internals.autoMatch.count()).toBe(1);
  });

  it("keeps one prompt panel open at a time", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const switcher = makeHost(["Meeting"], "file");
    switcher.modal.open();
    expect(switcher.modal.closeCount).toBe(0);
    expect(internals.contexts.size()).toBe(1);

    const palette = makeHost(["SnapTo: Toggle auto match"], "generic");
    palette.modal.open();

    // The old prompt is closed before the new one opens, so two panels can
    // never stack and clip each other.
    expect(switcher.modal.closeCount).toBe(1);
    expect(palette.modal.closeCount).toBe(0);
    expect(internals.contexts.size()).toBe(1);
    expect(internals.contexts.all()[0]?.host).toBe(palette.modal);

    // Reopening the same modal does not close itself.
    palette.modal.open();
    expect(palette.modal.closeCount).toBe(0);
    expect(internals.contexts.size()).toBe(1);
  });

  it("registers only the two commands that do not target the palette itself", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const owner = internals as unknown as { commands: Array<{ id: string }> };

    expect(owner.commands.map((entry) => entry.id)).toEqual([
      "match-now",
      "toggle-auto-match",
    ]);
    expect(owner.commands.some((entry) => entry.id.startsWith("select-result"))).toBe(false);
  });

  it("does not commit from match-now while the scene is off", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);
    host.modal.open();

    const input = (host.modal as unknown as { inputEl: HTMLInputElement }).inputEl;
    input.value = "Alpha";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    internals.settings.scenes["quick-switcher"].enabled = false;
    internals.onSettingsChanged();

    command(internals, "match-now").callback?.();

    expect(host.committed).toHaveLength(0);
  });

  it("keeps a surface alive when its list is momentarily empty", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha"]);
    host.modal.open();

    const context = internals.contexts.all()[0];
    expect(context).toBeDefined();

    host.values.length = 0;
    (host.list as { values?: unknown[] }).values = [];

    // An empty result set is a normal state, not a dead surface.
    expect(context?.isAlive()).toBe(true);
    expect(internals.contexts.size()).toBe(1);

    host.modal.open();
    expect(internals.contexts.size()).toBe(1);
  });

  it("applies the toggle command to live surfaces without a reload", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);
    host.modal.open();

    const input = (host.modal as unknown as { inputEl: HTMLInputElement }).inputEl;
    input.value = "Beta";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    const context = internals.contexts.all()[0];
    expect(context).toBeDefined();
    expect(internals.autoMatch.runNow(context!)).toBe(true);

    // Turn auto match off through the command, not through the settings object.
    command(internals, "toggle-auto-match").callback?.();
    expect(internals.settings.autoMatchEnabled).toBe(false);

    // Same live context, no reload: the new setting is in force already.
    expect(internals.autoMatch.runNow(context!)).toBe(false);
  });

  it("backs off while the user is choosing by hand", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);
    host.modal.open();

    const input = (host.modal as unknown as { inputEl: HTMLInputElement }).inputEl;
    input.value = "Beta";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    const context = internals.contexts.all()[0];
    expect(internals.autoMatch.runNow(context!)).toBe(true);
    expect(context?.getSelectedIndex()).toBe(1);

    // The user presses an arrow key and moves the highlight themselves.
    // The plugin must not fight them for the next moment: this is the
    // behaviour that stops auto match from stealing the selection while
    // someone is scrolling through the list.
    context?.noteManualNavigation();
    context?.setSelectedIndex(0);
    expect(context?.getSelectedIndex()).toBe(0);

    expect(internals.autoMatch.runNow(context!)).toBe(false);
    expect(context?.getSelectedIndex()).toBe(0);
  });

  it("follows the number display setting without touching the scene", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha"]);
    host.modal.open();
    expect(internals.shortcuts.count()).toBe(1);

    internals.settings.numberDisplay = "off";
    internals.onSettingsChanged();
    expect(internals.shortcuts.count()).toBe(0);

    internals.settings.numberDisplay = "on-modifier";
    internals.onSettingsChanged();
    expect(internals.shortcuts.count()).toBe(1);
  });

  it("removes the badges when the number shortcuts are turned off", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);
    host.modal.open();
    expect(badgeCount(host)).toBe(2);

    // The digits and the number keys are one feature. Turning the keys off
    // must not leave digits pointing at keys that no longer work.
    internals.settings.numberDisplay = "off";
    internals.onSettingsChanged();
    expect(internals.shortcuts.count()).toBe(0);
    expect(badgeCount(host)).toBe(0);

    internals.settings.numberDisplay = "on-modifier";
    internals.onSettingsChanged();
    expect(badgeCount(host)).toBe(2);
  });

  it("keeps the keys working without drawing any digits", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);
    host.modal.open();

    // "Keys only" is the one combination the old settings could not express:
    // the keys work and no digit is drawn.
    internals.settings.numberDisplay = "keys-only";
    internals.onSettingsChanged();
    expect(internals.shortcuts.count()).toBe(1);
    expect(badgeCount(host)).toBe(0);

    internals.settings.numberDisplay = "always";
    internals.onSettingsChanged();
    expect(internals.shortcuts.count()).toBe(1);
    expect(badgeCount(host)).toBe(2);
  });

  it("adds the plugin shortcut to native prompt instructions only while rows are selectable", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);
    host.modal.open();

    let hint = host.instructions.querySelector<HTMLElement>(".snapto-instruction");
    expect(hint).not.toBeNull();
    expect(hint?.querySelector(".prompt-instruction-command")?.textContent).toBe(
      chordText("Mod", true),
    );
    expect(hint?.classList.contains("is-always")).toBe(false);

    internals.settings.numberDisplay = "always";
    internals.onSettingsChanged();
    hint = host.instructions.querySelector<HTMLElement>(".snapto-instruction");
    expect(hint?.classList.contains("is-always")).toBe(true);

    // The host may clear its instruction container; the next reconcile puts
    // our row back without doubling it.
    host.instructions.textContent = "";
    host.modal.open();
    expect(host.instructions.querySelectorAll(".snapto-instruction")).toHaveLength(1);

    // Placeholder-only list: no selectable row, no shortcut promise.
    host.container.textContent = "";
    const row = host.container.createEl("div", { cls: "suggestion-item" });
    row.createEl("div", { cls: "suggestion-content" }).createEl("div", {
      cls: "suggestion-title",
      text: "zzz",
    });
    row.createEl("div", { cls: "suggestion-aux" }).appendChild(
      createSpan({ cls: "suggestion-action", text: "press Enter to create" }),
    );
    (host.list as { values?: unknown[] }).values = [null];
    host.modal.open();

    expect(host.instructions.querySelector(".snapto-instruction")).toBeNull();
  });

  it("keeps a disabled scene disabled when its list goes empty", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);
    host.modal.open();

    internals.settings.scenes["quick-switcher"].enabled = false;
    internals.onSettingsChanged();
    expect(internals.shortcuts.count()).toBe(0);

    // The list empties. The host renders a "press Enter to create" row whose
    // value is null, so the surface can no longer be classified — it must
    // keep the scene it had, not fall back to another one.
    host.values.length = 0;
    (host.list as { values?: unknown[] }).values = [null];

    internals.onSettingsChanged();

    const context = internals.contexts.all()[0];
    expect(context?.scene).toBe("quick-switcher");
    expect(internals.shortcuts.count()).toBe(0);
    expect(badgeCount(host)).toBe(0);
  });

  it("does not number the create-new-file placeholder", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha"]);
    host.modal.open();
    expect(badgeCount(host)).toBe(1);

    // Swap the list for the placeholder Obsidian renders on no match.
    host.container.textContent = "";
    const row = host.container.createEl("div", { cls: "suggestion-item" });
    const content = row.createEl("div", { cls: "suggestion-content" });
    content.createEl("div", { cls: "suggestion-title", text: "zzz-nothing" });
    row.createEl("div", { cls: "suggestion-aux" }).appendChild(
      createSpan({ cls: "suggestion-action", text: "press Enter to create" }),
    );
    (host.list as { values?: unknown[] }).values = [null];

    const context = internals.contexts.all()[0];
    expect(context?.getCandidates()).toHaveLength(0);
  });

  it("numbers the same rows the number keys pick", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);
    host.modal.open();

    // The badge on a row has to be the row that `Ctrl+N` opens. The two used
    // to be filtered differently — the badges by DOM class, the candidates by
    // the value's type — and could disagree on the same list.
    const context = internals.contexts.all()[0];
    const selectable = context?.getSelectableRows() ?? [];
    const badges = Array.from(host.container.querySelectorAll(".snapto-index"));

    expect(badges).toHaveLength(selectable.length);
    for (let i = 0; i < selectable.length; i += 1) {
      const row = selectable[i]?.row;
      const badge = row?.querySelector(".snapto-index");
      expect(badge?.tagName).toBe("KBD");
      expect(badge?.getAttribute("data-digit")).toBe(String(i + 1));
      // The digit is painted by CSS from the attribute, so the row's textContent
      // stays free of plugin digits for third-party readers.
      expect(badge?.textContent).toBe("");
      // The digit mirrors a keyboard shortcut; a screen reader must not read
      // it as part of the row title.
      expect(badge?.getAttribute("aria-hidden")).toBe("true");
    }

    // And the candidate at the same position is the one the badge names.
    const candidates = context?.getCandidates() ?? [];
    for (let i = 0; i < candidates.length; i += 1) {
      expect(candidates[i]?.index).toBe(selectable[i]?.index);
    }
  });

  it("keeps the badge and the shortcut on the same row when a heading lies", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);

    // A row the host marked as a heading, whose value does not say so.
    // The badge renderer filtered on the class, the candidate list on the
    // value's type, so the digit "1" sat on "Alpha" while `Ctrl+1` opened
    // the heading.
    const heading = host.container.createEl("div", {
      cls: "suggestion-item mod-group",
    });
    heading.setText("Recent");
    host.container.insertBefore(heading, host.container.firstChild);
    host.values.unshift({ name: "Recent" });

    host.modal.open();

    const context = internals.contexts.all()[0];
    const candidates = context?.getCandidates() ?? [];
    const badges = Array.from(host.container.querySelectorAll(".snapto-index"));

    // The heading is not a result, so it gets no number and is not a
    // candidate. "Alpha" is both the first badge and the first candidate.
    expect(candidates.map((candidate) => candidate.text)).toEqual(["Alpha", "Beta"]);
    expect(badges).toHaveLength(2);
    expect(badges[0]?.parentElement?.textContent).toContain("Alpha");
    expect(candidates[0]?.text).toBe("Alpha");
  });

  it("numbers the row the first candidate points at", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha"]);

    // A heading row whose value carries a type other than "group" — the
    // search suggester pushes "property-key" entries next to "group"
    // headings. Old code put the badge "1" on "Alpha" while the first
    // candidate was the heading, so `Ctrl+1` opened something else.
    const heading = host.container.createEl("div", { cls: "suggestion-item mod-group" });
    heading.setText("Recent");
    host.container.insertBefore(heading, host.container.firstChild);
    host.values.unshift({ type: "property-key", name: "Recent" });

    host.modal.open();

    const context = internals.contexts.all()[0];
    const candidates = context?.getCandidates() ?? [];
    const badges = Array.from(host.container.querySelectorAll(".snapto-index"));

    expect(candidates[0]?.text).toBe("Alpha");
    expect(badges).toHaveLength(1);
    expect(badges[0]?.parentElement?.textContent).toContain("Alpha");
  });

  it("reaches past a disabled surface to the enabled one", async () => {
    const { plugin, internals } = await boot();
    active = plugin;

    const enabled = fakeContext("enabled", "quick-switcher", ["Alpha", "Beta"], "Beta");
    const disabled = fakeContext("disabled", "plugin-modal", ["Beta", "Gamma"], "Gamma");
    internals.settings.scenes["plugin-modal"].enabled = false;
    internals.contexts.add(enabled);
    internals.contexts.add(disabled);

    // Commands must reach past the disabled surface to the enabled one.
    command(internals, "match-now").callback?.();

    expect(enabled.selected).toBe(1);
    expect(disabled.selected).toBe(0);
  });

  it("skips a surface with no results when choosing where a command goes", async () => {
    const { plugin, internals } = await boot();
    active = plugin;

    const ready = fakeContext("ready", "quick-switcher", ["Alpha", "Beta"], "Beta");
    const empty = fakeContext("empty", "quick-switcher", [], "");
    internals.contexts.add(ready);
    internals.contexts.add(empty);

    command(internals, "match-now").callback?.();

    expect(ready.selected).toBe(1);
    expect(empty.selected).toBe(0);
    expect(Notice.messages.some((message) => message.includes("No result"))).toBe(false);
  });

  it("prunes dead surfaces before reconciling on a settings change", async () => {
    const { plugin, internals } = await boot();
    active = plugin;

    const closed = makeHost(["Alpha"]);
    closed.modal.open();
    closed.container.remove();

    internals.onSettingsChanged();

    // Reconciling a context whose container is gone would register handlers on
    // a keymap scope that has already been popped.
    expect(internals.contexts.size()).toBe(0);
    expect(internals.shortcuts.count()).toBe(0);
  });

  it("reapplies the modifier after settings change elsewhere", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha"]);
    host.modal.open();

    expect(host.scope.handlers[0]?.modifiers).toEqual(["Mod", "Shift"]);

    plugin.settings.modifier = "Alt";
    await plugin.saveSettings();
    // Something else edited data.json: the in-memory copy is stale until reload.
    internals.settings.modifier = "Mod";

    const hook = plugin as unknown as { onExternalSettingsChange?: () => Promise<void> };
    await hook.onExternalSettingsChange?.();

    expect(internals.settings.modifier).toBe("Alt");
    expect(host.scope.handlers[0]?.modifiers).toEqual(["Alt", "Shift"]);
  });

  it("registers the modifier alone when Shift is not required", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    internals.settings.requireShift = false;
    const host = makeHost(["Alpha"]);
    host.modal.open();

    expect(host.scope.handlers[0]?.modifiers).toEqual(["Mod"]);
  });

  it("attributes the first highlight move once and flashes the target row", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha", "Beta"]);
    host.modal.open();
    const input = (host.modal as unknown as { inputEl: HTMLInputElement }).inputEl;
    input.value = "Beta";

    const context = internals.contexts.all()[0];
    expect(internals.autoMatch.runNow(context!)).toBe(true);

    expect(Notice.messages).toEqual([t("noticeTakeover")]);
    const rows = host.container.querySelectorAll<HTMLElement>(".suggestion-item");
    expect(rows[1]?.classList.contains("snapto-auto-target")).toBe(true);
    expect(rows[0]?.classList.contains("snapto-auto-target")).toBe(false);

    // A later move flashes again, but the takeover notice is shown only once.
    input.value = "Alpha";
    expect(internals.autoMatch.runNow(context!)).toBe(true);
    expect(Notice.messages).toHaveLength(1);
    expect(rows[0]?.classList.contains("snapto-auto-target")).toBe(true);
  });

  it("explains a tie that leaves the highlight where it was, once", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Note A", "Note B"]);
    host.modal.open();
    const input = (host.modal as unknown as { inputEl: HTMLInputElement }).inputEl;
    input.value = "Note";

    const context = internals.contexts.all()[0];
    expect(internals.autoMatch.runNow(context!)).toBe(false);
    expect(Notice.messages).toEqual([t("noticeTie", { count: 2 })]);

    internals.autoMatch.runNow(context!);
    expect(Notice.messages).toHaveLength(1);
  });

  it("stays silent when on-screen signals are switched off", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    internals.settings.showSignals = false;
    const host = makeHost(["Note A", "Note B"]);
    host.modal.open();
    const input = (host.modal as unknown as { inputEl: HTMLInputElement }).inputEl;
    input.value = "Note";

    const context = internals.contexts.all()[0];
    expect(internals.autoMatch.runNow(context!)).toBe(false);
    expect(Notice.messages).toHaveLength(0);

    const statusBar = (plugin as unknown as { statusBarItems: HTMLElement[] }).statusBarItems[0];
    internals.settings.autoMatchEnabled = false;
    internals.onSettingsChanged();
    expect(statusBar?.classList.contains("snapto-status-hidden")).toBe(true);
  });

  it("shows a status bar item only while auto match is off", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const statusBar = (plugin as unknown as { statusBarItems: HTMLElement[] }).statusBarItems[0];
    expect(statusBar?.classList.contains("snapto-status-hidden")).toBe(true);

    command(internals, "toggle-auto-match").callback?.();
    expect(internals.settings.autoMatchEnabled).toBe(false);
    expect(statusBar?.classList.contains("snapto-status-hidden")).toBe(false);
    expect(statusBar?.textContent).toBe(t("statusAutoMatchOff"));
    expect(statusBar?.querySelector(".snapto-status-label")?.textContent).toBe(
      t("statusAutoMatchOff"),
    );

    statusBar?.click();
    expect(internals.settings.autoMatchEnabled).toBe(true);
    expect(statusBar?.classList.contains("snapto-status-hidden")).toBe(true);
    // Hidden means empty too, so the host's :empty rule hides it even if a
    // theme outranks our class.
    expect(statusBar?.textContent).toBe("");
  });

  it("offers undo when the toggle command turns auto match off", async () => {
    const { plugin, internals } = await boot();
    active = plugin;

    command(internals, "toggle-auto-match").callback?.();
    expect(internals.settings.autoMatchEnabled).toBe(false);

    const notice = Notice.instances[Notice.instances.length - 1];
    expect(notice?.messageEl.textContent).toContain(t("noticeAutoMatchOff"));
    const undo = notice?.messageEl.querySelector<HTMLButtonElement>(".snapto-notice-action");
    expect(undo).not.toBeNull();

    undo?.click();
    expect(internals.settings.autoMatchEnabled).toBe(true);
    expect(notice?.hidden).toBe(true);
  });

  it("tells the user how to open a search list when match-now has none", async () => {
    const { plugin, internals } = await boot();
    active = plugin;

    command(internals, "match-now").callback?.();

    expect(Notice.messages[0]).toBe(
      t("noticeNoContext", { open: modShortcut("O"), palette: modShortcut("P") }),
    );
  });

  it("auto confirm opens a new tab and announces which result it opened", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    internals.settings.autoMatchAction = "confirm";
    const host = makeHost(["Alpha"]);
    host.modal.open();

    const input = (host.modal as unknown as { inputEl: HTMLInputElement }).inputEl;
    input.value = "Alpha";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    const context = internals.contexts.all()[0];
    expect(internals.autoMatch.runNow(context!)).toBe(true);

    // The synthetic event carries the Mod flag, so the host opens a new tab
    // instead of replacing the note the user is reading.
    const useSelected = host.list.useSelectedItem as unknown as {
      mock: { calls: Array<[KeyboardEvent]> };
    };
    const event = useSelected.mock.calls[0]?.[0];
    expect(event?.metaKey || event?.ctrlKey).toBe(true);
    expect(Notice.messages.some((message) => message.includes("Alpha"))).toBe(true);
  });

  it("stays silent when the auto-confirm notice is switched off", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    internals.settings.autoMatchAction = "confirm";
    internals.settings.notifyAutoConfirm = false;
    const host = makeHost(["Alpha"]);
    host.modal.open();

    const input = (host.modal as unknown as { inputEl: HTMLInputElement }).inputEl;
    input.value = "Alpha";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    const context = internals.contexts.all()[0];
    expect(internals.autoMatch.runNow(context!)).toBe(true);
    expect(Notice.messages).toHaveLength(0);
  });

  it("says so when match-now finds nothing to apply", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha"]);
    host.modal.open();

    const input = (host.modal as unknown as { inputEl: HTMLInputElement }).inputEl;
    input.value = "zzz";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    command(internals, "match-now").callback?.();

    expect(Notice.messages).toHaveLength(1);
    expect(Notice.messages[0]).toContain("No result");
  });

  it("reloads settings changed outside the app", async () => {
    const { plugin, internals } = await boot();
    active = plugin;
    const host = makeHost(["Alpha"]);
    host.modal.open();

    const pluginWithHook = plugin as unknown as {
      onExternalSettingsChange?: () => Promise<void>;
    };
    expect(typeof pluginWithHook.onExternalSettingsChange).toBe("function");

    await pluginWithHook.onExternalSettingsChange?.();
    expect(internals.settings.scenes["quick-switcher"].enabled).toBe(true);
  });
});
