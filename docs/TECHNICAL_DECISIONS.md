# Technical decisions

Decisions that shaped the code and would be expensive to reverse quietly.

---

## 0001. Wrap two prototypes instead of adding a global key listener

**Date:** 2026-11-13 · **Status:** accepted

### Context

SnapTo needs to know when a suggestion list opens, what it contains, and which keymap scope owns it. Obsidian exposes none of this publicly. The obvious alternative — a `window` capture listener plus DOM queries — cannot bind number keys with the right priority, because Obsidian's own keymap runs on `window` capture and consumes matching keys first.

### Decision

Replace `SuggestModal.prototype.open` and `PopoverSuggest.prototype.open` with a wrapper that calls the original, then reads the instance.

### Rationale

- The instance carries `chooser`, `scope`, `resultContainerEl`: everything needed, with zero DOM guessing.
- Registering on the instance's own `scope` gives the correct lifetime for free — Obsidian pushes and pops it. There is no stack of our own to keep in sync.
- The patch is narrow: assignment creates an own property on the *subclass* prototype, so other `Modal` users are untouched, and `delete` restores the prototype chain exactly.

### Consequences

- Monkey-patching is the kind of thing reviewers dislike. It is therefore the only such place in the plugin, it is isolated in `HostPatcher`, it never changes arguments or return values, and it swallows its own errors.
- Coexistence with Quick Select (which patches the same methods) works: both wrappers chain. If Quick Select unloads first, our restore writes its wrapper back — harmless, since we unload too.

---

## 0002. Bind keys to the host's scope, not to our own

**Date:** 2026-11-13 · **Status:** accepted

### Context

Alternative A: `app.keymap.pushScope(ourScope)` when a list appears. Alternative B: register on the scope that already belongs to the list.

### Decision

B.

### Rationale

A requires knowing exactly when to `popScope`. Get that wrong once — modal closed via a path we did not observe — and `Ctrl+1` keeps hijacking the app after the search is gone. B has no such failure mode: when the host pops its scope, our handlers stop existing.

### Consequences

- Requires the internal `scope` field (see [API_COMPATIBILITY.md](API_COMPATIBILITY.md)).
- Handlers must be unregistered manually on unload, since we keep references for `scope.unregister`.

---

## 0003. Read text from the DOM, act through the API

**Date:** 2026-11-13 · **Status:** accepted

### Context

Candidates can be described either by their raw values (`TFile`, `Command`, `{match,item}`) or by the rendered row. Acting can go through `useSelectedItem()` or by dispatching a click.

### Decision

Reading prefers `.suggestion-title` from the row; acting prefers `useSelectedItem()`, with a click dispatch as fallback.

### Rationale

- What the user sees is the row. A query that matches the visible title but not the internal value feels broken ("I typed what I see").
- `useSelectedItem()` is exactly what Enter does, so plugins that special-case their own confirmation keep working.
- The click fallback keeps third-party lists working when they build their own list object without `useSelectedItem`.

### Consequences

- Reading depends on `.suggestion-title` existing; `textContent` is the fallback, and the raw value is the fallback after that.
- Row/value alignment must be computed carefully. Groups (`mod-group`) and decoration rows are handled explicitly and covered by tests.

---

## 0004. Auto confirm requires an exact or normalized match

**Date:** 2026-11-13 · **Status:** accepted

### Context

"Auto match" can mean three different things: move the highlight, open the item, or run a command. Only the first is free of consequences.

### Decision

Default action is *highlight only*. Confirmation is opt-in **and** additionally gated: it only fires for `exact` or `normalized` matches, regardless of the configured minimum match level.

### Rationale

Typing `note` while intending `notebook.md` is normal. A prefix hit means "one of these probably answers you"; auto-opening it is a wrong-file action, not a small mistake. `normalized` (case, width, spaces ignored) still means "this is the name you typed".

### Consequences

- Users who want aggressive behaviour cannot get it. That is intentional; the setting exists, but the safety gate does not.
- Verified at runtime: with confirm enabled, `Meeting` (prefix) only highlights; `Meeting Notes` (exact) opens.

---

## 0005. Do nothing when several candidates tie

**Date:** 2026-11-13 · **Status:** accepted

### Decision

Default conflict policy is `unique`: act only when exactly one candidate holds the strongest match level.

### Rationale

Two files with the same name in different folders is a normal vault. Picking one at random is worse than doing nothing, because the user cannot tell why the wrong file opened.

### Consequences

- `first` / `last` / `none` are available for users who prefer determinism.
- Tested both ways: `unique` leaves the highlight alone on a four-way tie; `last` moves it to the last tied row.

---

## 0006. Default minimum match level is `contains`

