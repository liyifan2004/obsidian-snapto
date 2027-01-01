import { moment } from "obsidian";

const en = {
  cmdMatchNow: "Match current results now",
  cmdToggleAutoMatch: "Toggle auto match",

  headingGeneral: "Behavior",
  generalDesc:
    "Pick how SnapTo reacts to the result list. Auto match only ever moves the highlight unless you ask it to confirm. After you press an arrow key, SnapTo stays out of the way for about 1.2 seconds.",

  autoMatchName: "Auto match after typing stops",
  autoMatchDesc: "Watch the result list and act once it settles. No effect while a result is already selected by hand.",

  signalsName: "Show on-screen signals",
  signalsDesc:
    "A first-use notice, a short flash on the row when auto match moves the highlight, a notice when a tie leaves nothing to do, and a status bar item while auto match is off. Turn this off to keep SnapTo silent.",

  autoMatchActionName: "When a match is found",
  autoMatchActionDesc:
    "Highlight only moves the selection cursor. Confirm selection opens the item in a new tab, so your current note stays open, and only for exact or normalized matches.",
  autoMatchHighlight: "Highlight only",
  autoMatchConfirm: "Confirm selection",

  notifyAutoConfirmName: "Notice when auto confirm opens a result",
  notifyAutoConfirmDesc:
    "Auto confirm opens results in a new tab, so the note you are reading stays open. This notice appears only when \u201cWhen a match is found\u201d is set to Confirm selection.",

  delayName: "Idle delay",
  delayDesc:
    "Wait 200\u20135000 ms after the result list stops changing (step 100). Lower feels faster but reacts to half-typed queries.",

  matchLevelName: "Minimum match strength",
  matchLevelDesc: "Weakest match that still counts as a hit.",
  levelExact: "Exact only",
  levelNormalized: "Normalized (ignore case, width, spaces)",
  levelPrefix: "Prefix",
  levelContains: "Contains",
  levelFuzzy: "Fuzzy (characters in order, gaps allowed)",

  conflictName: "Several equally good matches",
  conflictDesc:
    "What to do when more than one result matches with the same strength. The default, Do nothing, leaves the highlight where it was: two files with the same name in different folders are common, and guessing would be unreliable. Choose Take the strongest to let SnapTo pick one.",
  conflictUnique: "Do nothing (recommended)",
  conflictFirst: "Take the strongest match",
  conflictLast: "Take the weakest match",
  conflictNone: "Never act",

  headingQuickSelect: "Quick select",
  quickSelectDesc:
    "Hold the modifier (Shift included by default), then press 1-9 to open that result. Current shortcut: {chord}.",
  numberDisplayName: "Result numbers",
  numberDisplayDesc:
    "Press the shortcut keys plus 1-9 to pick a result, and show a small digit next to each of the first nine. The digits are only drawn when the keys work, so a digit always means something.",
  numberDisplayOff: "Off",
  numberDisplayOnModifier: "Digits while the modifier is held",
  numberDisplayAlways: "Digits always",
  numberDisplayKeysOnly: "Keys only, no digits",
  modifierName: "Modifier key",
  modifierDesc:
    "The main key of the shortcut. Mod is Cmd on macOS and Ctrl elsewhere. Alt is unreliable on Windows: some layouts remap it to a character.",
  modifierMod: "Mod (Cmd / Ctrl)",
  modifierCtrl: "Ctrl",
  modifierAlt: "Alt",
  modifierMeta: "Cmd / Meta",
  requireShiftName: "Require Shift for number shortcuts",
  requireShiftDesc:
    'On by default: the shortcut is {on} and Obsidian\u2019s own "Switch to tab 1-9" keeps working while a search list is open. Turn it off to use {off}, which then picks results instead of switching tabs. Bare digits are never bound.',

  headingWhere: "Where SnapTo works",
  scenesDesc:
    "Turn one search list off at a time. When off, that list behaves exactly like stock Obsidian.",
  sceneQuickSwitcher: "Quick switcher ({key})",
  sceneQuickSwitcherDesc: "Modals whose results are files, including the quick switcher itself.",
  sceneCommandPalette: "Command palette ({key})",
  sceneCommandPaletteDesc: "Modals whose results are commands.",
  scenePluginModal: "Search dialogs from other plugins",
  scenePluginModalDesc: "Any other suggestion dialog built on Obsidian\u2019s standard modal.",
  sceneEditorSuggest: "Completion in the editor ([[ links, # tags, properties)",
  sceneEditorSuggestDesc: "Link, tag and property suggestions inside the editor.",
  scenePopoverSuggest: "Completion below an input field",
  scenePopoverSuggestDesc: "Suggestion lists attached to an input field.",

  headingMatching: "Matching rules",
  matchingDesc:
    "Applied before comparing a query with a result. Removing separators affects every match level: a title that differs only by separators counts as a normalized match.",
  normalizeWidthName: "Treat full-width and half-width as equal",
  normalizeWidthDesc: "A full-width colon, digit or bracket matches its half-width counterpart.",
  ignoreCaseName: "Ignore letter case",
  ignoreCaseDesc: "{a} matches {b}.",
  ignoreSeparatorsName: "Ignore spaces, hyphens, underscores, dots and \u00b7",
  ignoreSeparatorsDesc: "{a} matches {b}.",

  headingAdvanced: "Advanced",
  advancedDesc: "Rarely changed: where SnapTo works and diagnostics.",
  headingDiagnostics: "Diagnostics",
  debugName: "Debug logging",
  debugDesc:
    "Write match decisions to the developer console (macOS \u2325\u2318I / Windows Ctrl+Shift+I), including why a tie left nothing to do. Nothing leaves your machine.",

  resetName: "Restore default settings",
  resetDesc: "Reset every SnapTo setting to its default. You can undo right after.",
  resetDone: "SnapTo: settings restored to defaults.",

  noticeAutoMatchOn: "SnapTo: Auto match on.",
  noticeAutoMatchOff: "SnapTo: Auto match off.",
  noticeTakeover: "SnapTo is taking over exact matching. You can turn it off in settings.",
  noticeTie:
    'SnapTo: {count} results match equally well, so nothing moved. Change "Several equally good matches" in settings to pick one.',
  noticeNoContext: "SnapTo: No search list is open. Press {open} or {palette} first, then run this command.",
  noticeNoMatch:
    "SnapTo: No result matches the current query. Try a shorter query or lower the minimum match strength.",
  noticeAutoConfirm: 'SnapTo opened "{title}" in a new tab (auto confirm).',
  statusAutoMatchOff: "SnapTo: Auto match off",
  undo: "Undo",
  promptHintPurpose: "open the result with that number",
} as const;

