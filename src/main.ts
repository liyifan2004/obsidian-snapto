import { Notice, Plugin } from "obsidian";
import { AutoMatchManager, type AutoMatchConfig } from "./core/AutoMatchManager";
import { BadgeRenderer } from "./core/BadgeRenderer";
import { HostPatcher } from "./core/HostPatcher";
import { matchAll } from "./core/MatchEngine";
import { ModifierTracker } from "./core/ModifierTracker";
import { PromptHintRenderer } from "./core/PromptHintRenderer";
import { RowSignal } from "./core/RowSignal";
import { SearchContextManager } from "./core/SearchContextManager";
import { ShortcutManager } from "./core/ShortcutManager";
import { SurfaceBinder } from "./core/SurfaceBinder";
import {
  attachPopoverSuggest,
  attachSuggestModal,
} from "./core/adapters/SuggestionAttacher";
import type { SuggestionContext } from "./core/SuggestionContext";
import { t } from "./i18n";
import { normalizeSettings, type SnapToSettings } from "./settings/DefaultSettings";
import { SnapToSettingTab, type SettingsHost } from "./settings/SettingsTab";
import type { MatchOptions } from "./types";
import { chordText, modShortcut } from "./ui/Chord";
import { showUndoNotice } from "./ui/NoticeAction";

const MAX_SHORTCUTS = 9;

export default class SnapToPlugin extends Plugin implements SettingsHost {
  settings: SnapToSettings = normalizeSettings(null);

  private readonly contexts = new SearchContextManager();
  private readonly shortcuts = new ShortcutManager();
  private readonly badges = new BadgeRenderer();
  private readonly hints = new PromptHintRenderer();
  private readonly rowSignal = new RowSignal();
  private readonly patcher = new HostPatcher();
  private autoMatch: AutoMatchManager | null = null;
  private tracker: ModifierTracker | null = null;
  private statusBarEl: HTMLElement | null = null;
  private announcedTakeover = false;
  private announcedTie = false;
  private readonly binder = new SurfaceBinder({
    contexts: this.contexts,
    prune: () => this.pruneDead(),
    onBind: (context) => this.reconcile(context),
    log: (message, ...rest) => this.log(message, ...rest),
  });

  async onload(): Promise<void> {
    await this.loadSettings();

    this.autoMatch = new AutoMatchManager({
      getConfig: (context) => this.buildConfig(context),
      afterListChange: (context) => this.refreshBadges(context),
      onAutoConfirm: (title) => this.announceAutoConfirm(title),
      onHighlightMoved: (context, index) => this.announceHighlightMoved(context, index),
      onTie: (count) => this.announceTie(count),
      log: (message, ...rest) => this.log(message, ...rest),
    });

    this.addSettingTab(new SnapToSettingTab(this.app, this));
    this.statusBarEl = this.addStatusBarItem();
    this.statusBarEl.addClass("snapto-status-item", "mod-clickable");
    this.statusBarEl.setAttribute("role", "button");
    this.statusBarEl.tabIndex = 0;
    this.registerDomEvent(this.statusBarEl, "click", () => this.toggleAutoMatch());
    this.registerDomEvent(this.statusBarEl, "keydown", (evt) => {
      if (evt.key !== "Enter" && evt.key !== " ") return;
      evt.preventDefault();
      this.toggleAutoMatch();
    });
    this.updateStatusBar();

    this.patcher.install({
      beforeModalOpen: (modal) => this.closeOtherPromptModals(modal),
      onModalOpen: (modal) => this.binder.bind(modal, () => attachSuggestModal(modal)),
      onSuggestOpen: (host) => this.binder.bind(host, () => attachPopoverSuggest(host)),
    });

    this.tracker = new ModifierTracker(
      activeDocument,
      this.settings.modifier,
      () => this.noteNavigation(),
      this.settings.requireShift,
    );
    this.tracker.start();

    this.registerCommands();
  }

  onunload(): void {
    this.teardown();
  }

  /**
   * Single exit path. Called both from `onunload` and from the component
   * lifecycle registration, so a reload never leaves a patched prototype or a
   * stray keymap handler behind.
   */
  private teardown(): void {
    this.patcher.uninstall();
    this.autoMatch?.clear();
    this.shortcuts.clear();
    for (const context of this.contexts.all()) this.badges.clear(context);
    this.hints.clearAll();
    this.contexts.clear();
    this.tracker?.stop();
    this.tracker = null;
    this.rowSignal.clear();
  }

  // ---------------------------------------------------------------- settings