**Date:** 2026-11-13 · **Status:** accepted

### Context

The first build defaulted to `prefix`, which looked safe. Runtime testing showed the consequence: typing `纪要` never matched `会议纪要 2026`, because Chinese has no word boundary a prefix could latch onto.

### Decision

Default to `contains`.

### Rationale

- Highlighting is cheap and reversible; the strict gate already lives in the confirm path (decision 0004).
- A single Latin character now matches many rows, which is exactly why the default conflict policy is `unique` — the two defaults cover each other.

### Consequences

- Users who dislike broad matching can raise the floor to `prefix` or `exact` in settings.

---

## 0007. No setting for "close the search after confirming"

**Date:** 2026-11-13 · **Status:** accepted

### Context

The brief asked for this toggle. Implementing it would mean preventing the host from closing its own modal — `SuggestModal.selectSuggestion()` calls `close()` itself, and the modal's lifecycle is not ours to hold open.

### Decision

Do not ship the toggle.

### Rationale

A switch that cannot change behaviour is worse than no switch: it teaches users that settings are decorative. The user-facing description of auto confirm states the actual behaviour instead.

### Consequences

- Third-party surfaces that keep their popover open stay open; modal-based ones close. This is native behaviour, not a SnapTo choice.

---

## 0008. Rejected: supporting the global search panel in v1

**Date:** 2026-11-13 · **Status:** refined by 0012

### Context

The search view lists `.search-result` blocks. There is no selection model: nothing is "the current row", and no API selects one.

### Decision

Out of scope for the first release. Recorded in [FEATURE_MATRIX.md](FEATURE_MATRIX.md) as level D.

### Rationale

Supporting it means inventing a highlight layer and deciding whether choosing a result should close the panel — a different feature with its own interaction design, not an adapter. Shipping a half-version would make "SnapTo works everywhere" false in the one place users would notice.

### Consequences

- Revisit when the selection model exists, or build a deliberate navigation mode with its own settings.

---

## 0009. One context per host instance

**Date:** 2026-11-13 · **Status:** accepted

### Context

`PopoverSuggest.open()` runs on every keystroke. It returns early when the popover is already open, but our wrapper runs regardless, and contexts were keyed by a serial id that could never match an existing one.

Measured consequence: typing four characters produced four contexts, 36 keymap handlers, four observers and four concurrent auto-match timers. With auto confirm enabled, that is four chances to submit the same choice.

### Decision

Carry the host instance on the context and look it up before attaching. Repeat opens reuse the existing context: touch it, re-sync shortcuts, refresh badges.

### Rationale

The alternative — a `WeakMap` keyed by host — would work equally well, but the context already has to know which instance it came from, and putting the reference on it keeps the lookup logic in one place with the data.

### Consequences

- Depends on reference equality. A host that constructs a new instance per open would still produce one context per open; that is correct behaviour, not a bug, so the dedupe silently does nothing rather than misfiring.
- `SurfaceBinder` exists so the rule can be tested without instantiating a `Plugin`.

---

## 0010. Desktop only

**Date:** 2026-11-13 · **Status:** accepted

### Context

`isDesktopOnly` was `false`, which is a promise that the plugin is usable on touch. The distinctive feature is "hold a modifier, press a digit". There is no modifier on a phone and no keyboard.

### Decision

`isDesktopOnly: true`.

### Rationale

Badges alone are not a feature; keeping the plugin mobile-installable would offer phone users a plugin whose main path cannot be reached, and would invite review questions about touch target sizes for UI that only exists to support keyboard use.

### Consequences

- Mobile is out of scope rather than "untested". Nothing in the code is desktop-specific, so this could be revisited if a touch gesture were designed.

---

## 0011. Highlighting carries no extra gate

**Date:** 2026-11-13 · **Status:** accepted

### Context

Decision 0006 set the default minimum match level to `contains` so Chinese titles can be reached. A later proposal was to require a stronger level before moving the highlight, on the grounds that loose matching is noisy.

### Decision

No. The configured minimum applies to highlighting as-is; the strict gate stays in the confirm path only (decision 0004).

### Rationale

Two independent gates on the same action make the setting meaningless: a user who lowers the level would see nothing change. Highlighting is reversible and visible, and the tie policy (`unique` by default) already prevents the worst noise — moving between equally good candidates. Adding a second gate would also break the Chinese case that motivated 0006: `纪要` against `会议纪要 2026` is a `contains` hit, and gating highlighting on `prefix` would hide exactly the improvement.

### Consequences

- Typing a single Latin letter highlights broadly. Mitigated by `unique` doing nothing on ties, and by the confirmation gate.
- Users who want less movement raise the level themselves.

