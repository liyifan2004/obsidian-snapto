# Architecture

## Shape

```
src/
├── main.ts                     wiring, settings, commands, signals, reconcile
├── core/
│   ├── HostPatcher.ts          the one place Obsidian prototypes are wrapped
│   ├── adapters/
│   │   └── SuggestionAttacher.ts   host instance → SuggestionContext (+ scene)
│   ├── SurfaceBinder.ts        one context per host instance, nothing else
│   ├── SuggestionContext.ts    one live list: read rows, move highlight, confirm
│   ├── SearchContextManager.ts registry of live contexts, newest first
│   ├── MatchEngine.ts          pure: normalize, classify, sort, resolve ties
│   ├── ShortcutManager.ts      Mod+Shift+1..9 on the context's own scope
│   ├── AutoMatchManager.ts     per-context debounce + decision + action callbacks
│   ├── BadgeRenderer.ts        the 1..9 hotkey badges
│   ├── PromptHintRenderer.ts   one row in the native prompt instruction line
│   ├── RowSignal.ts            brief accent bar on the auto-match target row
│   └── ModifierTracker.ts      modifier state across documents, arrow activity
├── settings/
│   ├── DefaultSettings.ts      types + untrusted-input migration
│   ├── SettingControls.ts      control key → settings property read/write
│   └── SettingsTab.ts          declarative settings page (Behavior, Quick select, Matching rules, Advanced page)
├── ui/
│   ├── Chord.ts                chord labels from settings + Platform
│   └── NoticeAction.ts         notice with one Undo action
├── i18n/index.ts               en / zh dictionaries
├── types/index.ts              vocabulary shared by everything
└── utils/                      dom.ts, debounce.ts
```

Dependencies point outward from `utils` / `types` / `ui` into `core` and `settings`, and all of them into `main`. `MatchEngine` imports nothing from Obsidian, which is why it can be tested directly.

## Data flow

### Opening a list

```
Obsidian calls SuggestModal.open()
  → HostPatcher wrapper calls the original, then reports the instance
  → SurfaceBinder.bind(host, attach)
      prune dead surfaces
      findByHost(host) ─┬─ found → touch + onBind         (repeat open)
                        └─ empty → attach → add → onBind  (first open)
  → main.onBind = reconcile(context)
      attachDocument(context's document)
      syncContext   → ShortcutManager.sync (signature-gated)
      refreshBadges → draw or clear badges, sync the prompt instruction row
      watch         → AutoMatchManager.watch (no-op if already watching)
```

`SearchContextManager` keeps *every* live context, newest last, and does no filtering: which one to act on depends on scene settings it knows nothing about. `main.activeEnabledContext()` walks that list newest-first and picks the first context that is alive, belongs to an enabled scene, and currently has results — a surface showing "no results" cannot answer a command and must not shadow a usable one below it.

### Scene is a property of the surface, not of its contents

Detection reads the shape of the first value in the list. An empty list carries no sample, so it cannot be classified — the detector answers "I do not know" and the context keeps the last scene it was able to confirm.

This matters more than it looks. The scene decides which toggle governs the surface. When an empty list was filed under the generic plugin modal instead, the *wrong* toggle decided whether the shortcuts ran, and a disabled scene switched itself back on. See decision 0018.

### A row that cannot be picked is not a result

Obsidian renders a "press Enter to create <query>" row when nothing matches. It is a real row in the DOM but its value is `null`: it is an action, not a result. Values that are `null` are excluded from the candidate list, and the badge renderer skips the row as well. See decision 0017.

### The key event travels with the choice

`commit(index, source)` passes the originating key event to the host, which reads the modifier flags off it to decide between replacing the current leaf and opening a new tab. See decision 0020. This is the shortcut path: a number key always arrives with the chord's modifiers. Auto confirm has no key event of its own, so it calls `commitInNewTab(index)`, which supplies the Mod flag for it, and then announces the opened title through a Notice (decision 0024).

### Typing

```
input event → Obsidian rebuilds the row container
  → MutationObserver fires (childList only)
      → BadgeRenderer.apply()          labels follow the new rows
      → PromptHintRenderer.apply()     hint row follows selectable rows
      → GenerationDebouncer.schedule(delayMs)
          ... idle ...
          → AutoMatchManager.evaluate(generation)
              stale generation? → drop
              query empty / item already chosen by hand? → drop
              matchAll() → resolveConflict()
                winner? → highlight (+ row flash + first-takeover notice) or confirm in a new tab + notice
                tie?    → onTie(count) → one-time tie notice
```

Watching the list instead of the input is what makes surfaces without an `inputEl` (editor suggests) work at all: they mutate the same kind of container.

### Pressing a number

The handlers are registered on `[modifier, "Shift"]` by default (decision 0025), so `Mod+1..9` keeps its native "Switch to tab N" meaning.

```
window keydown (capture) → Obsidian Keymap → top scope
  → our handler on the modal's own scope
      context.commit(candidate.index, evt)
          → list.setSelectedItem(index, evt)
          → list.useSelectedItem(evt)      → host's selectSuggestion()
```

No global listener. If the number exceeds the list, the handler returns `undefined`, the key falls through, and any native binding still works.

The key event is handed to the host rather than replaced by a synthetic one. The host asks the event whether a modifier was held — that is how it decides between replacing the current leaf and opening a new tab — so the flags have to survive the trip.

## Commands

Only two commands are registered: `match-now` and `toggle-auto-match`. The
old `select-result-1..9` commands were removed in 0.2.0 (decision 0026): the
command palette is itself a supported search list, so those commands appeared
inside it and treated the palette's own rows as the result list. Number keys
reach the same action through `ShortcutManager` on the host's keymap scope.

