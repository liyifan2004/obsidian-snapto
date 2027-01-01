# Roadmap

## Done (0.2.0)

- Visible signals and attribution: first-takeover notice, target-row flash, tie explanation, status bar item while auto match is off, all gated by `showSignals`.
- Nine self-referential `select-result-N` commands removed; number keys remain on the surface's own scope.
- Badges restyled as native hotkey keycaps; digit painted from `data-digit`; native prompt instruction row added for the chord.
- Settings page uses user-facing surface names, an Advanced sub-page for Where SnapTo works + Diagnostics, a bounded slider for idle delay, visible predicates, `code`/`kbd` descriptions and Restore default settings with Undo.

## Done (0.1.3)

- Default shortcut is `Mod+Shift+1-9`; Obsidian's own "Switch to tab 1-9" is no longer overridden. `Require Shift` can be turned off for `Mod+1-9`.
- Auto confirm opens results in a new tab and shows a notice naming the result; the notice can be turned off.
- Settings tab is declarative (`getSettingDefinitions()`) and `minAppVersion` is 1.13.0.
- Light theme contrast and layout measured in the quick switcher; a `@since` check against `minAppVersion` runs as `npm run check:api` across `src/`.
- CI runs the full gate on pull requests; releases are published by the tag workflow with a tag/manifest version check and artifact attestation.

## Done (0.1.2)

- Turning a scene off now stays off: state converges through one idempotent reconcile instead of three branches.
- Commands, `match-now` and the arrow-key tracker ignore disabled scenes.
- An empty result set no longer counts as a closed surface.
- Modifier listeners for closed popouts are released.
- Settings synced from another device are picked up without a reload.

## Done (0.1.1)

- One context per host instance; unloading no longer removes a wrapper installed after ours.
- Popout windows: badges, shortcuts and auto match all work there.
- Scene toggles applied only until the next keystroke (fixed in 0.1.2).
- Click fallback aligned with the read path.

## Done (0.1.0)

- Quick select on the host's keymap scope: quick switcher, command palette, editor suggests, plugin modals.
- Auto match with debounce, generation guard, and manual-navigation back-off.
- Confirm gate: exact/normalized only.
- Badges 1-9, shown while the modifier is held.
- Settings page, bilingual, per-scene switches.
- 95 unit tests; verified end to end against Obsidian 1.15.1.

## Next

1. **Popover suggests in the wild.** `AbstractInputSuggest` and friends are wired, but no third-party surface was exercised. Pick two popular plugins that use them and re-run the runtime check.
2. **Keyboard navigation of the badge state.** Today arrow keys suppress auto match for 1.2 s. A shorter, configurable value would suit fast typists.
3. **Re-verify the 0.2.0 release in the app.** The Wave 2 changes were covered by unit tests; retake the screenshot set and run `scripts/runtime-check.mjs` before release.

## Later

- **Global search panel.** Needs its own adapter and a decision about what "select" means without a selection model. See [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md) 0012.
- **More than nine results.** Would need a two-key scheme (e.g. `Mod+g` then digit); no design yet.
- **Fuzzy ranking parity with the host.** Our fuzzy score is a simple subsequence heuristic; matching the host's ordering exactly would require reimplementing it, which is the kind of coupling worth avoiding.

## Not doing

- A new search box, a heading index, or anything that duplicates switcher plugins. SnapTo reacts to lists that already exist.
- Telemetry, network calls, or vault-wide scans.