---

## 0012. Global search panel: 0.2 candidate, not v1

**Date:** 2026-11-13 · **Status:** accepted, refines 0008

### Context

0008 rejected the search panel for v1. Reviewing the 0.2 scope, it is worth stating what would have to be true before it becomes worth doing.

### Decision

Keep it out of 0.1.x. Treat it as the first candidate for 0.2 only if a *navigation* mode is acceptable — not a selection mode.

### Rationale

- The panel has no selection model, so "select the Nth result" has no native meaning. Any implementation invents one, which means owning highlight rendering, scrolling and escape behaviour.
- "Confirm" there means opening a file, which is a side effect. Do 0004's confidence gate and the tie policy still make sense? They would have to be re-derived, not copied.
- Estimate: roughly half the work already in 0.1.x, with a worse compatibility story (`.search-result` markup is not a documented contract the way `.suggestion-item` is).

### Consequences

- 0.2 starts with a design note, not an adapter. If the design says "selection", the answer is no and the reason is written down here.
- Until then, the README says what works instead of implying completeness.

---

## 0013. One reconcile instead of three branches

**Date:** 2026-11-13 · **Status:** accepted

### Context

0.1.1 shipped three places that each maintained part of a surface's state: `onAttach` (shortcuts + watcher + badges), `onReuse` (shortcuts + badges), `onSettingsChanged` (either sync, or dispose + unwatch + clear). Turning a scene off worked until the next keystroke, when the reuse branch re-registered everything from `quickSelectEnabled` alone. Turning it back on never rebuilt the watcher, because nothing on the settings path called `watch`.

### Decision

One `reconcile(context)` derives all three states from current settings and is the only writer. Every path calls it: first attach, repeat open, settings change, external sync. Scene membership is decided inside `syncContext` and `refreshBadges`, not at the call sites.

### Rationale

The three-branch version was not wrong in any single branch; it was wrong in the space between them. Any fix that adds a fourth branch ("remember to re-watch") reproduces the same failure with a different trigger. Making each effect idempotent and re-deriving from settings removes the class of bug rather than one instance.

### Consequences

- A disabled scene keeps a live context and a live observer that does nothing. Accepted: the alternative (removing the context) makes the surface unrevivable until reopened, and a modal does not reopen on its own.
- `SurfaceBinder` lost its scene knowledge entirely and became "one context per host instance, nothing else". `isSceneEnabled` has exactly one definition, in `main.ts`.
- The cost is visible: 10 orchestration tests exist because this logic has no other place to be verified.

---

## 0014. HostPatcher leaves an inert layer after a reload

**Date:** 2026-11-13 · **Status:** accepted

### Context

When another plugin wraps `SuggestModal.prototype.open` after us, unloading must not delete their layer. The chosen fix keeps our wrapper in the chain with a "not active" flag, which means each plugin reload can leave one extra pass-through function behind.

### Decision

Leave it. Do not add detection or cleanup for a no-op frame.

### Rationale

The alternative is tracking "am I still the outermost wrapper" across reloads, which needs a registry of wrappers and a way to tell ours from theirs — machinery whose failure mode is deleting someone else's code, the very bug 0.1.1 fixed. A function that calls through and returns is the cheapest possible residue.

### Consequences

- After several reloads in a session, a keystroke may pass through two or three inert frames. Measured cost: a function call.
- Anyone reading the prototype chain later should know this is deliberate; hence this record.

---

## 0015. Runtime checks get a negative control

**Date:** 2026-11-13 · **Status:** accepted

### Context

A runtime assertion that passes proves nothing on its own: it may be looking at the wrong surface, or at a state the bug cannot reach. The dedupe assertion shipped in 0.1.1 was exactly that — it re-typed into the quick switcher, which never calls `open()` twice, so it passed on 0.1.0 as well.

The replacement has the same trap in a different place. The entry that was chosen — the property-name field in a note's properties panel, a real `AbstractInputSuggest` — leaves one row when a full property name is typed, and the host already highlights it. Asserting "the matching row is selected" there is true whether or not auto match runs.

### Decision

Every runtime assertion that claims to catch a specific historical bug is run once against the build that had the bug. The old sources are exported with `git archive <sha> src` into a scratch directory, built there, and swapped into a throwaway vault. The current working tree is never touched.

### Rationale

`git checkout` would work and is what was used the first time, but it is forbidden by the shared-repository rules this machine follows, and it edits files another process may be holding. `git archive` produces the same bytes without touching the tree.

The second half matters as much: "instrumentation says 3" and "the bug is observable" are different claims. A counter that only exists in the new build cannot serve as its own control; the control has to be an assertion whose failure means the bug is present.