const zh: Record<keyof typeof en, string> = {
  cmdMatchNow: "立即匹配当前结果",
  cmdToggleAutoMatch: "切换自动匹配",

  headingGeneral: "行为",
  generalDesc:
    "设置 SnapTo 如何响应结果列表。自动匹配默认只移动选中项，确认选择需要你明确开启。按过方向键后 SnapTo 会停手约 1.2 秒。",

  autoMatchName: "停止输入后自动匹配",
  autoMatchDesc: "监听结果列表，等它稳定后再动作。你已经手动选中的结果不会被改动。",

  signalsName: "显示生效提示",
  signalsDesc:
    "首次接管时提示一次、自动匹配移动高亮时在目标行轻闪一下、并列未动作时说明原因，以及自动匹配关闭时的状态栏项。关闭后 SnapTo 不再显示这些提示。",

  autoMatchActionName: "匹配到结果时",
  autoMatchActionDesc:
    "「只高亮」仅移动选中项。「确认选择」会在新标签页打开结果，当前笔记保持不变；只在完全匹配或规范化匹配时生效，前缀和部分匹配不会触发。",
  autoMatchHighlight: "只高亮",
  autoMatchConfirm: "确认选择",

  notifyAutoConfirmName: "自动确认打开结果时显示提示",
  notifyAutoConfirmDesc:
    "自动确认会在新标签页打开结果，你正在看的笔记不会被替换。只有「匹配到结果时」选「确认选择」时才会出现这条提示。",

  delayName: "空闲延迟",
  delayDesc: "结果列表停止变化后等待 200–5000 毫秒（步长 100）。调小更快，但会对打到一半的关键词反应。",

  matchLevelName: "最低匹配强度",
  matchLevelDesc: "低于这一等级的结果不算命中。",
  levelExact: "仅完全匹配",
  levelNormalized: "规范化匹配（忽略大小写、全半角、空格）",
  levelPrefix: "前缀匹配",
  levelContains: "包含匹配",
  levelFuzzy: "模糊匹配（允许字符跳跃）",

  conflictName: "多个结果同样匹配",
  conflictDesc:
    "多个结果匹配强度相同时如何处理。默认「不动作」：同名文件很常见，猜一个不可靠，所以保持选中项不变。改成「取匹配最强的一个」可让 SnapTo 自动选一个。",
  conflictUnique: "不动作（推荐）",
  conflictFirst: "取匹配最强的一个",
  conflictLast: "取匹配最弱的一个",
  conflictNone: "从不自动动作",

  headingQuickSelect: "快捷键选择",
  quickSelectDesc: "按住修饰键（默认包含 Shift）再按 1–9，直接打开第 1–9 个结果。当前组合键：{chord}。",
  numberDisplayName: "结果序号",
  numberDisplayDesc:
    "按快捷键（修饰键，默认再加 Shift）加 1-9 选择对应结果，并在前九个结果右侧显示小数字。只有数字键能用时才显示数字，所以看到的数字一定有意义。",
  numberDisplayOff: "关闭",
  numberDisplayOnModifier: "按住修饰键时显示",
  numberDisplayAlways: "始终显示",
  numberDisplayKeysOnly: "只要快捷键，不显示数字",
  modifierName: "修饰键",
  modifierDesc:
    "快捷键的主修饰键。macOS 上 Mod 是 Cmd，其他平台是 Ctrl。Windows 上 Alt 不可靠，部分键盘布局会把它变成字符。",
  modifierMod: "Mod（Cmd / Ctrl）",
  modifierCtrl: "Ctrl",
  modifierAlt: "Alt",
  modifierMeta: "Cmd / Meta",
  requireShiftName: "数字快捷键需要同时按 Shift",
  requireShiftDesc:
    "默认开启，快捷键是 {on}，Obsidian 原生的「切换到第 1-9 个标签页」在搜索列表打开时仍然可用。关闭后改为 {off}，此时这些键会选中结果而不是切换标签页。SnapTo 从不绑定不带修饰键的纯数字键。",

  headingWhere: "生效位置",
  scenesDesc: "单独关闭某个搜索列表。关闭后该列表完全按原生方式工作。",
  sceneQuickSwitcher: "快速切换（{key}）",
  sceneQuickSwitcherDesc: "结果是文件的弹窗，包括快速切换本身。",
  sceneCommandPalette: "命令面板（{key}）",
  sceneCommandPaletteDesc: "结果是命令的弹窗。",
  scenePluginModal: "其他插件的搜索弹窗",
  scenePluginModalDesc: "基于 Obsidian 标准弹窗的其他建议列表。",
  sceneEditorSuggest: "编辑器里的补全（[[ 链接、# 标签、属性）",
  sceneEditorSuggestDesc: "编辑器内的链接、标签、属性补全。",
  scenePopoverSuggest: "输入框下方的补全",
  scenePopoverSuggestDesc: "挂在输入框下方的建议列表。",

  headingMatching: "匹配规则",
  matchingDesc:
    "在比较关键词和结果之前生效。去掉分隔符会影响所有匹配等级：只有分隔符差异的标题算规范化匹配。",
  normalizeWidthName: "全角与半角视为相同",
  normalizeWidthDesc: "全角冒号、数字、括号可以匹配对应的半角字符。",
  ignoreCaseName: "忽略字母大小写",
  ignoreCaseDesc: "{a} 可以匹配 {b}。",
  ignoreSeparatorsName: "忽略空格、连字符、下划线、点和间隔号",
  ignoreSeparatorsDesc: "{a} 可以匹配 {b}。",

  headingAdvanced: "高级",
  advancedDesc: "不常改的设置：生效位置与诊断。",
  headingDiagnostics: "诊断",
  debugName: "调试日志",
  debugDesc:
    "把匹配决策写进开发者控制台（macOS ⌥⌘I / Windows Ctrl+Shift+I），包括并列未动作的原因。数据不会离开本机。",

  resetName: "恢复默认设置",
  resetDesc: "把 SnapTo 的全部设置恢复为默认值，完成后可立即撤销。",
  resetDone: "SnapTo：设置已恢复默认。",

  noticeAutoMatchOn: "SnapTo：自动匹配已开启。",
  noticeAutoMatchOff: "SnapTo：自动匹配已关闭。",
  noticeTakeover: "SnapTo 正在接管精确匹配，可在设置里关闭。",
  noticeTie:
    "SnapTo：{count} 个结果同样匹配，未移动。可在设置里把「多个结果同样匹配」改为「取匹配最强的一个」。",
  noticeNoContext: "SnapTo：没有打开搜索列表。先按 {open} 或 {palette}，再运行这条命令。",
  noticeNoMatch: "SnapTo：没有匹配当前关键词的结果。试试更短的关键词，或降低最低匹配强度。",
  noticeAutoConfirm: "SnapTo 已在新标签页打开「{title}」（自动确认）。",
  statusAutoMatchOff: "SnapTo：自动匹配已关闭",
  undo: "撤销",
  promptHintPurpose: "打开对应序号的结果",
};

const localeMap: Record<string, Partial<Record<keyof typeof en, string>>> = {
  en,
  zh,
  "zh-cn": zh,
  "zh-tw": zh,
};

type Key = keyof typeof en;

function dictionary(): Partial<Record<Key, string>> {
  const locale = moment.locale();
  return localeMap[locale] ?? localeMap[locale.split("-")[0] ?? ""] ?? en;
}

/** Translate a key, substituting `{name}` placeholders. */
export function t(key: Key, vars?: Record<string, string | number>): string {
  const dict = dictionary();
  let text: string = dict[key] ?? en[key];
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}
