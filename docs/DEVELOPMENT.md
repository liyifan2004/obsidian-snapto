# Development

## Commands

Node.js 22.19.0 or newer is required (the test toolchain — jsdom 31 and undici 8 — needs it); CI runs Node 24.x.

```bash
npm install
npm run dev        # esbuild watch → main.js
npm run build      # production bundle
npm run typecheck  # tsc --noEmit
npm test           # vitest run
npm run lint       # eslint with eslint-plugin-obsidianmd
npm run verify     # typecheck + test + lint + check:api + build
npm run sync "<vault path>"
```

`verify` is the gate before every commit. `check:public` is the gate before every push — `npm run check:public`. `.github/workflows/ci.yml` runs both on every pull request and every push to `main`; `check:runtime` is never part of CI because it needs a running Obsidian and writes to a vault. `sync` copies `main.js`, `manifest.json`, `styles.css` into `<vault>/.obsidian/plugins/snapto/`; it never touches `data.json`.

`main.js` is not in git — it ships as a release asset.

## Public surface

This repository is public. `docs/` is for readers and contributors only: architecture, compatibility, decisions, roadmap.

Internal material — advisory task lists, review reports, evaluation notes — goes to `_internal/<project>/` next to the repository, not inside it. Cross-project tooling goes to `_internal/_tools/`. Files outside the working tree cannot be committed by accident, which is a stronger guarantee than any ignore rule.

`.gitignore` covers `docs/TASKS-*.md`, `docs/REVIEW-*.md`, `docs/*-INTERNAL.md`, `internal/` and `*.local.md` as a backstop. `scripts/check-public.mjs` checks the files a push would publish (HEAD plus staged, deletions excluded) and refuses on those patterns, on any `*.ps1`, on `.env*` and on credential-looking names.

Run `npm run check:public` before pushing. It is also wired to `prepublishOnly`, not `prepublish`, so `npm install` does not trigger it.

Creating a repository, changing its visibility, or pushing it for the first time is a decision for the user, not a default action.

## Release

Push a version tag (for example `0.1.3`) and CI does the rest: `.github/workflows/release.yml`
runs `npm ci`, refuses the job when the tag does not equal the version in `manifest.json`,
runs `check:public` and `verify`, attests the build provenance, and creates a **published**
GitHub release with `main.js`, `manifest.json` and `styles.css`. The community directory
does not pick up draft releases, so the release is published by the workflow rather than
left for a person to click.

Things to be clear about:

- Tags only trigger the workflow when they look like `MAJOR.MINOR.PATCH`; other tags are
  ignored.
- CI runs *after* the push. It stops a release, not a push. The defence against publishing
  internal material is still that the files are not in the repository.
- The tag must equal the version in `manifest.json`; Obsidian checks that, and a mismatched
  tag makes the plugin uninstallable. The workflow verifies this before it builds anything.

`_internal/_tools/release.ps1` still exists for working offline, but CI is the main path.
Nothing has to be built or uploaded by hand.

## Testing

`vitest` with `jsdom`. `test/setup/obsidian-dom.ts` adds the small set of Obsidian DOM helpers the code uses (`createEl`, `addClass`, `instanceOf`, …). `test/mocks/obsidian.ts` stubs the module so type-only imports resolve.

| File | Covers |
| --- | --- |
| `MatchEngine.test.ts` | Levels, full-width folding, CJK, ties, score order |
| `Settings.test.ts` | Untrusted `data.json`: missing fields, wrong types, `0`/`false` as real values, clamping, the shortcut chord |
| `SettingsTab.test.ts` | Declarative definitions: headings, group intros, Advanced page, control keys, scene key mapping, slider bounds, visibility predicate, `code`/`kbd` fragments, chord refresh, reset + Undo |
| `SuggestionContext.test.ts` | Row/value alignment, group headers, commit paths, liveness |
| `SuggestionAttacher.test.ts` | Scene detection, including `{match,item}` and `{type,file}` wrappers |
| `AutoMatchManager.test.ts` | Highlight vs confirm, the confidence gate, tie policies |
| `SurfaceBinder.test.ts` | One context per host, reuse, closed-surface replacement, disabled scene |
| `ModifierTracker.test.ts` | One listener per document, body class on keydown/keyup, multi-window cleanup |
| `ShortcutManager.test.ts` | Registration per number, index mapping, fall-through, re-registration |
| `HostPatcher.test.ts` | Notification, before-open hook ordering, prototype restore, no stacking, failing handler isolation |
| `SearchContextManager.test.ts` | Active selection, pruning, listeners |
| `Debounce.test.ts` | Stale generations dropped |