### Consequences

- Results live outside the repository (`_internal/<project>/negative-control/`); the public repo does not need a verification log, but the team does.
- Two shapes of assertion came out of this. "Did the mechanism run" is proved by instrumentation (`three keystrokes caused three opens`). "Did it change what the user sees" is proved by an A/B: run the same input twice with the feature on and off, and require different outcomes. The popover auto-match check does the latter, pinning the tie policy to `last` so the two runs cannot coincide on row zero.
- On 0.1.0 the control fails three assertions, including `contexts: 4, shortcuts: 4, watchers: 4` for a single surface. The counter assertion fails there too, but only because that build has no counter — that is not evidence of the bug and is not quoted as such.

---

## 0016. Closed popouts are released lazily

**Date:** 2026-11-13 · **Status:** accepted, known limit

### Context

`ModifierTracker` keeps one listener set per document. A closed popout should release its entry. `pagehide` was tried first; measured on 1.15.1, it does not fire when Electron closes a popout — the tracked count stayed at 2 while the window was already gone from the target list.

### Decision

Sweep on `Window.closed` (or a null `defaultView`) at the start of every `attachDocument`, and delete the `pagehide` branch entirely.

### Rationale

`pagehide` also carried a bug: it read `evt.target.document`, which is undefined for a window target, and `detachDocument` then touched `doc.body`, which a closing window may have dropped. That exception would have propagated into `reconcile` and been swallowed by `HostPatcher`, silently skipping the shortcuts, badges and watcher for that bind — a rare failure that would have been very hard to attribute.

The sweep is lazy: a window that closes while nothing else opens stays referenced until the next surface opens. That costs one `Document` and four listeners, and the alternative — polling, or a window lifecycle event Obsidian does not expose — is more machinery than the leak is worth.

### Consequences

- A session that opens a popout and never opens another surface keeps that document referenced until unload. Accepted, and written down rather than left to be rediscovered.
- If a future Obsidian release starts firing `pagehide` for popouts, nothing breaks: the sweep still runs, and `stop()` covers the rest.

---

## 0017. The create-new-file placeholder is not a result

**Date:** 2026-11-19 · **Status:** accepted

### Context

Obsidian renders a "press Enter to create <query>" row when a suggestion list has no match. Measured on 1.15.1: the row is a real `.suggestion-item`, its title is the query the user typed, and its value in `chooser.values` is `null`.

The plugin treated that row as a result. Two consequences, both measured in the app before the fix:

- The row was offered as a numbered shortcut, so `Ctrl+1` on an empty list would create a file.
- With auto confirm on, typing a name that matched nothing **created that file**: the query matched the placeholder's own title at the `exact` level, which is a confident level, so the plugin committed it. The file was created without the user asking for it.

### Decision

A value that is `null` or `undefined` is not selectable, and a row carrying `.suggestion-action` is not a result either. Both checks are applied where values are paired with rows and where badges are drawn.

### Rationale

The placeholder is an *action*, not a *result*. The plugin answers "which of these should I open", and a row that says "press Enter to create" is answering a different question.

Two independent checks rather than one: the value is the primary signal, and the markup is the backup for a host that ever gives the placeholder a non-null value. Either one alone is enough to keep the file from being created.

### Consequences

- An empty list now offers no candidates and no badges, which is what the user sees anyway — Obsidian renders the placeholder in a dimmer style than a real result.
- Auto match no longer acts on an empty list. It had nothing to match anyway; the placeholder only ever matched because its title *was* the query.

---

## 0018. A surface keeps its scene when it cannot be classified

**Date:** 2026-11-19 · **Status:** accepted

### Context

Scene detection reads the shape of the first value in the list. An empty list carries no sample, so it cannot be classified — the old code answered `plugin-modal` and moved on.

The consequence was not cosmetic. A user who turned the "Quick switcher" scene off saw the shortcuts come back as soon as the list went empty: the surface was re-filed under `plugin-modal`, and *that* scene's toggle then decided whether the shortcuts ran. Measured on 1.15.1: with `quick-switcher` disabled and `plugin-modal` enabled, the shortcut count went from 0 back to 1 and a badge appeared on the placeholder row.

### Decision

The detector returns `null` when it cannot classify, and the context keeps the last scene it was able to confirm. The generic `plugin-modal` fallback applies only to the moment before anything is known.

### Rationale

A scene is a property of the surface, not of its current contents. The surface was opened as a quick switcher; emptying the list does not turn it into something else. Keeping the last confirmed value means a toggle applies to the surface the user is actually looking at.

### Consequences

