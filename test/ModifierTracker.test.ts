import { beforeEach, describe, expect, it, vi } from "vitest";
import { MODIFIER_BODY_CLASS, ModifierTracker } from "../src/core/ModifierTracker";

/** A foreign window, standing in for a popout. */
function fakeDocument() {
  const body = createEl("div");
  const listeners = new Set<string>();
  const handlers = new Map<string, (evt: Event) => void>();
  const win: Record<string, unknown> = {
    closed: false,
    addEventListener: vi.fn((type: string, handler: (evt: Event) => void) => {
      listeners.add(type);
      handlers.set(type, handler);
    }),
    removeEventListener: vi.fn((type: string) => {
      listeners.delete(type);
      handlers.delete(type);
    }),
  };
  const doc = { body, defaultView: win } as unknown as Document;
  return { doc, body, win, listeners, handlers };
}

function keyDown(key: string): KeyboardEvent {
  return new KeyboardEvent("keydown", { key });
}

function keyUp(key: string): KeyboardEvent {
  return new KeyboardEvent("keyup", { key });
}

/** The default chord on a non-mac test platform: Mod is Control, plus Shift. */
function holdChord(): void {
  window.dispatchEvent(keyDown("Control"));
  window.dispatchEvent(keyDown("Shift"));
}

function releaseChord(): void {
  window.dispatchEvent(keyUp("Shift"));
  window.dispatchEvent(keyUp("Control"));
}

describe("ModifierTracker", () => {
  beforeEach(() => {
    document.body.className = "";
  });

  it("wires one document only once", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    const spy = vi.spyOn(window, "addEventListener");

    tracker.start();
    tracker.attachDocument(document);

    const keydownCalls = spy.mock.calls.filter((call) => call[0] === "keydown");
    expect(keydownCalls).toHaveLength(1);
    expect(tracker.documentCount()).toBe(1);

    tracker.stop();
  });

  it("marks the body only while the whole chord is held", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    tracker.start();

    window.dispatchEvent(keyDown("Control"));
    expect(document.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(false);

    window.dispatchEvent(keyDown("Shift"));
    expect(document.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(true);

    window.dispatchEvent(keyDown("Control"));
    // A repeat keydown must not flap the class.
    expect(document.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(true);

    tracker.stop();
  });

  it("clears the body class on keyup", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    tracker.start();

    holdChord();
    window.dispatchEvent(keyUp("Shift"));

    expect(document.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(false);
    tracker.stop();
  });

  it("tracks the modifier alone when Shift is not required", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {}, false);
    tracker.start();

    window.dispatchEvent(keyDown("Control"));
    expect(document.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(true);

    tracker.stop();
  });

  it("leaves no class behind after stop", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    tracker.start();

    holdChord();
    tracker.stop();

    expect(document.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(false);
    expect(tracker.documentCount()).toBe(0);
  });

  it("reports arrow keys so auto match can back off", () => {
    const onNavigate = vi.fn();
    const tracker = new ModifierTracker(document, "Mod", onNavigate);
    tracker.start();

    window.dispatchEvent(keyDown("ArrowDown"));
    window.dispatchEvent(keyDown("a"));

    expect(onNavigate).toHaveBeenCalledTimes(1);
    tracker.stop();
  });

  it("tracks a second document and clears both on stop", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    const popout = fakeDocument();

    tracker.start();
    tracker.attachDocument(popout.doc);

    expect(tracker.documentCount()).toBe(2);
    expect(popout.listeners.has("keydown")).toBe(true);
    expect(popout.listeners.has("keyup")).toBe(true);

    holdChord();
    expect(popout.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(true);

    tracker.stop();

    expect(popout.listeners.size).toBe(0);
    expect(popout.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(false);
  });

  it("lights up a document that opens while the chord is held", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    tracker.start();
    holdChord();

    const popout = fakeDocument();
    tracker.attachDocument(popout.doc);

    expect(popout.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(true);
    tracker.stop();
  });

  it("releases a document that is detached", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    const popout = fakeDocument();

    tracker.start();
    tracker.attachDocument(popout.doc);
    expect(tracker.documentCount()).toBe(2);

    tracker.detachDocument(popout.doc);

    expect(tracker.documentCount()).toBe(1);
    expect(popout.listeners.size).toBe(0);
    expect(popout.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(false);

    // The remaining document still works.
    holdChord();
    expect(document.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(true);

    tracker.stop();
  });

  it("sweeps documents whose window has closed", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    const popout = fakeDocument();
    const second = fakeDocument();

    tracker.start();
    tracker.attachDocument(popout.doc);
    tracker.attachDocument(second.doc);
    expect(tracker.documentCount()).toBe(3);

    // Electron never fires pagehide for a closed popout; Window.closed is the
    // signal that actually arrives.
    (popout.win as { closed: boolean }).closed = true;
    tracker.attachDocument(document);

    expect(tracker.documentCount()).toBe(2);
    expect(popout.listeners.size).toBe(0);

    tracker.stop();
  });

  it("survives a document whose body is already gone", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    const dying = fakeDocument();
    const alive = fakeDocument();

    tracker.start();
    tracker.attachDocument(dying.doc);
    tracker.attachDocument(alive.doc);

    // A closing window loses its body before the tracker hears about it.
    (dying.doc as { body: HTMLElement | null }).body = null;

    expect(() => tracker.stop()).not.toThrow();

    // Every listener must be gone, including the one on the healthy document.
    expect(tracker.documentCount()).toBe(0);
    expect(dying.listeners.size).toBe(0);
    expect(alive.listeners.size).toBe(0);
  });

  it("survives a missing body when the modifier changes", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    const dying = fakeDocument();

    tracker.start();
    tracker.attachDocument(dying.doc);
    (dying.doc as { body: HTMLElement | null }).body = null;

    expect(() => tracker.setModifier("Alt")).not.toThrow();
    expect(() => tracker.stop()).not.toThrow();
  });

  it("survives a missing body while the key is held", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    const dying = fakeDocument();

    tracker.start();
    holdChord();

    // Attaching while the chord is down writes the class to the new body.
    (dying.doc as { body: HTMLElement | null }).body = null;
    expect(() => tracker.attachDocument(dying.doc)).not.toThrow();

    releaseChord();
    expect(() => tracker.stop()).not.toThrow();
  });

  it("drops the class everywhere when the modifier changes", () => {
    const tracker = new ModifierTracker(document, "Mod", () => {});
    tracker.start();
    holdChord();
    expect(document.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(true);

    tracker.setModifier("Alt");

    expect(document.body.classList.contains(MODIFIER_BODY_CLASS)).toBe(false);
    tracker.stop();
  });
});
