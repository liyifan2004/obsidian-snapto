# Feature matrix

Every search surface in Obsidian, whether SnapTo supports it, and why.

Verification source is stated per row. "Bundle" means the behaviour was confirmed by reading Obsidian's own `app.js` (from `obsidian.asar`, versions 1.5.12 and 1.13.4). "Runtime" means it was exercised in the app, against 1.15.1. Nothing here is marked supported on the strength of a compile passing.

Logs written before 0.1.3 name `Ctrl+N` as the shortcut; `Mod` alone was the default then. Since 0.1.3 the default chord is `Mod+Shift+N`, so Obsidian's own "Switch to tab 1-9" stays free while a search is open. `scripts/runtime-check.mjs` dispatches that chord.

## Control levels

| Level | Meaning | Cost of a mistake |
| --- | --- | --- |
| **A** | Achievable with documented API only. | Low. |
| **B** | Documented API plus DOM conventions (class names, event delegation). | Medium: breaks visually before it breaks silently. |
| **C** | Depends on internal fields not in `obsidian.d.ts`. | High: a refactor in Obsidian disables a scene without warning. |
| **D** | Not reliably achievable. | — |

SnapTo lives at **C** for list reading and at **B** for the click fallback. That is the honest state of the art: Obsidian exposes no API for "the suggestion list that is currently open".

## Supported

| Surface | Real UI type | Query | Candidates | Selected row | Choose a row | Watch changes | Level | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Quick switcher | `SuggestModal` → `FuzzySuggestModal` | `inputEl.value` | `chooser.values` + `.suggestion-item` rows | `chooser.selectedItem` | `setSelectedItem` + `useSelectedItem` | `MutationObserver` on `resultContainerEl` | C | Runtime: scene detection, number key opens the expected note, auto match moves and holds, confirm on exact only, badges |
| Command palette | `SuggestModal` | same | same | same | same | same | C | Runtime: scene detection and badges. Matching exercised on a single-result list only |
| Plugin suggestion modals (third-party) | `SuggestModal` subclass | same | same | same | same, DOM click as fallback | same | C | Same code path as the switcher; no third-party modal exercised |
| Internal link suggest | `EditorSuggest` | not exposed (editor text) | `suggestions.values` + rows | `suggestions.selectedItem` | same | same | C | Runtime: typing `[[` then `Ctrl+2` inserts `[[会议纪要]]`; three further keystrokes keep one context |
| Tag suggest | `EditorSuggest` → `PopoverSuggest` | not exposed | same | same | same | same | C | Same adapter as links; not exercised in a tag popup |
| Property / frontmatter suggest | `EditorSuggest` or `PopoverSuggest` | depends on host | same | same | same | same | C | Same adapter; not exercised |
| Property-name field (properties panel) | `AbstractInputSuggest` → `PopoverSuggest` | `textInputEl.value` | `suggestions.values` (`{type,text,widget,score,matches}`) + rows | `suggestions.selectedItem` | same | same | C | Runtime: `Ctrl+2` creates the second suggested property; three keystrokes keep one context |
| Other input-attached suggests | `AbstractInputSuggest` → `PopoverSuggest` | `textInputEl.value` | same | same | same | same | C | Same adapter as the property field; no third-party surface exercised |

### What the link list actually contains

Values are `{ type, file, path, score, matches }` with `type: "file"`. The adapter unwraps `item`, then `file`, then the value itself, which covers this shape, `{ match, item }` from fuzzy modals, and plain strings. Other `type` values (`group`, `property-key`, `history`) were not observed in the lists reachable here, so they are handled by the generic "not a group header" rule rather than by a dedicated branch.

## Environment

| Environment | State |
| --- | --- |
| Main window | Supported, verified |
| Popout window | Supported, verified: badges appear while the modifier is held, `Ctrl+2` opens the expected note, typing a full title selects that row, and one context is kept throughout |
| Light theme | 0.1.3 measured badge text `rgb(34,34,34)` on `#ffffff` at 15.91:1, 19×19 px, 12 px from the row's right edge. The badge restyle in 0.2.0 (native hotkey keycap) awaits re-measure in the app |
| Dark theme | Verified in every earlier run |
| Mobile | Not supported. `isDesktopOnly: true`: the feature is a modifier plus a digit, and there is no touch equivalent |
| Settings window | Out of scope. It is a separate renderer with no `app` object, so surfaces there are not patched at all |

Popout support needed four fixes: elements are matched by shape instead of `instanceof` (a popout node fails it), the modifier tracker keeps one listener per document, the input value is read by shape, and closed documents are released on `Window.closed`. Electron does not fire `pagehide` for a popout close — measured: the tracked count stayed at 2 after `window.close()`, then dropped to 1 on the next surface opened.

## Not supported

| Surface | Why not | Level | What it would take |
| --- | --- | --- | --- |
| Global search panel (left sidebar / search view) | Results are `.search-result` blocks in a scrolling pane with no selection model. There is no "current row" to move, and no API to choose one. | D | A separate adapter with its own highlight layer, plus a decision about closing the panel. Deferred to 0.2 at the earliest. |
| In-note find (`Ctrl+F`) | It is a CodeMirror search panel (`.cm-search`) that highlights matches inside the document. There is no candidate list. | D | Nothing reasonable. Different problem. |
| Native outline search | Obsidian's outline **does** have a search box (`searchComponent` in 1.15.1, `addSearchButton` in 1.13.4), but the query filters the heading tree in place — `filterSearchResults` shows and hides tree rows. It never produces a list of results, so there is nothing to number. | D | A navigation-style adapter over the tree, which is a different kind of interaction. Deferred to 0.2 alongside the global search panel. |
| File explorer filter | Filters the file tree in place. No suggestion list. | D | — |
| Workspace switcher | No such native surface in Obsidian 1.5.12-1.15.1. Appears in third-party switchers only. | D | — |
| Community plugin browser search | Runs inside the settings modal, results are cards in a settings tab. | D | — |
| Settings page search | A settings field, not a result list. | D | — |