- `detectModalScene` returns `SceneId | null` instead of `SceneId`. Callers that need a concrete scene fall back to `plugin-modal` at attach time.
- The scene can no longer change because the contents changed. A surface that is genuinely reused for a different purpose would keep its first classification — that does not happen in Obsidian, where each modal type has its own class.

---

## 0019. The badges and the number keys are one switch

**Date:** 2026-11-19 · **Status:** superseded by 0022

### Context

"Enable number shortcuts" governed the number keys only. The badge digits were governed by "Show result numbers", a separate setting. Turning the shortcuts off left the digits on screen, pointing at keys that no longer did anything.

### Decision

One predicate answers for both: `quickSelectEnabled` and the scene must both allow it.

### Rationale

The digits advertise the keys. A digit next to a result is a promise that pressing that digit selects the result, and the promise has to die with the feature.

The two settings stay separate otherwise — "Show result numbers" still decides *whether* digits are drawn and *when* they appear, while "Enable number shortcuts" decides whether the feature is on at all.

### Consequences

- Turning off the number shortcuts also removes the digits.
- `showBadges: false` still hides the digits while leaving the keys working, which is the combination the setting names describe.

### Superseded

The direction held — the digits and the keys answer one question — but keeping
them as two switches left "Show result numbers" doing nothing whenever the
keys were off, and left "always show the digits" unreachable in that state.
Decision 0022 merges the three settings into one.

---

## 0020. The key event travels with the choice

**Date:** 2026-11-19 · **Status:** accepted

### Context

Obsidian decides whether a chosen file replaces the current leaf or opens in a
new tab by reading the modifier flags off the event it is handed:

```js
// Obsidian 1.15.1, app.js — the quick switcher
onChooseSuggestion(e, t) {
  var i = Keymap.isModEvent(t);   // only looks at t's modifier flags
  ...
  this.app.workspace.getLeaf(i).openFile(e.file, { active: true });
}
```

`Keymap.isModEvent` returns `"tab"` when the event has the `Mod` modifier and
`false` otherwise. A plain synthetic `KeyboardEvent` has no modifier flags, so
it reads as "no modifier".

The plugin built exactly such an event: `makeKeyEvent()` returned a bare
`KeyboardEvent("keydown", { key: "Enter" })`. The modifier the user was
holding was dropped on the way to the host. Measured on 1.15.1: `Ctrl+2`
replaced the open note instead of opening the target in a new tab, and the
user had no way to get the stock behaviour back.

### Decision

The key event that triggered the choice travels with it. `commit(index,
source)` and `setSelectedIndex(index, source)` take it, and
`makeKeyEvent(source)` copies the four modifier flags onto the synthetic
event. For the command palette path, where no key event of its own exists,
`app.lastEvent` is used — the same source Obsidian itself uses for actions
that were not triggered by a key press.

### Rationale

The host reads the event to answer "what did the user ask for". A synthetic
event that says "Enter, no modifier" is a different request from
"Ctrl+2", and the host has no way to tell that the plugin meant to pass the
modifier along.

### Consequences

- `Ctrl+2` opens the result in a new tab, matching the stock quick switcher.
  Verified on 1.15.1: leaf count goes from 1 to 2 instead of staying at 1.
- `commit` and `setSelectedIndex` take an optional source event. Callers that
  have none produce an event with no modifiers, which is the request for
  "replace the current leaf"; auto confirm does not use that path — it calls
  `commitInNewTab` (decision 0024).
- The `SearchContext` interface changed with it, because the event is part of
  the contract rather than an implementation detail.

---

## 0021. One list of pickable rows, one numbering

**Date:** 2026-11-19 · **Status:** accepted

### Context

"What counts as a result" was decided twice: the badge renderer filtered on
DOM classes, and the candidate list filtered on the value's `type`. The two
rules agreed on the common case and disagreed on the rest.

A group header whose value carried a type other than `"group"` — the search
suggester pushes `property-key` entries next to `group` headings — put the
badge "1" on one row while `Ctrl+1` opened another. The user pressed the key
next to a title and got something else.

The two filters also disagreed about *how* to pair a value with a row when
the counts drift. Pairing by position read a title off a third party's
decoration row: "Alpha" was matched against the decoration row's text, and
the plugin acted on the wrong note.

### Decision

`SuggestionContext.getSelectableRows()` is the single source of truth. The
badge renderer takes its rows from it, and the candidate list is built from
it. A row is pickable when neither side says otherwise: the value is not a
group and not null, and the row is not a group header, not an empty-state
row and not the "press Enter to create" placeholder.

When the row count and the value count drift, rows are matched to values by
their text instead of by position. A value whose title is nowhere among the
rows gets no row rather than a wrong one.