  async loadSettings(): Promise<void> {
    this.settings = normalizeSettings(await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  /** Settings synced from another device: reload, then bring open surfaces along. */
  async onExternalSettingsChange(): Promise<void> {
    await this.loadSettings();
    this.onSettingsChanged();
  }

  onSettingsChanged(): void {
    // Reconcile must not resurrect a surface whose container is already gone:
    // its keymap scope is popped, so registering handlers on it is wasted work
    // that also inflates the counts used by tests and the runtime check.
    this.pruneDead();
    this.tracker?.setModifier(this.settings.modifier, this.settings.requireShift);
    for (const context of this.contexts.all()) this.reconcile(context);
    this.updateStatusBar();
  }

  /** Settings → matcher options, the only place they are derived. */
  private matchOptions(): MatchOptions {
    return {
      minLevel: this.settings.matchLevel,
      normalizeWidth: this.settings.normalizeWidth,
      ignoreCase: this.settings.ignoreCase,
      ignoreSeparators: this.settings.ignoreSeparators,
    };
  }

  private isSceneEnabled(context: SuggestionContext): boolean {
    return this.settings.scenes[context.scene]?.enabled === true;
  }

  private buildConfig(context: SuggestionContext): AutoMatchConfig | null {
    if (!this.settings.autoMatchEnabled) return null;
    if (!this.isSceneEnabled(context)) return null;
    return {
      enabled: true,
      action: this.settings.autoMatchAction,
      delayMs: this.settings.delayMs,
      options: this.matchOptions(),
      policy: this.settings.conflictPolicy,
    };
  }

  // ------------------------------------------------------------------ wiring

  /**
   * Bring one live surface in line with current settings.
   *
   * Every path that can change state — first attach, repeat open, settings
   * change, external sync — ends here. Keeping the three effects together is
   * what makes them impossible to leave half-applied: there is no "remember to
   * re-enable the watcher" branch to forget.
   *
   * Idempotent: `ShortcutManager.sync` compares a signature, `AutoMatchManager.watch`
   * returns when a watcher exists, and badge rendering rewrites the same nodes.
   */
  private reconcile(context: SuggestionContext): void {
    this.tracker?.attachDocument(context.containerEl.ownerDocument);
    this.syncContext(context);
    this.refreshBadges(context);
    this.autoMatch?.watch(context);
  }

  /**
   * Release everything attached to surfaces that already closed.
   *
   * Obsidian pops the keymap scope itself, but our own registries (shortcut
   * count, watchers, badges) would otherwise grow for the whole session.
   */
  private pruneDead(): void {
    for (const context of this.contexts.all()) {
      if (context.isAlive()) continue;
      this.shortcuts.dispose(context.id);
      this.autoMatch?.unwatch(context.id);
      this.badges.clear(context);
      this.hints.clear(context);
      this.contexts.remove(context.id);
    }
  }

  /**
   * Whether the number keys are available on this surface.
   *
   * The keys and the digits are one feature, so they answer the same
   * question. They used to answer different ones — the shortcut toggle had
   * no say over the badges — which meant turning "Enable number shortcuts"
   * off left the digits on screen, pointing at keys that no longer did
   * anything.
   */
  private shortcutsEnabled(context: SuggestionContext): boolean {
    return this.settings.numberDisplay !== "off" && this.isSceneEnabled(context);
  }

  /**
   * Whether the digits are drawn on this surface.
   *
   * Only when the keys work too. A digit is a promise that the number key
   * opens that row, so a digit without a working key is a lie.
   */
  private badgesEnabled(context: SuggestionContext): boolean {
    if (!this.shortcutsEnabled(context)) return false;
    return this.settings.numberDisplay !== "keys-only";
  }

  private syncContext(context: SuggestionContext): void {
    this.shortcuts.sync(context, {
      // A disabled scene must lose its keys even while quick select stays on.
      enabled: this.shortcutsEnabled(context),
      modifier: this.settings.modifier,
      requireShift: this.settings.requireShift,
      maxIndex: MAX_SHORTCUTS,
      scene: context.scene,
    });
  }

  private refreshBadges(context: SuggestionContext): void {
    const always = this.settings.numberDisplay === "always";
    const showBadges = this.badgesEnabled(context);
    if (showBadges) {
      this.badges.apply(context, always);
    } else {
      this.badges.clear(context);
    }
    this.hints.apply(context, {
      enabled: showBadges && context.getCandidates().length > 0,
      alwaysVisible: always,
      command: chordText(this.settings.modifier, this.settings.requireShift),
      purpose: t("promptHintPurpose"),
    });
  }

  /**
   * Newest live context whose scene is enabled.
   *
   * Contexts of disabled scenes stay in the registry on purpose: removing them
   * would mean the surface cannot come back until it is reopened, and a modal
   * does not reopen on its own. They are filtered here instead, so a disabled
   * scene cannot feed commands, `match-now` or the navigation tracker.
   */
  private activeEnabledContext(): SuggestionContext | null {
    const ordered = this.contexts.all();
    for (let i = ordered.length - 1; i >= 0; i -= 1) {
      const context = ordered[i];
      if (!context || !context.isAlive()) continue;
      if (!this.isSceneEnabled(context)) continue;
      // A surface showing "no results" cannot answer a command, and it must not
      // shadow a usable surface below it.
      if (context.getCandidates().length === 0) continue;
      return context;
    }
    return null;
  }

  /** Arrow keys inside a list mean "I am choosing", so auto match backs off. */
  private noteNavigation(): void {
    this.activeEnabledContext()?.noteManualNavigation();
  }

  // ---------------------------------------------------------------- commands

  private registerCommands(): void {
    this.addCommand({
      id: "match-now",
      name: t("cmdMatchNow"),
      callback: () => {
        const active = this.activeEnabledContext();
        if (!active) {
          new Notice(
            t("noticeNoContext", {
              open: modShortcut("O"),
              palette: modShortcut("P"),
            }),
          );
          return;
        }
        const matched = this.autoMatch?.runNow(active) ?? false;
        if (!matched) {
          const query = active.getQuery();
          const hits = matchAll(
            active.getCandidates().map((candidate) => candidate.text),
            query,
            this.matchOptions(),
          );
          this.log("manual match", { query, hits: hits.length });
          new Notice(t("noticeNoMatch"));
        }
      },
    });

    this.addCommand({
      id: "toggle-auto-match",
      name: t("cmdToggleAutoMatch"),
      callback: () => this.toggleAutoMatch(),
    });
  }

  private toggleAutoMatch(): void {
    this.setAutoMatchEnabled(!this.settings.autoMatchEnabled);
  }

  private setAutoMatchEnabled(enabled: boolean, announce = true): void {
    if (this.settings.autoMatchEnabled === enabled) return;
    this.settings.autoMatchEnabled = enabled;
    // Same path as the settings page, so live surfaces follow immediately.
    this.onSettingsChanged();
    void this.saveSettings();
    if (!announce) return;
    if (enabled) {
      new Notice(t("noticeAutoMatchOn"));
      return;
    }
    showUndoNotice(t("noticeAutoMatchOff"), t("undo"), () => {
      this.setAutoMatchEnabled(true, false);
    });
  }

  /**
   * Close any already-open prompt panel before a new SuggestModal opens.
   *
   * Obsidian allows two prompt modals to be stacked when commands are run
   * programmatically; two panels overlap and the upper panel clips the list
   * underneath. SnapTo keeps one prompt panel at a time. Popover suggestions
   * (editor completion, input fields) are not prompt panels and stay untouched.
   */
  private closeOtherPromptModals(incoming: unknown): void {
    const incomingModalEl = (incoming as { modalEl?: unknown }).modalEl;
    const incomingDoc =
      incomingModalEl && typeof incomingModalEl === "object" && "ownerDocument" in incomingModalEl
        ? (incomingModalEl as HTMLElement).ownerDocument
        : activeDocument;
    for (const context of this.contexts.all()) {
      if (context.host === incoming) continue;
      if (!context.isAlive()) continue;
      if (context.containerEl.ownerDocument !== incomingDoc) continue;
      if (!context.containerEl.closest(".prompt")) continue;
      const host = context.host as { close?: unknown };
      if (typeof host.close !== "function") continue;
      try {
        (host.close as () => void).call(context.host);
      } catch {
        // A host that fails to close must not stop the incoming modal.
      }
    }
  }

  private updateStatusBar(): void {
    const el = this.statusBarEl;
    if (!el) return;
    const visible = this.settings.showSignals && !this.settings.autoMatchEnabled;
    el.toggleClass("snapto-status-hidden", !visible);
    // Clearing the text as well lets the host's own `:empty` rule hide the
    // item even if a theme outranks our class; an empty item cannot overflow.
    el.empty();
    if (!visible) {
      el.removeAttribute("aria-label");
      return;
    }
    el.createSpan({ cls: "snapto-status-label", text: t("statusAutoMatchOff") });
    el.setAttribute("aria-label", t("statusAutoMatchOff"));
  }

  /**
   * Attribute a highlight move to SnapTo.
   *
   * The row flash is local to the action; the one-time notice names the plugin
   * and tells the user where to turn the takeover off. Both are silent when
   * on-screen signals are disabled.
   */
  private announceHighlightMoved(context: SuggestionContext, index: number): void {
    if (!this.settings.showSignals) return;
    this.rowSignal.flash(context, index);
    if (this.announcedTakeover) return;
    this.announcedTakeover = true;
    new Notice(t("noticeTakeover"));
  }

  /** Explain once per session why a tie left the highlight where it was. */
  private announceTie(count: number): void {
    if (!this.settings.showSignals) return;
    if (this.announcedTie) return;
    this.announcedTie = true;
    new Notice(t("noticeTie", { count }));
  }

  /**
   * Tell the user auto confirm opened something.
   *
   * Auto confirm acts on its own, so the notice is the only thing that
   * attributes the new tab to SnapTo. It can be turned off in settings.
   */
  private announceAutoConfirm(title: string): void {
    if (!this.settings.notifyAutoConfirm) return;
    new Notice(t("noticeAutoConfirm", { title }));
  }

  private log(message: string, ...rest: unknown[]): void {
    if (!this.settings.debug) return;
    console.debug(`[snapto] ${message}`, ...rest);
  }
}
