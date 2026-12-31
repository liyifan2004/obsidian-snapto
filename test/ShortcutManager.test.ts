import { describe, expect, it, vi } from "vitest";
import { ShortcutManager } from "../src/core/ShortcutManager";
import type { SuggestionContext } from "../src/core/SuggestionContext";
import type { Candidate } from "../src/types";

interface FakeScope {
  handlers: Array<{ modifiers: string[] | null; key: string | null; run: (evt: KeyboardEvent) => unknown }>;
  register(modifiers: string[] | null, key: string | null, run: (evt: KeyboardEvent) => unknown): unknown;
  unregister(handler: unknown): void;
}

function fakeScope(): FakeScope {
  const handlers: FakeScope["handlers"] = [];
  return {
    handlers,
    register(modifiers, key, run) {
      const handler = { modifiers, key, run };
      handlers.push(handler);
      return handler;
    },
    unregister(handler) {
      const index = handlers.indexOf(handler as FakeScope["handlers"][number]);
      if (index >= 0) handlers.splice(index, 1);
    },
  };
}

function fakeContext(candidates: Candidate[], alive = true) {
  const commit = vi.fn();
  const context = {
    id: "ctx",
    scene: "quick-switcher",
    scope: null as unknown,
    isAlive: () => alive,
    getCandidates: () => candidates,
    getSelectedIndex: () => 0,
    commit,
    setSelectedIndex: vi.fn(),
  };
  return { context: context as unknown as SuggestionContext, commit };
}

const candidates: Candidate[] = [
  { index: 0, text: "Alpha", raw: null },
  { index: 1, text: "Beta", raw: null },
  { index: 3, text: "Delta", raw: null },
];

function keyEvent(): KeyboardEvent {
  return { isComposing: false, preventDefault: () => {} } as unknown as KeyboardEvent;
}

describe("ShortcutManager", () => {
  it("registers one handler per number on the context scope", () => {
    const scope = fakeScope();
    const { context } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });

    expect(scope.handlers).toHaveLength(9);
    expect(scope.handlers.map((handler) => handler.key)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
    ]);
    // Shift is part of the default chord, so Mod+1-9 keeps switching tabs.
    expect(scope.handlers[0]?.modifiers).toEqual(["Mod", "Shift"]);
  });

  it("commits the candidate's real index, not the row position", () => {
    const scope = fakeScope();
    const { context, commit } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });

    scope.handlers[2]?.run(keyEvent());
    expect(commit).toHaveBeenCalledWith(3, expect.anything());
  });

  it("hands the key event to the commit so the modifier survives", () => {
    const scope = fakeScope();
    const { context, commit } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });

    const event = keyEvent();
    scope.handlers[2]?.run(event);

    // Obsidian decides "new tab" vs "replace" from the event's modifier flags.
    expect(commit).toHaveBeenCalledWith(3, event);
  });

  it("falls through when the number exceeds the list", () => {
    const scope = fakeScope();
    const { context, commit } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });

    const result = scope.handlers[5]?.run(keyEvent());
    expect(result).toBeUndefined();
    expect(commit).not.toHaveBeenCalled();
  });

  it("swallows the key after a choice, so the host does not act on it too", () => {
    const scope = fakeScope();
    const { context, commit } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });

    // Obsidian only calls `preventDefault` when a handler returns exactly
    // `false`. Anything else lets the default action run as well — so
    // `Ctrl+2` would both pick the result and do whatever `Ctrl+2` means
    // in the surface underneath.
    const result = scope.handlers[2]?.run(keyEvent());
    expect(result).toBe(false);
    expect(commit).toHaveBeenCalled();
  });

  it("ignores keys typed during IME composition", () => {
    const scope = fakeScope();
    const { context, commit } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });

    scope.handlers[0]?.run({ isComposing: true } as KeyboardEvent);
    expect(commit).not.toHaveBeenCalled();
  });

  it("does not act on a context that already closed", () => {
    const scope = fakeScope();
    const { context, commit } = fakeContext(candidates, false);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });

    scope.handlers[0]?.run(keyEvent());
    expect(commit).not.toHaveBeenCalled();
  });

  it("registers nothing when the feature is off", () => {
    const scope = fakeScope();
    const { context } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: false, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });

    expect(scope.handlers).toHaveLength(0);
    expect(manager.count()).toBe(0);
  });

  it("re-registers when the modifier changes and drops the old handlers", () => {
    const scope = fakeScope();
    const { context } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });
    manager.sync(context, { enabled: true, modifier: "Alt", requireShift: true, maxIndex: 9, scene: "quick-switcher" });

    expect(scope.handlers).toHaveLength(9);
    expect(scope.handlers[0]?.modifiers).toEqual(["Alt", "Shift"]);
    expect(manager.count()).toBe(1);
  });

  it("registers the modifier alone when Shift is not required", () => {
    const scope = fakeScope();
    const { context } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: false, maxIndex: 9, scene: "quick-switcher" });

    expect(scope.handlers).toHaveLength(9);
    expect(scope.handlers[0]?.modifiers).toEqual(["Mod"]);
  });

  it("re-registers when the Shift requirement changes", () => {
    const scope = fakeScope();
    const { context } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: false, maxIndex: 9, scene: "quick-switcher" });

    expect(scope.handlers).toHaveLength(9);
    expect(scope.handlers[0]?.modifiers).toEqual(["Mod"]);
    expect(manager.count()).toBe(1);
  });

  it("is a no-op when the scope is missing", () => {
    const { context } = fakeContext(candidates);
    const manager = new ShortcutManager();

    expect(() =>
      manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" }),
    ).not.toThrow();
    expect(manager.count()).toBe(0);
  });

  it("removes all handlers on clear", () => {
    const scope = fakeScope();
    const { context } = fakeContext(candidates);
    (context as unknown as { scope: unknown }).scope = scope;

    const manager = new ShortcutManager();
    manager.sync(context, { enabled: true, modifier: "Mod", requireShift: true, maxIndex: 9, scene: "quick-switcher" });
    manager.clear();

    expect(scope.handlers).toHaveLength(0);
  });
});