### Rationale

A number on a row is a promise that pressing that number opens that row.
Two filters make that promise impossible to keep. One filter makes it
structural: the badge is drawn on row N of the list, and `Ctrl+N` opens row
N of the same list.

Matching by text rather than by position costs a comparison per value and
removes a whole class of wrong-file bugs.

### Consequences

- The badge and the shortcut cannot drift apart.
- A value whose title is not rendered keeps its index, and its text falls
  back to the value — the choice still lands on the right suggestion.
- `BadgeRenderer` no longer inspects classes; it asks the context.

---

## 0022. The number keys and the digits are one setting

**Date:** 2026-11-20 · **Status:** accepted

### Context

Three settings used to describe one feature:

| Setting | UI name | What it actually controlled |
| --- | --- | --- |
| `quickSelectEnabled` | Enable number shortcuts | the keys **and** the digits |
| `showBadges` | Show result numbers | the digits, but only if the keys were on |
| `badgeStyle` | When to show numbers | always, or only while the modifier is held |

The three could disagree, and the disagreement left the settings page lying.
`showBadges` on and `quickSelectEnabled` off left the switch doing nothing —
the digits were gone either way. `badgeStyle: "always"` was unreachable in
that state, and nothing on the page said so. And `quickSelectEnabled` was
named "Enable number shortcuts" while deciding the fate of the digits too.

### Decision

One setting, `numberDisplay`, with four values:

| Value | Digits | Keys |
| --- | --- | --- |
| `off` | no | no |
| `on-modifier` | while the modifier is held | yes |
| `always` | always | yes |
| `keys-only` | no | yes |

`keys-only` is the combination the old settings could not express: the keys
work and no digit is drawn.

The digits are only drawn when the keys work. A digit on a row is a promise
that the number key opens that row, and a promise without a key is a lie.

### Rationale

The alternatives were a single toggle with a separate style dropdown
(what `obsidian-quick-select` does), or two independent switches. The
independent version is the one that fails: it allows a digit to point at a
key that does nothing.

Research across comparable software found no project with two independent
switches for this — the ones that do (`Tab Numbers 1-9`, `TabQ`) only work
because the browser supplies the `Ctrl+1..9` itself and the extension merely
draws the badge. Here the plugin provides both, so the two halves cannot be
separated.

The four values are chosen so that **every combination has a defined
outcome**. That is the property the old settings lacked: there was no state
in which "show the digits" and "always show them" could both be true and the
result was still a lie.

### Consequences

- The old settings are migrated on load: `normalizeSettings` reads
  `quickSelectEnabled`, `showBadges` and `badgeStyle` and writes the one
  value they meant. A file written by an older version keeps working.
- `data.json` no longer carries the three old keys after the next save.
- The number of settings drops by two, and the page says what the digits
  mean: they are drawn only when the key works.

---

## 0023. Why the weights are what they are

**Date:** 2026-11-20 · **Status:** accepted

### Context

The contains level scores a hit as:

```
BASE_SCORE.contains - position * 4 - (text.length - query.length)
```

Two penalties: how far into the title the query starts, and how much extra
text there is. Neither the `4` nor the `1` had a stated reason. The audit
found that changing `4` to `400` left every test green — the numbers had no
regression protection.

The base scores have the same problem: `exact: 1000, normalized: 900,
prefix: 800, contains: 700, fuzzy: 500`. They only need to order the levels
against each other, and the spacing between them means nothing.

### Decision

Document what the numbers are for, and pin them with tests.

`position * 4` — a character of position is worth four characters of extra
text. The reasoning: a query that starts at the front of the title is
usually the title itself with a suffix ("会议纪要 2026"), while a query that
starts halfway in is usually somewhere in the middle of a longer phrase. The
position penalty has to be able to outvote the length penalty, because
position is the stronger signal; with a weight of one, a query at the start
of a long title would lose to a query at the end of a short one, which is
backwards.

The extra-text penalty is `1` per character, because it is a tie-breaker
within the same position class, not a primary signal.

### Rationale

The audit's real finding was not that `4` is wrong but that nobody could say
what it was for. Two things follow from writing the reason down: the next
person can tell whether the number still serves its purpose, and the tests
can assert the *outcome* the number produces rather than the number itself.

Asserting the outcome is the point. A test that says "the score is 695" will
break when the constant is retuned for a good reason. A test that says "the
shorter title wins" survives it, and still fails if the retuning inverts the
ranking.

### Consequences

- The weights now have tests that fail when the ranking flips, not only when
  a number changes. `position * 400` makes the ranking test red.