State-changing commands and the reset action use `showUndoNotice`: the action
applies immediately and a Notice offers Undo, instead of a confirmation dialog.

## One prompt panel at a time

`HostPatcher` runs `beforeModalOpen` before the original `SuggestModal.open`.
`main.closeOtherPromptModals` closes any other live context in the same
document whose container sits inside `.prompt` (decision 0029). Obsidian lets
two prompt modals stack when commands are run programmatically; closing the
old one first means the upper panel never clips the lower list. Popover
suggestions do not live in `.prompt` and are left alone; the close is scoped
to the incoming modal's document so popout windows stay independent.

## Visible signals

`showSignals` (default on) gates every passive attribution:

- first auto-match highlight move shows a one-time Notice naming SnapTo and
  where to turn it off;
- every auto-match highlight move adds `.snapto-auto-target` to the target row
  for 900 ms (CSS inset bar); reduced motion keeps a static bar with no animation;
- an equal-best tie under `unique` shows a one-time Notice with the tie count;
- while auto match is off, a clickable status bar item reads "SnapTo: Auto match off"
  (the status bar item is focusable and answers Enter/Space as well as click).

The prompt instruction row and the auto-confirm notice are not gated by
`showSignals`: the first describes an available key, the second names a result
auto confirm opened and has its own `notifyAutoConfirm` switch.

## Badges and prompt hint

Badges are `kbd.snapto-index` elements styled with Obsidian's `--hotkey-*`
tokens. Their digit is painted from `data-digit` by CSS, so a hidden badge
contributes no text to the row's `textContent`. `PromptHintRenderer` appends
one `.prompt-instruction.snapto-instruction` row to the host's own
`.prompt-instructions` container only while the surface has selectable rows
and badges are enabled; it is shown while the chord is held (or always, when
`numberDisplay` is `always`).

## Settings page

`SnapToSettingTab` is declarative (`getSettingDefinitions()`): Behavior,
Quick select, Matching rules, then an Advanced page containing Where SnapTo
works and Diagnostics. The idle delay is a bounded slider, the auto-confirm
notice row is `visible` only under `autoMatchAction === "confirm"`, literal
examples render as `code`, chords as `kbd`, and the current chord is rebuilt
via `update()` when the modifier or Shift changes.

## Scene state converges in one place

`reconcile()` is the only writer of the three derived states — shortcuts, badges, watcher — and every path calls it: first attach, repeat open, settings change, external settings sync.

The alternative was tried in 0.1.1 and failed. Turning a scene off disposed shortcuts, stopped the watcher and cleared badges; the next keystroke went through the reuse branch, which synced shortcuts using only the quick-select flag, so all three came back. Three branches each remembering part of the rule is what allowed that.

Two consequences worth knowing:

- **A disabled scene keeps its context.** Removing it would mean the surface cannot come back until it is reopened, and a modal does not reopen on its own. Instead `activeEnabledContext()` filters disabled scenes out of every consumer: commands, `match-now`, and the arrow-key tracker.
- **`watch` is idempotent and is called even for disabled scenes.** `buildConfig` returns null for them, so the observer fires and does nothing. A watcher is never torn down on the settings path, because a torn-down watcher is exactly what could not come back.

## The digits and the number keys answer one question

The plugin has one setting for the whole feature, `numberDisplay`, with four
values. Two predicates read it:

- `shortcutsEnabled(context)` — are the number keys live on this surface?
- `badgesEnabled(context)` — are the digits drawn?

The digits are only drawn when the keys work. A digit on a row promises that
the number key opens that row, and a promise without a key is a lie. The
`keys-only` value is the one combination the old three settings could not
express: the keys work and nothing is drawn.

## Multiple documents

Popout windows are separate documents in the same renderer. Three things follow:

- Element checks are shape-based (`isElementLike`), because `instanceof HTMLElement` compares against the current realm's constructor and is false for a node from another window.
- `ModifierTracker` keeps one listener set per document and applies the body class to each document's own `body`.
- Documents are released on `Window.closed` (or a null `defaultView`), swept whenever a surface opens. No DOM event is used: `pagehide` was measured not to fire when Electron closes a popout. The sweep is lazy — a closed window is released on the next surface opened, not at the moment it closes (decision 0016).

## Lifecycle

| Event | What happens |
| --- | --- |
| Surface opens | `pruneDead()`, then bind → reconcile |
| Surface closes | Obsidian pops the keymap scope; handlers stop firing. The context stays in the registry until the next open, where `pruneDead()` disposes it |
| Settings change | Modifier tracker updated; every live context reconciled; status bar item updated |
| Plugin unload | Prototypes restored, keymap handlers unregistered, observers disconnected, badges and prompt hints removed, row flash timers cleared, tracker stopped |

`pruneDead()` exists because "closed" is not an observable event for every host: some close the modal, some just detach the container. Liveness is derived (`containerEl.isConnected`) and acted on at the next opportunity.

Aliveness deliberately ignores `values.length`. An empty result set is a normal state; treating it as death used to drop the watcher and hand the context a new id when results came back.

## What is deliberately absent

- **No global key listener for number keys.** Bindings live on the host's scope.
- **No `innerHTML`.** DOM is built with `createEl` / `createSpan`.
- **No style assignment in TypeScript.** All appearance is in `styles.css`, scoped to `.snapto-*`.
- **No vault access.** The plugin never enumerates files; it only reads what the list already shows.
- **No network.** Nothing leaves the machine.
- **No listener registry on `SearchContextManager`.** With one consumer, a subscribe/emit pair is just a second place for state to drift.
