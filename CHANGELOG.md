# Changelog

All notable changes are recorded here. The format follows Keep a Changelog; versions follow SemVer.

## [0.2.0] - 2027-01-01

Wave 2 interface and interaction redesign: the plugin now shows when it is
working, says where to turn it off, and stops pretending the command palette is
a result list.

### Removed

- **Nine `select-result-1..9` commands.** The command palette is itself a
  supported search list, so those commands showed up inside the palette and
  treated the palette's own rows as the result list. Running "Select result 3"
  could select another SnapTo command. The number keys already cover the
  action while a suggestion list is open, and the command palette is the one
  place it cannot work: the palette covers the very list it would target.
  The command palette now lists only "Match current results now" and
  "Toggle auto match".

### Added

- **Visible signals when SnapTo acts** (`showSignals`, default on): a one-time
  notice on first takeover naming the plugin and where to switch it off, a
  brief accent bar on the target row whenever auto match moves the highlight,
  a one-time notice explaining why an equal-best tie left the highlight alone,
  and a clickable status bar item (`SnapTo: Auto match off`) while auto match
  is off. Turning the setting off silences all of them.
- **A plugin row in the native prompt instruction line**: while a result list
  has selectable rows and the chord is held (or digits are always on), the
  bottom hint line gains `⌘⇧ 1–9` to open the result with that number. It is
  absent when only the create-new-file placeholder is shown.
- **Undo on state-changing notices**: the toggle command and "Restore default
  settings" show a notice with an Undo button. "Restore default settings" is
  a new action row at the end of the Behavior group.

### Changed

- **Result badges follow native hotkey styling**: `kbd` elements using the
  `--hotkey-*` tokens (`--hotkey-background`, `--hotkey-radius`,
  `--hotkey-corner-shape`, `--hotkey-font`, `--hotkey-font-size`, padding
  `2px 6px`) with a stronger ring (`color-mix` of `--text-normal` at 50%)
  instead of the old transparent box with a nearly invisible border. Digits
  are painted from `data-digit` by CSS, so a hidden badge no longer adds a
  digit to the row's `textContent`. Spacing now uses `--size-4-2`.
- **The auto-match row flash also tints the row background** for its 900 ms
  duration, so the selected-row highlight is visible where it was previously
  only a 1.16–1.20:1 change.
- **Restore default settings reads in a darker accent on light themes**:
  the light-theme label uses the theme accent hue at 82% lightness
  (`hsl(var(--accent-h), var(--accent-s), calc(var(--accent-l) * 0.82))`)
  instead of `--text-accent`, lifting contrast from 3.75:1 to above 4.5:1
  against light cards; dark theme already passed and is unchanged.
- **Notices share one attribution prefix**: `SnapTo:` / `SnapTo：` on every
  notice and status bar item, including auto confirm and the takeover notice.
- **Only one prompt panel is open at a time.** `HostPatcher` gained a before-open
  hook; when a new `SuggestModal` opens in the same window, any other live
  `.prompt` modal is closed first. Stacked prompts (for example the command
  palette opened while the quick switcher is still up) no longer overlap and
  clip the lower list. Popovers (editor completion, input fields) are not prompt
  panels and stay open.
- **The status bar item is truly hidden in the default state and clamped when
  shown.** The hidden class now outranks native `.status-bar-item` and the item
  is emptied so the host's `:empty` rule also hides it; when visible it gets a
  safe right margin, `max-width: calc(100vw - var(--size-4-8))`, and an
  ellipsised label, so its right edge cannot run past the window boundary.
- **Settings page vocabulary follows the interfaces users see**: "Scenes"
  became "Where SnapTo works" placed together with "Diagnostics" on an
  "Advanced" sub-page; rows read `Quick switcher (⌘O)`, `Command palette (⌘P)`,
  "Search dialogs from other plugins", "Completion in the editor ([[ links,
  # tags, properties)" and "Completion below an input field". The word
  "search list" is used consistently in settings and notices.
- **Idle delay is a bounded slider** (200–5000 ms, step 100) instead of a
  number field, so the out-of-range error state and the value that did not
  write back both disappear.
- **Dependent settings are hidden when they cannot apply**: the auto-confirm
  notice switch is shown only when "When a match is found" is "Confirm
  selection".
- **Descriptions use native inline styles**: literal examples render as
  `code`, shortcut chords as `kbd`, and the Quick select group now has an
  intro that reflects the current chord (updated when the modifier or Shift
  changes). The Quick select group has an intro; the Behavior intro states
  the ~1.2 s back-off after an arrow key; the tie rule names why the default
  is "Do nothing"; the Diagnostics description says how to open the developer
  console. The separators note moved to the Matching rules intro and the
  switch description was shortened to one sentence.
- **Notices name the plugin and give a next step**: "Auto match on/off"
  replaces the inconsistent "paused" wording; "Match current results now"
  without a list says to press ⌘O or ⌘P first; the no-match notice suggests a
  shorter query or a lower match strength.