What is **not** covered by unit tests: real keymap dispatch, real DOM rendering, the settings page, popout windows, mobile touch (mobile is out of scope).

`test/main.test.ts` is the exception to "one module per file": it imports the real `SnapToPlugin` and drives `onload()`, so the state machine in `main.ts` — which had no coverage at all in 0.1.1 — is exercised. Mock `Plugin` round-trips data through `structuredClone`, because Obsidian reads settings back from disk and a shared object hides exactly the bugs this file is for. It also covers the prompt instruction row (`PromptHintRenderer`), the target-row flash (`RowSignal`), the status bar item, `showSignals` gating, notices with Undo, and the exact set of registered commands.

Three bugs fixed in 0.1.1/0.1.2 were invisible to unit tests: duplicate contexts per keystroke, a click fallback that misbehaved only with group headers, and a disabled scene coming back on the next keystroke. The first and third now have orchestration tests; the first also has a runtime assertion that was verified to fail against the 0.1.0 build.

## Verifying against a real Obsidian

The interesting failures (wrong scene, wrong index, no badge) only appear at runtime. The loop used here:

1. Add `--remote-debugging-port=9333 --user-data-dir=<scratch dir>` to a **second** Obsidian instance so the user's own session is untouched.
2. Point it at a scratch vault with the plugin installed and enabled in `community-plugins.json`.
3. `GET http://127.0.0.1:9333/json/list`, connect over WebSocket, `Runtime.evaluate`.
4. Drive the real path — `app.commands.executeCommandById("switcher:open")`, set `input.value` and dispatch `input`, dispatch a `KeyboardEvent` on `window` — then read back `app.workspace.getActiveFile()`, `.suggestion-item.is-selected`, `.snapto-index`.
5. `Page.captureScreenshot` for the visual pass; the settings live in a separate window and need their own CDP target.

Start and stop the instance inside one shell command, otherwise the child process is reaped when the command ends.

### Comparing against an older build

To prove a runtime assertion actually observes a bug, run it against the build that had the bug. Export the old sources instead of touching the working tree:

```bash
mkdir -p /tmp/snapto-old && git archive 6944377 src | tar -x -C /tmp/snapto-old
```

Then build that tree separately and point the vault at it. Do **not** use `git switch`, `git checkout`, `git restore`, `git stash` or `reset --hard` for this — the working tree may be holding someone else's in-progress edits, and this project follows a set of git safety rules that forbid those commands outright.

Keep the output of the comparison outside the repository, under `_internal/<project>/`; the public repo does not need a verification log.

### Check list for a new Obsidian release

- [ ] `SuggestModal.chooser`, `.resultContainerEl`, `.inputEl`, `Modal.scope` still exist
- [ ] `Suggestions.values` / `.selectedItem` / `.setSelectedItem` / `.useSelectedItem` still exist
- [ ] Suggestion values are still wrappers (`{match,item}`, `{type,file}`)
- [ ] Quick switcher: number key opens the expected note
- [ ] Auto match moves the highlight with `last` policy, stays put with `unique`
- [ ] Confirm opens only on exact/normalized
- [ ] Badges appear while the modifier is held, and rows do not shift
- [ ] Settings page renders and a change takes effect without reloading

If a wrapper shape changes, `detectModalScene` misclassifies and the scene toggle in settings stops matching — the shortcut still works, which makes this easy to miss. Check the scene name, not just the shortcut.

## Layout rules

- Prefer `.snapto-*` classes. Never style `.suggestion-item` or other core classes; adding a plugin-owned class to a row (`.snapto-auto-target`) is allowed, styling the host class is not. When the host exposes no class hook, a core selector may appear only as a descendant of a plugin-owned scope (for example `.snapto-settings-general .setting-item.mod-action ...`, `.prompt-instruction.snapto-instruction`) so the rule cannot leak to other plugins or settings pages.
- Native structures may be reused for markup (`.prompt-instruction` inside `.prompt-instructions`), always paired with a plugin class for overrides and cleanup.
- No `.style.` assignment in TypeScript; use CSS classes (`setCssProps` for genuinely dynamic values).
- No `innerHTML`. `createEl` / `createSpan` only.
- Command ids must not repeat the plugin id.
- Any new API: check its `@since` in `node_modules/obsidian/obsidian.d.ts` against `minAppVersion`.

`npm run lint` surfaces all of the above, plus the Obsidian review rules. It must finish with
zero errors and zero warnings. The settings use the declarative `getSettingDefinitions()` API,
which is available from Obsidian 1.13.0; that is also `minAppVersion`.
