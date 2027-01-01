English | [简体中文](README.zh.md)

# SnapTo

Pick results in Obsidian's search popups by number, and let an exact match select itself once you stop typing.

SnapTo does not add a search box of its own. It works on suggestion lists Obsidian already shows.

Working today, verified in the app:

- the quick switcher
- the command palette
- `[[` link completion in the editor
- the property-name field in a note's properties panel

Suggestion dialogs opened by other plugins go through the same code path, but none has been exercised. Tag popups share the editor-suggest path and were not exercised either. Global search, in-note find and the outline are not supported; the reasons are in [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md).

## What it does

**Number shortcuts.** Press `Ctrl+Shift` (or `Cmd+Shift` on macOS) with `1`-`9` to choose that result. Shift is part of the default chord on purpose: `Ctrl+1` / `Cmd+1` stays Obsidian's own "Switch to tab 1-9", and SnapTo only answers while a suggestion list is open, so the shortcut keeps its normal meaning in a note. If you prefer `Mod+1-9`, turn **Require Shift** off in settings; those keys then select results instead of switching tabs while a list is open. Bare digits are never bound, so typing a number in a search box still types it.

**Auto match.** When the list stops changing for a second, SnapTo compares the query with the rows and moves the highlight onto the best match. Two things are deliberate:

- Moving the highlight is all it does by default. Confirming a selection is an opt-in, and even then it only happens on an exact or normalized match. Typing `note` will not open `notebook.md`.
- Auto confirm opens the result in a new tab, so the note you are reading stays open, and shows a notice naming the result. Both the confirm action and the notice can be turned off in settings.
- If more than one row matches equally well, it does nothing and explains why once: two files with the same name in different folders is common enough that guessing would make the plugin feel broken.
- When SnapTo acts, it says so: a one-time notice on first takeover, a brief flash on the target row whenever auto match moves the highlight, and a clickable status bar item while auto match is off. All of these signals can be turned off in settings.

**Result numbers.** While the modifier is held, the first nine rows show a small digit styled like Obsidian's native inline hotkey. The digit is always laid out (just invisible) so rows never shift. While the chord is held, the native bottom hint line gains one row: `⌘⇧ 1–9` to open the result with that number.

## What it does not do

Two kinds of gap, and they are not the same kind:

**Technically out of reach**

- No in-note find (`Ctrl+F`). It highlights text inside the document, it is not a result list.
- Nothing inside the settings window. That window runs in its own context, so the suggestion lists there are not touched at all.

**Not built yet, on purpose**

- No global search panel support. Its results are blocks in a scrolling pane with no row to select, so it needs a different kind of interaction rather than a shortcut. Deferred to 0.2.
- No native outline search. Obsidian's outline does have a search box, but it filters the heading tree in place instead of producing a list of results, so there is nothing to number.
- No coexistence with [Quick Select](https://github.com/itsonlyjames/obsidian-quick-select) on the same key: both bind a modifier plus `1`-`9` to a suggestion list, and only one of them wins. Use one or the other.

The full list of surfaces, environments and how each was verified is in [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md).

## Install

Until the plugin is in the community directory:

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release.
2. Put them in `<vault>/.obsidian/plugins/snapto/`.
3. Enable **SnapTo** in Settings → Community plugins.

Requires Obsidian 1.13.0 or newer, desktop only. The feature is a modifier plus a digit; there is no touch equivalent, so the plugin is not offered on mobile. Popout windows work.

## Settings

| Setting | Default | Notes |
| --- | --- | --- |
| Show on-screen signals | on | First-takeover notice, row flash on highlight moves, tie explanation, and the status bar item while auto match is off. Off keeps SnapTo silent. |
| Result numbers | digits while the modifier is held | Also switches the number keys on and off. The digits are only drawn when the keys work, so a digit always means something. They appear while the whole shortcut chord is held. |
| Modifier key | Mod (Cmd / Ctrl) | Alt is unreliable on Windows. |
| Require Shift for number shortcuts | on | The shortcut is `Mod+Shift+1-9`; turning this off makes it `Mod+1-9`, which overrides Obsidian's "Switch to tab 1-9" while a search list is open. |
| Auto match | on | Watches the result list, not the input. Backs off for about 1.2 s after an arrow key. |
| When a match is found | highlight only | Confirm selection opens the item in a new tab and is limited to exact and normalized matches. |
| Notice when auto confirm opens a result | on | Shown only when \u201cWhen a match is found\u201d is Confirm selection; names the result auto confirm opened. |
| Idle delay | 1000 ms | Bounded slider 200-5000 ms, step 100. |
| Minimum match strength | contains | A floor, not a ladder: `exact` accepts only exact matches, `fuzzy` accepts anything from exact down to fuzzy. |
| Several equally good matches | do nothing | On a tie the highlight stays put and a notice explains why; or take the strongest / weakest match, or never act. |
| Matching rules | all on | Treat full-width and half-width as equal; ignore letter case; ignore spaces, hyphens, underscores, dots and `·` before comparing. |
| Where SnapTo works (Advanced page) | all on | Per-search-list switches: quick switcher, command palette, search dialogs from other plugins, editor completion, completion below an input. Off behaves exactly like stock Obsidian. |
| Debug logging (Advanced page) | off | Writes match decisions to the developer console (macOS ⌥⌘I / Windows Ctrl+Shift+I), including tie reasons. Nothing leaves your machine. |

`Mod` means Cmd on macOS and Ctrl elsewhere.

## Privacy

SnapTo runs entirely on your machine. It sends nothing anywhere, has no telemetry, does not scan the vault, and writes only its own settings to `data.json`.

## Development

```bash
npm install
npm run dev        # watch build
npm run verify     # typecheck + test + lint + build
npm run sync "<vault-path>"     # copy build output into a vault
```

`npm run verify` is the gate before every commit. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the layout and the debugging workflow.

## Credits

The approach of binding number keys to a surface's own keymap scope was learned from [Quick Select](https://github.com/itsonlyjames/obsidian-quick-select) (MIT). No code was copied; the design notes are in [docs/TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md).

## License

MIT