### Fixed

- A hidden badge no longer pollutes row text read by scripts and other plugins.
- The Quick select group no longer lacks an intro while its three neighbours
  had one.

### Tests

- 207 unit tests. New coverage: only two commands are registered (no
  `select-result-*`), only one prompt panel stays open while reopening the same
  modal does not close itself, first-takeover notice fires once while the row
  flash repeats, tie explanation fires once, `showSignals` silences notices and
  the status bar, status bar visibility and click, toggle and reset Undo, prompt
  hint appears only for selectable rows and re-adds after the host clears its
  instruction container, settings tree (Advanced page, slider, visibility,
  `code`/`kbd` fragments, chord refresh).

## [0.1.3] - 2026-12-31

Ten defects found by running the plugin in a real Obsidian 1.15.1 instance
and by an independent audit of the code against its own documentation. All of
them were confirmed by measurement before the fix and by measurement after
it; every fix has a test that fails when the fix is reverted.

### Fixed

- **Auto confirm created files the user never asked for.** Obsidian renders a
  "press Enter to create <query>" row when a suggestion list has no match. Its
  value is `null`, and the plugin treated it as a result: the row was numbered
  as shortcut `1`, and because its title *was* the query, the match was exact,
  so auto confirm opened it — creating a new file. The placeholder is no
  longer a candidate and no longer gets a number.
- **A disabled scene could switch itself back on.** When the list went empty,
  the surface could no longer be classified, and the old code filed it under
  the generic plugin modal. The wrong scene's toggle then decided whether the
  shortcuts ran, so turning the "Quick switcher" scene off was undone as soon
  as the user typed something that matched nothing. A surface now keeps the
  scene it was confirmed to be.
- **`Ctrl+2` replaced the open note instead of opening a new tab.** Obsidian
  reads the modifier off the event it is handed to decide between the two. The
  plugin handed it a synthetic event with no modifier flags, so the modifier
  was dropped. The key event now travels with the choice.
- **Turning the number shortcuts off left the numbers on screen.** The digits
  and the number keys are one feature, so they answer the same question now.
- **The runtime check's first assertion could not fail.** It read a flag that
  was true for the whole session. The check now reads whether the wrapper is
  still the property the host calls, plus how many surfaces it has seen.
- **The badge on a row could point at a different row than `Ctrl+N` opened.**
  What counted as a result was decided twice — by DOM class for the badges and
  by the value's type for the candidates — and the two disagreed on a group
  header that carried another type. There is now one list of pickable rows and
  one numbering, so the two cannot drift apart.
- **A third party's decoration row could make the plugin match the wrong
  note.** When the row count and the value count drift, rows were paired with
  values by position, so "Alpha" was read off the decoration row's text. Rows
  are now matched to values by their text; a value with no matching row gets
  none rather than a wrong one.
- **Auto confirm could replace the note the user was reading, silently.** It
  acted without a key event, so the host read "no modifier" and replaced the
  current leaf; nothing told the user what happened. Auto confirm now opens the
  result in a new tab and shows a notice naming it (`notifyAutoConfirm`, on by
  default).
- **The default shortcut overrode Obsidian's "Switch to tab 1-9".** The number
  keys were bound to `Mod+1..9`, so any open search list took that shortcut
  over. The default chord is now `Mod+Shift+1-9`; `Require Shift` can be turned
  off for the old chord. Bare digits are never bound.
- **The badge digit was read by screen readers as part of the row title.**
  Badges are for keyboard users; they now carry `aria-hidden="true"`.