## Notes that changed the plan

1. **"Outline search" is not a result list.** The brief listed it, and it is worth being precise about why it was dropped: Obsidian's outline *does* have a search box (`searchComponent` in 1.15.1, `addSearchButton` in 1.13.4, read from `app.js`), but the query filters the heading tree in place. There is no list of results to number, so this is the same problem as the global search panel, not a missing feature in the app. An earlier version of this file claimed the outline had no search box at all; that was wrong, and the conclusion was right for the wrong reason.
2. **In-note find is not a list.** Dropped for the same reason: there is nothing to select.
3. **Global search is the only surface where "auto navigation" and "auto selection" genuinely differ.** Selecting has no meaning there; only navigation does. Deferred with the reason written down instead of shipping half of it.
4. **Editor suggests cannot auto match.** Their query lives in the editor buffer, not in an input the plugin can read reliably. Selection shortcuts still work, because they only need the list.
5. **Scene detection is heuristic.** A modal is classified from the shape of its first value (`Command` → command palette, file-like → quick switcher, otherwise generic). A wrong guess costs a scene-specific toggle, never a broken shortcut.
6. **One host, one context.** `PopoverSuggest.open()` fires on every keystroke, so contexts are keyed by host instance. Without it, typing four characters produced four contexts and 36 key handlers. Covered by `SurfaceBinder.test.ts` and asserted in `scripts/runtime-check.mjs`.

## Runtime verification log

| Date | Obsidian | Checked |
| --- | --- | --- |
| 2027-01-01 | offline | 0.2.0 Wave 2 redesign: 207 unit tests green, typecheck/lint/check:api/build clean. Only one prompt panel stays open at a time (opening a new SuggestModal closes the previous `.prompt` modal in the same window), and the status bar item is hidden and empty in the default state with a clamped visible layout. Not yet re-verified in the app, and the screenshot set needs retaking (new/changed screens: settings Behavior/Quick select/Matching/Advanced/Where SnapTo works/Diagnostics, prompt hint line, auto-match target flash, tie notice, takeover notice, status bar item, toggle notice with Undo, reset notice, native-hotkey badges in light/dark/selected rows, command palette with a single prompt). |
| 2026-11-19 | 1.15.1 | Ten defects measured in the app and fixed. (1) The "press Enter to create" placeholder was a candidate: it was numbered `1`, and with auto confirm on, typing a name that matched nothing created that file. (2) An empty list re-filed the surface under `plugin-modal`, so a disabled scene switched itself back on — measured: shortcut count 0 → 1. (3) `Ctrl+2` replaced the open note instead of opening a new tab, because the synthetic event carried no modifier flags; after the fix the leaf count goes 1 → 2. (4) Turning the number shortcuts off left the badges on screen; after the fix the badge count goes 5 → 0. (5) The runtime check's first assertion read a flag that was always true; it now reads whether the wrapper is still the property the host calls and how many surfaces it saw. (6) The badge on a row and the row `Ctrl+N` opened could differ, because the two used different rules for "what is a result"; there is now one list of pickable rows and one numbering — measured: badge 1 and candidate 0 name the same row. (7) A third party's decoration row shifted the value/row pairing, so "Alpha" was read off the decoration row's text; rows are now matched to values by text. (8) The runtime check's call-count assertion reused a snapshot taken before the switcher opened, so it always read zero; it reads the state again after the surface opened. |
| 2026-11-13 | 1.15.1 | Runtime check, 19 assertions, exit 0: quick switcher (scene, `Ctrl+2`, auto match, badges, retypes, the patched wrapper having run), popover surface via the property-name field (scene, dedupe with a bind count, badges, an A/B on auto match, `Ctrl+2` creating a property). |
| 2026-11-13 | 1.15.1 | Light theme: contrast and layout measured in the quick switcher. |
| 2026-11-13 | 1.15.1 | Negative control against `6944377`: 3 of 18 fail, exit 1 — `three keystrokes caused three opens` (the counter does not exist there), `one context served all three keystrokes` (`popover-suggest-4` → `popover-suggest-6`), and `one context after three keystrokes` (`contexts: 4, shortcuts: 4, watchers: 4`). Scene detection and badges pass on that build; they were never broken. |
| 2026-11-13 | 1.15.1 | Popout: opening a surface there raises the tracked-document count to 2; closing the window leaves it at 2 until the next surface opens, then 1. |
| 2026-11-13 | 1.15.1 | Popout window: prompt opens there, badges visible on modifier, `Ctrl+2` opens the expected note, typing a full title selects it, one context throughout. |
| 2026-11-13 | 1.5.12, 1.13.4 | Bundle read only: internal fields (`chooser`, `scope`, `values`, `setSelectedItem`, `useSelectedItem`) present in both. |

Not exercised at runtime: input-attached popovers from third-party plugins, tag popups, the property *value* editor (only the property *name* field was used), multi-monitor, mobile (excluded by manifest).