- `unique` — the default policy — does not use the scores at all. Two hits
  at the same level mean "do nothing", because two files with the same name
  in different folders is the normal case in a vault. The scores decide only
  under `first` and `last`, which are documented as taking the strongest and
  the weakest match.


---

## 0024. Auto confirm opens a new tab and announces itself

**Date:** 2026-12-31 · **Status:** accepted

### Context

With `autoMatchAction: "confirm"`, auto match called `commit(index)` without a
key event. The synthetic event therefore carried no modifier flags, and the
host's `isModEvent` read that as "replace the current leaf". Auto confirm was
the one path that could replace the note the user was reading, it acted without
a key press, and nothing told the user it had happened: `debug` is off by
default, so the only trace was a log line that never printed.

### Decision

Auto confirm calls `commitInNewTab(index)`: the same host call, with a
synthetic key event whose Mod flag is set on both platforms, so the host opens
the result in a new tab and leaves the current note where it is. After the
commit, the plugin shows a Notice naming the result that was opened. A setting,
`notifyAutoConfirm` (default on), turns that notice off.

### Rationale

Auto confirm acts on the user's behalf, not on a key the user pressed. An
action that replaces their current note without a key press is the worst
failure this plugin can have; opening a tab is reversible and leaves their
place intact. The notice is the attribution: the user should always be able to
tell which program opened that tab and where to turn the behaviour off.

### Consequences

- The confirm gate (exact/normalized only, decision 0004) and the tie policy
  still apply; only the destination changes.
- The notice is separate from the `debug` setting so a user who wants the
  feature without the message can keep confirming.
- `commit` with no source still means "replace the current leaf"; nothing in
  the plugin calls it that way any more.

---

## 0025. Shift is part of the default shortcut

**Date:** 2026-12-31 · **Status:** accepted

### Context

The number shortcuts were registered on `Mod` (`Cmd` on macOS, `Ctrl`
elsewhere). A search list's keymap scope sits on top of the keymap stack, so
while any suggestion list was open, `Mod+1..9` selected a result instead of
running Obsidian's own "Switch to tab N". The behaviour changed silently for
one of the most reflexively used shortcuts in the app.

### Decision

Register the shortcuts on `[modifier, "Shift"]` by default: `Mod+Shift+1-9`.
`requireShift` (default on) removes the Shift token when turned off, restoring
`Mod+1-9`. Bare digits are never registered — typing a digit in a search box
must keep typing it. The badge reveal follows the same chord: the digits
appear only while every modifier of the registered chord is held.

### Rationale

Raising the chord leaves the native shortcut alone and costs one extra key.
The alternative — a different modifier such as Alt — conflicts with platform
and layout behaviour (Alt is unreliable on Windows). A digit with no modifier
would intercept ordinary typing in the search input, so it is not offered at
all.

### Consequences

- `Mod+1..9` keeps its native meaning while a search list is open.
- Users who want the old chord can turn `Require Shift` off; the README and
  the setting description state that it then overrides tab switching.
- `ModifierTracker` holds a set of keys and lights the body class only while
  the whole chord is down. A surface that opens while the chord is held
  still lights up.

---

## 0026. Delete the nine `select-result-N` commands

**Date:** 2027-01-01 · **Status:** accepted

### Context

The plugin registered `select-result-1..9` commands. The command palette is a
supported search surface, so those commands appeared inside the palette, and
their `checkCallback` asked "does the active list have at least N rows?" The
active list at that moment was the palette itself: the palette counted its own
rows as results, grew to include the SnapTo commands, and "Select result 3"
could run another SnapTo command. The palette also covers the very list the
command would target. Screenshots showed the command count varying between
runs (2 vs 4) because it depended on render timing.

### Decision

Remove all nine commands. Keep only `match-now` and `toggle-auto-match`. Number
selection stays available through `Mod+Shift+1-9` on the surface's own keymap
scope, which only exists while a suggestion list is open.

### Rationale

A command that selects from a list is a keyboard action; its right form is a
shortcut, and the shortcut already exists. The command-palette path cannot work
in principle because the palette hides the target list. Deleting the commands
also removes nine entries of noise and the self-reference bug together.

### Consequences

- The command palette shows exactly two SnapTo commands in every state.
- `main.ts` no longer needs `app.lastEvent`; the only callers of `commit()`
  are the scope shortcut handler and the tests.
- A user who wants another chord can still bind commands in Obsidian's
  Hotkeys UI to the remaining two commands; number selection is not a command.

---

## 0027. Badges are native hotkeys, and the prompt hint is native too

**Date:** 2027-01-01 · **Status:** accepted

### Context