- **The English "Fuzzy" label described a different algorithm** ("token order
  ignored") from the subsequence matcher that runs. It now reads "characters
  in order, gaps allowed".
- **The "Ignore letter case" switch had no description**, while its two
  neighbours did. It now says what it does.
- **`Match current results now` was silent when nothing matched**, while its
  other failure path showed a notice. Both now report to the user.

### Changed

- **Three settings became one.** "Enable number shortcuts", "Show result
  numbers" and "When to show numbers" are now a single "Result numbers"
  setting with four values: off, digits while the modifier is held, digits
  always, and keys only. The three old settings could disagree — the digits
  could promise a key that did nothing, and one of them could end up doing
  nothing at all — and the page did not say so. `keys only` is the
  combination the old settings could not express. Settings written by an
  older version are migrated on load.
- The settings descriptions now say what the code does: `ignoreSeparators`
  removes spaces, hyphens, underscores, dots and `·` before the comparison,
  which affects every match level, and the conflict policies take the
  strongest or the weakest match rather than "the first" or "the last
  result".
- **The settings tab is declarative** (`getSettingDefinitions()`), and
  `minAppVersion` is now 1.13.0. The first heading is "Behavior" instead of
  the plugin name, the three written-but-unused group intros are shown, the
  idle delay validates its range inline, and the two `this.display()` calls
  that dropped keyboard focus are gone.
- **Release and CI.** A new `ci.yml` runs `check:public` and `verify` on every
  pull request and push to `main`. `release.yml` now publishes the release
  (drafts are invisible to the community directory), refuses tags that do not
  equal `manifest.version`, and attests build provenance for the release
  assets.
- `eslint-plugin-obsidianmd` is 0.6.0 and the Obsidian typings are 1.16.0;
  lint is clean with zero warnings. `check:api` now scans every file under
  `src/` instead of only `main.ts`.
- The README separates what is technically out of reach from what is not
  built yet, and describes the match strength as a floor rather than a
  ladder.
- `scripts/check-api-since.mjs` compares the `@since` annotation of every
  documented API the plugin uses against `minAppVersion`; it now reads every
  file under `src/` rather than only `main.ts`. With the floor at 1.13.0 no
  used API is newer than it.

### Tests

- 132 → 172 for the fixes above, then 172 → 191 for the settings tab, the
  shortcut chord, the auto-confirm new-tab path and its notice.
- Three behaviours that users can feel had no test guarding them and now
  have one: the manual-navigation back-off, the weight that decides which of
  two equally-matching rows wins, and whether the number key is swallowed
  after a choice.
- The match weights are now guarded by their *outcome* rather than by their
  value, so a retune that flips the ranking fails a test while a retune that
  keeps it does not.
- The set of characters `ignoreSeparators` removes is pinned by a test, so
  the setting's description cannot drift away from the code.

## [0.1.2] - 2026-11-13

Turning a scene off now stays off.

### Fixed

- A disabled scene no longer comes back on the next keystroke. State is derived by one idempotent `reconcile` that every path calls, instead of three branches that each remembered part of the rule.
- Re-enabling a scene after disabling it restores auto match as well as shortcuts and badges; the watcher used to stay gone until the surface was reopened.
- `select-result-N` and `match-now` ignore surfaces whose scene is disabled, and so does the arrow-key back-off.
- An empty result set no longer counts as a closed surface. It used to drop the watcher and give the context a new id when results came back.
- Modifier listeners for a closed popout are released. Electron does not fire `pagehide` there, so `Window.closed` is swept whenever a surface opens.
- Settings changed by another device are picked up without a reload (`onExternalSettingsChange`).

### Changed

- `SearchContextManager` lost an unused listener registry and `types` lost the unused `SearchAdapter`.
- The runtime check now exercises a real `AbstractInputSuggest` (the property-name field) for dedupe, instead of the quick switcher, where the assertion could not fail.
- Settings changes prune closed surfaces before reconciling, and a surface showing no results no longer shadows a usable one below it.
- Removed internal collaboration documents from the repository. No runtime behaviour is affected; the old commits still contain them.

## [0.1.1] - 2026-11-13

Lifecycle and window fixes. No new settings, no behaviour change for the quick switcher.

### Fixed

- One context per host instance. `PopoverSuggest.open()` fires on every keystroke, so typing produced a new context, nine key handlers, an observer and an auto-match timer per character.
- Unloading no longer deletes a wrapper installed after ours. If another plugin patched the same method later, our layer stays in the chain as a transparent forwarder instead of tearing theirs out.
- Popout windows now work. Elements are matched by shape rather than `instanceof`, which is false across realms; the modifier tracker keeps one listener per document; the query is read from `.value` by shape, so auto match runs there too.
- Turning a scene off applies immediately to surfaces that are already open.
- The click fallback clicked the wrong row on any list containing group headers.

### Changed

- `isDesktopOnly` is now `true`. The feature is a modifier plus a digit, with no touch equivalent.
- Default minimum match strength stays `contains`; highlighting deliberately carries no extra gate.

### Docs

- Version table in `API_COMPATIBILITY.md` now separates bundle reading (1.5.12, 1.13.4) from the runtime baseline (1.15.1).
- `FEATURE_MATRIX.md` gained an environment table and the actual shape of link-suggest values.

## [0.1.0] - 2026-11-13

First working build. Not yet submitted to the community directory.

### Added

- Number shortcuts (`Mod` + `1`-`9`) that select a result in the quick switcher, the command palette, editor suggestions and suggestion modals opened by other plugins.
- Auto match: after the result list stops changing for a configurable delay, move the highlight onto the best match.
- Optional auto confirm, restricted to exact and normalized matches.
- Result numbers 1-9, shown while the modifier is held.
- Settings page with global options and per-scene switches; English and Chinese interface.
- Commands: `match-now`, `toggle-auto-match`, `select-result-1` … `select-result-9`.

### Notes

- Global search panel, in-note find and outline search are out of scope; reasons in `docs/FEATURE_MATRIX.md`.
- Auto match does not run in editor suggestions: the query lives in the editor buffer, not in an input the plugin can read.