The badge was a plugin-drawn span with a 1px border and transparent background.
On light and selected rows the border measured roughly 1.3–1.5:1 contrast, so
the keycap read as a bare digit. Its digit also lived in `textContent` while
hidden by `opacity: 0`, polluting row text for scripts that read the row. The
bottom prompt instruction line never mentioned the plugin's chord.

### Decision

Render badges as `kbd.snapto-index` using Obsidian's `--hotkey-*` tokens
(`--hotkey-background`, `--hotkey-radius`, `--hotkey-corner-shape`,
`--hotkey-font`, `--hotkey-font-size`, padding `2px 6px`) plus an inset ring
in `--background-modifier-border-focus` for contrast. Paint the digit from
`data-digit` via CSS `content: attr(data-digit)` so hidden badges add no text.
Append one `.prompt-instruction.snapto-instruction` row to the host's
`.prompt-instructions` while selectable rows and badges exist.

### Rationale

The native hotkey tokens already encode Obsidian's answer to "this row has a
shortcut"; using them follows themes automatically. Moving the digit out of
text nodes keeps compatibility with third-party row readers. The prompt line
is the native place for "keys available right now", and binding it to
`getCandidates().length > 0` prevents promising a key on the create-new-file
placeholder.

### Consequences

- Nothing styles `.suggestion-item`; the only row-level hook is the plugin's
  `.snapto-auto-target` class during the 900 ms flash.
- The hint row is hidden by default and shown by the body class
  `.snapto-modifier-down`, or always when `numberDisplay === "always"`.
- Hosts that clear or re-render `.prompt-instructions` lose the row; the next
  list mutation or reconcile re-adds it because the renderer checks
  connectivity before reusing its node.

---

## 0028. Passive signals are opt-out and one-time

**Date:** 2027-01-01 · **Status:** accepted

### Context

Under default settings, auto match moving the highlight and a tie leaving it
alone both looked like "nothing happened", and nothing told the user SnapTo
was active or how to turn it off. Turning auto match off was acknowledged only
by a short-lived toast.

### Decision

Add `showSignals` (default on) and gate passive feedback on it:

- a one-time Notice on the first auto-match highlight move, naming SnapTo and
  the place to turn it off;
- a 900 ms accent-bar flash on the target row on every highlight move;
- a one-time Notice explaining an equal-best tie under `unique`;
- a clickable, focusable status bar item shown only while auto match is off.

The auto-confirm Notice keeps its own `notifyAutoConfirm` switch. Direct command
feedback and the reset confirmation always show, because the user just asked
for the action.

### Rationale

Attribution belongs at the moment and place of the action: the row flash is
local, the first-use notice is explanatory, and the status bar carries the
persistent non-default state. One-time notices avoid turning frequent ties into
noise; the setting description states the tie rule and `debug` logs the reason.

### Consequences

- Turning `showSignals` off silences all passive feedback, including the status
  bar item; the plugin still works and settings still show the state.
- The status bar item is in the DOM from load but gets `.snapto-status-hidden`
  unless needed, so it does not add persistent chrome in the default state.
- Row flashes are timer-cleared on unload; reduced-motion keeps a non-animated
  bar for the same duration.

---

## 0029. One prompt panel at a time

**Date:** 2027-01-01 · **Status:** accepted

### Context

Obsidian allows two `SuggestModal` prompts to be stacked when the second is
opened programmatically while the first is still open. The command palette
opened over the quick switcher renders both `.prompt` panels; the upper panel
covers the lower list and clips its rows, and commands that target "the active
list" become ambiguous.

### Decision

`HostPatcher` invokes an optional `beforeModalOpen` hook before the original
`SuggestModal.open` runs. `main.closeOtherPromptModals` closes every other live
context in the same document whose container is inside `.prompt` (calling the
host's public `close()`); it skips the incoming host and never touches popover
suggestions, whose containers are not `.prompt`. The rule is scoped per
document so popout windows remain independent.

### Rationale

The plugin already owns the wrapper and the context registry; closing the old
prompt before the new one opens is synchronous on desktop (`Modal.close` detaches
immediately when `isAnimated` is false) and leaves Obsidian's keymap scope stack
in order. There is no supported "replace prompt" API to call instead.

### Consequences

- Only one prompt panel exists at a time, so a screenshot or a user action can
  no longer show two overlapping prompts.
- Reopening the same modal is a no-op: the host equality check skips it.
- If a third-party host's `close()` throws, the error is swallowed so the
  incoming prompt still opens.
- The status bar item is created once and hidden by clearing its content and
  adding `.snapto-status-hidden` with higher specificity than native
  `.status-bar-item`; when visible it is capped at `100vw - --size-4-8` with an
  ellipsised label and a right margin, so it cannot overflow the window edge.
