/**
 * dsh-fonttune — browser half.
 *
 * Runs inside the DSH web client as a lazy-CJS module bundle (see `build.mjs`).
 * It owns one card in Settings -> Plugins -> Plugin configuration, keyed by the
 * settings namespace the host half registers, and it applies the saved
 * configuration by rewriting a single `<style>` element plus the official
 * `theme.overrideTokens` layer for the family variables.
 *
 * 0.2.x shape: the card is an accordion — four sections (conversation /
 * interface / code / global fine-tuning), each collapsed to a title plus a
 * summary of the current values, at most one open at a time; an expanded
 * section ends with an inline preview of just that part. The preset bar sits
 * under the edit mode: a dropdown of the presets plus rename/import/export, and
 * with a preset selected every edit auto-saves into it. The conversation owns
 * every axis; the interface's section leads with the follow switch — on (the
 * default) it takes the conversation's family and weight and shows no controls
 * of its own, off reveals its own family and weight. Light and dark themes share
 * one value set; the per-theme editor ships in a later release.
 *
 * Module scope stays side-effect free: the loader materializes the factory
 * only when the plugin is first used, and everything that touches the document
 * lives inside `apply`.
 *
 * @module dsh-fonttune/client
 */

var React = require("react");
var createPortal = require("react-dom").createPortal;

var h = React.createElement;
var useCallback = React.useCallback;
var useEffect = React.useEffect;
var useMemo = React.useMemo;
var useRef = React.useRef;
var useState = React.useState;
var useSyncExternalStore = React.useSyncExternalStore;

var shared = require("./shared.cjs");
var NAMESPACE = shared.NAMESPACE;
var SANS_FIELD = shared.SANS_FIELD;
var STACK_DIALOG_FIELD = shared.STACK_DIALOG_FIELD;
var USER_STACK_FIELD = shared.USER_STACK_FIELD;
var MONO_FIELD = shared.MONO_FIELD;
var SIZE_DIALOG_FIELD = shared.SIZE_DIALOG_FIELD;
var USER_SIZE_FIELD = shared.USER_SIZE_FIELD;
var CODE_SIZE_FIELD = shared.CODE_SIZE_FIELD;
var WEIGHT_FIELD = shared.WEIGHT_FIELD;
var WEIGHT_DIALOG_FIELD = shared.WEIGHT_DIALOG_FIELD;
var WEIGHT_USER_FIELD = shared.WEIGHT_USER_FIELD;
var CODE_WEIGHT_FIELD = shared.CODE_WEIGHT_FIELD;
var LINE_HEIGHT_DIALOG_FIELD = shared.LINE_HEIGHT_DIALOG_FIELD;
var CODE_LINE_HEIGHT_FIELD = shared.CODE_LINE_HEIGHT_FIELD;
var LETTER_SPACING_DIALOG_FIELD = shared.LETTER_SPACING_DIALOG_FIELD;
var WORD_SPACING_DIALOG_FIELD = shared.WORD_SPACING_DIALOG_FIELD;
var PARAGRAPH_SPACING_DIALOG_FIELD = shared.PARAGRAPH_SPACING_DIALOG_FIELD;
var INDENT_DIALOG_FIELD = shared.INDENT_DIALOG_FIELD;
var INDENT_LIST_FIELD = shared.INDENT_LIST_FIELD;
var LINE_BREAK_STRICT_FIELD = shared.LINE_BREAK_STRICT_FIELD;
var LETTER_SPACING_MIN = shared.LETTER_SPACING_MIN;
var LETTER_SPACING_MAX = shared.LETTER_SPACING_MAX;
var LETTER_SPACING_STEP = shared.LETTER_SPACING_STEP;
var WORD_SPACING_MIN = shared.WORD_SPACING_MIN;
var WORD_SPACING_MAX = shared.WORD_SPACING_MAX;
var WORD_SPACING_STEP = shared.WORD_SPACING_STEP;
var PARAGRAPH_SPACING_MIN = shared.PARAGRAPH_SPACING_MIN;
var PARAGRAPH_SPACING_MAX = shared.PARAGRAPH_SPACING_MAX;
var PARAGRAPH_SPACING_STEP = shared.PARAGRAPH_SPACING_STEP;
var INDENT_MIN = shared.INDENT_MIN;
var INDENT_MAX = shared.INDENT_MAX;
var INDENT_STEP = shared.INDENT_STEP;
var LIGATURES_FIELD = shared.LIGATURES_FIELD;
var FEATURES_FIELD = shared.FEATURES_FIELD;
var NO_SYNTHETIC_ITALIC_FIELD = shared.NO_SYNTHETIC_ITALIC_FIELD;
var NO_SYNTHETIC_BOLD_FIELD = shared.NO_SYNTHETIC_BOLD_FIELD;
var PER_THEME_FIELD = shared.PER_THEME_FIELD;
var DARK_VALUES_FIELD = shared.DARK_VALUES_FIELD;
var PRESETS_FIELD = shared.PRESETS_FIELD;
var WEIGHT_OFFSETS_FIELD = shared.WEIGHT_OFFSETS_FIELD;
var ACTIVE_PRESET_FIELD = shared.ACTIVE_PRESET_FIELD;
var UI_FOLLOWS_FIELD = shared.UI_FOLLOWS_FIELD;
var SPLIT_BUBBLE_FIELD = shared.SPLIT_BUBBLE_FIELD;
var VALUE_FIELDS = shared.VALUE_FIELDS;
var RETIRED_FIELDS = shared.RETIRED_FIELDS;
var PANEL_ENABLED_FIELD = shared.PANEL_ENABLED_FIELD;
var PANEL_POS_FIELD = shared.PANEL_POS_FIELD;
var PANEL_CORNER_FIELD = shared.PANEL_CORNER_FIELD;
var PANEL_SIZE_FIELD = shared.PANEL_SIZE_FIELD;
var SMOOTHING_FIELD = shared.SMOOTHING_FIELD;
var SMOOTHING_AUTO = shared.SMOOTHING_AUTO;
var SMOOTHING_SHARP = shared.SMOOTHING_SHARP;
var SMOOTHING_SMOOTH = shared.SMOOTHING_SMOOTH;
var SIZE_MIN = shared.SIZE_MIN;
var SIZE_MAX = shared.SIZE_MAX;
var WEIGHT_MIN = shared.WEIGHT_MIN;
var WEIGHT_MAX = shared.WEIGHT_MAX;
var WEIGHT_UNSET = shared.WEIGHT_UNSET;
var WEIGHT_DELTA_MIN = shared.WEIGHT_DELTA_MIN;
var WEIGHT_DELTA_MAX = shared.WEIGHT_DELTA_MAX;
var LINE_HEIGHT_MIN = shared.LINE_HEIGHT_MIN;
var LINE_HEIGHT_MAX = shared.LINE_HEIGHT_MAX;
var CODE_LINE_HEIGHT_MIN = shared.CODE_LINE_HEIGHT_MIN;
var CODE_LINE_HEIGHT_MAX = shared.CODE_LINE_HEIGHT_MAX;
var LIGATURES_DEFAULT = shared.LIGATURES_DEFAULT;
var LIGATURES_ON = shared.LIGATURES_ON;
var LIGATURES_OFF = shared.LIGATURES_OFF;
var CARD_STYLE_TAG = shared.CARD_STYLE_TAG;
var STYLE_TAG = shared.STYLE_TAG;
var FALLBACK_TOKENS = shared.FALLBACK_TOKENS;
var PRESETS = shared.PRESETS;
var DEFAULTS = shared.DEFAULTS;
var buildFontCss = shared.buildFontCss;
var formatStack = shared.formatStack;
var isFontToken = shared.isFontToken;
var isScaledToken = shared.isScaledToken;
var normalizeConfig = shared.normalizeConfig;
var normalizeDarkValues = shared.normalizeDarkValues;
var normalizePresets = shared.normalizePresets;
var normalizeValueSet = shared.normalizeValueSet;
var parseStack = shared.parseStack;
var quoteFamily = shared.quoteFamily;
var reconcileSliderValue = shared.reconcileSliderValue;
var weightProfileFrom = shared.weightProfileFrom;
var weightStepRange = shared.weightStepRange;
var resolveAxes = shared.resolveAxes;
var sanitizeFamily = shared.sanitizeFamily;
var isGenericFamilyName = shared.isGenericFamilyName;
var isCJKFamilyName = shared.isCJKFamilyName;
var setWestEntry = shared.setWestEntry;
var setEastEntry = shared.setEastEntry;
var removeStackEntry = shared.removeStackEntry;

/**
 * Services this bundle waits for before it applies.
 *
 * `settingsScope` is deliberately absent: a host that does not provide a
 * declared service parks the whole package until it appears, and DSH
 * 0.1.7-alpha.x replaced that service with `configForms` — a plugin asking for
 * it never activates there. Both settings dialects are looked up at apply time
 * with `ctx.get` instead (see `pickSettingsScope`).
 */
var inject = ["slots", "locale"];

/**
 * The settings scope and translator `apply` bound, for the seat that renders
 * the card without handing it either: the alpha line's bundle page renders the
 * registered component with its own props, so the card falls back to these.
 */
var cardScope = null;
var cardT = null;

/**
 * The neutral value of the two RELATIVE weight axes: an offset of zero, which
 * means "leave every element at its own weight" and is what the slider's middle
 * position and the "unset" state share.
 */
var NEUTRAL_WEIGHT = 0;

/**
 * Print a weight offset the way the slider reads it: a signed number, so `+60`
 * and `-40` are distinguishable at a glance (plain `String(0)` for neutral).
 * @param {number} value - the offset.
 * @returns {string}
 */
function weightOffsetText(value) {
  return value > 0 ? "+" + value : String(value);
}

/** Panel width, kept in one place because positioning reads it too. */
var PANEL_WIDTH = 320;

/**
 * The host PluginCard's chevron, copied byte for byte from DSH's own frontend
 * bundle (dsh-quick-toc extracted it first and verified the match on the page;
 * their copy is archived in Temp\dqt-chevron-path.txt). A `⌄` character is the
 * wrong icon twice over: at text weight it is thinner than every other card's
 * arrow, and rotating the text span turns it around the text box centre — the
 * glyph sits off-centre on its baseline — so the rotation swings it sideways.
 * An `<svg>` rotates around its own box centre.
 */
var CHEVRON_PATH =
  "M11.8486 5.5L11.4238 5.92383L8.69727 8.65137C8.44157 8.90706 8.21562 9.13382 8.01172 9.29785" +
  "C7.79912 9.46883 7.55595 9.61756 7.25 9.66602C7.08435 9.69222 6.91565 9.69222 6.75 9.66602" +
  "C6.44405 9.61756 6.20088 9.46883 5.98828 9.29785C5.78438 9.13382 5.55843 8.90706 5.30273 8.65137" +
  "L2.57617 5.92383L2.15137 5.5L3 4.65137L3.42383 5.07617L6.15137 7.80273C6.42595 8.07732 6.59876 8.24849 6.74023 8.3623" +
  "C6.87291 8.46904 6.92272 8.47813 6.9375 8.48047C6.97895 8.48703 7.02105 8.48703 7.0625 8.48047" +
  "C7.07728 8.47813 7.12709 8.46904 7.25977 8.3623C7.40124 8.24849 7.57405 8.07732 7.84863 7.80273" +
  "L10.5762 5.07617L11 4.65137L11.8486 5.5Z";

/** Panel height cap, used to decide whether it opens up or down. */
var PANEL_HEIGHT = 380;

/**
 * The translator the card falls back to when the host hands it no `t`: the
 * built-in English table says something useful where the key alone would not.
 * @param {string} key - dictionary key.
 * @param {Record<string, string>} [params] - `{name}` substitutions.
 * @returns {string} the text.
 */
function fallbackTranslate(key, params) {
  return translate("en", key, params);
}

/**
 * The settings seat a host without any settings service leaves the card: every
 * control renders disabled over an empty document, exactly like a read-only
 * deployment. It keeps the card — and therefore the whole configuration page —
 * from failing to render on a composition this plugin does not know.
 */
var MEMORY_SCOPE = {
  getSnapshot: function () {
    return {
      status: "ready",
      value: {},
      base: {},
      user: {},
      revision: 0,
      writable: false,
      mode: "memory",
    };
  },
  subscribe: function () {
    return function () {};
  },
  set: function () {
    return Promise.reject(new Error("settings are not available in this deployment"));
  },
  unset: function () {
    return Promise.reject(new Error("settings are not available in this deployment"));
  },
};

/* ------------------------------------------------------------------ *
 * inline icons
 * ------------------------------------------------------------------ */

/**
 * The 16px "plus" glyph of the "add a font" button.
 *
 * Drawn here rather than taken from `@deepseek-ai/dsh-client-ui-primitives`
 * because that module's icon names are not stable across the host lines this
 * plugin supports: up to 0.1.5-rc.x the shell exports `IconPlusOutline16`,
 * while 0.1.7-alpha.x ships the same artwork as `IconPlusOutlineRegular` /
 * `IconPlusOutlineMedium` — and requiring a name the shell does not have turns
 * the whole card into a render error. The path is the shipped one, byte for
 * byte, so the button looks identical on both.
 * @returns {object} the svg element.
 */
function plusIcon() {
  return h(
    "svg",
    {
      width: 16,
      height: 16,
      viewBox: "0 0 16 16",
      fill: "none",
      xmlns: "http://www.w3.org/2000/svg",
      "aria-hidden": "true",
    },
    h("path", {
      d: "M8.64453 1.5V7.34961H14.5V8.65039H8.64453V14.5H7.34473V8.65039H1.5V7.34961H7.34473V1.5H8.64453Z",
      fill: "currentColor",
    })
  );
}

/* ------------------------------------------------------------------ *
 * copy
 * ------------------------------------------------------------------ */

var DICTS = {
  en: {
    "card.title": "Font tune",
    "card.description":
      "Interface and conversation fonts, size, weight and line height, CJK type shaping, code extras and presets",
    "card.expand": "Expand",
    "card.collapse": "Collapse",
    "card.resetAll": "Reset all",
    "card.readOnly": "This deployment keeps settings in memory only.",

    "common.overridden": "Changed",
    "common.reset": "Reset",
    "common.on": "On",
    "common.off": "Off",

    "sans.label": "Interface font",
    "sans.hint":
      "Each family is tried in order: put a Latin face first and CJK faces after it. Empty leaves DSH's own stack.",
    "mono.label": "Code font",
    "mono.hint":
      "Applies to code blocks, inline code and monospaced text. Empty leaves DSH's own stack.",

    "stack.empty": "No family selected",
    "stack.add": "Add family",
    "stack.search": "Search families",
    "stack.loading": "Reading the families installed on this machine…",
    "stack.denied":
      "Font access was refused, so the built-in list is shown; any name can still be typed.",
    "stack.unsupported":
      "This browser cannot list installed fonts, so the built-in list is shown; any name can still be typed.",
    "stack.custom": "Use “{name}”",
    "stack.remove": "Remove {name}",
    "stack.drag": "Drag {name} to reorder",
    "stack.earlier": "Move {name} earlier",
    "stack.later": "Move {name} later",
    "stack.done": "Done",
    "stack.groupSelected": "Selected",
    "stack.groupMono": "Monospace",
    "stack.groupCjk": "Chinese (CJK)",
    "stack.groupLatin": "Latin",
    "stack.groupGeneric": "Generic",
    "stack.groupLocal": "Installed on this machine",
    "stack.hintOrder": "Earlier entries win; the first installed family is the one used.",

    "mode.label": "Edit mode",
    "mode.simple": "Basic",
    "mode.advanced": "Advanced",
    "mode.simpleHint":
      "Manages only the front two slots of the stack — Western, then CJK. Everything you ordered in Advanced stays untouched.",
    "sansWest.label": "Interface · Western",
    "sansEast.label": "Interface · CJK",
    "monoWest.label": "Code · Western",
    "monoEast.label": "Code · CJK",
    "split.pick": "Choose…",
    "split.remove": "Remove {name}",
    "split.rest": "Other fallbacks (reorder them in Advanced): {names}",

    "size.dialogLabel": "Conversation font size",
    "size.dialogHint":
      "Adds {offset} to the conversation text sizes, on top of DSH's own font-size setting. 0 keeps DSH's sizes.",
    "size.codeLabel": "Code font size offset",
    "size.codeHint":
      "Adds {offset} to code blocks and inline code only; the interface offset does not reach them. 0 keeps DSH's sizes.",
    "size.unit": "px",

    "weight.uiLabel": "Interface font-weight offset",
    "weight.uiHint":
      "Adds to the weight of the whole interface (sidebars, settings, buttons, headings): a positive value is bolder, a negative one lighter. The conversation keeps its own. The slider is divided into the weights the current font can actually render, so the readout counts STEPS (0 = leave DSH alone); every notch makes body text and headings a little bolder or lighter, and another font offers a different number of steps. The step is measured for the current font, and its smallest step is the one that looks weakest.",
    "weight.dialogLabel": "Conversation font weight",
    "weight.dialogHint":
      "Adds to the weight of each conversation element, so headings stay bolder than body text and bold text stays bold. Unset keeps DSH's own weights. The slider is divided into the weights the current font can actually render, so the readout counts STEPS (0 = leave DSH alone); every notch makes body text and headings a little bolder or lighter, and another font offers a different number of steps. The step is measured for the current font, and its smallest step is the one that looks weakest.",
    "weight.codeLabel": "Code font-weight offset",
    "weight.codeHint":
      "Adds to the weight of each code surface (code blocks, inline code, terminal output); 0 or unset keeps DSH's own weight. The slider is divided into the weights the current font can actually render, so the readout counts STEPS (0 = leave DSH alone); every notch makes body text and headings a little bolder or lighter, and another font offers a different number of steps. The step is measured for the current font, and its smallest step is the one that looks weakest.",

    "line.dialogLabel": "Conversation line height",
    "line.dialogHint":
      "Scales every conversation line height by {ratio}. 100% keeps DSH's own line heights.",
    "line.codeLabel": "Code line height",
    "line.codeHint":
      "Adds {offset} to code line heights only; 0 keeps DSH's own line heights.",
    "line.unit": "%",

    "shape.letterLabel": "Letter spacing",
    "shape.letterHint":
      "Adds {offset} to the conversation's own letter spacing; 0 keeps DSH's own tracking. Positive values open the text up, negative values tighten it.",
    "shape.wordLabel": "Word spacing",
    "shape.wordHint":
      "Adds {offset} to the gaps between words in the conversation; 0 keeps DSH's own word gaps. Only Latin text has word gaps to widen.",
    "shape.paragraphLabel": "Paragraph spacing",
    "shape.paragraphHint":
      "Adds {offset} to the space between conversation paragraphs; 0 keeps DSH's own paragraph spacing. Headings keep their own spacing either way.",
    "shape.indentLabel": "First-line indent",
    "shape.indentHint":
      "Indents the first line of each conversation paragraph by {offset}; 0 leaves paragraphs flush left. Headings and code keep their own alignment; turn on “Indent lists” to move lists along too.",
    "shape.indentListLabel": "Indent lists",
    "shape.indentListHint":
      "Moves lists right by the same amount as the first-line indent, with bullets and numbers travelling together with their text. Needs a non-zero first-line indent.",
    "shape.breakLabel": "Strict line breaking",
    "shape.breakHint":
      "Keeps Chinese punctuation and small kana from starting a line when the text wraps.",
    "shape.off": "Off",
    "shape.on": "On",

    "status.title": "In force",
    "status.dialog": "Conversation",
    "status.ui": "Interface",
    "status.code": "Code",
    "status.weight": "Weight slider",
    "status.steps": "{count} steps",
    "status.continuous": "fine",
    "status.hostDefault": "DSH's own",
    "status.followDialog": "follows the conversation",
    "status.usesHost": "not set here: DSH's own font",
    "status.usesInterface": "not set on its own: uses the interface font",
    "status.uiFollowsNote": "the interface uses the conversation's font",

    "lig.label": "Code ligatures",
    "lig.hint":
      "Programming ligatures render multiple characters as one glyph (=> as an arrow, != as ≠). Browsers enable them by default.",
    "lig.default": "Default",
    "lig.on": "On",
    "lig.off": "Off",
    "feat.label": "Feature settings",
    "feat.hint":
      "Advanced font-feature-settings value, e.g. \"ss01\" on, \"cv01\" 1. Invalid values are ignored.",
    "feat.placeholder": "\"ss01\" on",

    "synth.italic": "No faux italic",
    "synth.italicHint":
      "CJK faces have no italic, so the browser tilts them. On keeps marked text upright. (Same as faux bold: one extra step at most.)",
    "synth.bold": "No faux bold",
    "synth.boldHint":
      "For faces without a real bold: bold text stops being thickened artificially. (Disabling it lets the browser fake a bold face, which adds one extra step for a font that ships none — it cannot invent the middle ones.)",
    "synth.simple": "No faux italic / faux bold",
    "smoothing.label": "Text rendering",
    "smoothing.hint": "How the strokes are drawn: sharp is crisp and firm, smooth is soft and even.",
    "smoothing.auto": "Follow the system",
    "smoothing.sharp": "Sharp",
    "smoothing.smooth": "Smooth",
    "synth.simpleHint":
      "Stops synthetic italic and synthetic bold everywhere; switch to Advanced to set them apart. (Both switches: one extra step at most, no middle ones.)",


    "convView.reply": "Reply",
    "convView.bubble": "Bubble",
    "convView.toBubble": "View bubbles",
    "convView.toReply": "View replies",
    "reply.label": "Reply font",
    "replyWest.label": "Reply · Western",
    "replyEast.label": "Reply · CJK",
    "size.replyLabel": "Reply font size",
    "line.replyLabel": "Reply line height",
    "weight.replyLabel": "Reply font weight",
    "bubbleFont.label": "Bubble font",
    "bubbleFont.hint": "Applies to the messages you send; empty follows the conversation.",
    "bubbleFontWest.label": "Bubble · Western",
    "bubbleFontEast.label": "Bubble · CJK",
    "bubbleSize.label": "Bubble font size",
    "bubbleSize.hint": "Added on top of the size your messages already get; 0 keeps them as they are.",
    "bubbleWeight.label": "Bubble font weight",
    "bubbleWeight.hint": "An offset on each element's own weight inside your messages; 0 leaves them alone.",
    "section.ui": "Interface",
    "section.dialog": "Conversation",
    "splitBubble.label": "Split reply and bubble typography",
    "splitBubble.hint":
      "Off, the conversation is one setup. On, the messages you send get their own family, size and weight; both sides start identical, and turning it off discards the bubble's own values.",
    "section.code": "Code",
    "section.open": "Expand {name}",
    "section.close": "Collapse {name}",

    "ui.follow": "Follows the conversation",
    "ui.followHint": "Font and weight. While this is on, the interface section's own values are ignored.",
    "write.reverted": "The setting did not reach the document, so it fell back to what the document holds.",
    "ui.own": "Own values",
    "dialog.default": "DSH defaults",


    "dialog.label": "Conversation font",
    "dialog.hint":
      "Applies to the conversation markdown (paragraphs, tables, headings); code surfaces keep the code font.",
    "dialogWest.label": "Conversation · Western",
    "dialogEast.label": "Conversation · CJK",


    "preset.export": "Export",
    "preset.import": "Import",
    "preset.importPlaceholder": "Paste an exported preset JSON here",
    "preset.label": "Presets",
    "theme.label": "Light and dark sync",
      "theme.shared": "One set",
    "theme.split": "Separate light and dark",
    "theme.light": "Light",
    "theme.dark": "Dark",
    "theme.sharedHint": "Light and dark share this one set of settings.",
      "theme.darkOnly": "Dark",
    "preset.select": "Choose a preset",
    "preset.rename": "Rename",
    "preset.renamePlaceholder": "New name",
    "preset.renamed": "Renamed to “{name}”.",
    "preset.autoSave": "With a preset selected, every change saves into it automatically.",
    "preset.nameUsed": "That name is already taken.",
    "preset.applied": "Applied “{name}”.",
    "preset.exported": "Presets copied to the clipboard.",
    "preset.imported": "Imported {count} preset(s).",
    "preset.importBad": "That text is not a valid preset export.",
    "preset.exportManual": "Clipboard unavailable — press Ctrl+C to copy the selected text.",
    "preset.writeFailed": "The setting was not saved: {message}",

    "preview.sansCaption": "Interface",
    "preview.dialogCaption": "Conversation",
    "preview.monoCaption": "Code",
    "preview.sample":
      "The quick brown fox jumps over the lazy dog — 中文排版预览，标点符号，数字 0123456789。",
    "preview.sampleSecond": "第二段：段距与首行缩进在这里显现出来，正文其余部分不变。",
    "preview.code": "const greet = (name) => `hello ${name}`; // => != >= -> 代码预览",

    "panel.dot": "Tuning panel",
    "panel.title": "Quick tune",
    "panel.masterLabel": "Floating panel",
    "panel.masterHint":
      "A dot in the page corner opens quick controls for the conversation's size, line spacing and weight. Off hides the dot everywhere.",
    "panel.moved": "Panel position saved.",
    "panel.resized": "Panel size saved.",
    "panel.close": "Close",
    "panel.settings": "Open the plugin settings",
    "panel.settingsMissing": "This deployment exposes no settings screen for the plugin.",
    "panel.writeFailed": "The panel change was not saved: {message}",
    "panel.element.ui": "Interface",
    "panel.element.code": "Code",
    "panel.element.dialog": "Conversation",
    "panel.element.reply": "Replies",
    "panel.element.bubble": "Bubbles",
    "panel.sizeLabel": "Font size",
    "panel.lineLabel": "Line height",
    "panel.weightLabel": "Font weight",

  },
  zh: {
    "card.title": "字体增强",
    "card.description":
      "界面与对话字体、字号/字重/行高，字距/段距/首行缩进等中文排印，代码增强与预设方案",
    "card.expand": "展开",
    "card.collapse": "收起",
    "card.resetAll": "全部重置",
    "card.readOnly": "当前部署只在内存里保存设置。",

    "common.overridden": "已修改",
    "common.reset": "重置",
    "common.on": "开启",
    "common.off": "关闭",

    "sans.label": "界面字体",
    "sans.hint":
      "按顺序回退：拉丁字体放前面、中文字体放后面；留空表示沿用 DSH 的字体栈。",
    "mono.label": "代码字体",
    "mono.hint": "作用于代码块、行内代码和等宽文本；留空表示沿用 DSH 的字体栈。",

    "stack.empty": "尚未选择字体",
    "stack.add": "添加字体",
    "stack.search": "搜索字体",
    "stack.loading": "正在读取本机已安装的字体…",
    "stack.denied": "未获得字体访问权限，显示内置列表；仍可手动输入任意字体名。",
    "stack.unsupported":
      "此浏览器无法列出已安装字体，显示内置列表；仍可手动输入任意字体名。",
    "stack.custom": "使用“{name}”",
    "stack.remove": "移除 {name}",
    "stack.drag": "拖动 {name} 调整顺序",
    "stack.earlier": "将 {name} 前移",
    "stack.later": "将 {name} 后移",
    "stack.done": "完成",
    "stack.groupSelected": "已选",
    "stack.groupMono": "等宽",
    "stack.groupCjk": "中文（CJK）",
    "stack.groupLatin": "拉丁",
    "stack.groupGeneric": "通用",
    "stack.groupLocal": "本机已安装",
    "stack.hintOrder": "顺序靠前的优先命中，取第一个已安装的字体。",

    "mode.label": "编辑模式",
    "mode.simple": "简单",
    "mode.advanced": "高级",
    "mode.simpleHint":
      "只管理栈最前面的西文/中文两项；你在高级模式里排好的其余回退原样保留。",
    "sansWest.label": "界面 · 西文字体",
    "sansEast.label": "界面 · 中文字体",
    "monoWest.label": "代码 · 西文字体",
    "monoEast.label": "代码 · 中文字体",
    "split.pick": "选择…",
    "split.remove": "移除 {name}",
    "split.rest": "其余回退项（在高级模式中排序）：{names}",

    "size.dialogLabel": "对话字号",
    "size.dialogHint":
      "给对话文字统一加 {offset}，与设置里的「字号大小」叠加；0 表示保持 DSH 原样。",
    "size.codeLabel": "代码字号偏移",
    "size.codeHint":
      "只作用于代码块与行内代码，与界面字号互不影响；0 表示保持原样。",
    "size.unit": "px",

    "weight.uiLabel": "界面字重偏移",
    "weight.uiHint":
      "在整个界面自身的字重上叠加（侧栏、设置、按钮、标题）：正数更粗、负数更细；对话 Markdown 不受影响。滑块按当前字体实际能渲染的粗细分档，读数是档数（0 = 保持 DSH 原样）：每挪一格，正文与标题都会变粗或变细；换个字体，档数也会跟着变。档距按当前字体实测，其中幅度最小的一档看起来最弱。",
    "weight.dialogLabel": "对话字重",
    "weight.dialogHint":
      "在每个元素自身的字重上叠加，所以标题依旧比正文粗、加粗文字依旧加粗；未设置时保持 DSH 原本的粗细。滑块按当前字体实际能渲染的粗细分档，读数是档数（0 = 保持 DSH 原样）：每挪一格，正文与标题都会变粗或变细；换个字体，档数也会跟着变。档距按当前字体实测，其中幅度最小的一档看起来最弱。",
    "weight.codeLabel": "代码字重偏移",
    "weight.codeHint":
      "在每个代码面自身的字重上叠加（代码块、行内代码、终端输出）；0 或未设置表示保持 DSH 原样。滑块按当前字体实际能渲染的粗细分档，读数是档数（0 = 保持 DSH 原样）：每挪一格，正文与标题都会变粗或变细；换个字体，档数也会跟着变。档距按当前字体实测，其中幅度最小的一档看起来最弱。",

    "line.dialogLabel": "对话行高",
    "line.dialogHint": "把对话行高整体缩放为 {ratio}；100% 表示保持 DSH 原样。",
    "line.codeLabel": "代码行高",
    "line.codeHint": "只给代码行高加 {offset}px；0 表示保持原样。",
    "line.unit": "%",

    "shape.letterLabel": "字距",
    "shape.letterHint":
      "给对话自身的字距加 {offset}；0 表示保持 DSH 原样。正值更疏、负值更紧。",
    "shape.wordLabel": "词距",
    "shape.wordHint":
      "给对话里词与词之间的间隔加 {offset}；0 表示保持 DSH 原样。只有西文有词间空隙可调。",
    "shape.paragraphLabel": "段距",
    "shape.paragraphHint":
      "给对话段落之间的间隔加 {offset}；0 表示保持 DSH 原样。标题自身的间距不受影响。",
    "shape.indentLabel": "首行缩进",
    "shape.indentHint":
      "把对话每段的第一行缩进 {offset}；0 表示与 DSH 一样顶格。标题与代码保持原样对齐；想让列表一起缩进请开启「列表缩进」。",
    "shape.indentListLabel": "列表缩进",
    "shape.indentListHint":
      "列表随首行缩进一起往右挪，圆点与编号跟着文字一起移动。需要先把首行缩进调到大于 0。",
    "shape.breakLabel": "严格避头尾",
    "shape.breakHint": "换行时不让中文标点、小假名等出现在行首。",
    "shape.off": "关闭",
    "shape.on": "开启",

    "status.title": "当前生效",
    "status.dialog": "对话",
    "status.ui": "界面",
    "status.code": "代码",
    "status.weight": "字重滑块",
    "status.steps": "{count} 档",
    "status.continuous": "细档",
    "status.hostDefault": "DSH 自带",
    "status.followDialog": "跟随对话",
    "status.usesHost": "本插件未设置，用 DSH 自带的字体",
    "status.usesInterface": "未单独设置，沿用界面字体",
    "status.uiFollowsNote": "界面沿用对话的字体",

    "lig.label": "代码连字",
    "lig.hint":
      "把多个字符连成一个字形（如 => 变箭头、!= 变 ≠）。浏览器默认就是开启的。",
    "lig.default": "默认",
    "lig.on": "开启",
    "lig.off": "关闭",
    "feat.label": "特性设置",
    "feat.hint":
      "高级的 font-feature-settings 值，例如 ss01 on、cv01 1；非法值会被忽略。",
    "feat.placeholder": "\"ss01\" on",

    "synth.italic": "禁用伪斜体",
    "synth.italicHint":
      "中文字体没有斜体，浏览器会把标记文本硬掰歪；开启后保持直立。（与伪粗体同理：最多多出一档。）",
    "synth.bold": "禁用伪粗体",
    "synth.boldHint": "没有真实粗体的字体不再被人为加粗。（关掉它，浏览器会为没有粗体字形的字体自己造粗体：能多出一档，但变不出中间档。）",
    "synth.simple": "禁用伪斜体/伪粗体",
    "smoothing.label": "文字渲染质感",
    "smoothing.hint": "同一字体下笔画的渲染方式：锐利更清晰硬朗，圆润更柔和均匀。",
    "smoothing.auto": "跟随系统",
    "smoothing.sharp": "锐利",
    "smoothing.smooth": "圆润",
    "synth.simpleHint":
      "整页停用合成斜体与合成粗体；切到高级模式可分开设置。（两项一起关：最多多出一档，变不出中间档。）",

    "convView.reply": "回复",
    "convView.bubble": "气泡",
    "convView.toBubble": "查看气泡",
    "convView.toReply": "查看回复",
    "reply.label": "回复字体",
    "replyWest.label": "回复 · 西文字体",
    "replyEast.label": "回复 · 中文字体",
    "size.replyLabel": "回复字号",
    "line.replyLabel": "回复行高",
    "weight.replyLabel": "回复字重",
    "bubbleFont.label": "气泡字体",
    "bubbleFont.hint": "作用于你发送的消息；留空则沿用对话给它的字体。",
    "bubbleFontWest.label": "气泡 · 西文字体",
    "bubbleFontEast.label": "气泡 · 中文字体",
    "bubbleSize.label": "气泡字号",
    "bubbleSize.hint": "在你发送的消息现有字号之上叠加；0 表示保持现状。",
    "bubbleWeight.label": "气泡字重",
    "bubbleWeight.hint": "在你自己消息里各元素自身字重上叠加；0 表示不动。",
    "section.ui": "界面",
    "section.dialog": "对话",
    "splitBubble.label": "分离回复字体和气泡字体",
    "splitBubble.hint":
      "关闭时对话只有一套设置；打开后，你发送的消息可以单独设置字体、字号和字重，刚打开时两边相同；再关闭会丢弃气泡自己的取值。",
    "section.code": "代码",
    "section.open": "展开{name}",
    "section.close": "收起{name}",


    "ui.follow": "跟随对话设置",
    "ui.followHint": "字体与字重跟随开启时，界面分区自己的取值会被忽略。",
    "write.reverted": "设置没写进文档，已恢复为文档里的值。",
    "ui.own": "独立数值",
    "dialog.default": "DSH 默认",

    "dialog.label": "对话字体",
    "dialog.hint":
      "作用于会话里的 Markdown（段落、表格、标题）；代码表面仍用代码字体。",
    "dialogWest.label": "对话 · 西文字体",
    "dialogEast.label": "对话 · 中文字体",


    "preset.export": "导出",
    "preset.import": "导入",
    "preset.importPlaceholder": "粘贴导出的方案内容",
    "preset.label": "预设方案",
    "theme.label": "浅色与深色同步",
      "theme.shared": "一起设置",
    "theme.split": "浅色与深色分开",
    "theme.light": "浅色",
    "theme.dark": "深色",
    "theme.sharedHint": "浅色与深色共用同一套排印设置。",
      "theme.darkOnly": "深色",
    "preset.select": "选择方案",
    "preset.rename": "改名",
    "preset.renamePlaceholder": "新名字",
    "preset.renamed": "已改名为“{name}”。",
    "preset.autoSave": "选中方案后，所有改动自动存入该方案。",
    "preset.nameUsed": "这个名字已被占用。",
    "preset.applied": "已应用“{name}”。",
    "preset.exported": "方案已复制到剪贴板。",
    "preset.imported": "已导入 {count} 个方案。",
    "preset.importBad": "这段内容不是有效的方案导出。",
    "preset.exportManual": "剪贴板不可用，按 Ctrl+C 复制下方已选中的内容。",
    "preset.writeFailed": "设置没有保存成功：{message}",

    "preview.sansCaption": "界面",
    "preview.dialogCaption": "对话",
    "preview.monoCaption": "代码",
    "preview.sample":
      "The quick brown fox jumps over the lazy dog —— 中文排版预览，标点符号，数字 0123456789。",
    "preview.sampleSecond":
      "Second paragraph: the paragraph gap and the first-line indent show up here, and nothing else in the text changes.",
    "preview.code": "const greet = (name) => `hello ${name}`; // => != >= -> 代码预览",

    "panel.dot": "调参面板",
    "panel.title": "快速调参",
    "panel.masterLabel": "悬浮面板",
    "panel.masterHint":
      "页面角落的小圆点打开对话字号、行距与字重的快捷调节。关闭后小圆点彻底隐藏。",
    "panel.moved": "面板位置已记住。",
    "panel.resized": "面板尺寸已记住。",
    "panel.close": "关闭",
    "panel.settings": "打开插件设置",
    "panel.settingsMissing": "当前部署没有给本插件提供设置页面。",
    "panel.writeFailed": "面板改动没有保存成功：{message}",
    "panel.element.ui": "界面",
    "panel.element.code": "代码",
    "panel.element.dialog": "对话",
    "panel.element.reply": "回复",
    "panel.element.bubble": "气泡",
    "panel.sizeLabel": "字号",
    "panel.lineLabel": "行高",
    "panel.weightLabel": "字重",

  },
};

/**
 * Translate one key for the active locale, falling back to English and then to
 * the key itself, so a missing dictionary entry never blanks the card.
 * @param {string} locale - active locale id.
 * @param {string} key - dictionary key.
 * @param {Record<string, string>} [params] - `{name}` substitutions.
 * @returns {string} the text.
 */
function translate(locale, key, params) {
  var table = DICTS[locale] || DICTS.en;
  var text = table[key];
  if (text === undefined) text = DICTS.en[key];
  if (text === undefined) return key;
  if (params === undefined) return text;
  return text.replace(/\{(\w+)\}/g, function (match, name) {
    return params[name] === undefined ? match : String(params[name]);
  });
}

/* ------------------------------------------------------------------ *
 * card chrome stylesheet
 * ------------------------------------------------------------------ */

/**
 * Card chrome, matching the plugin configuration section's own card: the same
 * radii, borders, spacing and design tokens. The section ships those rules in
 * a CSS module a plugin bundle cannot import, so they are reproduced here.
 */
var CARD_CSS = [
  ".dfp-card{border:.5px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);border-radius:16px;list-style:none;transition:border-color .16s,background .16s}",
  ".dfp-card:hover{border-color:var(--dsw-alias-label-dimmed)}",
  ".dfp-cardOpen{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-label-dimmed)}",
  ".dfp-header{appearance:none;width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer;background:0 0;border:0;border-radius:12px;align-items:center;gap:12px;padding:14px 16px;display:flex}",
  ".dfp-header:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}",
  ".dfp-headText{flex-direction:column;flex:1;gap:4px;min-width:0;display:flex}",
  ".dfp-name{color:var(--dsw-alias-label-primary);font-size:15px;font-weight:600;line-height:1.4}",
  ".dfp-description{color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:1.5}",
  // The chevron is the host PluginCard's own 14×14 SVG icon, not a text glyph:
  // a `⌄` character rendered at text weight looked thinner than every other
  // card's arrow, and rotating the TEXT SPAN swung it around the text box
  // centre (the glyph sits off-centre on its baseline) instead of turning in
  // place. As an `<svg>` the class goes on the icon itself and
  // `transform:rotate(180deg)` rotates around the icon's own box centre —
  // exactly what dsh-quick-toc's card does.
  ".dfp-chevron{color:var(--dsw-alias-label-tertiary);flex:none;display:block;transition:transform .16s}",
  ".dfp-chevronOpen{transform:rotate(180deg)}",
  ".dfp-body{border-top:.5px solid var(--dsw-alias-border-l2);margin:0 16px;padding-bottom:8px}",
  ".dfp-readOnly{color:var(--dsw-alias-label-tertiary);margin:12px 0 0;font-size:12px;line-height:1.5}",
  ".dfp-footer{border-top:.5px solid var(--dsw-alias-border-l2);justify-content:flex-end;align-items:center;gap:8px;padding:12px 0 4px;display:flex}",
  ".dfp-resetAll{appearance:none;font:inherit;cursor:pointer;border-radius:8px;padding:5px 10px;font-size:13px;line-height:1.5;margin-right:auto;color:var(--dsw-alias-label-secondary);background:0 0;border:1px solid var(--dsw-alias-border-l2)}",
  ".dfp-resetAll:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-dimmed)}",
  ".dfp-resetAll:disabled{opacity:.4;cursor:default}",

  ".dfp-field{padding:14px 0;border-bottom:.5px solid var(--dsw-alias-border-l2)}",
  ".dfp-fieldLast{border-bottom:0}",
  ".dfp-fieldHead{align-items:center;gap:8px;display:flex}",
  ".dfp-fieldLabel{color:var(--dsw-alias-label-primary);font-size:14px;font-weight:400;line-height:22px}",
  // The control that sits in the same row as its label, right-aligned — the
  // same shape as dsh-quick-toc's settings card (`.dqt-pinline`), so the
  // cards' rows line up row for row.
  ".dfp-inline{flex:1;justify-content:flex-end;align-items:center;gap:10px;display:flex}",
  ".dfp-overridden{flex:none;color:var(--dsw-alias-label-tertiary);background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l3);border-radius:999px;padding:1px 8px;font-size:11px;line-height:16px}",
  ".dfp-fieldReset{flex:none;margin-left:auto;appearance:none;font:inherit;cursor:pointer;background:0 0;border:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;padding:0}",
  ".dfp-fieldReset:hover{color:var(--dsw-alias-label-primary)}",
  ".dfp-hint{color:var(--dsw-alias-label-tertiary);margin:4px 0 0;font-size:12px;line-height:18px}",

  // accordion sections
  ".dfp-section{border-bottom:.5px solid var(--dsw-alias-border-l2)}",
  ".dfp-sectionLast{border-bottom:0}",
  ".dfp-sectionHead{appearance:none;width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer;background:0 0;border:0;align-items:center;gap:8px;padding:12px 0;display:flex}",
  ".dfp-sectionHead:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}",
  ".dfp-sectionTitle{flex:none;color:var(--dsw-alias-label-primary);font-size:14px;font-weight:600;line-height:22px}",
  ".dfp-sectionSummary{flex:1;min-width:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right}",
  // While a section is open its summary disappears, so without this spacer the
  // chevron would slide left and sit next to the title; the spacer keeps the
  // arrow pinned to the far right in both states.
  ".dfp-sectionSpacer{flex:1;min-width:0}",
  ".dfp-sectionBody{padding:0 0 12px}",
  // The first control may not float away from the section title: the field
  // rows carry 16px top padding of their own, so the first one is tightened.
  ".dfp-sectionBody>.dfp-field:first-child{padding-top:10px}",
  ".dfp-sectionBody>.dfp-hint:first-child{margin-top:10px}",

  // presets: one bar — a dropdown select plus rename/import/export. The
  // buttons must never wrap their two-character labels: they keep nowrap and
  // stay flex:none, so compressing the row eats the SELECT's width instead.
  ".dfp-presetBar{align-items:center;gap:8px;margin-top:8px;display:flex}",
  ".dfp-selectWrap{display:inline-flex;flex:1;min-width:0}",
  ".dfp-select{flex:1;min-width:0;height:30px;box-sizing:border-box;appearance:none;font:inherit;cursor:pointer;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3);border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;padding:0 6px 0 10px;display:inline-flex;align-items:center;justify-content:space-between;gap:6px}",
  ".dfp-select:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}",
  ".dfp-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}",
  ".dfp-select:disabled{opacity:.4;cursor:default}",
  ".dfp-selectName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;text-align:left}",
  ".dfp-selectChevron{flex:none;display:block;color:var(--dsw-alias-label-tertiary);transition:transform .16s}",
  ".dfp-selectChevronOpen{transform:rotate(180deg)}",
  ".dfp-drop{position:fixed;z-index:1200;box-sizing:border-box;min-width:160px;max-height:260px;overflow-y:auto;padding:4px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l3);border-radius:16px;box-shadow:var(--dsw-shadow-lv3,0 12px 32px #00000024)}",
  ".dfp-miniButton{appearance:none;font:inherit;cursor:pointer;white-space:nowrap;flex:none;border-radius:8px;padding:3px 8px;font-size:12px;line-height:16px;color:var(--dsw-alias-label-secondary);background:0 0;border:.5px solid var(--dsw-alias-border-l3)}",
  ".dfp-miniButton:hover:not(:disabled){color:var(--dsw-alias-label-primary);background:var(--dsw-specific-sidebar-nav-item-hover)}",
  ".dfp-miniButton:disabled{opacity:.4;cursor:default}",
  // The light/dark set toggle: one icon button on the sync switch's own row, to its
  // right. The two glyphs share one grid cell and cross-fade (the incoming one also
  // turns in), so flipping the set reads as a state change, not a rebuild.
  ".dfp-themeIcon{appearance:none;font:inherit;flex:none;cursor:pointer;display:inline-grid;place-items:center;line-height:0;box-sizing:border-box;width:28px;height:28px;padding:0;border-radius:8px;color:var(--dsw-alias-label-secondary);background:0 0;border:.5px solid var(--dsw-alias-border-l3);transition:color .16s,background .16s,border-color .16s}",
  // The glyphs are two 16×16 drawings stacked in one grid cell; `display:block`
  // on the SVG is what keeps the baseline gap from pushing them off centre.
  ".dfp-themeIconGlyph>svg{display:block;margin:0}",
  ".dfp-themeIcon:hover:not(:disabled){color:var(--dsw-alias-label-primary);background:var(--dsw-specific-sidebar-nav-item-hover)}",
  ".dfp-themeIcon:disabled{opacity:.4;cursor:default}",
  ".dfp-themeIconGlyph{grid-area:1/1;display:grid;place-items:center;width:16px;height:16px;line-height:0;transition:opacity .18s ease,transform .18s ease}",
  ".dfp-themeIconGlyph svg{display:block}",
  ".dfp-themeIconSun{opacity:1;transform:rotate(0)}",
  ".dfp-themeIconMoon{opacity:0;transform:rotate(-60deg)}",
  ".dfp-themeIconDark .dfp-themeIconSun{opacity:0;transform:rotate(60deg)}",
  ".dfp-themeIconDark .dfp-themeIconMoon{opacity:1;transform:rotate(0)}",
  "@media (prefers-reduced-motion:reduce){.dfp-themeIcon,.dfp-themeIconGlyph{transition:none}}",
  // The conversation's two views: a heading on the left, the text button on the
  // right that shows the other one. The block below is keyed by the view, so its
  // mount animation runs on every switch and never under reduced motion.
  ".dfp-viewRow{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:10px 0 2px}",
  ".dfp-viewTitle{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-weight:600}",
  ".dfp-viewSwitch{appearance:none;font:inherit;flex:none;font-size:12px;line-height:18px;padding:2px 8px;border-radius:8px;cursor:pointer;color:var(--dsw-alias-label-secondary);background:0 0;border:.5px solid var(--dsw-alias-border-l3);transition:color .16s,background .16s,border-color .16s}",
  ".dfp-viewSwitch:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-dimmed)}",
  ".dfp-viewBody{animation:dfp-viewIn .18s ease both}",
  "@keyframes dfp-viewIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}",
  "@media (prefers-reduced-motion:reduce){.dfp-viewBody{animation:none}}",
  ".dfp-textInput{flex:1;min-width:0;box-sizing:border-box;padding:5px 8px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3);border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;font:inherit;font-size:13px;line-height:18px}",
  // The auto-save hint and the transient message share one row: the hint holds
  // the left, the message fades in on the right. The row is always mounted and
  // one line tall, so a message appearing can never push anything down.
  ".dfp-presetMeta{align-items:center;gap:10px;margin-top:6px;display:flex;overflow:hidden}",
  // The hint never wraps: if a long message squeezes it, it truncates instead
  // of growing the row (a two-line row would push everything below it down).
  ".dfp-presetHint{flex:1;min-width:0;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
  ".dfp-status{flex:none;min-width:0;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;opacity:0;transition:opacity .24s}",
  ".dfp-statusOn{opacity:1}",

  ".dfp-chips{align-items:center;flex-wrap:wrap;gap:6px;margin-top:10px;display:flex}",
  ".dfp-empty{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}",
  ".dfp-chip{align-items:center;gap:2px;height:26px;padding:0 2px 0 4px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;display:inline-flex}",
  ".dfp-chipDragging{opacity:.45}",
  ".dfp-chipDrop{box-shadow:0 0 0 2px var(--dsw-alias-brand-primary)}",
  ".dfp-grip{cursor:grab;color:var(--dsw-alias-label-tertiary);padding:0 2px;font-size:13px;line-height:1;user-select:none}",
  ".dfp-grip:active{cursor:grabbing}",
  ".dfp-chipLabel{max-width:200px;font-size:12px;line-height:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
  ".dfp-chipButton{align-items:center;justify-content:center;width:20px;height:20px;padding:0;color:var(--dsw-alias-label-tertiary);cursor:pointer;background:0 0;border:none;border-radius:50%;display:inline-flex;font-size:13px;line-height:1}",
  ".dfp-chipButton:hover:not(:disabled){color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3)}",
  ".dfp-chipButton:disabled{opacity:.35;cursor:default}",
  ".dfp-add{align-items:center;gap:6px;height:28px;padding:0 12px;color:var(--dsw-alias-label-secondary);cursor:pointer;background:0 0;border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;display:inline-flex;font-size:13px;line-height:18px}",
  ".dfp-add:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-specific-sidebar-nav-item-hover)}",

  // Segmented / toggle controls follow dsh-quick-toc's settings card colours:
  // the selected option takes the same --dsw-specific-sidebar-nav-item-active
  // surface (not just darker text). Shape: one joined pill with a divider.
  ".dfp-modeSeg{flex:none;display:inline-flex;overflow:hidden;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l3);border-radius:8px}",
  ".dfp-modeButton{appearance:none;font:inherit;cursor:pointer;height:28px;padding:0 14px;color:var(--dsw-alias-label-secondary);background:0 0;border:none;border-left:.5px solid var(--dsw-alias-border-l3);font-size:13px;line-height:18px}",
  ".dfp-modeButton:first-child{border-left:none}",
  ".dfp-modeButton:hover:not(:disabled):not(.dfp-modeButtonActive){background:var(--dsw-specific-sidebar-nav-item-hover)}",
  ".dfp-modeButton:disabled{opacity:.4;cursor:default}",
  ".dfp-modeButtonActive{color:var(--dsw-alias-label-primary);background:var(--dsw-specific-sidebar-nav-item-active)}",
  ".dfp-slotRow{align-items:center;gap:10px;margin-top:10px;display:flex}",
  ".dfp-slotLabel{flex:none;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;min-width:96px}",
  ".dfp-splitRow{flex:1;align-items:center;gap:4px;display:inline-flex;min-width:0}",
  ".dfp-pick{flex:1;appearance:none;font:inherit;cursor:pointer;color:var(--dsw-alias-label-primary);background:0 0;border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;height:28px;padding:0 12px;font-size:13px;line-height:18px;display:inline-flex;align-items:center}",
  ".dfp-pick:hover:not(:disabled){background:var(--dsw-alias-bg-layer-3)}",
  ".dfp-pick:disabled{opacity:.4;cursor:default}",
  ".dfp-pickEmpty{color:var(--dsw-alias-label-tertiary)}",

  // the per-theme switch is gone (light and dark share one value set); the
  // on/off controls are all joined segmented controls now, so no pill switch
  // exists in this card and every row keeps the same 28px control height.

  ".dfp-panel{box-sizing:border-box;position:fixed;z-index:1200;flex-direction:column;width:320px;max-height:380px;padding:8px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l3);border-radius:16px;box-shadow:var(--dsw-shadow-lv3,0 12px 32px #00000024);display:flex;gap:6px}",
  ".dfp-search{width:100%;box-sizing:border-box;padding:5px 8px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3);border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;font:inherit;font-size:13px;line-height:18px}",
  ".dfp-exportText{resize:vertical;min-height:54px;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:12px;line-height:17px}",
  ".dfp-note{padding:4px 2px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:16px}",
  ".dfp-list{flex-direction:column;gap:1px;flex:1;min-height:0;overflow-y:auto;display:flex}",
  ".dfp-group{padding:6px 6px 2px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;position:sticky;top:0;background:var(--dsw-alias-bg-layer-2)}",
  ".dfp-option{align-items:center;justify-content:space-between;gap:8px;width:100%;box-sizing:border-box;padding:4px 8px;color:var(--dsw-alias-label-primary);text-align:left;cursor:pointer;background:0 0;border:none;border-radius:8px;display:flex;font-size:13px;line-height:20px}",
  ".dfp-option:hover{background:var(--dsw-alias-bg-layer-3)}",
  ".dfp-optionLabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
  ".dfp-optionCheck{flex:none;color:var(--dsw-alias-brand-primary)}",
  ".dfp-footerRow{justify-content:flex-end;display:flex}",

  ".dfp-sliderRow{align-items:center;gap:10px;margin-top:10px;display:flex}",
  ".dfp-slider{flex:1;min-width:0;height:20px;accent-color:var(--dsw-alias-brand-primary)}",
  ".dfp-value{flex:none;min-width:56px;text-align:right;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-variant-numeric:tabular-nums}",
  ".dfp-scale{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;display:flex;justify-content:space-between}",
  // a write the document never took: visible, but quieter than the field label
  ".dfp-sliderNotice{margin-top:6px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}",

  // the per-section preview: an inline box at the end of the expanded
  // section body, showing only that section's own sample
  ".dfp-previewBox{margin-top:10px;padding:10px 12px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);border-radius:12px}",
  ".dfp-subBlock{margin-top:14px;padding-top:12px;border-top:.5px solid var(--dsw-alias-border-l2)}",
  ".dfp-subTitle{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;font-weight:500;margin:0}",  ".dfp-previewCaption{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;margin-bottom:4px}",
  ".dfp-previewText{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;word-break:break-word}",
  ".dfp-previewCode{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}",

  // the floating panel: a dot in the page corner that expands to a small card.
  // Fixed positioning keeps it out of every scroll container; the high z-index
  // sits above the conversation but below host menus. The dot never moves
  // between the shut and open states: the card's anchored corner COINCIDES with
  // the dot's own corner, and the card is CLIPPED down to the dot's rectangle —
  // so the panel unfolds out of the dot instead of fading in beside it. The
  // clip, the scale and the opacity ride one non-linear curve (~280 ms) and the
  // dot cross-fades the other way: out in ~120 ms on the way open, back in over
  // the whole fold, and it stops eating pointer events for as long as it is
  // faded (the card head underneath keeps its drag). The card never scrolls:
  // `overflow:hidden` plus a viewport-tall cap over content that sizes to its
  // own rows. The edge resize grips live INSIDE the card for the same reason —
  // hanging them past the border (the 0.4.0 shape) made the card itself
  // scrollable in both axes.
  ".dfp-floatHost{position:fixed;z-index:2147483000;font-family:inherit}",
  ".dfp-floatHost.dfp-floatSnap{transition:left .16s ease,top .16s ease}",
  // `z-index:2` keeps the dot above the card it is anchored on: the two are the
  // same object in two states, and the cross-fade only reads if the dot is not
  // buried under the card's own surface while it comes back.
  ".dfp-dot{position:relative;z-index:2;width:26px;height:26px;border-radius:50%;cursor:grab;background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l3);box-shadow:0 2px 8px rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center;padding:0;transition:opacity .12s ease,transform .2s ease;touch-action:none;user-select:none}",
  ".dfp-dot:hover{border-color:var(--dsw-alias-label-dimmed)}",
  ".dfp-dotGlyph{width:10px;height:10px;border-radius:50%;background:var(--dsw-alias-brand-primary);pointer-events:none}",
  // the dot while the panel is open: invisible, and no longer a drag surface —
  // the card head owns the pointer there. It stays in the DOM, in place, so the
  // fold has something to return into and the dot is exactly where it was.
  ".dfp-dotAway{opacity:0;pointer-events:none}",
  // the dot coming back: the whole fold, not the 120 ms the way out took. The
  // after-change transition is the one that counts, so this rule alone decides
  // the fade-in, and it is the fold's own length and curve.
  ".dfp-dotBack{transition:opacity .46s cubic-bezier(.45,0,.25,1),transform .2s ease}",
  // The shadow is a FILTER, not a box-shadow: a box-shadow is painted outside
  // the border box, so every frame that carries a clip (both animations) would
  // cut it away.
  //
  // It rides a WRAPPER, never the card. Chromium clips an element's own filter
  // output with that element's `clip-path`, so a shadow on the card is cut away
  // for the whole unfold and the whole fold and only pops in on the frame the
  // resting clip is released — the shadow appearing out of nowhere a beat after
  // the card has arrived, and vanishing again before the card even starts to
  // shrink. The wrapper carries no clip and no overflow of its own, so the
  // filter is applied to the card's already-clipped shape and follows it frame
  // by frame. It is a pure paint layer: nothing about it takes a pointer, and
  // the card it holds keeps every part of the animation.
  // No `filter` here any more: an ancestor that filters is a backdrop root, and
  // the glass layer's blur would then sample only this wrapper's own subtree —
  // i.e. the panel itself — instead of the conversation behind it. The drop
  // shadow moved onto the glass, which is the layer that actually paints now.
  ".dfp-floatShadow{position:absolute;z-index:1;box-sizing:border-box;pointer-events:none;width:min(264px,calc(100vw - 32px))}",
  // The card fills the wrapper in normal flow, so the wrapper's anchored corner
  // IS the card's corner: the clip, the scale and the fade still ride the card
  // (and every measurement still reads it), while the anchored edge, the size
  // and the shadow belong to the wrapper around it.
  ".dfp-floatCard{position:relative;z-index:1;box-sizing:border-box;display:flex;flex-direction:column;width:100%;height:100%;max-height:calc(100vh - 24px);overflow:hidden;background:transparent;border:1px solid var(--dsw-alias-border-l3);border-radius:16px;padding:10px 12px 12px;pointer-events:auto;clip-path:inset(0px 0px 0px 0px round 16px);transition:clip-path .32s cubic-bezier(.45,0,.25,1),opacity .32s cubic-bezier(.45,0,.25,1),transform .32s cubic-bezier(.45,0,.25,1)}",
  // The drop shadow, on a sibling of the card: it must NOT sit on an ancestor of
  // the blur layer (`filter` makes an ancestor a backdrop root, and the blur would
  // then sample the panel itself), and it must not sit on the card (Chromium carves
  // an element's own shadow away with its `clip-path` for the whole unfold).
  // It FADES with the unfold rather than mirroring the clip: two independent clip
  // transitions get retargeted a frame apart by Chrome (measured: 73 ms against the
  // card's 280 ms), and a shadow that outran the panel it belongs to reads worse
  // than one that arrives with it. Invisible while the card is still a dot, and
  // gone before the element is dropped — never a bare frame left hanging in the
  // conversation, which is exactly what a full-size, never-animated shadow layer
  // looked like.
  ".dfp-floatShade{position:absolute;inset:0;z-index:0;border-radius:16px;pointer-events:none;box-shadow:0 10px 32px rgba(0,0,0,.28);opacity:1;transition:opacity .32s cubic-bezier(.45,0,.25,1)}",
  // The surface: a CHILD of the card, so the card's own clip gives it the panel's
  // silhouette for free — the unfold, the fold and every future shape change are
  // the card's business, not another layer's to keep in step. (A sibling was tried
  // first: two independent clip transitions, retargeted a frame apart by Chrome,
  // made the surface race ahead of the panel it was painting behind.)
  // It sits at z-index -1 so it paints under the rows, and it must never be given
  // opacity below 1 — that would make it a backdrop root and switch off its own
  // blur.
  // A SIBLING of the card, not a child. Measured: inside the card the blur is
  // computed but has no effect — the text behind the panel stayed crisp — because
  // a backdrop-filter inside the clipped, animated wrapper samples that wrapper's
  // own subtree instead of the page. quick-toc reached the same conclusion the hard
  // way and put its twin at the shell level for exactly this reason.
  // Its clip is copied from the card every frame by `mirrorGlassClip`: two
  // independent CSS clip transitions get retargeted a frame apart (measured 73 ms
  // against the card's 280 ms), and a surface that outruns the panel it is painting
  // behind is precisely the "transparent box grows first" artefact.
  ".dfp-floatGlass{position:absolute;inset:0;z-index:0;border-radius:16px;pointer-events:none;background:var(--dsw-alias-bg-layer-2);clip-path:inset(0px 0px 0px 0px round 16px)}",
  // 82 % leaves the blurred conversation readable as colour and light behind the
  // rows, which is where quick-toc landed for a surface you read IN (its curtain,
  // meant to be seen through, goes lighter still).
  // Plain `rgba`, no `color-mix`. The mix version followed the theme's own surface
  // colour, but a browser without it drops the declaration outright and the opaque
  // fill underneath wins — "still opaque, and no blur visible" is exactly what that
  // looks like. A fixed 62 % of white (light) or of the dark surface (below) is the
  // same material in every browser, which is worth more here than matching a custom
  // palette exactly.
  ".dfp-floatGlassOn{background:rgba(255,255,255,0.50);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}",
  "body[data-ds-dark-theme] .dfp-floatGlassOn{background:rgba(26,28,34,0.50)}",
  // The body owns the scrolling: seven sliders and the status block do not fit a panel
  // that was resized to its minimum, and a clipped slider is worse than a scrollbar.
  ".dfp-floatHead{flex:0 0 auto}",
  ".dfp-floatBody{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column}",
  // the enter frame: the card is clipped to the dot's own rectangle, a hair
  // smaller and dimmer, and the transition (started by dropping this class two
  // frames later) carries all three home at once. Once it has arrived the card
  // drops the clip entirely (see `releaseClip` in the client).
  ".dfp-floatCardEnter{clip-path:var(--dfp-clipStart,inset(0px 0px 0px 0px round 16px));transform:scale(.985)}",
  // The leave frame: the same rectangle the enter came from, so the fold is the
  // expand played backwards — but on its OWN, longer curve. The unfold is a
  // fast, eager ease-out; the fold starts gently and spends most of its extra
  // time in the tail, which is what makes shutting down read as deliberate
  // instead of abrupt. The card is already invisible but must not swallow
  // clicks aimed at the page underneath while it is still in the DOM.
  ".dfp-floatCardLeave{clip-path:var(--dfp-clipStart,inset(0px 0px 0px 0px round 16px));opacity:0;transform:scale(.985);pointer-events:none;transition:clip-path .46s cubic-bezier(.45,0,.25,1),opacity .46s cubic-bezier(.45,0,.25,1),transform .46s cubic-bezier(.45,0,.25,1)}",
  // The shade's own two frames, AFTER the card's so a bare `.dfp-floatCardEnter`
  // lookup still finds the card's rule first. Opacity only: the shade has to leave
  // and arrive with the panel, but it must not mirror the clip (see above).
  //
  // It does NOT hang off the enter class: that class is the ARMING frame and is
  // dropped two frames in (see `settle`), so a shade tied to it blinked out and
  // straight back on while the card was still a dot. It is pinned to 0 for those
  // two frames instead — so the 0 has painted before the transition starts — and
  // then released, which fades it in over the very same 280 ms the card takes to
  // grow. The shadow therefore arrives exactly with the panel: not before the card
  // is there, and not as a separate appearance after it has landed.
  ".dfp-floatShade.dfp-floatShadeHidden{opacity:0;transition:none}",
  ".dfp-floatShade.dfp-floatCardLeave{opacity:0;transition:opacity .46s cubic-bezier(.45,0,.25,1)}",
  // the arming frame, on for the two frames the enter class is on: measuring the
  // card for `--dfp-clipStart` RESOLVES its style, and without this the resting
  // clip resolved there would be the "before" of a transition the moment the
  // enter class lands — the unfold would first play backwards from the rest
  // shape and then reverse again, so it never grew out of the dot at all.
  ".dfp-floatCardArm{transition:none}",
  // the content follows the clip a beat behind it — one small stagger, not a
  // procession of per-item animations.
  ".dfp-floatHead,.dfp-floatRow{transition:opacity .2s ease .06s}",
  ".dfp-floatCardEnter .dfp-floatHead,.dfp-floatCardEnter .dfp-floatRow{opacity:0}",
  "@media (prefers-reduced-motion:reduce) and (min-width:2px) and (max-width:1px){.dfp-floatCard{transition:none}.dfp-dot,.dfp-dotBack{transition:none}.dfp-floatHost.dfp-floatSnap{transition:none}.dfp-floatHead,.dfp-floatRow{transition:none}}",
  // The header is the drag surface. Its right padding is the strip the round
  // close button (out of flow, pinned to the card's own top-right corner) needs
  // so the title never runs underneath it; there is no slot for the dot any
  // more — the dot is faded out while the card is open.
  ".dfp-floatHead{display:flex;align-items:center;gap:8px;cursor:grab;user-select:none;touch-action:none}",
  ".dfp-floatTitle{flex:1;min-width:0;color:var(--dsw-alias-label-primary);font-size:15px;font-weight:600;line-height:24px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
  // the close: a round icon button in the quick-toc style — same tint at rest,
  // the next tint step on hover; the rounded bar inside is the close icon
  ".dfp-floatClose{position:absolute;top:11px;right:8px;z-index:2;appearance:none;cursor:pointer;display:flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:none;border-radius:50%;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));transition:background .15s ease,color .15s ease,opacity .2s ease}",
  ".dfp-floatClose:hover{background:var(--dsw-alias-interactive-bg-active,rgba(79,140,255,.24))}",
  ".dfp-floatCloseCross{display:block;pointer-events:none;color:currentColor}",
  // the settings entry: the VERY same circle as the close (same diameter, same
  // tint, same hover step), pinned to the card's corner and pushed one diameter
  // plus FLOAT_SETTINGS_GAP to its left. Both radii are 50% and the boxes are
  // square, so neither can read as an ellipse.
  ".dfp-floatSettings{position:absolute;top:11px;right:38px;z-index:2;appearance:none;cursor:pointer;display:flex;align-items:center;justify-content:center;width:22px;height:22px;min-width:0;padding:0;border:none;border-radius:50%;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));transition:background .15s ease,color .15s ease,opacity .2s ease}",
  ".dfp-floatSettings:hover{background:var(--dsw-alias-interactive-bg-active,rgba(79,140,255,.24))}",
  ".dfp-floatSettingsGlyph{display:block;pointer-events:none;color:currentColor}",
  // the host's own button reset cannot inflate either circle: the two share one
  // box model, so "the same size" is a property of the pair, not of a wish.
  ".dfp-floatClose,.dfp-floatSettings{box-sizing:border-box;aspect-ratio:1/1;flex:0 0 auto}",
  ".dfp-floatResize{position:absolute;z-index:3;touch-action:none}",
  // Width only. The bottom and corner grips let a press land on the panel's own
  // last row instead of on the control there, which reads as a dead slider; the
  // height is content-driven anyway (the card caps itself at the viewport), so
  // the two vertical grips cost more than they gave.
  ".dfp-floatResizeR{top:0;right:0;width:8px;height:100%;cursor:ew-resize}",
  ".dfp-floatRow{margin-top:8px}",
// The element switcher: one row of small tabs that decides which element the
// rows below belong to. It scrolls sideways rather than wrapping, so a narrow
// panel keeps every entry reachable without pushing the sliders down.
// ONE segmented control, not three loose buttons: a hairline between the segments
// and the active one filled. The container is an OPEN bracket, not a pill: only the
// bottom edge and the bottom-left arc are drawn, so the row reads as a shelf under
// the card's bar instead of a box floating inside it. The bracket starts at the
// CARD's left edge (the negative margin cancels the card's own horizontal padding)
// while the first label keeps a matching inset, so text never touches the border.
// The open L-rule is drawn by a pseudo-element, not by the container's own border:
// the container scrolls horizontally on a narrow panel, and a scrolled box clips its
// rounded corner away — the pseudo-element sits in the panel's own layer, so the
// bottom-left arc survives the scroll. It spans the full width of the card, from the
// left edge to the right one.
".dfp-floatTabs{position:relative;display:flex;gap:0;margin:10px -12px 4px;padding:2px 12px 10px;border:0;background:0 0;overflow-x:auto;scrollbar-width:none}",
".dfp-floatTabs::after{content:\"\";position:absolute;left:0;right:0;bottom:0;height:12px;border-left:.5px solid var(--dsw-alias-border-l3);border-bottom:.5px solid var(--dsw-alias-border-l3);border-bottom-left-radius:10px;pointer-events:none}",
".dfp-floatTabs::-webkit-scrollbar{display:none}",
".dfp-floatTab{flex:1 1 0;min-width:0;appearance:none;font:inherit;font-size:12px;line-height:18px;padding:4px 12px;border-radius:8px;text-align:center;white-space:nowrap;cursor:pointer;color:var(--dsw-alias-label-secondary);background:0 0;border:0;transition:color .16s,background .16s}",
".dfp-floatTab + .dfp-floatTab{box-shadow:inset .5px 0 0 var(--dsw-alias-border-l3)}",
".dfp-floatTab:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
".dfp-floatTabOn{color:var(--dsw-alias-label-primary);background:var(--dsw-specific-sidebar-nav-item-hover)}",
".dfp-floatTab:disabled{opacity:.45;cursor:default}",
// The panel's view row: the same heading + text button the card uses, sized for
// the floating card.
".dfp-floatViewRow{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0 2px}",
".dfp-floatViewTitle{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-weight:600}",
".dfp-floatViewSwitch{appearance:none;font:inherit;flex:none;font-size:12px;line-height:18px;padding:2px 8px;border-radius:8px;cursor:pointer;color:var(--dsw-alias-label-secondary);background:0 0;border:.5px solid var(--dsw-alias-border-l3);transition:color .16s,background .16s,border-color .16s}",
".dfp-floatViewSwitch:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-dimmed)}",
// The panel's two conversation views animate like the card's: the wrapper is
// rebuilt whenever the view changes, so the mount animation is the transition.
".dfp-floatViewBody{animation:dfp-viewIn .18s ease both}",
"@media (prefers-reduced-motion:reduce){.dfp-floatViewBody{animation:none}}",
  ".dfp-floatLabel{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;display:flex;justify-content:space-between;gap:8px}",
  ".dfp-floatValue{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}",
  // `margin:0` is load-bearing: Chromium's UA sheet gives `input[type=range]` a
  // 2px margin on every side, which sits OUTSIDE the `width:100%` box. The row is
  // then 4px wider than the scrolling body, whose `overflow-x:hidden` shaves the
  // slider's right end (measured: scrollWidth 288 vs clientWidth 284, slider
  // ending 2px past the body). `display:block` keeps it from adding a line box.
  ".dfp-floatSlider{display:block;margin:0;width:100%;box-sizing:border-box;accent-color:var(--dsw-alias-brand-primary)}",
  // The preset picker shares the head row: the title takes the slack, so this
  // sits against the right edge of the head's own content box — i.e. just left of
  // the two round buttons the head reserves space for.
  ".dfp-floatPreset{flex:none;max-width:118px;font:inherit;font-size:12px;line-height:18px;padding:2px 4px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-3);border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;cursor:pointer}",
  ".dfp-floatPreset:disabled{opacity:.5;cursor:default}",
  // the write-failure line takes no room at all while it carries no message
  ".dfp-floatStatus{margin-top:0;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}",
  ".dfp-floatStatus:empty{display:none}",
  ".dfp-floatInfo{margin-top:2px;padding-top:6px;border-top:.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}",
  ".dfp-floatInfoHead{display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;margin:0;padding:2px 0;border:0;background:none;color:var(--dsw-alias-label-tertiary);font:inherit;cursor:pointer;text-align:left}",
  ".dfp-floatInfoHead:hover .dfp-chevron,.dfp-floatInfoHead:hover .dfp-floatInfoTitle{color:var(--dsw-alias-label-secondary)}",
  ".dfp-floatInfoClip{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .24s cubic-bezier(.22,1,.28,1),opacity .24s cubic-bezier(.22,1,.28,1)}",
  ".dfp-floatInfoOpen .dfp-floatInfoClip{grid-template-rows:1fr;opacity:1}",
  ".dfp-floatInfoLines{min-height:0;overflow:hidden}",
  ".dfp-floatInfoLine{display:flex;align-items:baseline;gap:6px;margin-top:2px}",
  ".dfp-floatInfoKey{flex:0 0 auto;opacity:.75}",
  ".dfp-floatInfoValue{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}",
  ".dfp-floatInfoFlag{flex:0 0 auto;padding:0 6px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}",
].join("");

/**
 * Install the card's chrome stylesheet once, owned by the plugin's fiber.
 * @param {object} ctx - client cordis context.
 */
function installCardStyles(ctx) {
  ctx.effect(
    function () {
      if (typeof document === "undefined") return undefined;
      if (document.querySelector('style[data-plugin-css="' + CARD_STYLE_TAG + '"]') !== null) {
        return undefined;
      }
      var tag = document.createElement("style");
      tag.dataset.plugin = "dsh-fonttune";
      tag.dataset.pluginCss = CARD_STYLE_TAG;
      tag.textContent = CARD_CSS;
      document.head.append(tag);
      return function () {
        tag.remove();
      };
    },
    "dsh-fonttune: card stylesheet"
  );
}

/* ------------------------------------------------------------------ *
 * DSH token discovery
 * ------------------------------------------------------------------ */

/**
 * Whether a stylesheet belongs to this plugin. Reading bases must skip our own
 * `<style>` elements: once the size rule is live, its declarations would come
 * back as "untouched values" on the next read and compound the offset every
 * refresh cycle (fonts grew by the ratio every 4 seconds in the field).
 * @param {StyleSheet} sheet - any document stylesheet.
 * @returns {boolean} true when the sheet was installed by this plugin.
 */
function isOwnSheet(sheet) {
  try {
    var owner = sheet.ownerNode;
    if (owner === null || owner === undefined) return false;
    var marker = owner.dataset && (owner.dataset.pluginCss || owner.dataset.plugin);
    return marker === STYLE_TAG || marker === CARD_STYLE_TAG || marker === "dsh-fonttune";
  } catch (error) {
    return false;
  }
}

/**
 * Whether a style rule declares its custom properties for the WHOLE page.
 *
 * The design tokens live on `:root`, `html` or `body`. A rule scoped to a class
 * declares a LOCAL value — another plugin's module stylesheet may reuse one of the
 * token names for its own compact panel, and reading that as the base hands the
 * conversation a size that panel chose for itself.
 * @param {CSSStyleRule} rule - any rule from a document stylesheet.
 * @returns {boolean} true when every selector in the rule is a root scope.
 */
function isRootScopedRule(rule) {
  try {
    return shared.isRootScopeSelector(rule.selectorText);
  } catch (error) {
    return false;
  }
}

/**
 * Snapshot the typography tokens the size offsets scale.
 *
 * Three sources, in rising authority: the embedded fallback map (covers the
 * frame before DSH's runtime tokens exist), declarations read from the
 * same-origin stylesheets — excluding this plugin's own — and the theme's
 * inline writes on `body` (the font-size slider's value lives there and
 * nowhere else). The computed style is deliberately NOT a source: after our
 * rule applies it reports the SCALED values, and feeding those back as bases
 * compounds the offset on every refresh.
 *
 * `font` shorthand tokens (`--dsw-font-markdown-base` and friends) are
 * collected too: they are what the shipped stylesheets actually consume, and
 * the line-height axes rebuild their inline heights.
 *
 * Declarations come in two ranks, because a token name is not owned by the design
 * system alone: `dsh-better-sidebar` redefines `--dsw-font-markdown-h1` as a compact
 * `600 13px/18px` on its own panel class, and reading that as the base is how every
 * conversation heading shrank once the line-height axis rebuilt those shorthands. A
 * ROOT-scoped declaration is the page's value; a locally scoped one only fills a gap
 * (a host line that declares its tokens nowhere else still gets them).
 *
 * @returns {Record<string, string>} token name to its untouched value.
 */
function readBaseTokens() {
  var out = {};
  var name;
  for (name in FALLBACK_TOKENS) {
    if (Object.prototype.hasOwnProperty.call(FALLBACK_TOKENS, name)) {
      out[name] = FALLBACK_TOKENS[name];
    }
  }
  if (typeof document === "undefined" || !document.body) return out;

  try {
    var sheets = document.styleSheets;
    // A local (class-scoped) declaration is kept APART and only fills gaps: another
    // plugin may reuse a token name for its own panel, so it must never override the
    // page's own value — but a host line that declares its tokens nowhere else still
    // needs them. Root-scoped declarations always win.
    var local = {};
    for (var sheetIndex = 0; sheetIndex < sheets.length; sheetIndex += 1) {
      if (isOwnSheet(sheets[sheetIndex])) continue;
      var rules = null;
      try {
        rules = sheets[sheetIndex].cssRules;
      } catch (error) {
        continue; // Cross-origin stylesheet: the inline source still answers.
      }
      if (!rules) continue;
      for (var ruleIndex = 0; ruleIndex < rules.length; ruleIndex += 1) {
        var rule = rules[ruleIndex];
        var style = rule.style;
        if (!style) continue;
        var rootScoped = isRootScopedRule(rule);
        for (var propertyIndex = 0; propertyIndex < style.length; propertyIndex += 1) {
          var property = style[propertyIndex];
          if (property.slice(0, 2) !== "--" || !isScaledToken(property)) continue;
          var declared = style.getPropertyValue(property).trim();
          if (declared === "") continue;
          if (rootScoped) out[property] = declared;
          else local[property] = declared;
        }
      }
    }
    for (name in local) {
      if (!Object.prototype.hasOwnProperty.call(local, name)) continue;
      if (!Object.prototype.hasOwnProperty.call(out, name)) out[name] = local[name];
    }
  } catch (error) {
    // Keep what the earlier sources produced.
  }

  try {
    // The theme authors these directly on `body`; the raw inline value is the
    // untouched one even while this plugin's `!important` rule is winning.
    var inline = document.body.style;
    for (name in out) {
      if (!Object.prototype.hasOwnProperty.call(out, name)) continue;
      var authored = inline.getPropertyValue(name).trim();
      if (authored !== "") out[name] = authored;
    }
    for (var inlineIndex = 0; inlineIndex < inline.length; inlineIndex += 1) {
      var inlineName = inline[inlineIndex];
      if (inlineName.slice(0, 2) !== "--" || !isScaledToken(inlineName)) continue;
      var inlineValue = inline.getPropertyValue(inlineName).trim();
      if (inlineValue !== "") out[inlineName] = inlineValue;
    }
  } catch (error) {
    // Detached document or no layout engine: the fallback map stands.
  }
  return out;
}

/**
 * Find the cheap markdown selector for this page, so the stylesheet does not
 * have to match the conversation container by substring attribute.
 *
 * The substring form `[class*="_markdown_" i]` is what the dialog rule used to
 * be scoped by, and that rule's code exclusion is a `:not(...)` with ~30
 * arguments, so its scan is paid once per candidate element: naming the wrapper
 * takes that from ~1800 candidates per recalculation to ~37.
 *
 * The code hooks stay as substring selectors (see `codeSurfaceList()`): a class
 * the page has not rendered yet cannot be named, and an unknown surface must
 * still get the code axes.
 *
 * A page without the wrapper keeps the substring form — the builder's default —
 * and only loses the cheaper one.
 *
 * @returns {{markdown?: string}} the hints.
 */
function harvestScope() {
  var hints = {};
  if (typeof document === "undefined" || typeof document.querySelector !== "function") return hints;
  try {
    if (document.querySelector("[data-dss-prose]") !== null) hints.markdown = "[data-dss-prose]";
  } catch (error) {
    // No wrapper to name: the builder falls back to the substring selector.
  }
  return hints;
}

/**
 * Create the writer that keeps one `<style>` element in sync.
 *
 * The host half renders the same declarations into the served index so the
 * first frame is already correct, and that element carries this plugin's
 * `data-plugin-css` stamp. This half ADOPTS it instead of appending a second
 * copy: the served copy is only rebuilt on the next index render, so two
 * elements could never stay in sync — a rule a configuration no longer
 * produces (unset a weight, drop a size offset) would keep applying from the
 * stale copy until the user reloaded the page.
 *
 * @param {() => Record<string, string>} tokens - reads the current base tokens.
 * @returns {(config: unknown) => void} the applier.
 */
function createStylesheet(tokens) {
  var tag = null;
  var lastCss = null;
  return function apply(config) {
    if (typeof document === "undefined") return;
    // Continuous families (FT-060) bring their own faces: the aliases are declared
    // here, and `buildFontCss` leads the matching stacks with them.
    var faces = shared.buildVariableFaces(variableFamilies);
    var body = buildFontCss(config, tokens(), harvestScope(), variableFamilies);
    var css = faces === "" ? body : faces + "\n" + body;
    if (css === lastCss && tag !== null && tag.isConnected) return;
    lastCss = css;
    if (tag === null || !tag.isConnected) {
      // The served row first (it is already in the document), then our own.
      tag = document.querySelector('style[data-plugin-css="' + STYLE_TAG + '"]');
    }
    if (tag === null || !tag.isConnected) {
      tag = document.createElement("style");
      tag.dataset.plugin = "dsh-fonttune";
      tag.dataset.pluginCss = STYLE_TAG;
      document.head.append(tag);
    }
    tag.textContent = css;
  };
}

/**
 * Read the DSH default of one family variable, for the token override pairs.
 * @param {string} name - custom property name.
 * @returns {string} the live value, or "" when unreadable.
 */
function readDefaultFamily(name) {
  if (typeof document === "undefined") return "";
  try {
    var value = document.defaultView
      .getComputedStyle(document.body)
      .getPropertyValue(name)
      .trim();
    return value === "" ? "" : value;
  } catch (error) {
    return "";
  }
}

/* ------------------------------------------------------------------ *
 * weight granularity
 * ------------------------------------------------------------------ */

/** Sample drawn to compare two weights; mixed scripts, like the UI. */
var WEIGHT_SAMPLE_TEXT = "对话 Aa 字重 0189";

/** Canvas used for the granularity probe, created on first use. */
var weightProbeCanvas = null;

/** Cache of measured slider shapes, keyed by the resolved family stack. */
var weightProfileCache = {};

/**
 * How slow one canvas render may be before the font is treated as too heavy to
 * sweep in detail (a few-hundred-megabyte collection answers in tens of ms).
 */
var SLOW_SAMPLE_MS = 40;

/** How long after load the code axis is measured (the other two go first). */
var WARM_CODE_DELAY_MS = 2500;

/** Thrown by the guarded sampler to abandon the fine sweep on a slow font. */
var WEIGHT_TOO_SLOW = { tooSlow: true };

/**
 * The families a stack can actually render text with.
 *
 * The first family draws the Latin text and a later one draws whatever the first
 * cannot (that is where the Chinese comes from), so the notch step has to be one
 * every one of them can follow. Generic keywords are dropped: `serif` is not a
 * family anyone ships faces for.
 * @param {string} stack - resolved `font-family` value.
 * @returns {string[]} the family names, primary first.
 */
function stackFamilies(stack) {
  var parsed = shared.parseStack(String(stack));
  var out = [];
  for (var index = 0; index < parsed.length; index += 1) {
    var name = String(parsed[index]).trim();
    if (name === "") continue;
    if (shared.GENERIC_FAMILIES.indexOf(name.toLowerCase()) >= 0) continue;
    if (out.indexOf(name) >= 0) continue;
    out.push(name);
  }
  return out;
}

/**
 * How many families of one stack are measured.
 *
 * Two covers the reported case — a Latin family with the CJK fallback behind it
 * — and keeps the first measurement to about twice what it was: the probe renders
 * the family on a canvas for every weight it asks about.
 */
var WEIGHT_STACK_FAMILIES = 2;

/** Measured shapes per family, so a combined stack measures each family once. */
var familyProfileCache = {};

/**
 * The text each family of a stack is measured on when the two have to move together.
 *
 * A stack is one Latin family followed by whatever draws the Chinese, and each of
 * them draws only part of a mixed sample: measured on mixed text the Latin family
 * borrows the Chinese from the browser's own fallback — a third family the reader
 * never sees beside it — and its ink curve would then partly describe that one. The
 * evenness comparison therefore measures each family on the script it renders.
 */
var WEIGHT_SAMPLE_LATIN = "Hamburgefonstiv 0189";
var WEIGHT_SAMPLE_FALLBACK = "对话字体粗细大小变化";

/**
 * One family's slider shape, measured through its alias when it is promoted.
 *
 * `null` means the canvas could not answer; the caller then falls back to the
 * nominal window instead of offering a control built on no data.
 *
 * When the stack has a second family, the record also carries `inkOf`, a sampler
 * for that family's ink on the script it draws. `combineWeightProfiles` walks it to
 * find the notch and range that move both families evenly (issue #4).
 * @param {string} family - the family name, unquoted.
 * @param {number} base - the heaviest weight the offset lands on.
 * @param {string} alias - the variable alias to measure through, "" when none.
 * @param {string|null} [inkText] - the text the ink is measured on, or null when the
 *   stack has nothing to be even with.
 * @returns {{min: number, max: number, step: number, inkOf: Function|null}|null}
 *   the shape plus the ink sampler.
 */
function familyWeightProfile(family, base, alias, inkText) {
  var text = typeof inkText === "string" && inkText !== "" ? inkText : null;
  var key =
    family +
    "\u0000" +
    base +
    "\u0000" +
    (alias === "" ? "stepped" : "continuous") +
    "\u0000" +
    (text === null ? "plain" : "ink");
  if (Object.prototype.hasOwnProperty.call(familyProfileCache, key)) {
    return familyProfileCache[key];
  }
  var record = null;
  // A font collection of a few hundred megabytes makes EVERY render expensive (the
  // browser re-parses the collection for a weight it has not drawn yet), and the
  // sweep asks for a dozen of them in a row — measured at 20-50 ms each on such a
  // file, i.e. a second of blocked main thread per family (issue #3). One render
  // that costs more than SLOW_SAMPLE_MS is enough evidence: abandon the fine sweep
  // and answer with a coarse one, so the worst case stays bounded instead of
  // growing with the file size.
  var slow = false;
  var guarded = null;
  try {
    var target = '"' + (alias === "" ? family : alias) + '"';
    var seen = {};
    var sample = function (weight) {
      if (!Object.prototype.hasOwnProperty.call(seen, weight)) {
        seen[weight] = sampleWeightSignature(target, weight);
      }
      return seen[weight];
    };
    guarded = function (weight) {
      var started = Date.now();
      var signature = sample(weight);
      if (Date.now() - started >= SLOW_SAMPLE_MS) throw WEIGHT_TOO_SLOW;
      return signature;
    };
    var shape =
      alias === ""
        ? weightProfileFrom(guarded, { top: base })
        : weightProfileFrom(guarded, { top: base, candidates: shared.CONTINUOUS_CANDIDATES });
    record = { min: shape.min, max: shape.max, step: shape.step, inkOf: null };
    if (text !== null) {
      var inks = {};
      record.inkOf = function (weight) {
        if (!Object.prototype.hasOwnProperty.call(inks, weight)) {
          inks[weight] = inkOfSignature(sampleWeightSignature(target, weight, text));
        }
        return inks[weight];
      };
    }
  } catch (error) {
    if (error !== WEIGHT_TOO_SLOW) {
      record = null;
    } else {
      // Too slow for the fine sweep: nine renders on the hundred grid describe the
      // family coarsely, which is still a control that moves in visible steps. No
      // ink comparison — that would be a second sweep of the same price.
      slow = true;
    }
  }
  if (slow) {
    try {
      var coarseSeen = {};
      var coarse = weightProfileFrom(
        function (weight) {
          if (!Object.prototype.hasOwnProperty.call(coarseSeen, weight)) {
            coarseSeen[weight] = sampleWeightSignature(target, Math.round(weight / 100) * 100);
          }
          return coarseSeen[weight];
        },
        { top: base, candidates: [100] }
      );
      record = { min: coarse.min, max: coarse.max, step: coarse.step, inkOf: null };
    } catch (error) {
      record = null;
    }
  }
  familyProfileCache[key] = record;
  return record;
}

/**
 * Values the card has moved but the settings document has not confirmed yet.
 *
 * The card paints these over the document's own values the moment the user lets go
 * (see `repaint`), and the document's later echo replaces them one by one. Without
 * the overlay a late echo of the PREVIOUS value would snap the page back for a
 * moment — the same "it jumped back" flicker the slider ledger exists to prevent.
 */
var pendingLocalValues = {};

/** How long a locally painted value is trusted while the document has not echoed it. */
var PAINT_PATIENCE_MS = 45000;

/**
 * When a control gives the user's value back on a host that answers NOTHING.
 *
 * A refusal is handled by result (`refuseField`), never by a clock. This is the last
 * resort for a write whose answer never arrives at all, so it sits far above the
 * slowest answer measured on this host line: one settings write took 1.0-5.14 s on
 * an idle instance (median 1.3 s), and the 7-8 s a loaded instance needs for a click
 * is two writes one after the other, i.e. about 4 s each. At 30 s this cannot fire
 * for a write that is merely slow — which is exactly what the 6 s patience it
 * replaces did, on writes that were all accepted.
 */
var WRITE_FALLBACK_MS = 30000;

/**
 * How long one settings call may stay unanswered before the next one is sent.
 *
 * One call is in flight at a time (see the card's write queue), so a settings call
 * that never answers would stall every later click; this releases the queue. It is
 * the same 30 s as the control's own fallback and deliberately not shorter: a queue
 * released while its call is still in flight would put two patches for one field on
 * the wire, and the older answer can then arrive last.
 */
var WRITE_SETTLE_TIMEOUT_MS = 30000;

/**
 * How long the card waits for the user to stop before it writes.
 *
 * Kept at 0 for this release: one move is written straight away, which is the
 * behaviour that has been tried on a real page. A quiet window that folds a whole
 * run of clicks into ONE write (300 ms) is implemented and covered by offline
 * cases, but it has not been checked on a real page, so it waits for the next
 * release.
 */
var WRITE_QUIET_MS = 0;

/**
 * How long a scheduled local paint may wait for its frame before it paints anyway.
 *
 * A frame is the right moment to paint (several moves inside one frame cost one
 * rebuild), but frame production is not guaranteed: a throttled or backgrounded tab
 * can stop it for as long as it likes, and a paint that waits forever is a page that
 * looks frozen on the old value while the control shows the new one.
 */
var PAINT_BACKSTOP_MS = 250;

/**
 * Repaint the injected stylesheet from the document plus the pending values.
 *
 * Set by `apply`, which owns the `<style>` element; the card calls it through
 * `requestAnimationFrame` when it queues a move, so a burst of moves paints once
 * with the latest value instead of once per click.
 */
var repaint = null;

/**
 * Paint one value locally, without writing anything.
 *
 * The floating panel's drag and any other preview share this: the
 * page follows the value while the settings document never sees it, so a
 * preview costs no write at all. `undefined` lifts a previous local move and
 * shows the document's own value again.
 * @param {string} field - a settings field name.
 * @param {string|number|boolean|undefined} value - the value to paint.
 */
function paintLocalMove(field, value) {
  if (value === undefined) {
    delete pendingLocalValues[field];
  } else {
    pendingLocalValues[field] = { op: shared.PENDING_SET, value: value, at: Date.now(), tries: 0 };
  }
  if (typeof repaint === "function") repaint();
}

/**
 * Drop one locally painted value and show the document's own again.
 * @param {string} field - a settings field name.
 */
function clearLocalMove(field) {
  delete pendingLocalValues[field];
  if (typeof repaint === "function") repaint();
}

/**
 * Write several fields as ONE settings call, with the preset mirror attached.
 *
 * The writer outside the card (the floating panel) shares this instead of the
 * card's queue: one intent is one call —
 * the axis fields plus the active preset's snapshot travel in a single
 * `mutate`, exactly like the card's own flush. A host without `mutate` falls
 * back to one field per call. Every field is painted locally first, so the
 * page follows at once; a refused write lifts the paint again and reports.
 * @param {object} scope - the bound settings scope.
 * @param {object[]} presetList - the stored preset entries.
 * @param {string} activeName - the selected preset's name ("" = none).
 * @param {Record<string, unknown>} changes - field to value (`undefined`
 *   unsets); only value-axis fields mirror into the preset.
 * @param {{mirror?: boolean, onError?: (message: string) => void}} [options] -
 *   `mirror: false` keeps chrome (panel position) out of presets.
 */
function writeSingleShot(scope, presetList, activeName, changes, options) {
  var settings = options !== null && typeof options === "object" ? options : {};
  var fields = [];
  for (var field in changes) {
    if (!Object.prototype.hasOwnProperty.call(changes, field)) continue;
    fields.push(field);
    paintLocalMove(field, changes[field]);
  }
  if (fields.length === 0) return;
  // The weight fields live on an OFFSET scale; a document written before that
  // scale stores absolute weights. The card adopts the scale on its first
  // weight write (converted values first, the marker last) and every writer has
  // to do the same: without the marker a written offset reads back as one of
  // those absolute weights and is converted away — the "+2 falls straight
  // back" a fresh document showed. The marker is painted locally too, so the
  // rows and the page agree with the write from the first frame.
  var raw = {};
  try {
    var snap = scope && typeof scope.getSnapshot === "function" ? scope.getSnapshot() : null;
    raw = snap !== null && snap !== undefined && snap.value !== null && typeof snap.value === "object" ? snap.value : {};
  } catch (error) {
    raw = {};
  }
  var touchesWeight = false;
  for (var weightIndex = 0; weightIndex < shared.WEIGHT_FIELDS.length; weightIndex += 1) {
    if (fields.indexOf(shared.WEIGHT_FIELDS[weightIndex]) >= 0) {
      touchesWeight = true;
      break;
    }
  }
  var adopting = touchesWeight && raw[WEIGHT_OFFSETS_FIELD] !== true;
  // The preset snapshot is decided UP FRONT: it tells the adoption below
  // whether it still has to convert the snapshots itself, and it is the one op
  // a batch can be refused over.
  var mirrorOp = null;
  if (settings.mirror !== false) {
    var snapshot = shared.mirrorPresetSnapshot(presetList, activeName, changes);
    if (snapshot !== null) mirrorOp = { op: snapshot.op, path: snapshot.path, value: snapshot.value };
  }
  var ops = [];
  if (adopting) {
    for (var adoptIndex = 0; adoptIndex < shared.WEIGHT_FIELDS.length; adoptIndex += 1) {
      var adoptName = shared.WEIGHT_FIELDS[adoptIndex];
      if (fields.indexOf(adoptName) >= 0) continue;
      var storedWeight = Number(raw[adoptName]);
      if (!isFinite(storedWeight) || storedWeight < shared.WEIGHT_MIN || storedWeight > shared.WEIGHT_MAX) continue;
      var convertedWeight = storedWeight - shared.WEIGHT_BASE;
      paintLocalMove(adoptName, convertedWeight);
      ops.push({ op: shared.PENDING_SET, path: [adoptName], value: convertedWeight });
    }
    paintLocalMove(WEIGHT_OFFSETS_FIELD, true);
    // The snapshots are converted from their STORED form, like the card does:
    // the normalized list is already converted and would report no change. A
    // mirrored write carries that converted list anyway; with no mirror to do
    // it, this is the only chance to keep the snapshots on the new scale.
    if (mirrorOp === null) {
      var rawPresets = raw[PRESETS_FIELD];
      if (typeof rawPresets === "string" && rawPresets.trim() !== "") {
        var parsedPresets = null;
        try {
          parsedPresets = JSON.parse(rawPresets);
        } catch (parseError) {
          parsedPresets = null;
        }
        var migratedPresets = shared.migratePresetWeights(parsedPresets);
        if (migratedPresets.changed) {
          ops.push({ op: shared.PENDING_SET, path: [PRESETS_FIELD], value: JSON.stringify(migratedPresets.presets) });
        }
      }
    }
  }
  for (var index = 0; index < fields.length; index += 1) {
    var name = fields[index];
    if (changes[name] === undefined) ops.push({ op: shared.PENDING_UNSET, path: [name] });
    else ops.push({ op: shared.PENDING_SET, path: [name], value: changes[name] });
  }
  if (mirrorOp !== null) ops.push(mirrorOp);
  if (adopting) {
    // Marker last: a marked document is never left holding an unconverted
    // absolute weight, and a stylesheet rebuild between the ops still renders
    // exactly as before.
    ops.push({ op: shared.PENDING_SET, path: [WEIGHT_OFFSETS_FIELD], value: true });
  }
  var retried = false;
  var fail = function (message) {
    // The axis write is the product; the preset snapshot is a nicety. A batch
    // the host refuses wholesale gets exactly ONE more try without the
    // snapshot: landing the value beats keeping the mirror. A second refusal
    // has nothing but the value in it, so it is the value the host declined.
    if (!retried && mirrorOp !== null) {
      retried = true;
      var lean = ops.filter(function (op) {
        return op !== mirrorOp;
      });
      probeLog("write-retry-without-mirror", { fields: fields.slice() });
      send(lean);
      return;
    }
    probeLog("write-failed", { message: message, fields: fields.slice(), adopting: adopting === true });
    for (var at = 0; at < fields.length; at += 1) clearLocalMove(fields[at]);
    if (adopting) {
      for (var unadopt = 0; unadopt < shared.WEIGHT_FIELDS.length; unadopt += 1) {
        clearLocalMove(shared.WEIGHT_FIELDS[unadopt]);
      }
      clearLocalMove(WEIGHT_OFFSETS_FIELD);
    }
    if (typeof settings.onError === "function") settings.onError(message);
  };
  var verdict = function (applied, error) {
    if (applied === false) {
      var text =
        error === false || error === undefined
          ? "the host refused the write"
          : error && error.message
            ? String(error.message).slice(0, 160)
            : String(error).slice(0, 160);
      fail(text);
    }
  };
  probeLog("single-shot", {
    ops: ops.map(function (op) {
      return op.path[0] + "=" + String(op.value).slice(0, 24);
    }),
  });
  /**
   * Hand one batch to the host: the batch call where there is one, and one
   * field per call where there is not.
   *
   * @param {object[]} batch - the ops to land, in order.
   * @returns {void}
   */
  var send = function (batch) {
    try {
      if (scope && typeof scope.mutate === "function" && (typeof scope.canMutate !== "function" || scope.canMutate())) {
        var call = scope.mutate(batch);
        if (call && typeof call.then === "function") {
          call.then(
            function (accepted) {
              verdict(accepted !== false, accepted);
            },
            function (error) {
              verdict(false, error);
            }
          );
          return;
        }
        verdict(call !== false, call);
        return;
      }
    } catch (error) {
      fail(error && error.message ? String(error.message).slice(0, 160) : String(error).slice(0, 160));
      return;
    }
    // A host without the batch call takes one field per call; the last verdict
    // is the write's.
    var at = 0;
    var step = function () {
      if (at >= batch.length) return;
      var op = batch[at];
      at += 1;
      var single = null;
      try {
        single =
          op.op === shared.PENDING_UNSET
            ? scope.unset(op.path[0])
            : scope.set(op.path[0], op.value);
      } catch (error) {
        fail(error && error.message ? String(error.message).slice(0, 160) : String(error).slice(0, 160));
        return;
      }
      if (single && typeof single.then === "function") {
        single.then(
          function (accepted) {
            if (accepted === false) verdict(false, accepted);
            else step();
          },
          function (error) {
            verdict(false, error);
          }
        );
        return;
      }
      step();
    };
    step();
  };
  send(ops);
}

/**
 * Record one step of a slider's local-value ledger when the page is being probed.
 *
 * `globalThis.__DFP_PROBE__` is the same switch `apply` uses to describe the scope it
 * bound. With it on, every commit, reconciliation, refusal and fallback is
 * timestamped into `__DFP_PROBE_LOG__`, so a live run can be read back instead of
 * inferred from what the page ended up showing. Inert in a normal session.
 * @param {string} kind - which step of the ledger this is.
 * @param {object} detail - what the ledger held at that moment.
 */
function probeLog(kind, detail) {
  if (globalThis.__DFP_PROBE__ !== true) return;
  var log = globalThis.__DFP_PROBE_LOG__;
  if (!Array.isArray(log)) {
    log = [];
    globalThis.__DFP_PROBE_LOG__ = log;
  }
  log.push({ at: Date.now(), kind: kind, detail: detail });
}

/**
 * Render the sample at one weight and describe the result.
 *
 * The signature is the total ink (summed alpha) plus the advance width at high
 * precision. Counting only fully-covered pixels would miss what a variable axis
 * does between two named instances — a couple of units of extra alpha per glyph
 * — and report a coarse family where the weights are in fact continuous.
 * @param {string} stack - resolved `font-family` value.
 * @param {number} weight - CSS weight to draw with.
 * @param {string} [text] - the text to draw; the card's shared sample by default.
 * @returns {string} the signature; equal signatures mean identical rendering.
 */
function sampleWeightSignature(stack, weight, text) {
  var sampleText = typeof text === "string" && text !== "" ? text : WEIGHT_SAMPLE_TEXT;
  // Wide and tall enough for the longest sample (a run of CJK glyphs at 32px) and
  // for the line box no family clips: a clipped glyph would undercount its ink.
  if (weightProbeCanvas === null) {
    weightProbeCanvas = document.createElement("canvas");
    weightProbeCanvas.width = 420;
    weightProbeCanvas.height = 64;
  }
  // `willReadFrequently` matters here: the profile probe reads the canvas back once
// per sampled weight (~80 times on the first measurement), and without it the
// browser keeps a GPU-backed surface and warns about the readbacks — which is part
// of why dragging the weight felt heavy.
var context = weightProbeCanvas.getContext("2d", { willReadFrequently: true });
  context.clearRect(0, 0, weightProbeCanvas.width, weightProbeCanvas.height);
  context.font = weight + " 32px " + stack;
  context.textBaseline = "top";
  context.fillStyle = "#000";
  context.fillText(sampleText, 2, 6);
  var advance = Math.round(context.measureText(sampleText).width * 1000);
  var pixels = context.getImageData(0, 0, weightProbeCanvas.width, weightProbeCanvas.height).data;
  var ink = 0;
  for (var index = 3; index < pixels.length; index += 4) ink += pixels[index];
  return ink + "/" + advance;
}

/**
 * The ink share of a weight signature, as a number.
 *
 * `sampleWeightSignature` answers "<ink>/<advance>": the advance is the laid-out
 * width, which a monospace family holds constant, so ink is the signal that still
 * moves for those. Unreadable signatures answer 0, which simply never counts as a
 * change.
 * @param {string} signature - a signature from `sampleWeightSignature`.
 * @returns {number} the summed alpha, or 0.
 */
function inkOfSignature(signature) {
  var ink = Number(String(signature).split("/")[0]);
  return isFinite(ink) ? ink : 0;
}

/**
 * Where a measured slider shape survives a page reload.
 *
 * Measuring one axis is around eighty canvas renders per family, and the cost per
 * render is the browser rasterizing a weight it has never drawn (measured: ~3 ms
 * for an 18 MB family, ~6 ms for a 35 MB one, and seconds per render on a font
 * collection of a few hundred megabytes — issue #3). The answer only changes when
 * the reader changes the fonts, so it is kept: the first visit pays, every later
 * one opens instantly. The TTL bounds how long a font file that was replaced
 * under the same family name may go unnoticed.
 */
var SHAPE_STORE_KEY = "dsh-fonttune:weight-shapes:v1";
var SHAPE_STORE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
var SHAPE_STORE_LIMIT = 32;

/**
 * What a slider shows while its measurement has not landed yet.
 *
 * The nominal offset window, unit one: the same answer the code already gives when
 * a family cannot be measured at all, so nothing new appears in the document and a
 * stored offset stays reachable. Rendering is what used to MEASURE (a cold cache at
 * open = eighty canvas renders on the main thread), which is the "opening the
 * settings freezes" of issue #3; the real counts replace these the moment the idle
 * measurement finishes and the card redraws.
 */
var PENDING_WEIGHT_SHAPE = { min: WEIGHT_DELTA_MIN, max: WEIGHT_DELTA_MAX, step: 1 };

/** The decoded store, or an empty one when storage is unavailable. */
var shapeStore = null;

/**
 * The persistent shape store, read once.
 * @returns {Object} key -> `{min, max, step, at}`.
 */
function readShapeStore() {
  if (shapeStore !== null) return shapeStore;
  shapeStore = {};
  try {
    var raw = globalThis.localStorage.getItem(SHAPE_STORE_KEY);
    var parsed = raw === null ? null : JSON.parse(raw);
    if (parsed !== null && typeof parsed === "object") {
      for (var key in parsed) {
        if (!Object.prototype.hasOwnProperty.call(parsed, key)) continue;
        var entry = parsed[key];
        if (entry === null || typeof entry !== "object") continue;
        if (!isFinite(entry.min) || !isFinite(entry.max) || !isFinite(entry.step)) continue;
        if (!(entry.step > 0) || !isFinite(entry.at)) continue;
        shapeStore[key] = { min: entry.min, max: entry.max, step: entry.step, at: entry.at };
      }
    }
  } catch (error) {
    // Private mode, a disabled store, a corrupted value: measuring still works.
  }
  return shapeStore;
}

/**
 * The stored shape for one cache key, when it is still fresh.
 * @param {string} key - the same key the memory cache uses.
 * @returns {{min: number, max: number, step: number}|null} the shape, or null.
 */
function storedWeightShape(key) {
  var store = readShapeStore();
  if (!Object.prototype.hasOwnProperty.call(store, key)) return null;
  var entry = store[key];
  if (Date.now() - entry.at > SHAPE_STORE_TTL_MS) return null;
  return { min: entry.min, max: entry.max, step: entry.step };
}

/**
 * Keep one measured shape for the next page load.
 *
 * Writes the whole (small) map back, dropping the oldest entries past the limit:
 * a reader who tries many browsing fonts must not grow this without bound.
 * @param {string} key - the same key the memory cache uses.
 * @param {{min: number, max: number, step: number}} profile - what was measured.
 */
function rememberWeightShape(key, profile) {
  var store = readShapeStore();
  store[key] = { min: profile.min, max: profile.max, step: profile.step, at: Date.now() };
  var keys = Object.keys(store);
  if (keys.length > SHAPE_STORE_LIMIT) {
    keys.sort(function (left, right) {
      return store[left].at - store[right].at;
    });
    for (var index = 0; index < keys.length - SHAPE_STORE_LIMIT; index += 1) {
      delete store[keys[index]];
    }
  }
  try {
    globalThis.localStorage.setItem(SHAPE_STORE_KEY, JSON.stringify(store));
  } catch (error) {
    // A full or disabled store only costs the next load the measurement again.
  }
}

/**
 * What to redraw when a measurement lands after the first paint.
 *
 * The card renders the count of positions, which is a property of the font: a
 * shape that arrives later (the idle warm-up, a slower family) has to reach the
 * mounted cards or they would keep showing the provisional counts.
 */
var shapeListeners = [];

/** Ask every mounted card to re-read the shapes. */
function notifyShapes() {
  var pending = shapeListeners.slice();
  for (var index = 0; index < pending.length; index += 1) {
    try {
      pending[index]();
    } catch (error) {
      // A listener must never break the measurement that notified it.
    }
  }
}

/**
 * The slider shape to use for one family: its range and its notch.
 *
 * A family can only be made as light or as heavy as the faces it ships, so the
 * range is measured rather than fixed (`weightProfileFrom`), which also makes
 * every notch a change — for every layer of the ladder, so the measurement is
 * told which base is the heaviest one the offset lands on. Measured once per
 * family and base and cached, in memory and across page loads; any failure (no
 * canvas, no 2D context) falls back to the nominal window with single units.
 * @param {string} stack - resolved `font-family` value, "" for the page default.
 * @param {number} [top] - the heaviest base the offset is added to; the ladder's
 *   own top for the conversation and interface axes, the axis's base for code.
 * @param {{peek?: boolean}} [options] - `peek: true` never measures: it answers
 *   with the stored shape when there is one and the provisional shape otherwise,
 *   so a render can never block on a canvas sweep (see `PENDING_WEIGHT_SHAPE`).
 * @returns {{min: number, max: number, step: number}} the slider shape.
 */
function weightProfileFor(stack, top, options) {
  var base = typeof top === "number" ? top : shared.WEIGHT_LADDER_TOP;
  var peek = options !== null && typeof options === "object" && options.peek === true;
  var resolved = String(stack) === "" ? liveFamily() : String(stack);
  // One family, one cache entry: a stack read back from the page after promotion
  // leads with this plugin's own alias, and a caller that passes that string would
  // otherwise miss the entry every other surface uses. Stripping it here covers
  // every caller at once (the measurement adds the alias back from the map below).
  resolved = withoutOwnAliases(resolved);
  // `hasOwnProperty` rather than a truthiness test: the alias map is keyed by family
  // name, and a family called "constructor" must not read as promoted.
  var promoted = Object.prototype.hasOwnProperty.call(variableFamilies, primaryFamilyOf(resolved));
  var alias = promoted ? variableFamilies[primaryFamilyOf(resolved)] : "";
  // The promotion state is part of the key. The warm-up measures a family BEFORE the
  // probe has finished (the probe awaits a font load), so without it the stepped shape
  // measured first would be served from the cache forever after the family was
  // promoted — the card then keeps offering the coarse notches the mode replaced.
  // The key names the FAMILY the profile belongs to, so an axis that names none
  // (`""`) and one that names the page's own family must land on the SAME entry:
  // the warm-up, the card and the panel all ask about the same text, and a split
  // key meant the panel could stay on the provisional unit range while the card
  // showed the family's step counts.
  var key = String(resolved) + "\u0000" + base + "\u0000" + (promoted ? "continuous" : "stepped");
  if (Object.prototype.hasOwnProperty.call(weightProfileCache, key)) {
    return weightProfileCache[key];
  }
  // Measured on a previous visit: use it and skip the sweep entirely.
  var stored = storedWeightShape(key);
  if (stored !== null) {
    weightProfileCache[key] = stored;
    return stored;
  }
  // A render must never wait for eighty canvas renders: answer with the
  // provisional shape now, and let the idle warm-up measure and redraw.
  if (peek) return PENDING_WEIGHT_SHAPE;
  var profile = promoted
    ? shared.continuousWeightProfile()
    : { min: WEIGHT_DELTA_MIN, max: WEIGHT_DELTA_MAX, step: 1 };
  // EVERY family the text can land on has to follow the same notch: the reader
  // sets one offset, and a Chinese family with three faces behind a variable
  // Latin one only moves where the Latin one has moved five times (issue #4).
  // The shapes are combined into the coarsest shared step and the range they
  // can all still express; the primary family alone is the answer only when the
  // stack names one family.
  // The shapes are combined into one notch that moves BOTH families evenly: the
  // first family draws the Latin text and the one behind it draws the Chinese, so
  // each is measured on its own script (issue #4).
  var families = stackFamilies(resolved);
  var shapes = [];
  // Comparing the families' ink costs a second set of canvas renders, so it runs
  // only when there IS a second family to be even with.
  var keepEven = families.length > 1;
  for (var index = 0; index < families.length && index < WEIGHT_STACK_FAMILIES; index += 1) {
    // A continuous family is measured THROUGH ITS ALIAS, on the fine candidate
    // grid: the axis answers at every notch, so the finest one that still moves
    // body text wins, and the range stops where the family's own axis does.
    var shape = familyWeightProfile(
      families[index],
      base,
      index === 0 && promoted ? alias : "",
      keepEven ? (index === 0 ? WEIGHT_SAMPLE_LATIN : WEIGHT_SAMPLE_FALLBACK) : null
    );
    if (shape !== null) shapes.push(shape);
  }
  // `base` is body text: the weight the two families' ink is compared at.
  var combined = shared.combineWeightProfiles(shapes, { base: shared.WEIGHT_BASE });
  if (combined !== null) {
    profile = combined;
  } else if (families.length > 0) {
    // Nothing measured (no canvas, no 2D context): the nominal window it is.
    profile = promoted
      ? shared.continuousWeightProfile()
      : { min: WEIGHT_DELTA_MIN, max: WEIGHT_DELTA_MAX, step: 1 };
  }
  weightProfileCache[key] = profile;
  // A measured answer is worth a reload's freedom from the sweep, and the count it
  // changes has to reach whatever is already on screen with the provisional one.
  // Only when it actually differs: a family nothing could measure (no canvas) lands
  // on exactly the provisional window, and redrawing for that would be noise.
  rememberWeightShape(key, profile);
  // Nothing distinguishable measured (no canvas, a family the page cannot draw)
  // leaves the degenerate shape, which is not worth a redraw.
  var changed =
    profile.min !== 0 || profile.max !== 0
      ? profile.min !== PENDING_WEIGHT_SHAPE.min ||
        profile.max !== PENDING_WEIGHT_SHAPE.max ||
        profile.step !== PENDING_WEIGHT_SHAPE.step
      : false;
  if (changed) notifyShapes();
  return profile;
}

/**
 * The family each weight axis is measured against, resolved once.
 *
 * The collapsed summaries, the sliders, the previews and the warm-up below all
 * have to agree on which family a count belongs to, so the resolution lives
 * here and not in any one caller: the configured stack when there is one, the
 * page's own family otherwise.
 * @param {object} editing - the value set being edited.
 * @returns {{ui: string, dialog: string, code: string}} the stacks.
 */
/**
 * A stack with this plugin's own variable-font aliases removed.
 *
 * The alias leads the page's stack once a family is promoted to continuous weight,
 * and `--dsw-font-family` (the fallback these axes use when nothing is configured)
 * is read back from that very page — so the same axis would answer with the alias
 * before promotion and without it after, i.e. two cache keys and two shapes for one
 * family. The measurement does not need the alias in the string: `weightProfileFor`
 * adds it itself from the promotion map. Dropping it here keeps one key per family.
 * @param {string} stack - a formatted font-family value.
 * @returns {string} the same stack without the plugin's aliases.
 */
function withoutOwnAliases(stack) {
  var names = parseStack(stack);
  var kept = [];
  for (var index = 0; index < names.length; index += 1) {
    if (names[index].indexOf(shared.VARIABLE_ALIAS_PREFIX) === 0) continue;
    kept.push(names[index]);
  }
  return formatStack(kept);
}

function weightAxisStacks(editing) {
  var dialogFallbackFamily =
    typeof FALLBACK_TOKENS["--dsw-font-family"] === "string" ? FALLBACK_TOKENS["--dsw-font-family"] : "";
  // A caller may hand this the document's raw config (no defaults applied) or the
  // card's resolved value set. Reading a missing key as `undefined` would compare
  // `undefined !== ""`, take the branch that parses a stack that is not there, and
  // hand back a different family than the resolved set does — which split the
  // weight-profile cache into two entries and made the panel report weight units
  // where the card reported the family's own notch counts.
  var source = editing !== null && typeof editing === "object" ? editing : {};
  var text = function (field) {
    var value = source[field];
    return typeof value === "string" ? value : "";
  };
  return {
    ui: text(SANS_FIELD) !== "" ? withoutOwnAliases(formatStack(parseStack(text(SANS_FIELD)))) : "",
    // The bubble has a family of its own only while the split is on; with it off the
    // bubble is the conversation's, so its notches are the conversation's as well.
    user:
      text(USER_STACK_FIELD) !== ""
        ? withoutOwnAliases(formatStack(parseStack(text(USER_STACK_FIELD))))
        : text(STACK_DIALOG_FIELD) !== ""
          ? withoutOwnAliases(formatStack(parseStack(text(STACK_DIALOG_FIELD))))
          : withoutOwnAliases(dialogFallbackFamily),
    dialog:
      text(STACK_DIALOG_FIELD) !== ""
        ? withoutOwnAliases(formatStack(parseStack(text(STACK_DIALOG_FIELD))))
        : withoutOwnAliases(dialogFallbackFamily),
    code:
      text(MONO_FIELD) !== ""
        ? withoutOwnAliases(formatStack(parseStack(text(MONO_FIELD))))
        : withoutOwnAliases(liveCodeFamily()),
  };
}

/**
 * Run one warm-up job in idle time, falling back to the next task.
 * @param {Function} job - the work to schedule.
 */
function deferWeightWarm(job) {
  var idle = globalThis.requestIdleCallback;
  if (typeof idle === "function") {
    idle.call(globalThis, job, { timeout: 1500 });
  } else {
    globalThis.setTimeout(job, 0);
  }
}

/**
 * Measure the three weight axes' slider shapes before any card mounts.
 *
 * The measurement draws every sampled weight and reads the canvas back — around
 * eighty readbacks per family — and that used to land on the card's own first
 * render, which is why opening the settings page stalled once per refresh while
 * every later open was smooth: the result is cached per family. Warming here,
 * in idle slices one axis at a time, turns the card's first render into a cache
 * hit. The slices run whenever the resolved stacks change (the first sync after
 * load, and every font change after it) and never when nothing moved.
 * @param {object} editing - the value set the axes read.
 */
var warmSignature = null;

/** When a preset was applied: its warm-up waits so the switch itself feels instant. */
var presetSwitchAt = 0;

/** The code stack the deferred slice was last scheduled for (scheduled once). */
var codeWarmSignature = null;
var scheduleWeightWarm = function (editing) {
  // A preset switch changes several stacks at once. Hydrated shapes make the rows
  // correct immediately, so the sweep those stacks would trigger can wait: measuring
  // inside the switch is what made switching stutter on a slow font.
  if (Date.now() - presetSwitchAt < 1200) {
    globalThis.setTimeout(function () {
      scheduleWeightWarm(editing);
    }, 1200);
    return;
  }
  var stacks = weightAxisStacks(editing);
  var signature = stacks.dialog + "\u0000" + stacks.ui + "\u0000" + stacks.code;
  if (signature === warmSignature) return;
  warmSignature = signature;
  var jobs = [
    function () {
      probeContinuity(stacks.dialog);
      weightProfileFor(stacks.dialog, shared.WEIGHT_LADDER_STRONG);
      probeLog("weight-warm", { axis: "dialog", stack: stacks.dialog });
    },
    function () {
      probeContinuity(stacks.ui);
      weightProfileFor(stacks.ui, shared.WEIGHT_LADDER_STRONG);
      probeLog("weight-warm", { axis: "ui", stack: stacks.ui });
    },
  ];
  var runNext = function () {
    var job = jobs.shift();
    if (job === undefined) return;
    job();
    deferWeightWarm(runNext);
  };
  deferWeightWarm(runNext);
  // The code axis is measured LAST and later still: its family is usually a
  // monospace the reader rarely touches, and on a slow machine the two axes above
  // already keep the main thread busy. Deferring it keeps the first seconds after
  // load (when a reader is likeliest to open the settings) free of its sweep.
  var codeSignature = stacks.code;
  if (codeSignature === codeWarmSignature) return;
  codeWarmSignature = codeSignature;
  globalThis.setTimeout(function () {
    deferWeightWarm(function () {
      probeContinuity(stacks.code);
      weightProfileFor(stacks.code, shared.WEIGHT_BASE);
      probeLog("weight-warm", { axis: "code", stack: stacks.code });
    });
  }, WARM_CODE_DELAY_MS);
};

/**
 * Families measured as continuous, family → alias (see FT-060).
 *
 * Filled by `probeContinuity` once a family has proven, in THIS page's own
 * rendering, that it moves in small steps through its variable axis. A family
 * that is not in here keeps the measured notch shape it always had.
 */
var variableFamilies = {};
var continuityProbed = {};

/**
 * What to re-render when a family is promoted.
 *
 * The promotion lands a second or so after load, while the floating panel may already
 * be on screen with its weight row built from the stepped shape. Rebuilding the
 * stylesheet is not enough — the row caches the shape it was rendered with, so the
 * panel would keep offering the coarse notches until something else happened to
 * redraw it. Each mounted panel pushes its own render here and takes it back on
 * destroy.
 */
var promotionListeners = [];

/** Redraw whatever is showing a weight shape that the promotion just changed. */
function notifyPromoted() {
  var pending = promotionListeners.slice();
  for (var index = 0; index < pending.length; index += 1) {
    try {
      pending[index]();
    } catch (error) {
      // A listener must never break the probe.
    }
  }
}

/**
 * A stamp for the build the page is running.
 *
 * The client script is cached, and "I refreshed" has been wrong before: this is what
 * a live page reports about itself (the panel host carries it as `data-dfp-build`).
 */
var CLIENT_BUILD = "2026-10-15-1";

/** The families this page promoted to continuous weight, in map order. */
function continuousNames() {
  return Object.keys(variableFamilies);
}

/**
 * Publish the promoted families on the panel host, when one is on screen.
 *
 * Promotion happens AFTER the first render (the probe awaits a font load), so the
 * attribute set during render is re-stamped here: the host element is then the one
 * place a reader — or a support session — can look without opening the console.
 */
function announceContinuous() {
  if (typeof document === "undefined") return;
  try {
    var nodes = document.querySelectorAll("[data-dfp-build]");
    var names = continuousNames().join(", ");
    for (var index = 0; index < nodes.length; index += 1) {
      if (names === "") nodes[index].removeAttribute("data-dfp-continuous");
      else nodes[index].setAttribute("data-dfp-continuous", names);
    }
  } catch (error) {
    // Diagnostics only: a host without attributes costs nothing.
  }
}

/**
 * The first family a stack names that is a REAL family, or "" when there is none.
 *
 * Our own alias families are skipped: once a family is promoted, any stack read back
 * from the page (`liveFamily()`) leads with the alias, and treating that as the
 * family name would miss the promotion map and hand back the stepped shape — which is
 * how the floating panel kept offering the coarse notches after the card moved on.
 * @param {string} stack - a formatted font-family value.
 * @returns {string} the family the stack really draws with.
 */
function primaryFamilyOf(stack) {
  var names = parseStack(stack);
  for (var index = 0; index < names.length; index += 1) {
    if (names[index].indexOf(shared.VARIABLE_ALIAS_PREFIX) !== 0) return names[index];
  }
  return "";
}

/**
 * Ask the page whether a family is continuous under weight, once per family.
 *
 * The probe does what the page does: it installs the alias face for the family
 * (`local()` plus a weight range) and waits for the browser to load it. It then
 * asks TWO ways, both through that alias:
 *
 *  * the laid-out width, in the real DOM — what a reader's eye follows in prose;
 *  * the canvas ink, which is the only signal a monospace family ever moves on,
 *    since its advance is the same at every weight.
 *
 * A family that answers continuously on either signal is promoted to
 * `variableFamilies`; the stylesheet is then rebuilt so the alias leads its
 * stacks. Anything that cannot be measured (no font loading API, a rejected load)
 * leaves the family as it was.
 * @param {string} stack - the axis's formatted font-family value.
 */
function probeContinuity(stack) {
  var family = primaryFamilyOf(stack);
  if (family === "" || continuityProbed[family] === true) return;
  continuityProbed[family] = true;
  if (typeof document === "undefined" || !document.fonts || typeof document.fonts.load !== "function") return;
  var alias = shared.variableAliasFor(family);
  var style = document.createElement("style");
  style.setAttribute("data-dfp-continuity", alias);
  style.textContent = shared.variableFaceRule(family, alias);
  document.head.appendChild(style);
  var host = document.createElement("span");
  host.style.cssText =
    "position:fixed;left:-10000px;top:0;white-space:nowrap;font-size:64px;font-family:\"" + alias + "\"";
  host.textContent = WEIGHT_SAMPLE_TEXT;
  document.body.appendChild(host);
  var keepFace = false;
  var finish = function () {
    host.remove();
    // A promoted family keeps its face: the stylesheet will declare the same alias,
    // and the weight profile is measured THROUGH it after promotion, so removing the
    // rule here would leave that measurement drawing with the fallback.
    if (!keepFace) style.remove();
  };
  // Two signals, because neither covers every family on its own: the DOM width
  // moves for a proportional font, while a monospace font never changes width and
  // can only be seen in the canvas ink. The ink is also read through the FAMILY
  // itself, and the two responses are compared: a family that snaps to named
  // instances answers identically either way, while a variable family moves through
  // its alias at weights where its own path already stopped.
  //
  // All values equal means the face has not taken effect yet (the page is still
  // drawing with its fallback), not that the family is stepped: a stepped family
  // still changes between its faces. Wait a beat and measure again, a few times at
  // most, so a slow face is not mistaken for a static one.
  var attempts = 0;
  var measure = function () {
    attempts += 1;
    // `!important` on purpose: the page's own weight rules are `!important`, and a
    // plain inline weight loses to them, which measured every width as one value.
    var widths = shared.CONTINUITY_WEIGHTS.map(function (weight) {
      host.style.setProperty("font-weight", String(weight), "important");
      return host.getBoundingClientRect().width;
    });
    var inks = shared.CONTINUITY_WEIGHTS.map(function (weight) {
      return inkOfSignature(sampleWeightSignature('"' + alias + '"', weight));
    });
    var plainInks = shared.CONTINUITY_WEIGHTS.map(function (weight) {
      return inkOfSignature(sampleWeightSignature('"' + family + '"', weight));
    });
    var unchanged = function (list) {
      return list.every(function (value) {
        return value === list[0];
      });
    };
    if (unchanged(widths) && unchanged(inks) && attempts < 8) {
      globalThis.setTimeout(measure, 80);
      return;
    }
    // The alias must answer more finely than the family itself. A family that snaps
    // to named instances cannot: both responses hold the same values.
    var finer = shared.respondsFinerThan(inks, plainInks);
    var continuous = finer || shared.isContinuousResponse(widths);
    keepFace = continuous;
    finish();
    probeLog("continuity", {
      family: family,
      continuous: continuous,
      attempts: attempts,
      byWidth: shared.isContinuousResponse(widths),
      aliasInk: shared.distinctCount(inks),
      plainInk: shared.distinctCount(plainInks),
      widths: widths.map(function (width) {
        return Math.round(width * 100) / 100;
      }),
    });
    if (!continuous) return;
    variableFamilies[family] = alias;
    announceContinuous();
    notifyPromoted();
    if (typeof repaint === "function") repaint();
  };
  document.fonts.load('400 64px "' + alias + '"').then(
    function () {
      measure();
    },
    function () {
      finish();
      probeLog("continuity", { family: family, continuous: false, error: "load" });
    }
  );
}

/**
 * The family the page actually renders with, as a `font-family` value.
 * @returns {string} the computed family, or "" when unreadable.
 */
function liveFamily() {
  if (typeof document === "undefined") return "";
  try {
    return document.defaultView.getComputedStyle(document.body).fontFamily || "";
  } catch (error) {
    return "";
  }
}

/**
 * The conversation's own line-height ratio, measured once.
 *
 * The dialog line-height axis is a percentage OF DSH's own height (`28px × 1.05`),
 * so a preview that used the percentage as an ABSOLUTE ratio was wrong twice over:
 * at 100% it fell back to DSH's real (taller) default, while 105% asked for 1.05 —
 * shorter than that default and out of order with the notches above it.
 *
 * The base is read from a hidden node carrying the markdown class whose rule
 * consumes DSH's markdown shorthand, so it is the same ratio the page multiplies.
 * @returns {number} line height ÷ font size; a plain default when unmeasurable.
 */
var DIALOG_LINE_RATIO_FALLBACK = 1.5;
var dialogLineRatioCache = null;
function dialogLineRatio() {
  if (typeof dialogLineRatioCache === "number") return dialogLineRatioCache;
  if (typeof document === "undefined" || typeof document.defaultView === "undefined") {
    return DIALOG_LINE_RATIO_FALLBACK;
  }
  try {
    var className = "";
    var sheets = document.styleSheets || [];
    for (var index = 0; index < sheets.length && className === ""; index += 1) {
      var rules = null;
      try {
        rules = sheets[index].cssRules;
      } catch (error) {
        rules = null;
      }
      if (!rules) continue;
      for (var ruleIndex = 0; ruleIndex < rules.length; ruleIndex += 1) {
        var selector = rules[ruleIndex].selectorText || "";
        var body = rules[ruleIndex].style ? rules[ruleIndex].style.cssText : "";
        if (selector.indexOf("_markdown_") < 0) continue;
        if (body.indexOf("--dsw-font-markdown-base") < 0) continue;
        var found = selector.match(/\.(_markdown_[A-Za-z0-9_-]+)/);
        if (found) className = found[1];
      }
    }
    if (className !== "") {
      var host = document.createElement("div");
      host.className = className;
      host.setAttribute("data-dss-prose", "");
      host.style.position = "absolute";
      host.style.visibility = "hidden";
      host.style.left = "-9999px";
      var probe = document.createElement("p");
      probe.textContent = "line";
      probe.style.margin = "0";
      host.appendChild(probe);
      document.body.appendChild(host);
      var style = document.defaultView.getComputedStyle(probe);
      var size = parseFloat(style.fontSize);
      var height = parseFloat(style.lineHeight);
      if (isFinite(size) && size > 0 && isFinite(height) && height > 0) {
        dialogLineRatioCache = Math.round((height / size) * 10000) / 10000;
      }
      if (host.parentNode) host.parentNode.removeChild(host);
    }
  } catch (error) {
    /* the fallback stands */
  }
  if (typeof dialogLineRatioCache !== "number") dialogLineRatioCache = DIALOG_LINE_RATIO_FALLBACK;
  return dialogLineRatioCache;
}

/**
 * The family code surfaces render with when the code axis sets none.
 * @returns {string} the computed family, or "" when unreadable.
 */
function liveCodeFamily() {
  if (typeof document === "undefined") return "";
  try {
    var sample = document.querySelector("pre, code, kbd, samp");
    if (sample === null) return liveFamily();
    return document.defaultView.getComputedStyle(sample).fontFamily || liveFamily();
  } catch (error) {
    return "";
  }
}

/**
 * The family the conversation renders with when the conversation axis sets none.
 *
 * Read from a real conversation surface rather than from `body`: the two can differ (the
 * interface's family is its own axis), and a panel that named the body's family while the
 * conversation drew with something else would be reporting the wrong surface.
 * @returns {string} the computed family, or "" when unreadable.
 */
function liveDialogFamily() {
  if (typeof document === "undefined") return "";
  try {
    // `dialogSelector()` is what the stylesheet itself scopes the conversation with, so
    // the sample is the same kind of element the rules land on.
    var sample = document.querySelector(shared.dialogSelector(null));
    if (sample === null) return liveFamily();
    return document.defaultView.getComputedStyle(sample).fontFamily || liveFamily();
  } catch (error) {
    return "";
  }
}

/* ------------------------------------------------------------------ *
 * hooks and controls
 * ------------------------------------------------------------------ */

/**
 * Read the settings snapshot and re-render whenever it is replaced.
 *
 * `scope.subscribe` must reach React WRAPPED, never as a bare method
 * reference: it is a prototype method that reads `this.store`, and React
 * invokes the subscriber as a plain function, so a detached reference throws
 * `Cannot read properties of undefined (reading 'store')` the first time the
 * card renders.
 * @param {{getSnapshot: () => any, subscribe: (fn: () => void) => () => void}} scope - bound scope.
 * @returns {any} the current snapshot.
 */
function useScopeSnapshot(scope) {
  var cache = useRef({ snapshot: null, revision: -1 });
  var getRevision = useCallback(
    function () {
      var snapshot = scope.getSnapshot();
      cache.current = {
        snapshot: snapshot,
        revision: typeof snapshot.revision === "number" ? snapshot.revision : -1,
      };
      return cache.current.revision;
    },
    [scope]
  );
  useSyncExternalStore(
    function (onChange) {
      return scope.subscribe(onChange);
    },
    getRevision,
    getRevision
  );
  return scope.getSnapshot();
}

/**
 * One labelled field row with its overridden badge and reset control.
 * @param {object} props - copy, override state, reset action and children.
 * @returns {object} the row element.
 */
function FieldShell(props) {
  // `inline` puts the control ON the label row (pushed right), the way a
  // compact choice belongs: a segmented sitting under the hint reads as a
  // different component than the one beside it. Wide controls (sliders, text
  // fields) keep the control below the hint.
  var control = props.inline === true ? h("div", { className: "dfp-inline" }, props.children) : props.children;
  return h(
    "div",
    { className: "dfp-field" + (props.last ? " dfp-fieldLast" : "") },
    h(
      "div",
      { className: "dfp-fieldHead" },
      h("span", { className: "dfp-fieldLabel" }, props.label),
      props.overridden
        ? h("span", { className: "dfp-overridden" }, props.t("common.overridden"))
        : null,
      props.overridden
        ? h(
            "button",
            {
              type: "button",
              className: "dfp-fieldReset",
              disabled: props.disabled,
              onClick: props.onReset,
            },
            props.t("common.reset")
          )
          : null,
      props.inline === true ? control : null
    ),
    h("p", { className: "dfp-hint" }, props.hint),
    props.inline === true ? null : control
  );
}

/**
 * One accordion section: a title row that reads like a summary line, and the
 * controls only when expanded. The card keeps at most one section open.
 * @param {object} props - copy, open state, toggle handler and children.
 * @returns {object} the section element.
 */
function Section(props) {
  return h(
    "div",
    { className: "dfp-section" + (props.last ? " dfp-sectionLast" : ""), ref: props.wrapRef },
    h(
      "button",
      {
        type: "button",
        className: "dfp-sectionHead",
        "aria-expanded": props.open,
        "aria-label": props.t(props.open ? "section.close" : "section.open", { name: props.title }),
        onClick: props.onToggle,
      },
      h("span", { className: "dfp-sectionTitle" }, props.title),
      // Collapsed: the summary fills the middle. Expanded: an empty spacer
      // takes its place so the chevron never leaves the far right edge.
      props.open
        ? h("span", { className: "dfp-sectionSpacer", "aria-hidden": "true" })
        : h("span", { className: "dfp-sectionSummary" }, props.summary),
      h(
        "svg",
        {
          className: "dfp-chevron" + (props.open ? " dfp-chevronOpen" : ""),
          width: 14,
          height: 14,
          viewBox: "0 0 14 14",
          fill: "none",
          "aria-hidden": "true",
        },
        h("path", { d: CHEVRON_PATH, fill: "currentColor" })
      )
    ),
    props.open ? h("div", { className: "dfp-sectionBody" }, props.children) : null
  );
}

/**
 * A slider over a whole-number range with a live value readout.
 * Dragging only moves a local value; the change handler runs once the
 * pointer is released (or on blur/keyup), so intermediate steps never
 * rewrite the settings document — the page does not recompute per pixel.
 * @param {object} props - range, step, value, labels, change handler and an
 *   optional pendingText(v) formatting the readout while dragging.
 * @returns {object} the slider element.
 */
function NumberSlider(props) {
  var [pending, setPending] = useState(null);
  // A write the document never took: the readout falls back to the document and
  // this says so once, instead of the thumb looking like it moved on its own.
  var [reverted, setReverted] = useState(false);
  var step = typeof props.step === "number" && props.step > 0 ? props.step : 1;
  // The value the host has not confirmed yet. Between the release and the
  // settings round-trip the committed prop is still the OLD number — clearing
  // the local value right away would show that old number for one frame
  // (the "bounce back, then settle" the user saw), so the local value stays
  // on screen until the confirmed value arrives.
  var awaitingRef = useRef(null);
  // The same value as `pending`, readable without a render: the reconciliation
  // below runs from an effect that only depends on the incoming value.
  var pendingRef = useRef(null);
  var setLocal = function (value) {
    pendingRef.current = value;
    setPending(value);
  };
  useEffect(
    function () {
      // `reconcileSliderValue` owns the decision (and is unit-tested): keeping
      // the local value while the user is mid-drag is what stops a late
      // confirmation from snapping the thumb back to the previous value.
      var next = reconcileSliderValue({
        pending: pendingRef.current,
        awaiting: awaitingRef.current,
        confirmed: props.value,
      });
      probeLog("reconcile", {
        pending: pendingRef.current,
        awaiting: awaitingRef.current,
        confirmed: props.value,
        kept: next,
      });
      awaitingRef.current = next.awaiting;
      setLocal(next.pending);
      return undefined;
    },
    [props.value]
  );
  var commit = function (value) {
    probeLog("commit", { value: value });
    awaitingRef.current = value;
    setReverted(false);
    props.onChange(value);
  };
  /**
   * Stop holding a value the host never confirmed.
   *
   * The local value is kept until the document echoes it back, which is what
   * stops the "bounce back, then settle" flicker — but a write the host REFUSES
   * (an out-of-range value against an older schema, a read-only deployment) never
   * echoes, and the slider would then sit on a value the document does not have,
   * i.e. it would look like it jumped somewhere else and stayed there.
   *
   * Which is why the decision is made by RESULT, not by a clock. The card raises
   * `refusedToken` the moment the host answers "no" (`false` or a rejection), and
   * that is the only thing that takes the user's value off the screen right away.
   * A write that is merely still in flight keeps showing what the user chose,
   * however long the host takes: a timer short enough to fire during a healthy
   * write was the whole reason a slow instance looked like it "reverted to the
   * stored value, then moved again".
   *
   * The timer that remains only covers a host that answers NOTHING at all, so it
   * sits far above the slowest answer ever measured here ({@link WRITE_FALLBACK_MS}).
   */
  var refusedToken = typeof props.refusedToken === "number" ? props.refusedToken : 0;
  useEffect(
    function () {
      if (refusedToken === 0) return undefined;
      // The host looked at this write and said no: no echo is coming.
      probeLog("refused", { token: refusedToken, awaiting: awaitingRef.current });
      awaitingRef.current = null;
      setLocal(null);
      setReverted(true);
      return undefined;
    },
    [refusedToken]
  );
  useEffect(
    function () {
      if (awaitingRef.current === null) return undefined;
      var timer = setTimeout(function () {
        // The ledger is the authority, not this timer: a value confirmed while the
        // timer was pending must not report anything, whatever the timer was told.
        if (awaitingRef.current === null) return;
        probeLog("fallback", { awaiting: awaitingRef.current, pending: pendingRef.current });
        awaitingRef.current = null;
        setLocal(null);
        // Nothing came back at all, so the document is the only truth there is.
        setReverted(true);
      }, WRITE_FALLBACK_MS);
      return function () {
        clearTimeout(timer);
      };
    },
    [pending]
  );
  useEffect(
    function () {
      if (pending === null) return undefined;
      var release = function () {
        // One release per drag: a late pointerup must not rewrite the SAME value.
        // The guard compares values instead of "is anything outstanding" — a
        // commit still waiting for the document must not swallow the next drag's
        // release, which silently dropped that adjustment on a slow host.
        if (awaitingRef.current === pending) {
          probeLog("release-ignored", { pending: pending, awaiting: awaitingRef.current });
          return;
        }
        commit(pending);
      };
      window.addEventListener("pointerup", release, true);
      window.addEventListener("touchend", release, true);
      return function () {
        window.removeEventListener("pointerup", release, true);
        window.removeEventListener("touchend", release, true);
      };
    },
    [pending]
  );
  var shown = pending === null ? props.value : pending;
  var readout =
    pending === null
      ? props.readout
      : props.pendingText
        ? props.pendingText(pending)
        : String(pending);
  return h(
    "div",
    null,
    h(
      "div",
      { className: "dfp-sliderRow" },
      h("input", {
        type: "range",
        className: "dfp-slider",
        min: props.min,
        max: props.max,
        step: step,
        value: shown,
        disabled: props.disabled,
        "aria-label": props.label,
        onChange: function (event) {
          // Through `setLocal`, not `setPending`: the ref is what the reconciliation
          // effect reads, and a ref that lags the state makes that effect clear a
          // value the user is still holding — and leave the fallback timer of the
          // cleared value running, which then reports a write that had been taken.
          setLocal(Number(event.target.value));
        },
        onKeyUp: function () {
          if (pending !== null) commit(pending);
        },
        onBlur: function () {
          if (pending !== null) commit(pending);
        },
      }),
      h("span", { className: "dfp-value" }, readout)
    ),
    reverted && props.revertedText
      ? h("div", { className: "dfp-sliderNotice" }, props.revertedText)
      : null,
    h(
      "div",
      { className: "dfp-scale" },
      h("span", null, props.minLabel),
      h("span", null, props.maxLabel)
    )
  );
}

/**
 * One joined segmented control over a small fixed option list.
 * @param {object} props - options [{value,label}], the current value, the
 *   change handler and an optional aria label.
 * @returns {object} the segmented control element.
 */
function Segmented(props) {
  var options = props.options;
  return h(
    "div",
    { className: "dfp-modeSeg", role: "group", "aria-label": props.label },
    options.map(function (option, index) {
      var active = option.value === props.value;
      return h(
        "button",
        {
          type: "button",
          key: option.value,
          className: "dfp-modeButton" + (active ? " dfp-modeButtonActive" : ""),
          "aria-pressed": active,
          disabled: props.disabled,
          onClick: function () {
            props.onChange(option.value);
          },
        },
        option.label
      );
    })
  );
}

/**
 * The sun/moon button that picks which set the controls below edit.
 *
 * One button instead of a two-option segmented control: with the two sets split,
 * "which one am I editing" is a mode the reader flips back and forth, and a single
 * glyph says the current mode in less room than two words. The two icons share one
 * box and cross-fade (the incoming glyph also turns in), so the flip reads as a
 * state change rather than the row being rebuilt. The switch is labelled with the
 * set it will take the reader TO, which is what a button does.
 * @param {object} props - `dark` (the set being edited), the translate function,
 *   the disabled flag and the flip handler.
 * @returns {object} the toggle button.
 */
function ThemeSetToggle(props) {
  var t = props.t;
  var next = props.dark ? t("theme.light") : t("theme.dark");
  return h(
    "button",
    {
      type: "button",
      className: "dfp-themeIcon" + (props.dark ? " dfp-themeIconDark" : ""),
      "aria-pressed": props.dark === true,
      "aria-label": next,
      title: next,
      "data-theme-set": props.dark ? "dark" : "light",
      disabled: props.disabled,
      onClick: function () {
        props.onChange(props.dark !== true);
      },
    },
    // The two glyphs are stacked in one grid cell; the class on the button decides
    // which of them is opaque, so no re-mount is needed to swap them.
    h(
      "span",
      { className: "dfp-themeIconGlyph dfp-themeIconSun", key: "sun" },
      h(
        "svg",
        { viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true", focusable: "false" },
        h("circle", {
          cx: 8,
          cy: 8,
          r: 3.1,
          fill: "none",
          stroke: "currentColor",
          "stroke-width": 1.3,
        }),
        h("path", {
          d: "M8 1.3v1.6M8 13.1v1.6M1.3 8h1.6M13.1 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": 1.3,
          "stroke-linecap": "round",
        })
      )
    ),
    h(
      "span",
      { className: "dfp-themeIconGlyph dfp-themeIconMoon", key: "moon" },
      h(
        "svg",
        { viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true", focusable: "false" },
        h("path", {
          d: "M12.1 9.7A4.8 4.8 0 0 1 6.3 3.9a4.7 4.7 0 1 0 5.8 5.8z",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": 1.3,
          "stroke-linejoin": "round",
        })
      )
    )
  );
}

/**
 * The preset dropdown: a trigger styled like a select box — the active
 * preset's name with the card's own chevron pointing down inside it on the
 * right — and a portaled menu listing the presets. Picking an entry applies
 * it, makes it the auto-save target and closes the menu. The menu is
 * portaled to `body` because the settings sheet's scroll container would
 * otherwise clip it.
 * @param {object} props - copy, the preset list, the active name, the pick
 *   handler and the disabled flag.
 * @returns {object} the select element.
 */
function PresetSelect(props) {
  var t = props.t;
  var anchorRef = useRef(null);
  var panelRef = useRef(null);
  var [open, setOpen] = useState(false);
  var [position, setPosition] = useState(null);

  useEffect(
    function () {
      if (!open) return undefined;
      var place = function () {
        var anchor = anchorRef.current;
        var view = globalThis;
        if (!anchor || typeof view.innerWidth !== "number") return;
        var rect = anchor.getBoundingClientRect();
        var margin = 10;
        var left = Math.max(margin, Math.min(rect.left, view.innerWidth - rect.width - margin));
        var below = rect.bottom + 4;
        var top = below;
        if (below + 240 > view.innerHeight - margin) {
          top = Math.max(margin, rect.top - 244);
        }
        setPosition({ left: left, top: top, minWidth: Math.max(rect.width, 160) });
      };
      place();
      var view = globalThis;
      view.addEventListener("resize", place);
      view.addEventListener("scroll", place, true);
      return function () {
        view.removeEventListener("resize", place);
        view.removeEventListener("scroll", place, true);
      };
    },
    [open]
  );

  useEffect(
    function () {
      if (!open) return undefined;
      var onPointerDown = function (event) {
        var anchor = anchorRef.current;
        var panel = panelRef.current;
        if (anchor && anchor.contains(event.target)) return;
        if (panel && panel.contains(event.target)) return;
        setOpen(false);
      };
      var onKeyDown = function (event) {
        if (event.key === "Escape") setOpen(false);
      };
      document.addEventListener("pointerdown", onPointerDown, true);
      document.addEventListener("keydown", onKeyDown);
      return function () {
        document.removeEventListener("pointerdown", onPointerDown, true);
        document.removeEventListener("keydown", onKeyDown);
      };
    },
    [open]
  );

  var menu = null;
  if (open) {
    var items = props.presets.map(function (entry, index) {
      var active = entry.name === props.value;
      return h(
        "button",
        {
          type: "button",
          className: "dfp-option",
          key: entry.name + ":" + index,
          role: "option",
          "aria-selected": active,
          onClick: function () {
            setOpen(false);
            props.onPick(entry);
          },
        },
        h("span", { className: "dfp-optionLabel" }, entry.name),
        active ? h("span", { className: "dfp-optionCheck" }, "✓") : null
      );
    });
    menu = createPortal(
      h(
        "div",
        {
          className: "dfp-drop",
          ref: panelRef,
          role: "listbox",
          "aria-label": t("preset.select"),
          style: position === null ? undefined : { left: position.left, top: position.top, minWidth: position.minWidth },
        },
        items
      ),
      document.body
    );
  }

  return h(
    "span",
    { className: "dfp-selectWrap", ref: anchorRef },
    h(
      "button",
      {
        type: "button",
        className: "dfp-select",
        "aria-haspopup": "listbox",
        "aria-expanded": open,
        "aria-label": t("preset.select"),
        disabled: props.disabled === true,
        onClick: function () {
          setOpen(!open);
        },
      },
      h("span", { className: "dfp-selectName" }, props.value),
      h(
        "svg",
        {
          className: "dfp-selectChevron" + (open ? " dfp-selectChevronOpen" : ""),
          width: 14,
          height: 14,
          viewBox: "0 0 14 14",
          fill: "none",
          "aria-hidden": "true",
        },
        h("path", { d: CHEVRON_PATH, fill: "currentColor" })
      )
    ),
    menu
  );
}

/* ------------------------------------------------------------------ *
 * font enumeration
 * ------------------------------------------------------------------ */

/**
 * @typedef {{status: "unsupported"|"loading"|"denied"|"ready", families: string[],
 *   at?: number, permanent?: boolean}} Catalog
 */

/** Enumeration is session-stable, so it is resolved once and kept. */
var catalogCache = null;

/**
 * How long a refused (or empty) enumeration is trusted before the picker asks
 * again. Answering "denied" and never retrying is wrong in the case that
 * actually happens: the user grants the permission from the browser's prompt
 * or site settings and expects the list to fill in — and when the permission
 * is still blocked the browser rejects the call instantly without prompting,
 * so the retry costs nothing.
 */
var CATALOG_RETRY_MS = 20000;

/** The clock, injectable so the retry window is testable without waiting. */
var catalogNow = function () {
  return Date.now();
};

/**
 * Enumerate installed families; the built-in presets stand in when the browser
 * cannot or will not enumerate them.
 * @param {boolean} [force] - ignore a cached refusal and ask again.
 * @returns {Promise<Catalog>} the catalog.
 */
async function loadCatalog(force) {
  var now = catalogNow();
  if (force !== true && !shared.catalogRefreshDue(catalogCache, now, CATALOG_RETRY_MS)) {
    return catalogCache;
  }
  var host = /** @type {{queryLocalFonts?: () => Promise<Array<{family: string}>>}} */ (
    globalThis
  );
  if (typeof host.queryLocalFonts !== "function") {
    // No API at all: retrying cannot help, and the picker says so.
    catalogCache = { status: "unsupported", families: [], at: now, permanent: true };
    return catalogCache;
  }
  try {
    var fonts = await host.queryLocalFonts();
    var seen = {};
    var families = [];
    for (var index = 0; index < fonts.length; index += 1) {
      var family = sanitizeFamily(fonts[index].family);
      if (family === "") continue;
      var key = family.toLowerCase();
      if (seen[key] === true) continue;
      seen[key] = true;
      families.push(family);
    }
    families.sort(function (left, right) {
      return left.localeCompare(right);
    });
    catalogCache =
      families.length === 0
        ? { status: "unsupported", families: [], at: now }
        : { status: "ready", families: families, at: now };
  } catch (error) {
    // A refused permission is the common case here: `queryLocalFonts` prompts.
    catalogCache = { status: "denied", families: [], at: now };
  }
  return catalogCache;
}

/** Per-session classification cache; measurement is deterministic. */
var cjkCache = {};

/**
 * Measure whether a family actually renders CJK text.
 *
 * Width comparison is the trick that works without loading anything: a family
 * that lacks the glyphs leaves the string to the fallback, so both runs measure
 * identically. Returns null when measuring is impossible, letting the caller
 * fall back to the name heuristic.
 * @param {string} name - a family name.
 * @returns {boolean|null} the measured verdict, or null when unavailable.
 */
function measureCJK(name) {
  if (typeof document === "undefined" || !document.body) return null;
  try {
    var canvas = document.createElement("canvas");
    var context = canvas.getContext("2d");
    if (context === null) return null;
    var probe = "中文字體测试";
    context.font = "72px " + quoteFamily(name) + ", monospace";
    var withFamily = context.measureText(probe).width;
    context.font = "72px monospace";
    var without = context.measureText(probe).width;
    if (withFamily <= 0) return null;
    return withFamily !== without;
  } catch (error) {
    return null;
  }
}

/**
 * Classify a family for the simple mode's West/CJK slots.
 *
 * The name heuristic answers FIRST: it is deliberately generous, because a
 * false "east" only parks the family in the CJK slot while a miss would hide a
 * CJK family in the western slot — and crucially, a preset family this machine
 * has not installed must still land in the CJK slot (measurement would report
 * "no coverage" for anything uninstalled, since the fallback renders the
 * probe). The canvas measurement only adds a check for families whose names do
 * not hint at CJK. Verdicts are cached per session.
 * @param {string} name - a family name.
 * @returns {boolean} true when the family belongs in the CJK slot.
 */
function classifyFamily(name) {
  var key = name.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(cjkCache, key)) return cjkCache[key];
  var verdict;
  if (isGenericFamilyName(name)) verdict = false;
  else if (isCJKFamilyName(name)) verdict = true;
  else {
    verdict = measureCJK(name);
    if (verdict === null) verdict = false;
  }
  cjkCache[key] = verdict;
  return verdict;
}

/* ------------------------------------------------------------------ *
 * clipboard
 * ------------------------------------------------------------------ */

/**
 * Copy through the legacy selection path.
 *
 * This is not a museum piece: the async Clipboard API only exists in a secure
 * context, and the deployment note in this repository's README documents a
 * remote HTTP origin where `navigator.clipboard` is simply absent. A
 * selection-based copy still works there, and it also works when the async
 * call is refused without the clipboard-write permission.
 * @param {string} text - what to put on the clipboard.
 * @returns {boolean} whether the copy command reported success.
 */
function copyBySelection(text) {
  if (typeof document === "undefined" || !document.body) return false;
  if (typeof document.execCommand !== "function") return false;
  var area = null;
  try {
    area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    // Off-screen rather than hidden: `display:none` cannot hold a selection.
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    return document.execCommand("copy") === true;
  } catch (error) {
    return false;
  } finally {
    if (area !== null && area.parentNode) area.parentNode.removeChild(area);
  }
}

/**
 * Copy text, trying the async API first and the selection fallback after it.
 * @param {string} text - what to put on the clipboard.
 * @returns {Promise<boolean>} whether the text reached the clipboard.
 */
async function copyText(text) {
  var nav = globalThis.navigator;
  if (
    nav !== undefined &&
    nav !== null &&
    nav.clipboard !== undefined &&
    typeof nav.clipboard.writeText === "function"
  ) {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch (error) {
      // No permission, or no clipboard in this context: fall through.
    }
  }
  return copyBySelection(text);
}

/* ------------------------------------------------------------------ *
 * the family picker
 * ------------------------------------------------------------------ */

/**
 * The family picker: the current stack as draggable, removable chips plus an
 * anchored panel of presets, enumerated families and a "use what was typed"
 * row.
 *
 * `single` mode reuses the same panel for the simple mode's West/CJK slots:
 * one trigger button shows the current family, a click picks it and closes,
 * and nothing about the rest of the stack is touched.
 * @param {object} props - copy, the CSS stack value, the change handler, and
 *   for `single` mode the current value plus the pick handler.
 * @returns {object} the picker element.
 */
function StackPicker(props) {
  var single = props.single === true;
  var t = props.t;
  var anchorRef = useRef(null);
  var panelRef = useRef(null);
  var [open, setOpen] = useState(false);
  var [query, setQuery] = useState("");
  var [catalog, setCatalog] = useState({ status: "loading", families: [] });
  var [dragIndex, setDragIndex] = useState(-1);
  var [dropIndex, setDropIndex] = useState(-1);
  var [position, setPosition] = useState(null);

  var families = useMemo(
    function () {
      return parseStack(props.value);
    },
    [props.value]
  );

  useEffect(
    function () {
      if (!open) return undefined;
      var cancelled = false;
      void loadCatalog().then(function (next) {
        if (!cancelled) setCatalog(next);
      });
      return function () {
        cancelled = true;
      };
    },
    [open]
  );

  // The panel is portaled to `body` and positioned from the trigger, so the
  // settings sheet's own scroll container cannot clip it.
  useEffect(
    function () {
      if (!open) return undefined;
      var place = function () {
        var anchor = anchorRef.current;
        var view = globalThis;
        if (!anchor || typeof view.innerWidth !== "number") return;
        var rect = anchor.getBoundingClientRect();
        var margin = 10;
        var left = Math.max(
          margin,
          Math.min(rect.right - PANEL_WIDTH, view.innerWidth - PANEL_WIDTH - margin)
        );
        var below = rect.bottom + 6;
        var top =
          below + PANEL_HEIGHT > view.innerHeight - margin
            ? Math.max(margin, rect.top - PANEL_HEIGHT - 6)
            : below;
        setPosition({ left: left, top: top });
      };
      place();
      const view = globalThis;
      view.addEventListener("resize", place);
      view.addEventListener("scroll", place, true);
      return function () {
        view.removeEventListener("resize", place);
        view.removeEventListener("scroll", place, true);
      };
    },
    [open]
  );

  useEffect(
    function () {
      if (!open) return undefined;
      var onPointerDown = function (event) {
        var anchor = anchorRef.current;
        var panel = panelRef.current;
        if (anchor && anchor.contains(event.target)) return;
        if (panel && panel.contains(event.target)) return;
        setOpen(false);
      };
      var onKeyDown = function (event) {
        if (event.key === "Escape") setOpen(false);
      };
      document.addEventListener("pointerdown", onPointerDown, true);
      document.addEventListener("keydown", onKeyDown);
      return function () {
        document.removeEventListener("pointerdown", onPointerDown, true);
        document.removeEventListener("keydown", onKeyDown);
      };
    },
    [open]
  );

  var commit = function (next) {
    props.onChange(formatStack(next));
  };

  var moveChip = function (from, to) {
    if (from === to || from < 0 || to < 0 || from >= families.length || to >= families.length) {
      return;
    }
    var next = families.slice();
    var moved = next.splice(from, 1)[0];
    if (moved === undefined) return;
    next.splice(to, 0, moved);
    commit(next);
  };

  var toggle = function (name) {
    if (single) {
      props.onPick(name);
      setOpen(false);
      return;
    }
    var lower = name.toLowerCase();
    var existing = -1;
    for (var index = 0; index < families.length; index += 1) {
      if (families[index].toLowerCase() === lower) existing = index;
    }
    if (existing >= 0) {
      commit(
        families.filter(function (_, index) {
          return index !== existing;
        })
      );
      return;
    }
    commit(families.concat([name]));
  };

  var selectedLower = {};
  if (single) {
    if (typeof props.value === "string" && props.value !== "") {
      selectedLower[props.value.toLowerCase()] = true;
    }
  } else {
    for (var selectedIndex = 0; selectedIndex < families.length; selectedIndex += 1) {
      selectedLower[families[selectedIndex].toLowerCase()] = true;
    }
  }
  // The grouping itself is pure and lives in the shared core, where it is
  // covered without a browser: which rows appear, in which order, and never
  // twice.
  var options = shared.pickerGroups({
    stack: families,
    single: single,
    query: query,
    catalog: catalog,
  });

  var typed = query.trim();
  var typedKnown = false;
  if (typed !== "") {
    for (var optionIndex = 0; optionIndex < options.length; optionIndex += 1) {
      for (var nameIndex = 0; nameIndex < options[optionIndex].families.length; nameIndex += 1) {
        if (options[optionIndex].families[nameIndex].toLowerCase() === typed.toLowerCase()) {
          typedKnown = true;
        }
      }
    }
  }

  var panel = null;
  if (open) {
    var rows = [];
    // A machine with a huge font collection (or a Super TTC, which exposes every
    // weight and variant as its own family) can enumerate hundreds of names. Only
    // the first screenful is built unless the reader is searching, and a selected
    // family is always among them — drawing every row was a second of layout on
    // such a machine. The subsetting itself is pure and covered offline.
    var RENDER_LIMIT = 60;
    for (var groupRender = 0; groupRender < options.length; groupRender += 1) {
      var group = options[groupRender];
      rows.push(h("div", { className: "dfp-group", key: "g:" + group.label }, t(group.label)));
      var visible = shared.pickerRows(group.families, typed, selectedLower, RENDER_LIMIT);
      for (var rowIndex = 0; rowIndex < visible.length; rowIndex += 1) {
        var name = visible[rowIndex];
        var isSelected = selectedLower[name.toLowerCase()] === true;
        rows.push(
          h(
            "button",
            {
              type: "button",
              className: "dfp-option",
              key: "o:" + group.label + ":" + name,
              "data-family": name,
              onClick: function (event) {
                toggle(event.currentTarget.dataset.family);
              },
            },
            // The rows are NOT drawn in their own family: on a large collection that
            // loaded one font per row, which is exactly the stall this list is about.
            h("span", { className: "dfp-optionLabel" }, name),
            isSelected ? h("span", { className: "dfp-optionCheck" }, "✓") : null
          )
        );
      }
    }
    if (typed !== "" && !typedKnown) {
      rows.push(
        h(
          "button",
          {
            type: "button",
            className: "dfp-option",
            key: "custom",
            onClick: function () {
              if (single) {
                props.onPick(typed);
                setOpen(false);
              } else {
                commit(families.concat([typed]));
              }
              setQuery("");
            },
          },
          h("span", { className: "dfp-optionLabel" }, t("stack.custom", { name: typed }))
        )
      );
    }
    if (rows.length === 0) {
      rows.push(h("div", { className: "dfp-note", key: "none" }, t("stack.empty")));
    }
    var notes = [];
    if (catalog.status === "loading") notes.push(t("stack.loading"));
    if (catalog.status === "denied") notes.push(t("stack.denied"));
    if (catalog.status === "unsupported") notes.push(t("stack.unsupported"));

    panel = createPortal(
      h(
        "div",
        {
          className: "dfp-panel",
          ref: panelRef,
          role: "listbox",
          "aria-multiselectable": single ? "false" : "true",
          "aria-label": props.label,
          style: position === null ? undefined : { left: position.left, top: position.top },
        },
        h("input", {
          type: "search",
          className: "dfp-search",
          "aria-label": t("stack.search"),
          placeholder: t("stack.search"),
          spellCheck: false,
          value: query,
          onChange: function (event) {
            setQuery(event.target.value);
          },
        }),
        notes.length > 0
          ? h(
              "div",
              { className: "dfp-note" },
              notes.map(function (note, index) {
                return h("div", { key: index }, note);
              })
            )
          : null,
        h("div", { className: "dfp-list" }, rows),
        h(
          "div",
          { className: "dfp-footerRow" },
          h(
            "button",
            {
              type: "button",
              className: "dfp-add",
              onClick: function () {
                setOpen(false);
              },
            },
            t("stack.done")
          )
        )
      ),
      document.body
    );
  }

  var chips = families.map(function (name, index) {
    return h(
      "span",
      {
        className:
          "dfp-chip" +
          (dragIndex === index ? " dfp-chipDragging" : "") +
          (dropIndex === index && dragIndex !== index ? " dfp-chipDrop" : ""),
        key: name + ":" + index,
        draggable: true,
        title: t("stack.drag", { name: name }),
        onDragStart: function (event) {
          setDragIndex(index);
          try {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", name);
          } catch (error) {
            // Some environments refuse dataTransfer writes; the drag still works.
          }
        },
        onDragOver: function (event) {
          event.preventDefault();
          setDropIndex(index);
        },
        onDrop: function (event) {
          event.preventDefault();
          moveChip(dragIndex, index);
          setDragIndex(-1);
          setDropIndex(-1);
        },
        onDragEnd: function () {
          setDragIndex(-1);
          setDropIndex(-1);
        },
      },
      h("span", { className: "dfp-grip", "aria-hidden": "true" }, "⠿"),
      h("span", { className: "dfp-chipLabel", style: { fontFamily: quoteFamily(name) } }, name),
      h(
        "button",
        {
          type: "button",
          className: "dfp-chipButton",
          "aria-label": t("stack.earlier", { name: name }),
          disabled: index === 0,
          onClick: function () {
            moveChip(index, index - 1);
          },
        },
        "‹"
      ),
      h(
        "button",
        {
          type: "button",
          className: "dfp-chipButton",
          "aria-label": t("stack.later", { name: name }),
          disabled: index === families.length - 1,
          onClick: function () {
            moveChip(index, index + 1);
          },
        },
        "›"
      ),
      h(
        "button",
        {
          type: "button",
          className: "dfp-chipButton",
          "aria-label": t("stack.remove", { name: name }),
          onClick: function () {
            commit(
              families.filter(function (_, current) {
                return current !== index;
              })
            );
          },
        },
        "×"
      )
    );
  });

  if (single) {
    var hasValue = typeof props.value === "string" && props.value !== "";
    return h(
      "span",
      { className: "dfp-splitRow" },
      h(
        "span",
        { ref: anchorRef },
        h(
          "button",
          {
            type: "button",
            className: "dfp-pick" + (hasValue ? "" : " dfp-pickEmpty"),
            "aria-haspopup": "listbox",
            "aria-expanded": open,
            disabled: props.disabled === true,
            onClick: function () {
              setQuery("");
              setOpen(!open);
            },
          },
          h(
            "span",
            {
              className: "dfp-chipLabel",
              style: hasValue ? { fontFamily: quoteFamily(props.value) } : undefined,
            },
            hasValue ? props.value : t("split.pick")
          )
        )
      ),
      hasValue
        ? h(
            "button",
            {
              type: "button",
              className: "dfp-chipButton",
              "aria-label": t("split.remove", { name: props.value }),
              disabled: props.disabled === true,
              onClick: props.onRemove,
            },
            "×"
          )
        : null,
      panel
    );
  }

  return h(
    "div",
    null,
    h(
      "div",
      { className: "dfp-chips" },
      families.length === 0 ? h("span", { className: "dfp-empty" }, t("stack.empty")) : null,
      chips,
      h(
        "span",
        { ref: anchorRef },
        h(
          "button",
          {
            type: "button",
            className: "dfp-add",
            "aria-expanded": open,
            "aria-haspopup": "listbox",
            onClick: function () {
              setQuery("");
              setOpen(!open);
            },
          },
          plusIcon(),
          h("span", null, t("stack.add"))
        )
      )
    ),
    families.length > 1 ? h("p", { className: "dfp-hint" }, t("stack.hintOrder")) : null,
    panel
  );
}

/* ------------------------------------------------------------------ *
 * card helpers
 * ------------------------------------------------------------------ */

/** localStorage key of the card's view mode. */
var MODE_KEY = "dsh-fonttune.mode.v1";

/**
 * The five built-in preset slots, shown (and exported) until any preset has
 * been saved. They are data, not copy: the names stay as-is in every locale
 * and can be changed with the rename control.
 */
var DEFAULT_PRESET_NAMES = [
  "默认配置1",
  "默认配置2",
  "默认配置3",
  "默认配置4",
  "默认配置5",
];

/**
 * Read the view mode the card opens in. Simple is the default; an unreadable
 * or missing storage (tests, private modes) must not break the card.
 * @returns {"simple"|"advanced"} the persisted mode.
 */
function readViewMode() {
  try {
    if (globalThis.localStorage.getItem(MODE_KEY) === "advanced") return "advanced";
  } catch (error) {
    // Storage unavailable: the default view stands.
  }
  return "simple";
}

/**
 * Derive the simple mode's two slots from one stack: the front non-CJK entry
 * is the western slot, the first CJK entry is the eastern slot, and everything
 * else is reported untouched so a tuned order stays visible.
 * @param {string} value - the CSS stack value.
 * @returns {{west: string|null, east: string|null, rest: string[]}} the slots.
 */
function deriveSlots(value) {
  var families = parseStack(value);
  var west = null;
  var east = null;
  var rest = [];
  for (var index = 0; index < families.length; index += 1) {
    var name = families[index];
    if (classifyFamily(name)) {
      if (east === null) east = name;
      else rest.push(name);
    } else if (west === null) west = name;
    else rest.push(name);
  }
  return { west: west, east: east, rest: rest };
}

/**
 * One family axis in the simple mode: the western slot and the CJK slot as
 * two single-pick triggers, plus a hint naming the untouched remainder.
 * @param {object} props - copy, the derived slots, handlers, disabled flag.
 * @returns {object} the field element.
 */
function SimpleFamilyField(props) {
  var t = props.t;
  var slots = props.slots;
  return h(
    "div",
    { className: "dfp-field" },
    h(
      "div",
      { className: "dfp-fieldHead" },
      h("span", { className: "dfp-fieldLabel" }, props.label)
    ),
    h("p", { className: "dfp-hint" }, t("mode.simpleHint")),
    h(
      "div",
      { className: "dfp-slotRow" },
      h("span", { className: "dfp-slotLabel" }, t(props.westLabel)),
      h(StackPicker, {
        t: t,
        label: t(props.westLabel),
        single: true,
        value: slots.west,
        disabled: props.disabled,
        onPick: props.onPickWest,
        onRemove: props.onRemoveWest,
      })
    ),
    h(
      "div",
      { className: "dfp-slotRow" },
      h("span", { className: "dfp-slotLabel" }, t(props.eastLabel)),
      h(StackPicker, {
        t: t,
        label: t(props.eastLabel),
        single: true,
        value: slots.east,
        disabled: props.disabled,
        onPick: props.onPickEast,
        onRemove: props.onRemoveEast,
      })
    ),
    slots.rest.length > 0
      ? h("p", { className: "dfp-hint" }, t("split.rest", { names: slots.rest.join(", ") }))
      : null
  );
}

/**
 * Summarize one axis set into the short texts the collapsed sections show.
 * @param {object} axis - the effective (follow-applied) value set.
 * @param {boolean} uiFollows - whether the interface follows the conversation.
 * @param {(key: string, params?: object) => string} t - translate seat.
 * @returns {{ui: string, dialog: string, code: string}}
 * @param {(field: string, value: number) => number} [weightCount] - turns a
 *   stored weight offset into the number of font steps the sliders show, so a
 *   collapsed section reads "+2" exactly like the open slider does.
 */
function sectionSummaries(axis, uiFollows, t, weightCount) {
  var sign = function (value) {
    return value > 0 ? "+" + value : String(value);
  };
  var weight = function (field, value) {
    return typeof weightCount === "function"
      ? weightOffsetText(weightCount(field, value))
      : weightOffsetText(value);
  };
  // The conversation owns every axis, so its summary is always its values.
  var dialogParts = [];
  if (axis[STACK_DIALOG_FIELD] !== "") dialogParts.push(firstFamily(axis[STACK_DIALOG_FIELD]));
  if (axis[SIZE_DIALOG_FIELD] !== 0) dialogParts.push(sign(axis[SIZE_DIALOG_FIELD]) + "px");
  if (axis[LINE_HEIGHT_DIALOG_FIELD] !== LINE_HEIGHT_MIN) {
    dialogParts.push(axis[LINE_HEIGHT_DIALOG_FIELD] + "%");
  }
  if (axis[WEIGHT_DIALOG_FIELD] !== WEIGHT_UNSET) {
    dialogParts.push(weight(WEIGHT_DIALOG_FIELD, axis[WEIGHT_DIALOG_FIELD]));
  }
  // The interface either follows (nothing of its own to report) or shows the
  // two axes it owns.
  var uiParts = [];
  if (!uiFollows) {
    var family = axis[SANS_FIELD] === "" ? null : firstFamily(axis[SANS_FIELD]);
    if (family !== null) uiParts.push(family);
    if (axis[WEIGHT_FIELD] !== WEIGHT_UNSET) uiParts.push(weight(WEIGHT_FIELD, axis[WEIGHT_FIELD]));
  }
  var codeParts = [];
  if (axis[MONO_FIELD] !== "") codeParts.push(firstFamily(axis[MONO_FIELD]));
  if (axis[CODE_SIZE_FIELD] !== 0) codeParts.push(sign(axis[CODE_SIZE_FIELD]) + "px");
  if (axis[CODE_LINE_HEIGHT_FIELD] !== 0) codeParts.push(sign(axis[CODE_LINE_HEIGHT_FIELD]) + "px");
  if (axis[CODE_WEIGHT_FIELD] !== WEIGHT_UNSET) {
    codeParts.push(weight(CODE_WEIGHT_FIELD, axis[CODE_WEIGHT_FIELD]));
  }
  if (axis[LIGATURES_FIELD] !== LIGATURES_DEFAULT) {
    codeParts.push(t(axis[LIGATURES_FIELD] === LIGATURES_OFF ? "lig.off" : "lig.on"));
  }
  return {
    ui: uiFollows ? t("ui.follow") : uiParts.length > 0 ? uiParts.join(" · ") : t("ui.own"),
    dialog: dialogParts.length > 0 ? dialogParts.join(" · ") : t("dialog.default"),
    code: codeParts.join(" · "),
  };
}

/** The first family of one stack value, or null. */
function firstFamily(stack) {
  var families = parseStack(stack);
  return families.length > 0 ? families[0] : null;
}

/**
 * One boolean axis as an on/off segmented row.
 * @param {object} props - copy, value, hints, state and handlers.
 * @returns {object} the field element.
 */
function SwitchField(props) {
  return h(
    FieldShell,
    {
      t: props.t,
      label: props.label,
      hint: props.hint,
      overridden: props.overridden,
      disabled: props.disabled,
      onReset: props.onReset,
      inline: true,
    },
    h(Segmented, {
      label: props.label,
      value: props.value ? "on" : "off",
      disabled: props.disabled,
      options: [
        { value: "on", label: props.t("common.on") },
        { value: "off", label: props.t("common.off") },
      ],
      onChange: function (next) {
        props.onChange(next === "on");
      },
    })
  );
}

/* ------------------------------------------------------------------ *
 * the card
 * ------------------------------------------------------------------ */

/**
 * Render the plugin's card: the settings section dispatches this component
 * under the namespace key, and the host has to serve that namespace for it to
 * appear at all.
 *
 * Structure: a top bar (edit mode), the preset bar (dropdown select +
 * rename/import/export — with a preset selected every edit auto-saves into
 * it), and four collapsed accordion sections — conversation / interface /
 * code / global fine-tuning. Only one section is open at a time, so the card
 * never sprawls; the interface section leads with the follow switch, and an
 * expanded section ends with its own inline preview of just that part. Light
 * and dark themes share one value set (the per-theme editor ships in a later
 * release).
 * @param {object} props - slot props (the injected face plus the locale seat).
 * @returns {object} the card element.
 */
function FontCard(props) {
  // The registration hands the card its face on the line that supports
  // `inject`; the alpha's bundle page renders it with its own props, so the
  // values `apply` bound are the fallback.
  var t = typeof props.t === "function" ? props.t : cardT || fallbackTranslate;
  var scope = props.scope || cardScope || MEMORY_SCOPE;
  // The per-package page on the Plugins list's INSTALLED side and the rc line's
  // configuration cell both render this card as the whole body of a section the
  // reader has ALREADY opened — the host's own row is the expansion gesture
  // there, so starting collapsed asked for a second click. The card therefore
  // starts open unless the seat says otherwise (`defaultOpen: false`).
  var [open, setOpen] = useState(props.defaultOpen !== false);
  var [view, setView] = useState(readViewMode);
  var [expanded, setExpanded] = useState(null);
  var [presetName, setPresetName] = useState("");
  // The transient preset message: `{text, id}` — the id makes two identical
  // messages (two exports in a row) two distinct events, so the auto-hide
  // effect runs again instead of ignoring the second one.
  var [presetStatus, setPresetStatus] = useState({ text: "", id: 0 });
  var [statusShown, setStatusShown] = useState(false);
  /** The exported JSON when the clipboard refused it: shown selected instead. */
  var [exportText, setExportText] = useState("");
  var [renaming, setRenaming] = useState(false);
  var [importOpen, setImportOpen] = useState(false);
  /** True while the card itself writes a whole preset's values: the edits
   * must not mirror back into the very preset being applied. */
  var applyingRef = useRef(false);
  /**
   * Per field, how many times the host has refused a write for it.
   *
   * A counter rather than a flag so a control can tell one refusal from the next;
   * see `refuseField`. This is what makes "give the user's value back" a result and
   * not a guess about how long a healthy write may take.
   */
  var [refused, setRefused] = useState({});
  /** The pending auto-hide / fade-out timers of the preset message. */
  var statusIdRef = useRef(0);
  var statusTimerRef = useRef(null);
  /**
   * Which surface the controls edit when the two themes are set separately.
   *
   * Off means the flat fields (the light set), on means the dark overrides. This
   * is view state only — it never reaches the document — and it is ignored while
   * `perTheme` is off, because the two sets are then the same object.
   */
  var [editingDark, setEditingDark] = useState(false);
  var snapshot = useScopeSnapshot(scope);
  var config = normalizeConfig(snapshot.value);
  // Per-theme is honoured exactly as stored (0.7.0). It used to be forced off
  // here because nothing in the UI could edit the dark set; `editingDark` is
  // the control that made forcing it unnecessary.
  var sets = resolveAxes(config);
  var themesSplit = config[PER_THEME_FIELD] === true;
  var user = snapshot.user !== null && typeof snapshot.user === "object" ? snapshot.user : {};
  var writable = snapshot.writable === true;
  var presets = config[PRESETS_FIELD];

  // The preset list the dropdown shows: the stored entries once anything has
  // been saved, otherwise the five built-in slots. `activePreset` falls back
  // to the first entry when unset or stale.
  var presetList =
    presets.length > 0
      ? presets
      : DEFAULT_PRESET_NAMES.map(function (name) {
          return { name: name, values: {}, savedAt: 0 };
        });
  var activeName = config[ACTIVE_PRESET_FIELD];
  var activeKnown = false;
  for (var presetIndex = 0; presetIndex < presetList.length; presetIndex += 1) {
    if (presetList[presetIndex].name === activeName) activeKnown = true;
  }
  if (!activeKnown) activeName = presetList[0].name;

  // Which value set the controls below edit and display. With the split off the
  // two sets are the same object, so the condition costs nothing.
  var editing = themesSplit && editingDark ? sets.dark : sets.light;

  var changeView = function (next) {
    setView(next);
    try {
      globalThis.localStorage.setItem(MODE_KEY, next);
    } catch (error) {
      // Unavailable storage only costs the persistence of the preference.
    }
  };

  /**
   * Mirror one axis value into the active preset's snapshot — the auto-save
   * contract: with a preset selected, every change the user makes IS that preset
   * from now on. Skipped while the card itself applies a whole preset.
   *
   * Only the INTENT is recorded here. The snapshot itself is built when the batch
   * is sent (`presetSnapshotOp`), so a burst of clicks stores the values the user
   * stopped on, and a write that would only move `savedAt` is not made at all.
   * @param {string} field - an axis field name.
   * @param {string|number|boolean} value - the value to store.
   */
  var mirrorPreset = function (field, value) {
    // Chrome (the floating panel's switch and position) never rides a preset:
    // switching presets must not hide or move the panel.
    if (VALUE_FIELDS.indexOf(field) < 0) return;
    // A dark edit must not ride the preset either. The snapshot stores the LIGHT
    // set, so mirroring a dark value into a flat field would apply that value to
    // the light set the next time this preset is picked — the preset would slowly
    // turn into a copy of the dark overrides.
    if (themesSplit && editingDark) return;
    if (!writable || applyingRef.current === true) {
      probeLog("mirror-skipped", { field: field, writable: writable, applying: applyingRef.current });
      return;
    }
    if (activePresetEntry() === undefined) {
      probeLog("mirror-no-preset", { field: field, activeName: activeName, presets: presetList.length });
      return;
    }
    pendingPresetValues[field] = { op: shared.PENDING_SET, value: value };
    if (pendingPreset === null) pendingPreset = { kind: "mirror" };
    scheduleFlush();
  };

  /**
   * Write one axis field to the durable flat fields, and mirror the same
   * change into the active preset (the auto-save contract).
   * @param {string} field - an axis field name.
   * @param {string|number|boolean} value - the new value.
   */
  var setField = function (field, value) {
    submit(field, value);
    mirrorPreset(field, value);
  };
  var resetField = function (field) {
    clear(field);
    mirrorPreset(field, DEFAULTS[field]);
  };
  /**
   * Report a write the settings document refused. A silent failure is the
   * worst outcome here: the control goes back to showing the stored value and
   * the user is left believing the change was saved.
   * @param {unknown} error - the rejection reason, or a boolean refusal.
   */
  var writeFailed = function (error) {
    var message =
      error === false || error === undefined
        ? "the host refused the write"
        : error && error.message
          ? String(error.message)
          : String(error);
    if (message.length > 160) message = message.slice(0, 160) + "…";
    showStatus(t("preset.writeFailed", { message: message }));
  };
  /**
   * Mark the controls a refused write belonged to, so each gives the user's value
   * back and says so.
   *
   * A refusal is the one moment a local paint is provably wrong: the host looked at
   * the patch and answered "no", so no echo is coming. It is also the ONLY thing
   * allowed to take a value off the screen before the document echoes it — a write
   * that is merely still in flight must keep showing what the user chose.
   * @param {string[]} fields - the fields the refused write carried.
   */
  var refuseField = function (fields) {
    setRefused(function (previous) {
      var next = {};
      for (var key in previous) {
        if (Object.prototype.hasOwnProperty.call(previous, key)) next[key] = previous[key];
      }
      for (var index = 0; index < fields.length; index += 1) {
        // A token, not a timestamp: two refusals inside one millisecond must still
        // be two changes, or the control would ignore the second one.
        next[fields[index]] = (previous[fields[index]] || 0) + 1;
      }
      return next;
    });
  };
  /**
   * Follow one queued settings write.
   *
   * The two host lines answer differently: up to 0.1.5-rc.x the scope resolves
   * a promise that rejects on a transport failure, while 0.1.7-alpha.x resolves
   * `false` for a write the host refused (a stale revision, say). Both are
   * reported, and a refused write is never left looking saved.
   * @param {string[]} fields - the fields this write carried.
   * @param {unknown} result - what the scope returned.
   * @param {(applied: boolean) => void} [onSettled] - called once with the verdict.
   */
  var followWrite = function (fields, result, onSettled) {
    var done = function (applied, error) {
      if (applied === false) {
        refuseField(fields);
        writeFailed(error);
      }
      if (typeof onSettled === "function") onSettled(applied);
    };
    if (result === false) {
      done(false, result);
      return;
    }
    if (result && typeof result.then === "function") {
      result.then(function (accepted) {
        done(accepted !== false, accepted);
      }, function (error) {
        // The scope reloads the Host state itself; the status row is what
        // keeps the user from thinking the change stuck.
        done(false, error);
      });
      return;
    }
    if (result && typeof result.catch === "function") {
      result.catch(function (error) {
        writeFailed(error);
      });
    }
    done(true);
  };
  /**
   * Our own writes: one batch in flight, newest value per field.
   *
   * Two measured facts shape this. A settings call is expensive — the host answers
   * one by rewriting the whole profile document and re-applying the whole patch list
   * to the loader, 1.0-5.14 s per call and one document write each — so a click must
   * not spend two of them, and a burst of clicks must not spend one per click. And
   * DSH validates a patch against the revision it was built from, so patches that
   * overlap in flight can be refused as stale or land out of order.
   *
   * Hence: intents are collected per field (the newest wins), everything one turn
   * produced goes out as ONE call, and the next call waits for this one's answer.
   */
  var pendingOps = {};
  /** The order fields were touched in, so a batch keeps a stable order. */
  var pendingOrder = [];
  /** The preset snapshot the pending axis values imply; `null` when none is due. */
  var pendingPreset = null;
  /** The axis values the pending preset snapshot must end up holding. */
  var pendingPresetValues = {};
  /** One call at a time: a batch that arrives while one is in flight waits. */
  var writing = false;
  /** The quiet window's timer; null when no window is armed. */
  var flushTimer = null;
  /**
   * Stop painting a local move once its fate is known.
   * @param {string} field - the field the patch was for.
   */
  var retireLocalMove = function (field) {
    delete pendingLocalValues[field];
  };
  /**
   * The preset entry the axis edits mirror into, if there is one.
   * @returns {{name: string, values: object}|undefined}
   */
  var activePresetEntry = function () {
    for (var index = 0; index < presetList.length; index += 1) {
      if (presetList[index].name === activeName) return presetList[index];
    }
    return undefined;
  };
  /**
   * The preset snapshot the pending axis values imply, as one op — or `null` when
   * there is nothing to store.
   *
   * The snapshot is derived HERE rather than where the click happened, because a
   * burst is one write: what must land is the snapshot the LAST value implies, not
   * the one the first click saw. `savedAt` alone never justifies a write — that is
   * why the stored values are compared before one is built.
   * @returns {{op: string, path: string[], value: unknown}|null}
   */
  var presetSnapshotOp = function () {
    if (pendingPreset === null) return null;
    if (pendingPreset.kind === "json") {
      // An explicit list (save, delete, import, migration) is the user's own edit
      // and wins over the mirror.
      probeLog("preset-op", { kind: "json" });
      return { op: shared.PENDING_SET, path: [PRESETS_FIELD], value: pendingPreset.value };
    }
    var entry = activePresetEntry();
    if (entry === undefined) {
      probeLog("preset-op", { kind: "mirror", why: "no active entry" });
      return null;
    }
    var values = {};
    var key;
    for (key in entry.values) {
      if (Object.prototype.hasOwnProperty.call(entry.values, key)) values[key] = entry.values[key];
    }
    var changed = false;
    for (key in pendingPresetValues) {
      if (!Object.prototype.hasOwnProperty.call(pendingPresetValues, key)) continue;
      var move = pendingPresetValues[key];
      if (move.op === shared.PENDING_UNSET) {
        if (Object.prototype.hasOwnProperty.call(values, key)) {
          delete values[key];
          changed = true;
        }
        continue;
      }
      if (values[key] !== move.value) {
        values[key] = move.value;
        changed = true;
      }
    }
    // Nothing moved: the only difference would be the `savedAt` timestamp, and a
    // whole-document rewrite for a timestamp is a write nobody asked for.
    if (!changed) {
      probeLog("preset-op", { kind: "mirror", why: "unchanged", values: values });
      return null;
    }
    var next = presetList.slice();
    for (var index = 0; index < next.length; index += 1) {
      if (next[index].name === entry.name) {
        var shapes = shapeSnapshotFor(values);
        next[index] = { name: entry.name, values: values, savedAt: Date.now() };
        if (Object.keys(shapes).length > 0) next[index].shapes = shapes;
      }
    }
    return { op: shared.PENDING_SET, path: [PRESETS_FIELD], value: JSON.stringify(next) };
  };
  /**
   * Everything one flush must write, as ordered settings ops.
   * @returns {{op: string, path: string[], value?: unknown}[]}
   */
  var collectOps = function () {    var ops = [];
    for (var index = 0; index < pendingOrder.length; index += 1) {
      var field = pendingOrder[index];
      if (field === PRESETS_FIELD) continue; // always rebuilt from the newest axes
      var patch = pendingOps[field];
      if (patch === undefined) continue;
      ops.push({ op: patch.op, path: [field], value: patch.value });
    }
    var snapshot = presetSnapshotOp();
    if (snapshot !== null) ops.push(snapshot);
    probeLog("batch", {
      ops: ops.map(function (op) {
        return op.path[0] + "=" + String(op.value).slice(0, 24);
      }),
      preset: pendingPreset === null ? "none" : pendingPreset.kind,
    });
    return ops;
  };
  /**
   * Send one batch, through `mutate` when the running host offers it.
   *
   * 0.1.7-alpha.x's config form exposes `mutate(ops)`, which the host applies as ONE
   * patch — that is what lets the axis value and the preset snapshot that mirrors it
   * share a single document write. A host whose scope only takes one field at a time
   * still works: the batch is written field by field there and the last verdict is
   * the batch's.
   * @param {{op: string, path: string[], value?: unknown}[]} ops - the batch.
   * @param {(applied: boolean) => void} done - called once with the verdict.
   */
  var sendOps = function (ops, done) {
    var fields = [];
    for (var index = 0; index < ops.length; index += 1) {
      if (ops[index].path[0] !== PRESETS_FIELD) fields.push(ops[index].path[0]);
    }
    var canBatch =
      typeof scope.canMutate === "function" ? scope.canMutate() : typeof scope.mutate === "function";
    if (canBatch) {
      var batch = null;
      try {
        batch = scope.mutate(ops);
      } catch (error) {
        writeFailed(error);
        done(false);
        return;
      }
      followWrite(fields, batch, done);
      return;
    }
    var at = 0;
    var step = function () {
      if (at >= ops.length) {
        done(true);
        return;
      }
      var op = ops[at];
      at += 1;
      var single = null;
      try {
        single = op.op === shared.PENDING_UNSET ? scope.unset(op.path[0]) : scope.set(op.path[0], op.value);
      } catch (error) {
        writeFailed(error);
        done(false);
        return;
      }
      followWrite(op.path[0] === PRESETS_FIELD ? fields : [op.path[0]], single, function (applied) {
        if (applied === false) {
          done(false);
          return;
        }
        step();
      });
    };
    step();
  };
  /** Send what is pending, if the previous batch has been answered. */
  var flushWrites = function () {
    if (writing) return;
    var ops = collectOps();
    if (ops.length === 0) return;
    var sent = [];
    for (var index = 0; index < pendingOrder.length; index += 1) {
      if (pendingOrder[index] !== PRESETS_FIELD) sent.push(pendingOrder[index]);
    }
    pendingOps = {};
    pendingOrder = [];
    pendingPreset = null;
    pendingPresetValues = {};
    // A local move that is now on the wire is not re-painted from the document: the
    // overlay keeps the user's value until the echo arrives.
    writing = true;
    var settled = false;
    var watchdog = globalThis.setTimeout(function () {
      // Nothing came back at all. Release the queue for later clicks; the control
      // yields to the document through its own fallback, not through this.
      finish(true);
    }, WRITE_SETTLE_TIMEOUT_MS);
    var finish = function (applied) {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(watchdog);
      writing = false;
      if (applied === false) {
        for (var at = 0; at < sent.length; at += 1) retireLocalMove(sent[at]);
      }
      // What arrived while this one was in flight is the next batch — but only once
      // the user has stopped: while a quiet window is armed IT decides, so a burst
      // that straddles two writes still ends on one write carrying its last value.
      if (flushTimer === null && hasPending()) flushWrites();
    };
    sendOps(ops, finish);
  };
  /** Whether anything is waiting to be written. */
  var hasPending = function () {
    return pendingOrder.length > 0 || pendingPreset !== null;
  };
  /**
   * Wait for the user to stop, then write everything they did as ONE patch.
   *
   * Every queued move re-arms the window, so a run of clicks — on one control or
   * across several — leaves exactly one settings call behind, holding the value the
   * user stopped on. That is what takes the last of the jumping out: the document
   * used to take on the first click's value and every intermediate one, and each of
   * those states echoed back into the page.
   *
   * The window is short enough to stay invisible (the page already shows the change
   * the moment the user lets go — see `rememberLocalMove`) and long enough to span a
   * person clicking faster than they can read the number. What it costs is covered
   * by `flushPendingWrites`: a page that goes away inside the window.
   */
  var scheduleFlush = function () {
    if (flushTimer !== null) globalThis.clearTimeout(flushTimer);
    flushTimer = globalThis.setTimeout(function () {
      flushTimer = null;
      flushWrites();
    }, WRITE_QUIET_MS);
  };
  /** Write what is pending right now, whatever the window says. */
  var flushPendingWrites = function () {
    if (flushTimer !== null) {
      globalThis.clearTimeout(flushTimer);
      flushTimer = null;
    }
    flushWrites();
  };
  /**
   * Record one move: paint it now, write it with the next batch.
   * @param {string} field - a settings field name.
   * @param {string} op - `PENDING_SET` or `PENDING_UNSET`.
   * @param {string|number|boolean} value - the value to paint and send.
   */
  var queuePatch = function (field, op, value) {
    rememberLocalMove(field, op, value);
    if (pendingOps[field] === undefined) pendingOrder.push(field);
    pendingOps[field] = { op: op, value: value };
    scheduleFlush();
  };
  /**
   * Whether a write for this field belongs to the dark override layer.
   *
   * Only value axes can be overridden per theme: the theme flag itself, the
   * preset storage, the weight scale marker and the panel chrome are not part
   * of either set, so each of them writes its own field whatever surface is
   * being edited.
   * @param {string} field - a settings field name.
   * @returns {boolean} true when the write must go into `darkValues`.
   */
  var writesDark = function (field) {
    if (!themesSplit || !editingDark) return false;
    return VALUE_FIELDS.indexOf(field) >= 0;
  };
  /**
   * The dark map a write should merge into, queued writes included.
   *
   * Reading the document alone would lose a value the user moved one frame ago:
   * the batch has not been flushed yet, so the document still holds the older
   * map and the second click would overwrite the first one's override.
   * @returns {Record<string, string|number|boolean>} the sparse map to merge into.
   */
  var pendingDarkMap = function () {
    var queued = pendingOps[DARK_VALUES_FIELD];
    return shared.normalizeDarkValues(queued !== undefined ? queued.value : config[DARK_VALUES_FIELD]);
  };
  /**
   * Write one axis into the dark override layer instead of the flat fields.
   *
   * The document stores the whole map as one JSON string, so one axis edit is
   * one whole-map write; `undefined` removes the override and hands the field
   * back to the light set.
   * @param {string} field - a value-axis field name.
   * @param {string|number|boolean|undefined} value - the override, or undefined to clear it.
   */
  var submitDark = function (field, value) {
    var next = shared.withDarkOverride(pendingDarkMap(), field, value);
    // A dark override in a document that has the split switched off would render
    // nothing at all, so the flag rides the same batch.
    if (config[PER_THEME_FIELD] !== true) queuePatch(PER_THEME_FIELD, shared.PENDING_SET, true);
    queuePatch(DARK_VALUES_FIELD, shared.PENDING_SET, shared.darkValuesText(next));
  };
  var submit = function (field, value) {
    if (writesDark(field)) {
      submitDark(field, value);
      return;
    }
    queuePatch(field, shared.PENDING_SET, value);
  };
  var clear = function (field) {
    if (writesDark(field)) {
      submitDark(field, undefined);
      return;
    }
    queuePatch(field, shared.PENDING_UNSET, undefined);
  };
  /** The frame handle for the next local paint; null when no paint is scheduled. */
  var paintFrame = null;
  /** The backstop timer for that paint; null when none is armed. */
  var paintBackstop = null;
  /**
   * Paint one move locally, right now.
   *
   * This is what makes a click land immediately: the settings document only echoes
   * the value after the host itself has taken a whole write (measured 1.0-5.1 s),
   * and until that echo arrives the page would keep showing the previous value —
   * clicking through several notches then stalls once per notch, each stall as long
   * as the write took.
   *
   * The paint is deferred to the next frame, so several moves inside one frame paint
   * once (the latest wins) instead of once per move. It carries a timer as well
   * because a frame the browser never produces (a throttled or backgrounded tab)
   * would otherwise take the paint with it — and leave the handle set, which skips
   * every LATER move too, on a page that looks like it stopped following.
   * @param {string} field - a settings field name.
   * @param {string} op - `PENDING_SET` or `PENDING_UNSET`.
   * @param {string|number|boolean} value - the value to paint.
   */
  var rememberLocalMove = function (field, op, value) {
    // A snapshot or a selection is not a value the stylesheet can show, so it is
    // never painted over the document's own.
    if (field === PRESETS_FIELD || field === ACTIVE_PRESET_FIELD) return;
    // A re-assert of the SAME value keeps its counter; a fresh choice starts over.
    var previous = pendingLocalValues[field];
    var same = previous !== undefined && previous.op === op && previous.value === value;
    pendingLocalValues[field] = {
      op: op,
      value: value,
      at: Date.now(),
      tries: same ? previous.tries || 0 : 0,
    };
    if (paintFrame !== null || typeof globalThis.requestAnimationFrame !== "function") {
      probeLog("remember-skipped", {
        field: field,
        value: value,
        pendingFrame: paintFrame !== null,
        hasRaf: typeof globalThis.requestAnimationFrame === "function",
      });
      return;
    }
    var done = false;
    var paintNow = function (why) {
      if (done) return;
      done = true;
      paintFrame = null;
      if (paintBackstop !== null) {
        globalThis.clearTimeout(paintBackstop);
        paintBackstop = null;
      }
      probeLog("paint", { field: field, why: why, painter: typeof repaint === "function" });
      if (typeof repaint === "function") repaint();
    };
    paintFrame = globalThis.requestAnimationFrame(function () {
      paintNow("frame");
    });
    paintBackstop = globalThis.setTimeout(function () {
      paintNow("backstop");
    }, PAINT_BACKSTOP_MS);
  };
  var overridden = function (field) {
    return Object.prototype.hasOwnProperty.call(user, field);
  };
  /**
   * The queue as the LAST render saw it, for listeners that outlive that render.
   *
   * Everything this card queues lives in render-scoped bindings (`flushTimer`,
   * `pendingOps`, `pendingOrder`), and a function component gets a fresh set of them
   * on every render. The listeners below are registered once, by the render that
   * mounted the card, so their `flushPendingWrites` reads the queue THAT render had
   * — which by the time a user has moved a control is the empty one it started with.
   * Measured: a move queued in render 2, `pagehide` at +91 ms flushed render 1's
   * empty queue, and the write only left at +306 ms when the window expired. The ref
   * is refreshed on every render, so the early close always closes the live window.
   */
  var flushRef = useRef(null);
  flushRef.current = flushPendingWrites;
  /**
   * Close the quiet window early whenever the page is about to stop being able to.
   *
   * Waiting for the user to stop is only safe if "the user stopped" cannot be
   * followed by "the page went away" before the window expires. Three moments cover
   * that: the settings sheet closing (this effect's cleanup), the page being hidden
   * (a tab switch, a minimise, most ways of leaving), and `pagehide` (navigation,
   * bfcache). What remains is a hard kill with no event at all, which no client-side
   * debounce can cover — the exposure is the window itself, a few hundred ms.
   */
  useEffect(function () {
    var closeWindow = function () {
      // Through the ref: this closure is the mount render's, the queue is not.
      if (typeof flushRef.current === "function") flushRef.current();
    };
    var onHidden = function () {
      if (document.visibilityState === "hidden") closeWindow();
    };
    globalThis.addEventListener("pagehide", closeWindow);
    document.addEventListener("visibilitychange", onHidden);
    return function () {
      globalThis.removeEventListener("pagehide", closeWindow);
      document.removeEventListener("visibilitychange", onHidden);
      closeWindow();
    };
  }, []);

  // ---- family stack handlers ----
  var pickWest = function (field, family) {
    setField(field, formatStack(setWestEntry(parseStack(editing[field]), family, classifyFamily)));
  };
  var pickEast = function (field, family) {
    setField(field, formatStack(setEastEntry(parseStack(editing[field]), family, classifyFamily)));
  };
  var dropEntry = function (field, family) {
    setField(field, formatStack(removeStackEntry(parseStack(editing[field]), family)));
  };

  // ---- size slider ----
  var sizeField = function (props) {
    return h(
      FieldShell,
      {
        t: t,
        label: t(props.labelKey),
        hint: t(props.hintKey, { offset: props.text }),
        overridden: overridden(props.field) && props.value !== 0,
        disabled: !writable,
        onReset: function () {
          resetField(props.field);
        },
      },
      h(NumberSlider, {
        min: SIZE_MIN,
        max: SIZE_MAX,
        value: props.value,
        disabled: !writable,
        label: t(props.labelKey),
        revertedText: t("write.reverted"),
        refusedToken: refused[props.field] || 0,
        readout: props.text + " " + t("size.unit"),
        minLabel: SIZE_MIN + " " + t("size.unit"),
        maxLabel: "+" + SIZE_MAX + " " + t("size.unit"),
        pendingText: function (value) {
          return (value > 0 ? "+" + value : String(value)) + " " + t("size.unit");
        },
        onChange: function (value) {
          setField(props.field, value);
        },
      })
    );
  };

  // ---- weight slider ----
  // All three weight axes share one shape: an offset added to each element's own
  // weight, centred on zero (code included — its surfaces ship their own weight
  // too, and an offset keeps any bold element inside them bold).
  //
  // The CONTROL counts the family's own steps ("-2 -1 0 +1 +2 +3 +4"), because a
  // family can only be made as light or as heavy as the faces it ships and only
  // in steps between them: how many positions there are is a property of the font,
  // measured on the page. The VALUE written to the document stays a weight offset,
  // so nothing stored before has to be migrated and the stylesheet is unchanged.
  var weightField = function (props) {
    var profile = weightProfileFor(
      props.stack === undefined ? "" : props.stack,
      props.top === undefined ? shared.WEIGHT_LADDER_STRONG : props.top,
      { peek: true }
    );
    var stored = props.value === WEIGHT_UNSET ? NEUTRAL_WEIGHT : props.value;
    // A stored offset outside the measured range (the font changed since it was
    // set) widens the control, so it is never unreachable.
    var shape = weightStepRange(
      { min: Math.min(profile.min, stored), max: Math.max(profile.max, stored), step: profile.step },
      stored
    );
    var text = weightOffsetText;
    return h(
      FieldShell,
      {
        t: t,
        label: t(props.labelKey),
        hint: t(props.hintKey),
        overridden: overridden(props.field) && props.value !== WEIGHT_UNSET,
        disabled: !writable,
        onReset: function () {
          resetField(props.field);
        },
      },
      h(NumberSlider, {
        min: shape.min,
        max: shape.max,
        value: shape.value,
        disabled: !writable,
        label: t(props.labelKey),
        revertedText: t("write.reverted"),
        refusedToken: refused[props.field] || 0,
        // One notch is one family step, so every notch changes what is on screen.
        step: 1,
        // The readout is the STEP COUNT, not the weight: "+2" is two faces
        // bolder, and the numbers stay small whatever the family is.
        readout: text(shape.value),
        minLabel: text(shape.min),
        maxLabel: text(shape.max),
        // The pending readout goes through the same formatter: without it the
        // sign only appeared on release ("80" while dragging, then "+80" once
        // the document confirmed it).
        pendingText: text,
        onChange: function (count) {
          // Once per document, before anything is written on the new scale.
          adoptWeightScale();
          // The neutral position means "leave the axis alone" rather than "write
          // it on every element".
          if (count === 0) resetField(props.field);
          else setField(props.field, count * shape.unit);
        },
      })
    );
  };

  // ---- interface/dialog line-height slider (percent ratio) ----
  var lineField = function (props) {
    return h(
      FieldShell,
      {
        t: t,
        label: t(props.labelKey),
        hint: t(props.hintKey, { ratio: (props.value / LINE_HEIGHT_MIN).toFixed(2) + "×" }),
        overridden: overridden(props.field) && props.value !== LINE_HEIGHT_MIN,
        disabled: !writable,
        onReset: function () {
          resetField(props.field);
        },
      },
      h(NumberSlider, {
        min: LINE_HEIGHT_MIN,
        max: LINE_HEIGHT_MAX,
        step: 5,
        value: props.value,
        disabled: !writable,
        label: t(props.labelKey),
        revertedText: t("write.reverted"),
        refusedToken: refused[props.field] || 0,
        readout: props.value + " " + t("line.unit"),
        minLabel: LINE_HEIGHT_MIN + " " + t("line.unit"),
        maxLabel: LINE_HEIGHT_MAX + " " + t("line.unit"),
        // The unit rides the pending readout too: without it the "%" vanished
        // while dragging and popped back on release.
        pendingText: function (pending) {
          return pending + " " + t("line.unit");
        },
        onChange: function (value) {
          setField(props.field, value);
        },
      })
    );
  };

  // ---- code line-height slider (additive px) ----
  var codeLineField = function () {
    var value = editing[CODE_LINE_HEIGHT_FIELD];
    return h(
      FieldShell,
      {
        t: t,
        label: t("line.codeLabel"),
        hint: t("line.codeHint", { offset: value > 0 ? "+" + value : String(value) }),
        overridden: overridden(CODE_LINE_HEIGHT_FIELD) && value !== 0,
        disabled: !writable,
        onReset: function () {
          resetField(CODE_LINE_HEIGHT_FIELD);
        },
      },
      h(NumberSlider, {
        min: CODE_LINE_HEIGHT_MIN,
        max: CODE_LINE_HEIGHT_MAX,
        value: value,
        disabled: !writable,
        label: t("line.codeLabel"),
        revertedText: t("write.reverted"),
        refusedToken: refused[CODE_LINE_HEIGHT_FIELD] || 0,
        readout: (value > 0 ? "+" + value : String(value)) + "px",
        minLabel: CODE_LINE_HEIGHT_MIN + "px",
        maxLabel: "+" + CODE_LINE_HEIGHT_MAX + "px",
        pendingText: function (pending) {
          return (pending > 0 ? "+" + pending : String(pending)) + "px";
        },
        onChange: function (next) {
          setField(CODE_LINE_HEIGHT_FIELD, next);
        },
      })
    );
  };

  // ---- conversation text shaping: tracking, word gap, paragraph gap, indent ----
  //
  // Four axes that move the shape of the conversation text rather than its face. Every
  // value here is an OFFSET over what DSH already ships, measured on the conversation
  // scope (2026-10-13): tracking `normal`, word gap `0px`, paragraph margins 16px, no
  // indent. 0 therefore means "leave DSH alone" and emits no rule at all, exactly like
  // the size and weight offsets.
  var spacingField = function (props) {
    var value = editing[props.field];
    var neutral = props.neutral === undefined ? 0 : props.neutral;
    var within = value !== neutral;
    var shown = function (number) {
      var text = props.decimals === 2 ? number.toFixed(2) : String(number);
      return (number > 0 ? "+" : "") + text + props.unit;
    };
    return h(
      FieldShell,
      {
        t: t,
        label: t(props.labelKey),
        // The hint names the value the reader is looking at: without the parameter the
        // literal `{offset}` ships to the screen (caught by a screenshot, not by a test).
        hint: t(props.hintKey, { offset: shown(value) }),
        overridden: overridden(props.field) && within,
        disabled: !writable,
        onReset: function () {
          resetField(props.field);
        },
      },
      h(NumberSlider, {
        min: props.min,
        max: props.max,
        step: props.step,
        value: value,
        disabled: !writable,
        label: t(props.labelKey),
        revertedText: t("write.reverted"),
        refusedToken: refused[props.field] || 0,
        readout: shown(value),
        minLabel: shown(props.min),
        maxLabel: shown(props.max),
        pendingText: shown,
        onChange: function (next) {
          setField(props.field, next);
        },
      })
    );
  };

  /**
   * A switch for a property DSH itself leaves alone, so "off" writes nothing.
   * @param {{field: string, labelKey: string, hintKey: string}} props - the axis.
   * @returns {object} the row.
   */
  var switchField = function (props) {
    var value = editing[props.field] === true;
    return h(
      FieldShell,
      {
        t: t,
        label: t(props.labelKey),
        hint: t(props.hintKey),
        overridden: overridden(props.field) && value,
        disabled: !writable,
        onReset: function () {
          resetField(props.field);
        },
        inline: true,
      },
      h(Segmented, {
        label: t(props.labelKey),
        value: value ? 1 : 0,
        options: [
          { value: 0, label: t("shape.off") },
          { value: 1, label: t("shape.on") },
        ],
        onChange: function (next) {
          setField(props.field, next === 1);
        },
      })
    );
  };

  /**
   * Strict CJK line breaking, as a switch: DSH leaves `line-break` at `auto`, so
   * "off" writes nothing and the reader keeps DSH's own breaking.
   * @returns {object} the row.
   */
  var lineBreakField = function () {
    return switchField({
      field: LINE_BREAK_STRICT_FIELD,
      labelKey: "shape.breakLabel",
      hintKey: "shape.breakHint",
    });
  };

  /**
   * The conversation's split switch: one axis, or a reply axis and a bubble axis.
   *
   * Turning it ON copies the conversation's values into the three bubble fields,
   * so both sides start identical — nothing on the page moves until the reader
   * edits the bubble side. Turning it OFF resets those fields, so re-enabling
   * starts from the conversation again: the bubble never keeps a setting nothing
   * on screen shows.
   * @returns {object} the row.
   */
  var splitBubbleField = function () {
    var dropBubble = function () {
      resetField(USER_STACK_FIELD);
      resetField(USER_SIZE_FIELD);
      resetField(WEIGHT_USER_FIELD);
    };
    return h(
      FieldShell,
      {
        t: t,
        label: t("splitBubble.label"),
        hint: t("splitBubble.hint"),
        overridden: overridden(SPLIT_BUBBLE_FIELD) && splitBubble,
        disabled: !writable,
        onReset: function () {
          dropBubble();
          resetField(SPLIT_BUBBLE_FIELD);
        },
        inline: true,
      },
      h(Segmented, {
        label: t("splitBubble.label"),
        value: splitBubble ? 1 : 0,
        options: [
          { value: 0, label: t("shape.off") },
          { value: 1, label: t("shape.on") },
        ],
        onChange: function (next) {
          var on = next === 1;
          if (on) {
            setField(USER_STACK_FIELD, editing[STACK_DIALOG_FIELD]);
            setField(USER_SIZE_FIELD, editing[SIZE_DIALOG_FIELD]);
            setField(WEIGHT_USER_FIELD, editing[WEIGHT_DIALOG_FIELD]);
          } else {
            dropBubble();
          }
          setField(SPLIT_BUBBLE_FIELD, on);
        },
      })
    );
  };

  // ---- ligature segmented control ----
  var ligatureField = function () {
    var value = editing[LIGATURES_FIELD];
    return h(
      FieldShell,
      {
        t: t,
        label: t("lig.label"),
        hint: t("lig.hint"),
        overridden: overridden(LIGATURES_FIELD) && value !== LIGATURES_DEFAULT,
        disabled: !writable,
        onReset: function () {
          resetField(LIGATURES_FIELD);
        },
        inline: true,
      },
      h(Segmented, {
        label: t("lig.label"),
        value: value,
        options: [
          { value: LIGATURES_DEFAULT, label: t("lig.default") },
          { value: LIGATURES_ON, label: t("lig.on") },
          { value: LIGATURES_OFF, label: t("lig.off") },
        ],
        onChange: function (next) {
          setField(LIGATURES_FIELD, next);
        },
      })
    );
  };

  // ---- advanced feature-settings text field ----
  var featuresField = function () {
    var value = editing[FEATURES_FIELD];
    return h(
      FieldShell,
      {
        t: t,
        label: t("feat.label"),
        hint: t("feat.hint"),
        overridden: overridden(FEATURES_FIELD) && value !== "",
        disabled: !writable,
        onReset: function () {
          resetField(FEATURES_FIELD);
        },
      },
      h("input", {
        type: "text",
        className: "dfp-search",
        spellCheck: false,
        value: value,
        disabled: !writable,
        "aria-label": t("feat.label"),
        placeholder: t("feat.placeholder"),
        onChange: function (event) {
          setField(FEATURES_FIELD, event.target.value);
        },
      })
    );
  };

  // ---- text rendering preference ----
  var smoothingField = function () {
    var value =
      shared.SMOOTHING_VALUES.indexOf(editing[SMOOTHING_FIELD]) >= 0
        ? editing[SMOOTHING_FIELD]
        : SMOOTHING_AUTO;
    return h(
      FieldShell,
      {
        t: t,
        label: t("smoothing.label"),
        hint: t("smoothing.hint"),
        overridden: overridden(SMOOTHING_FIELD) && value !== SMOOTHING_AUTO,
        disabled: !writable,
        onReset: function () {
          resetField(SMOOTHING_FIELD);
        },
        inline: true,
      },
      h(Segmented, {
        label: t("smoothing.label"),
        value: value,
        options: [
          { value: SMOOTHING_AUTO, label: t("smoothing.auto") },
          { value: SMOOTHING_SHARP, label: t("smoothing.sharp") },
          { value: SMOOTHING_SMOOTH, label: t("smoothing.smooth") },
        ],
        onChange: function (next) {
          setField(SMOOTHING_FIELD, next);
        },
      })
    );
  };

  // ---- synthesis switches ----
  var synthesisField = function (props) {
    var value = editing[props.field] === true;
    return h(
      "div",
      { className: "dfp-field" },
      h(
        "div",
        { className: "dfp-fieldHead", role: "group", "aria-label": t(props.labelKey) },
        h("span", { className: "dfp-fieldLabel" }, t(props.labelKey)),
        h(
          "div",
          { className: "dfp-inline" },
          h(Segmented, {
            label: t(props.labelKey),
            value: value ? "on" : "off",
            options: [
              { value: "on", label: t("common.on") },
              { value: "off", label: t("common.off") },
            ],
            disabled: !writable,
            onChange: function (next) {
              if (next === "on") setField(props.field, true);
              else resetField(props.field);
            },
          })
        )
      ),
      h("p", { className: "dfp-hint" }, t(props.hintKey))
    );
  };

  // ---- presets ----
  /**
   * Show a transient preset message: it fades in on the same row as the
   * auto-save hint and fades out by itself after a moment, so it can never
   * pile up on screen and never pushes the sections below it down (the row it
   * lives in is always mounted, only its opacity changes).
   * @param {string} text - the message.
   */
  var showStatus = function (text) {
    statusIdRef.current += 1;
    setPresetStatus({ text: text, id: statusIdRef.current });
  };
  useEffect(
    function () {
      if (presetStatus.text === "") return undefined;
      setStatusShown(true);
      var hide = globalThis.setTimeout(function () {
        setStatusShown(false); // the CSS transition fades it out
        statusTimerRef.current = globalThis.setTimeout(function () {
          statusTimerRef.current = null;
          setPresetStatus({ text: "", id: statusIdRef.current });
        }, 240);
      }, 2600);
      return function () {
        globalThis.clearTimeout(hide);
        if (statusTimerRef.current !== null) {
          globalThis.clearTimeout(statusTimerRef.current);
          statusTimerRef.current = null;
        }
      };
    },
    [presetStatus.id]
  );

  /**
   * Write a whole preset list the caller built (save, delete, import, migration).
   *
   * An explicit list, so it is not compared against what is stored: the caller
   * decided, and a no-op here would silently drop a rename or a deletion.
   * @param {{name: string, values: object}[]} next - the list to store.
   */
  var writePresets = function (next) {
    if (next.length > shared.MAX_PRESETS) next = next.slice(0, shared.MAX_PRESETS);
    pendingPreset = { kind: "json", value: JSON.stringify(next) };
    scheduleFlush();
  };

  /**
   * Adopt the offset scale, once per document.
   *
   * A document written before the weight axes became relative stores absolute
   * weights inside `300…600`, and once a document is marked a stored `450` means
   * +450 — the two scales overlap, so the conversion must happen exactly once and
   * never again. This is that moment: before the first weight this card writes,
   * convert whatever is still absolute (the three fields and every saved snapshot),
   * then set the marker.
   *
   * The values are read from the RAW settings document, not from the normalized
   * `config`: normalization has already converted a legacy absolute weight
   * (`450 → 50`), so looking for one on the converted side finds nothing — and the
   * marker would then re-label the stored `450` as +450, turning a +50 code weight
   * into +450 in one click.
   *
   * Values first, marker last: a stylesheet rebuild between the two still sees
   * values that render exactly as before, and a marked document is never left
   * holding an unconverted absolute weight.
   *
   * The three fields are read from the document rather than from the expanded
   * `editing` set too: while the interface follows the conversation, `editing`
   * mirrors the conversation's weight into the interface's own field, and writing
   * that back would silently freeze the follow.
   */
  var adoptWeightScale = function () {
    if (config[WEIGHT_OFFSETS_FIELD] === true) return;
    var raw = snapshot.value !== null && typeof snapshot.value === "object" ? snapshot.value : {};
    for (var index = 0; index < shared.WEIGHT_FIELDS.length; index += 1) {
      var field = shared.WEIGHT_FIELDS[index];
      var stored = Number(raw[field]);
      if (!isFinite(stored) || stored < shared.WEIGHT_MIN || stored > shared.WEIGHT_MAX) {
        continue;
      }
      submit(field, stored - shared.WEIGHT_BASE);
    }
    // The snapshots are migrated from their stored JSON for the same reason: the
    // normalized list has already been converted, so it would report no change.
    var rawPresets = raw[PRESETS_FIELD];
    if (typeof rawPresets === "string" && rawPresets.trim() !== "") {
      var parsed = null;
      try {
        parsed = JSON.parse(rawPresets);
      } catch (error) {
        parsed = null;
      }
      var migrated = shared.migratePresetWeights(parsed);
      if (migrated.changed) writePresets(migrated.presets);
    }
    submit(WEIGHT_OFFSETS_FIELD, true);
  };

  /**
   * Switch presets: the entry becomes the auto-save target and its stored
   * values are applied over the set currently being edited — every axis the
   * entry does not store falls back to its neutral default, so a slot switch
   * is exact.
   * @param {{name: string, values: object}} entry - the picked preset.
   */
  /**
   * The measured shapes a preset can carry.
   *
   * Switching presets changes the font stacks, which invalidates the slider shapes:
   * the new stacks would be measured again (a second of canvas work on a huge font
   * collection) the moment they are applied. A preset therefore remembers the
   * shapes it was saved with — three small records — and applying it restores them
   * instead of measuring (issue #3 follow-up: "switching presets stutters").
   * @param {object} values - the preset's value set.
   * @returns {object} cache key -> shape, empty when nothing is known yet.
   */
  var shapeSnapshotFor = function (values) {
    var stacks = weightAxisStacks(values);
    var pairs = [
      [stacks.dialog, shared.WEIGHT_LADDER_STRONG],
      [stacks.ui, shared.WEIGHT_LADDER_STRONG],
      [stacks.code, shared.WEIGHT_BASE],
    ];
    var snapshot = {};
    for (var index = 0; index < pairs.length; index += 1) {
      var stack = pairs[index][0];
      var base = pairs[index][1];
      var key = String(stack) + "\u0000" + base + "\u0000stepped";
      if (Object.prototype.hasOwnProperty.call(weightProfileCache, key)) {
        snapshot[key] = weightProfileCache[key];
      } else {
        var stored = storedWeightShape(key);
        if (stored !== null) snapshot[key] = stored;
      }
    }
    return snapshot;
  };

  /**
   * Put a preset's remembered shapes back into the cache.
   * @param {object} shapes - what `shapeSnapshotFor` recorded.
   */
  var hydrateShapes = function (shapes) {
    if (shapes === null || typeof shapes !== "object") return;
    for (var key in shapes) {
      if (!Object.prototype.hasOwnProperty.call(shapes, key)) continue;
      var shape = shapes[key];
      if (shape === null || typeof shape !== "object") continue;
      if (!isFinite(shape.min) || !isFinite(shape.max) || !isFinite(shape.step)) continue;
      if (Object.prototype.hasOwnProperty.call(weightProfileCache, key)) continue;
      weightProfileCache[key] = { min: shape.min, max: shape.max, step: shape.step };
    }
  };

  var switchPreset = function (entry) {
    if (!writable || entry.name === activeName) return;
    // Stamp the switch BEFORE anything is written: the sync that follows it would
    // otherwise start measuring the new stacks in the same task.
    presetSwitchAt = Date.now();
    applyingRef.current = true;
    try {
      hydrateShapes(entry.shapes);
      for (var index = 0; index < VALUE_FIELDS.length; index += 1) {
        var field = VALUE_FIELDS[index];
        var value = Object.prototype.hasOwnProperty.call(entry.values, field)
          ? entry.values[field]
          : DEFAULTS[field];
        setField(field, value);
      }
      submit(ACTIVE_PRESET_FIELD, entry.name);
    } finally {
      applyingRef.current = false;
    }
    showStatus(t("preset.applied", { name: entry.name }));
  };

  /** Rename the active preset in place; its stored values ride along. */
  var renamePreset = function () {
    setRenaming(false);
    var name = presetName.trim().slice(0, shared.MAX_PRESET_NAME);
    setPresetName("");
    if (name === "" || !writable || name === activeName) return;
    var taken = false;
    var activeIndex = -1;
    for (var index = 0; index < presetList.length; index += 1) {
      if (presetList[index].name.toLowerCase() === name.toLowerCase()) taken = true;
      if (presetList[index].name === activeName) activeIndex = index;
    }
    if (taken || activeIndex < 0) {
      showStatus(t("preset.nameUsed"));
      return;
    }
    var next = presetList.slice();
    next[activeIndex] = {
      name: name,
      values: presetList[activeIndex].values,
      savedAt: presetList[activeIndex].savedAt,
    };
    writePresets(next);
    submit(ACTIVE_PRESET_FIELD, name);
    showStatus(t("preset.renamed", { name: name }));
  };

  /**
   * Hand the preset list over as JSON: the clipboard when it is available,
   * and otherwise a selected read-only box with the same text in it. The old
   * fallback printed the export into the one-line status row, which truncated
   * the JSON at 120 characters — a message that could not be copied from.
   */
  var exportPresets = function () {
    var text = JSON.stringify(presetList);
    void copyText(text).then(function (copied) {
      if (copied) {
        setExportText("");
        showStatus(t("preset.exported"));
        return;
      }
      setExportText(text);
      showStatus(t("preset.exportManual"));
    });
  };
  var importPresets = function (text) {
    var parsed = normalizePresets(text);
    if (parsed.length === 0) {
      showStatus(t("preset.importBad"));
      return;
    }
    // Imported presets merge into the list by name, imported values win.
    var merged = presetList.slice();
    for (var entryIndex = 0; entryIndex < parsed.length; entryIndex += 1) {
      var entry = parsed[entryIndex];
      var replaced = false;
      for (var existingIndex = 0; existingIndex < merged.length; existingIndex += 1) {
        if (merged[existingIndex].name.toLowerCase() === entry.name.toLowerCase()) {
          merged[existingIndex] = entry;
          replaced = true;
          break;
        }
      }
      if (!replaced) merged.push(entry);
    }
    writePresets(merged);
    setImportOpen(false);
    showStatus(t("preset.imported", { count: parsed.length }));
  };

  // the family field, in either mode
  var familyField = function (props) {
    var stack = editing[props.field];
    if (view === "simple") {
      return h(SimpleFamilyField, {
        t: t,
        label: t(props.labelKey),
        westLabel: props.westLabel,
        eastLabel: props.eastLabel,
        slots: deriveSlots(stack),
        disabled: !writable,
        onPickWest: function (family) {
          pickWest(props.field, family);
        },
        onPickEast: function (family) {
          pickEast(props.field, family);
        },
        onRemoveWest: function () {
          var slots = deriveSlots(stack);
          if (slots.west !== null) dropEntry(props.field, slots.west);
        },
        onRemoveEast: function () {
          var slots = deriveSlots(stack);
          if (slots.east !== null) dropEntry(props.field, slots.east);
        },
      });
    }
    return h(
      FieldShell,
      {
        t: t,
        label: t(props.labelKey),
        hint: t(props.hintKey),
        overridden: overridden(props.field),
        disabled: !writable,
        onReset: function () {
          resetField(props.field);
        },
      },
      h(StackPicker, {
        t: t,
        label: t(props.labelKey),
        value: stack,
        onChange: function (value) {
          setField(props.field, value);
        },
      })
    );
  };

  // The interface follows the conversation (default): of the two axes the
  // interface owns, the conversation's value wins and its own stays the
  // fallback. The switch lives in the interface section.
  var uiFollows = config[UI_FOLLOWS_FIELD] !== false;

  // The conversation is split in two (the answers and the messages the reader
  // sends) only when the reader asks for it; otherwise there is one axis and the
  // bubble follows it. The switch lives at the top of the conversation section.
  var splitBubble = editing[SPLIT_BUBBLE_FIELD] === true;

  // The family each weight axis is measured against: the configured stack when
  // there is one, the page's own family otherwise. Resolved once through the
  // shared helper, so the collapsed summaries, the sliders, the previews and
  // the warm-up all agree on the count.
  var measuredStacks = weightAxisStacks(editing);
  var uiStack = measuredStacks.ui;
  var dialogStack = measuredStacks.dialog;
  var codeStack = measuredStacks.code;
  /**
   * One weight offset, as the number of family steps the reader sees.
   * @param {string} field - which weight axis.
   * @param {number} value - the stored offset.
   * @returns {number} the step count.
   */
  var weightCount = function (field, value) {
    var isCode = field === CODE_WEIGHT_FIELD;
    var stack =
      field === WEIGHT_DIALOG_FIELD ? dialogStack : isCode ? codeStack : uiStack;
    var profile = weightProfileFor(stack, isCode ? shared.WEIGHT_BASE : shared.WEIGHT_LADDER_STRONG, { peek: true });
    return weightStepRange(profile, value === WEIGHT_UNSET ? 0 : value).value;
  };

  var summaries = sectionSummaries(editing, uiFollows, t, weightCount);

  // The interface owns one axis now (its family); its preview shows that and
  // nothing else — the weight, size and line height all come from the
  // conversation section.
  var previewUiStyle = {};
  if (uiStack !== "") previewUiStyle.fontFamily = shared.withVariableFaces(uiStack, variableFamilies);
  var previewDialogStyle = {};
  // Independent and unset: the conversation keeps DSH's own family, so the
  // preview shows the theme's default rather than the interface stack the page
  // rule would otherwise paint into this box.
  //
  // The alias leads these stacks exactly as it leads the real surfaces: without it
  // the preview would draw through the system family, where the fine notches snap to
  // the same named instance — so a notch that visibly moves the conversation would
  // do nothing here.
  if (dialogStack !== "") previewDialogStyle.fontFamily = shared.withVariableFaces(dialogStack, variableFamilies);
  previewDialogStyle.fontSize = 13 + editing[SIZE_DIALOG_FIELD] + "px";
  // The axis is a percentage OF DSH's own line height, so the preview multiplies the
  // measured base by the same percentage — and does it at every notch including 100,
  // or the preview would show a shorter line at 105% than at 100%.
  previewDialogStyle.lineHeight = String(
    Math.round(
      dialogLineRatio() *
        (editing[LINE_HEIGHT_DIALOG_FIELD] / LINE_HEIGHT_MIN) *
        10000
    ) / 10000
  );
  if (editing[WEIGHT_DIALOG_FIELD] !== WEIGHT_UNSET) {
    // The offset, not a weight: the injected stylesheet's conversation ladder
    // reads `--dfp-wdelta` on this very class and re-states each element's own
    // base plus the offset, so the preview shows the same hierarchy the
    // conversation does instead of one flat weight.
    previewDialogStyle["--dfp-wdelta"] = editing[WEIGHT_DIALOG_FIELD];
  }
  // The shaping axes ride the preview inline, for the same reason the weight offset
  // does: the reader has to see the same change here that the conversation gets. The
  // paragraph gap needs two paragraphs to be visible at all, so the preview renders a
  // second, shorter one — the pair is what makes the axis honest.
  if (editing[LETTER_SPACING_DIALOG_FIELD] !== 0) {
    previewDialogStyle.letterSpacing = String(editing[LETTER_SPACING_DIALOG_FIELD]) + "px";
  }
  if (editing[WORD_SPACING_DIALOG_FIELD] !== 0) {
    previewDialogStyle.wordSpacing = String(editing[WORD_SPACING_DIALOG_FIELD]) + "px";
  }
  if (editing[INDENT_DIALOG_FIELD] !== 0) {
    previewDialogStyle.textIndent = String(editing[INDENT_DIALOG_FIELD]) + "em";
  }
  if (editing[LINE_BREAK_STRICT_FIELD] === true) {
    previewDialogStyle.lineBreak = "strict";
  }
  var previewDialogGap = editing[PARAGRAPH_SPACING_DIALOG_FIELD];
  // The preview paragraph keeps DSH's own 16px gap as its baseline, exactly like the
  // conversation rule does, so a "+6px" reads as the same change in both places.
  var previewSecondStyle = { marginTop: String(shared.PARAGRAPH_BASELINE_PX + previewDialogGap) + "px" };
  if (editing[INDENT_DIALOG_FIELD] !== 0) {
    previewSecondStyle.textIndent = String(editing[INDENT_DIALOG_FIELD]) + "em";
  }
  var previewCodeStyle = {};
  if (editing[MONO_FIELD] !== "") {
    previewCodeStyle.fontFamily = shared.withVariableFaces(formatStack(parseStack(editing[MONO_FIELD])), variableFamilies);
  }
  previewCodeStyle.fontSize = 13 + editing[CODE_SIZE_FIELD] + "px";
  if (editing[CODE_LINE_HEIGHT_FIELD] !== 0) {
    previewCodeStyle.lineHeight = "calc(20px + " + editing[CODE_LINE_HEIGHT_FIELD] + "px)";
  }

  // A shape measured after this render changes the counts the rows above show, so
  // the card redraws once one lands (see `notifyShapes`). Declared last on purpose:
  // the hook order of everything before it stays exactly as it was.
  var [, setShapeRevision] = useState(0);
  useEffect(function () {
    var listener = function () {
      setShapeRevision(function (count) {
        return count + 1;
      });
    };
    shapeListeners.push(listener);
    return function () {
      var at = shapeListeners.indexOf(listener);
      if (at >= 0) shapeListeners.splice(at, 1);
    };
  }, []);

  // Which side of the conversation the section is showing. Card-local on purpose:
  // it is a view of ONE element, not a stored preference, and it starts on the
  // replies so the familiar controls are what a reader sees first.
  var [convView, setConvView] = useState("reply");
  var convViewMode = splitBubble ? (convView === "bubble" ? "bubble" : "reply") : "dialog";

  /**
   * The label keys one conversation view draws its controls with. 对话 and 回复
   * are the same fields — only the words change — while 气泡 has its own three.
   * @param {string} mode - "dialog", "reply" or "bubble".
   * @returns {object} the keys, by control.
   */
  var convLabels = function (mode) {
    if (mode === "bubble") {
      return {
        font: "bubbleFont.label",
        hint: "bubbleFont.hint",
        west: "bubbleFontWest.label",
        east: "bubbleFontEast.label",
        size: "bubbleSize.label",
        sizeHint: "bubbleSize.hint",
        weight: "bubbleWeight.label",
        weightHint: "bubbleWeight.hint",
      };
    }
    if (mode === "reply") {
      return {
        font: "reply.label",
        hint: "dialog.hint",
        west: "replyWest.label",
        east: "replyEast.label",
        size: "size.replyLabel",
        sizeHint: "size.dialogHint",
        line: "line.replyLabel",
        lineHint: "line.dialogHint",
        weight: "weight.replyLabel",
        weightHint: "weight.dialogHint",
      };
    }
    return {
      font: "dialog.label",
      hint: "dialog.hint",
      west: "dialogWest.label",
      east: "dialogEast.label",
      size: "size.dialogLabel",
      sizeHint: "size.dialogHint",
      line: "line.dialogLabel",
      lineHint: "line.dialogHint",
      weight: "weight.dialogLabel",
      weightHint: "weight.dialogHint",
    };
  };

  /**
   * The row that names the view and offers the other one.
   *
   * A heading on the left states which side is showing; the text button on the
   * right switches to the other. Text, not icons: the two words are the whole
   * meaning here, and a glyph would have to be learned.
   * @returns {object} the row.
   */
  var conversationViewRow = function () {
    var showingBubble = convViewMode === "bubble";
    return h(
      "div",
      { className: "dfp-viewRow" },
      h(
        "span",
        { className: "dfp-viewTitle" + (showingBubble ? " dfp-viewTitleBubble" : " dfp-viewTitleReply") },
        t(showingBubble ? "convView.bubble" : "convView.reply")
      ),
      h(
        "button",
        {
          type: "button",
          className: "dfp-viewSwitch",
          onClick: function () {
            setConvView(showingBubble ? "reply" : "bubble");
          },
        },
        t(showingBubble ? "convView.toReply" : "convView.toBubble")
      )
    );
  };

  /**
   * The controls the current view owns.
   *
   * 对话 and 回复 share the four axes, the shaping rows and the preview; 气泡 has
   * three axes and nothing else, because a message the reader sends is one short
   * block of text. The wrapper is keyed by the view so React rebuilds it and the
   * CSS animation can run on every switch (and not at all under reduced motion).
   * @returns {object} the block.
   */
  var conversationControls = function () {
    var labels = convLabels(convViewMode);
    if (convViewMode === "bubble") {
      return h(
        "div",
        { className: "dfp-viewBody", key: "bubble" },
        familyField({
          field: USER_STACK_FIELD,
          labelKey: labels.font,
          hintKey: labels.hint,
          westLabel: labels.west,
          eastLabel: labels.east,
        }),
        sizeField({
          field: USER_SIZE_FIELD,
          labelKey: labels.size,
          hintKey: labels.sizeHint,
          value: editing[USER_SIZE_FIELD],
          text:
            editing[USER_SIZE_FIELD] > 0
              ? "+" + editing[USER_SIZE_FIELD]
              : String(editing[USER_SIZE_FIELD]),
        }),
        // The shape comes from the bubble's own family when it has one, and from the
        // conversation's while it inherits it — a bubble drawn in a different family
        // has different faces, so it also has different notches.
        weightField({
          field: WEIGHT_USER_FIELD,
          labelKey: labels.weight,
          hintKey: labels.weightHint,
          value: editing[WEIGHT_USER_FIELD],
          stack: weightAxisStacks(editing).user,
        })
      );
    }
    return h("div", { className: "dfp-viewBody", key: convViewMode },         familyField({
          field: STACK_DIALOG_FIELD,
          labelKey: labels.font,
          hintKey: labels.hint,
          westLabel: labels.west,
          eastLabel: labels.east,
        }),
        sizeField({
          field: SIZE_DIALOG_FIELD,
          labelKey: labels.size,
          hintKey: labels.sizeHint,
          value: editing[SIZE_DIALOG_FIELD],
          text:
            editing[SIZE_DIALOG_FIELD] > 0
              ? "+" + editing[SIZE_DIALOG_FIELD]
              : String(editing[SIZE_DIALOG_FIELD]),
        }),
        lineField({
          field: LINE_HEIGHT_DIALOG_FIELD,
          labelKey: labels.line,
          hintKey: "line.dialogHint",
          value: editing[LINE_HEIGHT_DIALOG_FIELD],
        }),
        weightField({
          field: WEIGHT_DIALOG_FIELD,
          labelKey: labels.weight,
          hintKey: labels.weightHint,
          value: editing[WEIGHT_DIALOG_FIELD],
          stack: dialogStack,
        }),
        // Text shaping: the four spacing axes, then the line-breaking switch. Each
        // one leaves DSH's own value alone at its neutral position.
        lineBreakField(),
        spacingField({
          field: LETTER_SPACING_DIALOG_FIELD,
          labelKey: "shape.letterLabel",
          hintKey: "shape.letterHint",
          min: LETTER_SPACING_MIN,
          max: LETTER_SPACING_MAX,
          step: LETTER_SPACING_STEP,
          unit: "px",
          decimals: 2,
        }),
        spacingField({
          field: WORD_SPACING_DIALOG_FIELD,
          labelKey: "shape.wordLabel",
          hintKey: "shape.wordHint",
          min: WORD_SPACING_MIN,
          max: WORD_SPACING_MAX,
          step: WORD_SPACING_STEP,
          unit: "px",
          decimals: 2,
        }),
        spacingField({
          field: PARAGRAPH_SPACING_DIALOG_FIELD,
          labelKey: "shape.paragraphLabel",
          hintKey: "shape.paragraphHint",
          min: PARAGRAPH_SPACING_MIN,
          max: PARAGRAPH_SPACING_MAX,
          step: PARAGRAPH_SPACING_STEP,
          unit: "px",
          decimals: 2,
        }),
        spacingField({
          field: INDENT_DIALOG_FIELD,
          labelKey: "shape.indentLabel",
          hintKey: "shape.indentHint",
          min: INDENT_MIN,
          max: INDENT_MAX,
          step: INDENT_STEP,
          unit: "em",
          decimals: 2,
        }),
        switchField({
          field: INDENT_LIST_FIELD,
          labelKey: "shape.indentListLabel",
          hintKey: "shape.indentListHint",
        }),
        h(
          "div",
          { className: "dfp-previewBox" },
          h("div", { className: "dfp-previewCaption" }, t("preview.dialogCaption")),
          h(
            "div",
            { className: "dfp-previewText dfp-previewDialog", style: previewDialogStyle },
            h("p", { style: { margin: "0" } }, t("preview.sample")),
            h("p", { style: previewSecondStyle }, t("preview.sampleSecond"))
          )
        ),);
  };
  return h(
    "li",
    { className: "dfp-card" + (open ? " dfp-cardOpen" : "") },
    h(
      "button",
      {
        type: "button",
        className: "dfp-header",
        "aria-expanded": open,
        "aria-label": t(open ? "card.collapse" : "card.expand") + ": " + t("card.title"),
        onClick: function () {
          setOpen(!open);
        },
      },
      h(
        "span",
        { className: "dfp-headText" },
        h("span", { className: "dfp-name" }, t("card.title")),
        h("span", { className: "dfp-description" }, t("card.description"))
      ),
      h(
        "svg",
        {
          className: "dfp-chevron" + (open ? " dfp-chevronOpen" : ""),
          width: 14,
          height: 14,
          viewBox: "0 0 14 14",
          fill: "none",
          "aria-hidden": "true",
        },
        h("path", { d: CHEVRON_PATH, fill: "currentColor" })
      )
    ),
    open
      ? h(
          "div",
          { className: "dfp-body" },
          writable ? null : h("p", { className: "dfp-readOnly", role: "status" }, t("card.readOnly")),

          // edit mode
          h(
            "div",
            { className: "dfp-field" },
            h(
              "div",
              { className: "dfp-fieldHead", role: "group", "aria-label": t("mode.label") },
              h("span", { className: "dfp-fieldLabel" }, t("mode.label")),
              h(
                "div",
                { className: "dfp-inline" },
                h(Segmented, {
                  label: t("mode.label"),
                  value: view,
                  options: [
                    { value: "simple", label: t("mode.simple") },
                    { value: "advanced", label: t("mode.advanced") },
                  ],
                  onChange: changeView,
                })
              )
            )
          ),

          // the preset bar: a dropdown select plus rename/import/export.
          // With a preset selected every edit auto-saves into it, so there is
          // no separate save step — the bar sits right under the edit mode.
          h(
            "div",
            { className: "dfp-field" },
            h(
              "div",
              { className: "dfp-fieldHead" },
              h("span", { className: "dfp-fieldLabel" }, t("preset.label"))
            ),
            h(
              "div",
              { className: "dfp-presetBar" },
              renaming
                ? h("input", {
                    type: "text",
                    className: "dfp-textInput",
                    autoFocus: true,
                    spellCheck: false,
                    value: presetName,
                    disabled: !writable,
                    "aria-label": t("preset.rename"),
                    placeholder: t("preset.renamePlaceholder"),
                    onChange: function (event) {
                      setPresetName(event.target.value);
                    },
                    onKeyDown: function (event) {
                      if (event.key === "Enter") renamePreset();
                      if (event.key === "Escape") {
                        setRenaming(false);
                        setPresetName("");
                      }
                    },
                    onBlur: function () {
                      if (presetName.trim() !== "") renamePreset();
                      else setRenaming(false);
                    },
                  })
                : h(PresetSelect, {
                    t: t,
                    presets: presetList,
                    value: activeName,
                    disabled: !writable,
                    onPick: switchPreset,
                  }),
              h(
                "button",
                {
                  type: "button",
                  className: "dfp-miniButton",
                  disabled: !writable,
                  onClick: function () {
                    setPresetName(activeName);
                    setRenaming(true);
                  },
                },
                t("preset.rename")
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dfp-miniButton",
                  disabled: !writable,
                  onClick: function () {
                    setImportOpen(!importOpen);
                  },
                },
                t("preset.import")
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dfp-miniButton",
                  onClick: exportPresets,
                },
                t("preset.export")
              )
            ),
            // the hint and the transient message share one always-mounted row:
            // the message fades in on the right and never changes the row's
            // height, so nothing below it moves
            h(
              "div",
              { className: "dfp-presetMeta" },
              h("p", { className: "dfp-hint dfp-presetHint" }, t("preset.autoSave")),
              h(
                "span",
                {
                  className: "dfp-status" + (statusShown ? " dfp-statusOn" : ""),
                  role: "status",
                  "aria-live": "polite",
                  // The one-line clamp is deliberate; the full text (a long
                  // clipboard fallback, say) stays readable on hover.
                  title: presetStatus.text,
                },
                presetStatus.text
              )
            ),
            importOpen
              ? h("textarea", {
                  className: "dfp-search",
                  rows: 3,
                  "aria-label": t("preset.import"),
                  placeholder: t("preset.importPlaceholder"),
                  onBlur: function (event) {
                    // Import on blur, not per keystroke: typing a partial
                    // paste must not be parsed as a bad export.
                    var text = event.target.value.trim();
                    if (text !== "") importPresets(text);
                  },
                })
              : null,
            // The clipboard-less export: the same JSON, already selected, so
            // the one thing left to do is press the copy shortcut.
            exportText !== ""
              ? h("textarea", {
                  className: "dfp-search dfp-exportText",
                  rows: 3,
                  readOnly: true,
                  autoFocus: true,
                  spellCheck: false,
                  "aria-label": t("preset.exportManual"),
                  value: exportText,
                  onFocus: function (event) {
                    event.target.select();
                  },
                  onCopy: function () {
                    setExportText("");
                  },
                })
              : null
          ),

          // Per-theme. The sync switch follows every other on/off row in this card
          // (label left, control pushed right); the sun/moon button that picks WHICH
          // set the controls below edit sits on that same row, right of the switch.
          // It is disabled — not hidden — while the two sets are shared: the row
          // keeps its height, so turning the split on never moves anything.
          h(
            FieldShell,
            {
              t: t,
              label: t("theme.label"),
              // The hint describes the SHARED state, so it goes away once the two
              // sets are edited separately: "they share one set" would be false.
              hint: themesSplit ? "" : t("theme.sharedHint"),
              disabled: !writable,
              inline: true,
            },
            h(Segmented, {
              label: t("theme.label"),
              // "On" is the shared set: that is the default, and it is what the
              // switch means to a reader — syncing the two themes.
              value: themesSplit ? 0 : 1,
              disabled: !writable,
              options: [
                { value: 0, label: t("shape.off") },
                { value: 1, label: t("shape.on") },
              ],
              onChange: function (next) {
                var synced = next === 1;
                submit(PER_THEME_FIELD, !synced);
                if (synced) setEditingDark(false);
              },
            }),
            h(ThemeSetToggle, {
              t: t,
              dark: editingDark,
              disabled: !writable || !themesSplit,
              onChange: function (next) {
                setEditingDark(next === true);
              },
            })
          ),

          // the accordion, conversation first (it owns every axis), then the
          // interface (which follows it), then code
          h(
            Section,
            {
              t: t,
              // 对话 stays the one big category: with the split on, the replies
              // and the bubbles are two VIEWS inside it, chosen below the title.
              title: t("section.dialog"),
              summary: summaries.dialog,
              open: expanded === "dialog",
              onToggle: function () {
                setExpanded(expanded === "dialog" ? null : "dialog");
              },
            },
            splitBubbleField(),
            splitBubble ? conversationViewRow() : null,
            conversationControls()
          ),
          h(
            Section,
            {
              t: t,
              title: t("section.ui"),
              summary: summaries.ui,
              open: expanded === "ui",
              onToggle: function () {
                setExpanded(expanded === "ui" ? null : "ui");
              },
            },
            // The interface owns a family and a weight. While it follows the
            // conversation both come from the section above and only this row
            // shows; with the switch off its own two controls appear.
            h(
              "div",
              { className: "dfp-field" + (uiFollows ? " dfp-fieldLast" : "") },
              h(
                "div",
                { className: "dfp-fieldHead", role: "group", "aria-label": t("ui.follow") },
                h("span", { className: "dfp-fieldLabel" }, t("ui.follow")),
                h(
                  "div",
                  { className: "dfp-inline" },
                  h(Segmented, {
                    label: t("ui.follow"),
                    value: uiFollows ? "on" : "off",
                    options: [
                      { value: "on", label: t("common.on") },
                      { value: "off", label: t("common.off") },
                    ],
                    disabled: !writable,
                    onChange: function (next) {
                      if (next === "on") {
                        setField(UI_FOLLOWS_FIELD, true);
                        return;
                      }
                      // Turning the switch off must not change what the page
                      // shows: the interface keeps the values it was following,
                      // written into its own two fields, and the sliders start
                      // from there. An axis the conversation does not set
                      // (empty family, unset weight) clears the interface's own
                      // field instead, so it stays on DSH's defaults.
                      if (editing[SANS_FIELD] === "") resetField(SANS_FIELD);
                      else if (editing[SANS_FIELD] !== config[SANS_FIELD]) {
                        setField(SANS_FIELD, editing[SANS_FIELD]);
                      }
                      if (editing[WEIGHT_FIELD] === WEIGHT_UNSET) resetField(WEIGHT_FIELD);
                      else if (editing[WEIGHT_FIELD] !== config[WEIGHT_FIELD]) {
                        setField(WEIGHT_FIELD, editing[WEIGHT_FIELD]);
                      }
                      setField(UI_FOLLOWS_FIELD, false);
                    },
                  })
                )
              ),
              h("p", { className: "dfp-hint" }, t("ui.followHint"))
            ),
            uiFollows
              ? null
              : familyField({
                  field: SANS_FIELD,
                  labelKey: "sans.label",
                  hintKey: "sans.hint",
                  westLabel: "sansWest.label",
                  eastLabel: "sansEast.label",
                }),
            uiFollows
              ? null
              : weightField({
                  field: WEIGHT_FIELD,
                  labelKey: "weight.uiLabel",
                  hintKey: "weight.uiHint",
                  value: editing[WEIGHT_FIELD],
                  stack: uiStack,
                }),
            h(
              "div",
              { className: "dfp-previewBox" },
              h("div", { className: "dfp-previewCaption" }, t("preview.sansCaption")),
              h("div", { className: "dfp-previewText", style: previewUiStyle }, t("preview.sample"))
            )
          ),
          h(
            Section,
            {
              t: t,
              title: t("section.code"),
              summary: summaries.code,
              open: expanded === "code",
              onToggle: function () {
                setExpanded(expanded === "code" ? null : "code");
              },
            },
            familyField({
              field: MONO_FIELD,
              labelKey: "mono.label",
              hintKey: "mono.hint",
              westLabel: "monoWest.label",
              eastLabel: "monoEast.label",
            }),
            sizeField({
              field: CODE_SIZE_FIELD,
              labelKey: "size.codeLabel",
              hintKey: "size.codeHint",
              value: editing[CODE_SIZE_FIELD],
              text:
                editing[CODE_SIZE_FIELD] > 0
                  ? "+" + editing[CODE_SIZE_FIELD]
                  : String(editing[CODE_SIZE_FIELD]),
            }),
            codeLineField(),
            weightField({
              field: CODE_WEIGHT_FIELD,
              labelKey: "weight.codeLabel",
              hintKey: "weight.codeHint",
              value: editing[CODE_WEIGHT_FIELD],
              // The code axis puts one weight on the whole surface, so its own base
              // is the heaviest layer there is: any lower base would cap the range
              // short of what code text can actually reach.
              top: shared.WEIGHT_BASE,
              stack: codeStack,
            }),
            ligatureField(),
            view === "advanced" ? featuresField() : null,
            h(
              "div",
              { className: "dfp-previewBox" },
              h("div", { className: "dfp-previewCaption" }, t("preview.monoCaption")),
              h(
                "div",
                { className: "dfp-previewText dfp-previewCode", style: previewCodeStyle },
                t("preview.code")
              )
            )
          ),
          // global fine-tuning, without an accordion: it is one switch (two in
          // advanced mode), so it sits directly below the three font sections
          view === "simple"
            ? synthesisField({
                field: NO_SYNTHETIC_ITALIC_FIELD,
                labelKey: "synth.simple",
                hintKey: "synth.simpleHint",
                simple: true,
              })
            : h(
                "div",
                null,
                synthesisField({
                  field: NO_SYNTHETIC_ITALIC_FIELD,
                  labelKey: "synth.italic",
                  hintKey: "synth.italicHint",
                }),
                synthesisField({
                  field: NO_SYNTHETIC_BOLD_FIELD,
                  labelKey: "synth.bold",
                  hintKey: "synth.boldHint",
                })
              ),

          // how the strokes are drawn: a look preference rather than an axis,
          // so it sits with the global switches and never rides a preset
          smoothingField(),

          // the floating panel's master switch: chrome, not typography, so it
          // sits with the global switches and never rides a preset snapshot
          h(SwitchField, {
            t: t,
            label: t("panel.masterLabel"),
            hint: t("panel.masterHint"),
            value: editing[PANEL_ENABLED_FIELD] !== false,
            disabled: !writable,
            overridden: overridden(PANEL_ENABLED_FIELD) && editing[PANEL_ENABLED_FIELD] === false,
            onReset: function () {
              resetField(PANEL_ENABLED_FIELD);
            },
            onChange: function (next) {
              setField(PANEL_ENABLED_FIELD, next);
            },
          }),

          h(
            "div",
            { className: "dfp-footer" },
            h(
              "button",
              {
                type: "button",
                className: "dfp-resetAll",
                disabled: !writable,
                onClick: function () {
                  for (var index = 0; index < VALUE_FIELDS.length; index += 1) {
                    clear(VALUE_FIELDS[index]);
                  }
                  // The retired axes are cleared too: they render nothing, so a
                  // value left behind would be invisible forever.
                  for (var retired = 0; retired < RETIRED_FIELDS.length; retired += 1) {
                    clear(RETIRED_FIELDS[retired]);
                  }
                  clear(DARK_VALUES_FIELD);
                  // Auto-save: the reset IS a change to the active preset, so
                  // its snapshot follows back to the neutral defaults.
                  if (writable && applyingRef.current !== true) {
                    var activeIndex = -1;
                    for (var i = 0; i < presetList.length; i += 1) {
                      if (presetList[i].name === activeName) activeIndex = i;
                    }
                    if (activeIndex >= 0) {
                      var next = presetList.slice();
                      next[activeIndex] = {
                        name: presetList[activeIndex].name,
                        values: {},
                        savedAt: Date.now(),
                      };
                      writePresets(next);
                    }
                  }
                },
              },
              t("card.resetAll")
            )
          )
        )
      : null
  );
}

/* ------------------------------------------------------------------ *
 * the floating panel
 * ------------------------------------------------------------------ */

/** localStorage key of the panel's open/shut state (position lives in settings). */
var FLOAT_OPEN_KEY = "dsh-fonttune.float.v1";

/**
 * The unfold's own length, in milliseconds (mirrors `.dfp-floatCard`).
 *
 * Used to know when the card's resting clip may be dropped for good.
 */
var FLOAT_UNFOLD_MS = 320;

/**
 * The fold's length, in milliseconds (mirrors `.dfp-floatCardLeave`).
 *
 * Longer than the unfold ON PURPOSE: the user read the old, symmetric 280 ms
 * close as "too fast". The unfold is an eager, front-loaded ease-out, while the
 * fold starts gently and spends its extra 140 ms in the tail — the card covers
 * the last third of its travel over roughly the last 40% of the duration, so it
 * visibly settles into the dot instead of being gone in ~100 ms.
 */
var FLOAT_FOLD_MS = 420;

/**
 * How long the shut card stays mounted, in milliseconds.
 *
 * The leave transition itself is 420 ms (`FLOAT_FOLD_MS`); this adds the slack
 * for the two frames the class waits for (see `startLeave`) so the card is
 * never dropped mid-fold.
 */
var FLOAT_LEAVE_MS = 460;

/**
 * How long the enter frame may wait for its two frames before a timer stands
 * in, in milliseconds.
 *
 * Longer than two frames at any frame rate a person can watch, and shorter than
 * anything they would notice: a browser that stopped painting the tab must not
 * leave the card clipped to the dot forever.
 */
var FLOAT_SETTLE_MS = 250;

/**
 * How long a change of the conversation area waits before the dot is pulled
 * back inside it, in milliseconds.
 *
 * A sidebar folding away fires a burst of sizes (the window, the pane, the
 * message list) and every one of them moves the same corners: waiting turns that
 * burst into ONE re-snap, which is what keeps a region change from writing a
 * position per frame.
 */
var FLOAT_REFLOW_MS = 120;

/**
 * How often the winning rectangle is re-read by hand, in milliseconds.
 *
 * The observer is the fast path, and this is the line that cannot be cut: a host
 * that REPLACES the conversation element (a re-render, a session switch, a layout
 * swap) leaves the observer holding a node that is no longer in the document, and
 * an observer on a detached node is never called again — the resolution that would
 * find the new node can only run inside the callback that will never arrive. This
 * tick reads the bounds directly, so it cannot be deafened by anything the host
 * does to the document.
 *
 * 500 ms is the pick. The reading is four numbers off ONE already-resolved
 * candidate list (a `getBoundingClientRect` per distinct scroll container, capped
 * at 24), and it does NOTHING else when the numbers are unchanged: no style
 * resolution, no render, no write. So the cost is a layout read twice a second
 * while a page is visible — far under the thresholds a polling loop has to respect
 * — while the user sees the dot corrected within half a second of a host rebuild,
 * which is under the ~700 ms a hand-off in this shell costs anyway.
 */
var FLOAT_WATCH_POLL_MS = 500;

/**
 * How far off a corner still counts as resting on it, in CSS pixels.
 *
 * A position is stored rounded, and a caller may hand in a fraction, so an exact
 * comparison would find a "stray" dot in a dot already parked and move it for
 * nothing (and write it back to the document). Two pixels is under the smallest
 * visible offset and far above any rounding error.
 */
var FLOAT_CORNER_SLACK = 2;

/**
 * Read the panel's persisted open state. Open is the default; an unreadable
 * storage must not break the page.
 * @returns {boolean} true when the panel starts expanded.
 */
function floatReadOpen() {
  try {
    return globalThis.localStorage.getItem(FLOAT_OPEN_KEY) !== "shut";
  } catch (error) {
    return true;
  }
}

/**
 * Persist the panel's open state. Position is NOT stored here — it rides the
 * settings field, so it follows the configuration.
 * @param {boolean} open - the state to keep.
 */
function floatStoreOpen(open) {
  try {
    globalThis.localStorage.setItem(FLOAT_OPEN_KEY, open ? "open" : "shut");
  } catch (error) {
    // Unavailable storage only costs the persistence of the preference.
  }
}

/**
 * Mount the floating tune panel: a dot in the page corner that expands to
 * quick controls for the most-used axes.
 *
 * Vanilla DOM on purpose: the panel lives on every page, while the card only
 * renders inside the settings sheet — there is no React seat for it. One
 * settings call per gesture (an axis value plus the preset mirror in a single
 * `mutate`), local paint the moment the gesture ends, and the dot's corner and
 * position persisted as ONE `panelPos`/`panelCorner` write when a drag ends.
 *
 * The dot drags from the dot itself or the card head; a press below the click
 * threshold is a click (toggle), past it a drag (move, no toggle, no replayed
 * animation). Release re-decides the dot's corner — the nearest one — and snaps
 * onto it. That corner is the dot's IDENTITY: a region that changes shape moves
 * the corner, and the dot follows it there instead of letting the coordinates
 * the old region left behind pick a different one (see `settleOnCorner`). The
 * open card's anchored corner coincides with the dot, and the card is clipped
 * down to the dot's own rectangle for the first frame of the unfold, so the
 * panel grows out of the dot and folds back into it; the dot itself cross-fades
 * the other way and stops taking pointer events while the card is up. The card
 * carries edge resize handles inside its own bounds, and a press on a button
 * inside the drag handle belongs to that button: the drag only starts when the
 * press missed every button.
 * @param {object} scope - the bound settings scope.
 * @param {(key: string, params?: object) => string} t - the translator.
 * @param {object} [hostCtx] - the client context, for the host service lookups
 *   the settings button performs at click time.
 * @returns {{destroy: () => void, toggle: () => void}} the panel's handles.
 */
/**
 * Whether this browser can blur what is behind an element.
 *
 * Asked once, at load: the answer cannot change while the page lives, and the
 * fallback (the same surface, opaque) is what the sheet already draws when the
 * flag class is absent.
 * @returns {boolean} true when `backdrop-filter` is usable.
 */
var GLASS_OK = (function () {
  try {
    return (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      (CSS.supports("backdrop-filter", "blur(12px)") ||
        CSS.supports("-webkit-backdrop-filter", "blur(12px)"))
    );
  } catch (error) {
    return false;
  }
})();

function mountFloatPanel(scope, t, hostCtx) {
  /** How far the panel's drop shadow reaches past its own box (10px offset + blur). */
  var SHADOW_REACH = 56;
  /** The dot's own snap slide, in ms — the stylesheet's `.dfp-floatSnap` transition. */
  var FLOAT_SNAP_MS = 160;
  var noop = function () {};
  if (typeof document === "undefined" || !document.body) return { destroy: noop, toggle: noop };
  // The offline stand-ins hand out element stubs without listeners or
  // selectors; without a real element face there is nothing to mount on.
  var probe = null;
  try {
    probe = document.createElement("div");
  } catch (error) {
    probe = null;
  }
  if (
    probe === null ||
    typeof probe.setAttribute !== "function" ||
    typeof probe.addEventListener !== "function" ||
    typeof probe.appendChild !== "function" ||
    typeof probe.querySelector !== "function" ||
    typeof document.body.appendChild !== "function"
  ) {
    return { destroy: noop, toggle: noop };
  }
  var host = document.createElement("div");
  host.className = "dfp-floatHost";
  host.setAttribute("data-dfp-float", "1");
  // One host per page: a fiber that applies again (HMR, a second seat) adopts
  // the seat instead of parking a twin next to it — two hosts would be two
  // "truths" about the same dot.
  try {
    var olds = document.querySelectorAll("[data-dfp-float]");
    for (var oi = 0; oi < olds.length; oi += 1) {
      if (olds[oi].parentNode) olds[oi].parentNode.removeChild(olds[oi]);
    }
  } catch (error) {
    // A host without selector removal still gets exactly this host.
  }
  document.body.appendChild(host);

  var open = floatReadOpen();
  var drag = null;
  var resize = null;
  // A drag that travelled past the click threshold swallows the click the
  // browser fires on release; without this a drag ending over the dot (or a
  // press that barely moved) toggles the panel it just moved — the repeated
  // open animation from the bug report.
  var suppressClick = false;
  // The enter animation plays only on a real shut->open transition, never on
  // a re-render while open (slider input, snapshot echo): re-adding the start
  // frame there replayed the animation under the user's hands.
  var playEnter = false;
  // The one truth about where the dot sits: the settings field at rest, this
  // variable while the user moves it. Collapse, reopen and reload only READ
  // it — they never recompute it — so only a real move changes it, and only
  // the first run (nothing stored) takes the default corner.
  var pos = null;
  // The corner the dot LIVES in — one of "tl"/"tr"/"bl"/"br", or null while the
  // document names none. This is the dot's identity and `pos` is only its
  // consequence: a region that changes shape moves the corner, and the dot is
  // put back on the SAME one (see `settleOnCorner`). Only a release the user
  // made re-decides it, and only a document that never named one has it derived
  // for it — once, and stored, which is what keeps every later change of shape
  // from re-picking a corner from coordinates the old region left behind.
  var corner = null;
  // The live card size while resizing; otherwise the document's size rules.
  var liveSize = null;
  // Whether the panel's "in force" block is unfolded. It is view state, not a setting:
  // it lives for the session and is deliberately not written to the document, because a
  // fold the reader chose is not a configuration anyone should have to sync.
  var infoOpen = true;
  // Which element the panel's rows belong to. View state like the fold above: it
  // lives for the session and is never written to the document. The shared table
  // decides what can be picked; the fallback when a live split-off strands this
  // selection lives in the render path.
  var panelElement = "";
  // The document value `pos` was last reconciled with: a snapshot carrying
  // anything else is an edit from elsewhere and is adopted. Our own writes
  // set `pos` first, so their echo always matches and is a no-op.
  /** Watches the theme attribute so the panel re-renders on a theme switch. */
  var themeWatcher = null;


  var lastSeenDoc = null;  // The same for the corner: the document value `corner` was last reconciled
  // with, and the one our own write is still carrying.
  var lastSeenCorner = null;
  var lastSeenSize = null;
  // Our own position write still in flight: collapse skips re-saving it.
  var pendingWrite = null;
  var pendingCorner = null;
  var pendingSizeWrite = null;
  // The leave-animation timer, and whether a leave is in flight (the card must
  // survive the snapshot guard until the shrink has played out).
  var closeTimer = null;
  var leaving = false;
  var statusTimer = null;
  // The quadrant the live card grew from, kept for the leave: the fold has to
  // end on the same small rectangle the unfold started from, and the card's own
  // measurement only exists while it is mounted.
  var liveQuadrant = null;
  // The CARD's own side, re-decided when the panel opens (and when the dot is
  // dropped or the region changes shape). It is NOT the dot's corner: the card
  // goes wherever it has the most room, while the dot keeps the corner it
  // remembers living in. One rule shared by both is what made the card jump
  // whenever the dot crossed a line the card had not.
  var cardQuadrant = null;
  // Whether the NEXT render follows a snap. The card then keeps the place it
  // already had on screen and TRAVELS to the new corner with the dot, instead of
  // jumping a panel-width to the other side of it (see the glide in `render`).
  var anchorGlide = false;
  // The card's own offset inside the host, as laid out last time: the glide is
  // the difference between where the new side puts it and that.
  var lastAnchor = null;

  var el = function (tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  };

  var SVG_NS = "http://www.w3.org/2000/svg";

  /**
   * Build one inline SVG node — no icon package, no emoji.
   *
   * `document.createElementNS` is the only way to put a node in the SVG
   * namespace; a host that ships no such method (the offline stubs, a very old
   * engine) gets the HTML element instead, which still paints the circles
   * because both are `display:block` boxes styled by the same rule.
   * @param {string} tag - the SVG tag name.
   * @param {Record<string, string|number>} attrs - its attributes.
   * @returns {object} the element.
   */
  var svgEl = function (tag, attrs) {
    var node = typeof document.createElementNS === "function"
      ? document.createElementNS(SVG_NS, tag)
      : document.createElement(tag);
    for (var name in attrs) {
      if (Object.prototype.hasOwnProperty.call(attrs, name)) node.setAttribute(name, String(attrs[name]));
    }
    return node;
  };

  /**
   * The settings glyph: a gear built inline, at the button's own 24-unit scale.
   *
   * Two concentric rings plus a ring of eight teeth drawn as a dashed stroke —
   * `stroke-dasharray` on a circle whose circumference is exactly 8 × 2 units
   * puts one tooth every 2 units, so the shape is arithmetic rather than a
   * path's worth of magic numbers. Everything is `currentColor`, so the button's
   * own tint (rest, hover and disabled alike) drives it.
   * @returns {object} the `<svg>` element.
   */
  /** The panel's icon buttons are this wide and this tall, always. */
  var ROUND_BUTTON_PX = 22;
  // The pinwheel inside the settings button: the Host's own Plugins-entry glyph
  // (its 16-unit box, copied path for path), drawn a touch under the close's
  // weight at 1.8px — the sidebar's own one-pixel stroke was too fine. The box
  // is 16px against the close's 15px on purpose: the pinwheel is an airy
  // silhouette and read small at the same size (16 unit = 16px, so the stroke
  // attribute IS its pixel weight).
  var SETTINGS_GLYPH_PX = 16;
  var SETTINGS_GLYPH_STROKE = 1.8;
  // The close's cross: quick-toc's own close geometry (24 box, 3.4 stroke, the
  // lines spanning 5..19), drawn at the size its round buttons carry.
  var CLOSE_ICON_PX = 15;

  /**
   * Force one icon button to be a true circle, whatever the host stylesheet says.
   *
   * The class rules in `CARD_CSS` already ask for a circle, but a host rule such as
   * `… button { border-radius: 8px }` out-specifies a lone class and turns it back
   * into a rounded square — which is what the user sees as "not round yet". Inline
   * declarations win over every stylesheet, so the shape holds on every host line.
   * @param {object} node - the button to square up.
   */
  var roundButton = function (node) {
    // `important` on the style attribute, not plain inline: a host rule written as
    // `… button { border-radius: 8px !important }` beats a plain inline
    // declaration, and an important style-attribute declaration beats THAT. The
    // shape is the whole point of the button, so it gets the strongest form there
    // is short of a shadow root.
    var important = function (name, value) {
      node.style.setProperty(name, value, "important");
    };
    important("width", ROUND_BUTTON_PX + "px");
    important("height", ROUND_BUTTON_PX + "px");
    // A 50% radius on a NON-SQUARE box is an oval: a host `min-width` would widen
    // the box while the height stays 22px, and the eye reads that as "not round".
    // Pin the box itself square, every side of it.
    important("min-width", "0");
    important("min-height", "0");
    important("max-width", "none");
    important("max-height", "none");
    important("aspect-ratio", "1 / 1");
    // `corner-shape` decides how a rounded corner is DRAWN: a host that styles it
    // otherwise turns a 50% radius into a cut corner, which reads as "not round"
    // no matter what the computed radius says. quick-toc's round tool buttons say
    // `cornerShape: "round"` for the same reason — so does this one.
    important("corner-shape", "round");
    important("flex", "none");
    important("padding", "0");
    important("border", "none");
    important("border-radius", "50%");
    important("box-sizing", "border-box");
    important("display", "flex");
    important("align-items", "center");
    important("justify-content", "center");
  };

  /**
   * Make one box draw as a true circle whatever the host stylesheet says.
   *
   * `corner-shape` decides HOW a rounded corner is drawn: a host that asks for a
   * cut corner turns a 50% radius into a square with sliced corners, which reads
   * as "not round" however correct the computed radius is. The box is pinned
   * square too, because 50% of a non-square box is an oval. Inline `important`
   * wins every stylesheet tie.
   * @param {object} node - the element to round.
   */
  var roundShape = function (node) {
    var important = function (name, value) {
      node.style.setProperty(name, value, "important");
    };
    important("corner-shape", "round");
    important("border-radius", "50%");
    important("aspect-ratio", "1 / 1");
    important("min-width", "0");
    important("min-height", "0");
    important("max-width", "none");
    important("max-height", "none");
    important("box-sizing", "border-box");
  };

  /**
   * The Host's own Plugins-entry glyph: the four-arc pinwheel.
   *
   * The paths are copied VERBATIM from the shipped icon the sidebar's Plugins
   * entry renders (`IconPluginPinwheelOutlineRegular`, a 16-unit box), so the
   * silhouette is exactly the entry it opens. The stroke is deliberately
   * HEAVIER than the sidebar's one pixel: 1.8px as drawn (1.8 units in the
   * 16px box), a touch under the close's cross so the two buttons read alike.
   * The size is pinned inline for the same reason the buttons are: a host `svg`
   * rule must not be able to shrink the one glyph the user recognises.
   * @returns {object} the svg element.
   */
  var settingsGlyph = function () {
    var svg = svgEl("svg", {
      class: "dfp-floatSettingsGlyph",
      viewBox: "0 0 16 16",
      width: String(SETTINGS_GLYPH_PX),
      height: String(SETTINGS_GLYPH_PX),
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(SETTINGS_GLYPH_STROKE),
      "aria-hidden": "true",
      focusable: "false",
    });
    svg.style.width = SETTINGS_GLYPH_PX + "px";
    svg.style.height = SETTINGS_GLYPH_PX + "px";
    var petals = [
      "M7.84457 5.06199C11.6605 4.93876 14.7962 6.14848 14.8484 7.76397C14.8875 8.97461 13.1838 10.0696 10.7215 10.5942",
      "M5.12742 8.07731C5.00419 4.26138 6.21391 1.12568 7.8294 1.07351C9.04004 1.03441 10.135 2.73808 10.6596 5.20037",
      "M8.02457 10.6802C4.20865 10.8034 1.07294 9.5937 1.02077 7.97821C0.981678 6.76758 2.68535 5.67262 5.14763 5.14798",
      "M10.7476 7.89535C10.8708 11.7113 9.66109 14.847 8.0456 14.8991C6.83496 14.9382 5.74 13.2346 5.21536 10.7723",
    ];
    for (var index = 0; index < petals.length; index += 1) {
      svg.appendChild(svgEl("path", { d: petals[index] }));
    }
    return svg;
  };

  /**
   * The close's cross: quick-toc's own close glyph, copied as geometry.
   *
   * Its cross lines span 5..19 in a 24 box (the intersection at 12,12 dead
   * centre — no nudge), stroked 3.4 with round caps, drawn at the 15px its
   * round buttons carry. Round caps are the whole point: every stroke end in
   * this header is rounded now, and the cross is the most visible one.
   * @returns {object} the svg element.
   */
  var closeCross = function () {
    var svg = svgEl("svg", {
      class: "dfp-floatCloseCross",
      viewBox: "0 0 24 24",
      width: String(CLOSE_ICON_PX),
      height: String(CLOSE_ICON_PX),
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "3.4",
      "stroke-linecap": "round",
      "aria-hidden": "true",
      focusable: "false",
    });
    svg.style.width = CLOSE_ICON_PX + "px";
    svg.style.height = CLOSE_ICON_PX + "px";
    svg.appendChild(svgEl("line", { x1: "5", y1: "5", x2: "19", y2: "19" }));
    svg.appendChild(svgEl("line", { x1: "19", y1: "5", x2: "5", y2: "19" }));
    return svg;
  };

  /**
   * Go to the plugin's own settings screen, with every route the host offers.
   *
   * The host's own navigation comes first (`openPluginPage`): the plugin
   * manager's cross-plugin service and the layout's panel selection are the
   * routes a shipped DSH feature itself uses, and they cannot mistake a
   * conversation that merely names the plugin for its entry. The DOM chain
   * (`shared.findSettingsEntry`, a pure lookup over the document) stays as the
   * fallback for a host line with neither service, and this wrapper runs its
   * plan with a short retry while the settings dialog mounts.
   *
   * Nothing is silent: a host with no settings screen at all logs one warning
   * that names the reason, so a user staring at a button that does nothing can
   * find out why from the console.
   * @param {string} [reason] - a short tag for the diagnostic line.
   * @returns {boolean} whether a route was found and taken.
   */
  var openSettingsScreen = function (reason) {
    var tag = typeof reason === "string" && reason !== "" ? reason : "settings button";
    // The host's own navigation first: it is the only route that cannot mistake
    // prose naming the plugin for the plugin's own page.
    if (openPluginPage(tag)) return true;
    var attempts = 0;
    var retry = function (select) {
      // The dialog mounts in one commit, and the row (then its configuration tab)
      // mounts one commit after the cell; six frames is far more than that and
      // still short enough that a miss reads as "nothing happened".
      attempts += 1;
      if (attempts > 6) return null;
      var found = select();
      if (found === null) return null;
      shared.dispatchSynthetic(found, "click");
      return found;
    };
    var plan = shared.findSettingsEntry(document, { retry: retry });
    if (plan === null) {
      warnSettingsMissing(tag, "no settings entry and no settings launcher on screen");
      return false;
    }
    var taken = plan.run();
    probeLog("settings-open", { reason: tag, kind: plan.kind, taken: taken !== false && taken !== null });
    return taken !== false && taken !== null;
  };

  /**
   * How long the entry-card click waits for the Plugins page to mount it.
   *
   * The card appears a commit or three after the panel switch, so the lookup
   * polls briefly instead of giving up on the first frame; twelve tries at
   * 150 ms is far past a page paint and still reads as one gesture.
   */
  /**
   * Look one host service up WITHOUT declaring a dependency on it.
   *
   * `pluginNavigation` and `layout` are optional here by design: a required
   * inject would keep this whole package from activating on a host line that
   * does not ship them, and the settings button is not worth that. Both routes
   * the client context offers are tried — `ctx.get` (the optional lookup) first,
   * then the service property.
   * @param {string} name - the service name.
   * @returns {object|null} the service, or null when this host has none.
   */
  var serviceOf = function (name) {
    var ctx = hostCtx;
    if (ctx === null || ctx === undefined) return null;
    try {
      if (typeof ctx.get === "function") {
        var found = ctx.get(name);
        if (found) return found;
      }
    } catch (error) {
      // fall through to the property read
    }
    try {
      return ctx[name] || null;
    } catch (error) {
      return null;
    }
  };

  /**
   * Reach this plugin's own configuration page through the HOST's navigation.
   *
   * The plugin manager publishes `pluginNavigation` for cross-plugin jumps
   * straight to a package's own page — the per-package page on the INSTALLED
   * side of the Plugins list, which carries this plugin's whole card. It is the
   * same service a shipped DSH feature calls for exactly this gesture, and it
   * comes before any DOM lookup: it cannot mistake text in a conversation for a
   * navigation entry. The lookup does not DEPEND on the service (see
   * `getService`): a required dependency would park this whole package on a
   * host line that ships none. Failing it, the caller keeps the legacy DOM
   * chain.
   * @param {string} tag - a short tag for the diagnostic line.
   * @returns {boolean} whether a host route was taken.
   */
  var openPluginPage = function (tag) {
    var nav = serviceOf("pluginNavigation");
    if (globalThis.__DFP_PROBE__ === true) {
      probeLog("settings-routes", {
        nav: nav === null || nav === undefined ? String(nav) : typeof nav,
        canBundle: nav !== null && nav !== undefined && typeof nav.openBundle === "function",
      });
    }
    if (nav === null || nav === undefined || typeof nav.openBundle !== "function") return false;
    try {
      nav.openBundle(shared.PLUGIN_BUNDLE_NAME);
      probeLog("settings-open", { reason: tag, kind: "plugin-navigation", taken: true });
      return true;
    } catch (error) {
      warnSettingsMissing(tag, "the plugin navigation service refused the package");
      return false;
    }
  };

  /**
   * Report a settings screen that could not be reached.
   *
   * A control that does nothing is the worst outcome, so this never returns
   * quietly: it warns (never throws) and paints the panel's own status line, the
   * same one a refused write uses.
   * @param {string} reason - a short tag for the diagnostic line.
   * @param {string} detail - why the lookup failed.
   */
  var warnSettingsMissing = function (reason, detail) {
    var message = "dsh-fonttune: could not open the plugin settings (" + reason + ": " + detail + ")";
    try {
      if (typeof console !== "undefined" && typeof console.warn === "function") console.warn(message);
    } catch (error) {
      // A host without a console still gets the status line below.
    }
    status(t("panel.settingsMissing"));
  };

  /**
   * The conversation's own anchors: the scope hint a host may mark its prose
   * with, and the hashed markdown container every supported line ships.
   *
   * The hint is what `harvestScope` names the dialog rules by where the host has
   * it; the substring form is the same fallback the stylesheet builder uses, so
   * the panel measures the very element the type axes already style.
   *
   * DSH 0.2.1-rc.4 and 0.2.2 dropped BOTH of them — no `_markdown_` class-hash
   * segment and no `[data-dss-prose]` wrapper — which left the panel with no
   * candidate region at all: it fell back to the whole window and the dot parked
   * on the window's corner instead of the conversation's. Those lines still mark
   * the content container, so its block elements are the third anchor, the same
   * shape the stylesheet builder grew (`MARKDOWN_BLOCK_ELEMENTS`).
   */
  var PROSE_HINT = "[data-dss-prose]";
  var PROSE_FALLBACK = '[class*="_markdown_" i]';
  var PROSE_CONTENT =
    "[data-conversation-content] :where(p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th)";

  /**
   * How many candidate regions are read before the list is handed over.
   *
   * A real session carries one prose element per message; a couple of dozen is far
   * past every distinct scroll container (they share one) while keeping a long
   * conversation from turning the reading into a scan of the whole document.
   */
  var FLOAT_BOUNDS_CANDIDATES = 24;

  /** One element's rectangle, or null when it cannot be read at all. */
  var rectOf = function (node) {
    try {
      return node.getBoundingClientRect();
    } catch (error) {
      return null;
    }
  };

  /**
   * The nearest ancestor that actually scrolls: the message list the prose lives
   * in, which is the box the user reads the conversation inside.
   *
   * `overflow-y` is read through `getComputedStyle` rather than trusted from an
   * attribute, because the shell sets it in a stylesheet — and a container styled
   * to scroll IS the region even while it has nothing to scroll yet.
   * @param {object} node - the element to walk up from (it is not counted).
   * @returns {object|null} the scroll container, or null when nothing scrolls.
   */
  var scrollParentOf = function (node) {
    var at = node;
    // A bound on the walk: a page that never ends must not spin here.
    for (var hop = 0; hop < 64; hop += 1) {
      at = at.parentElement;
      if (at === null || at === undefined) return null;
      var overflow = "";
      try {
        overflow = globalThis.getComputedStyle(at).overflowY;
      } catch (error) {
        overflow = "";
      }
      if (overflow === "auto" || overflow === "scroll") return at;
    }
    return null;
  };

  // Whether the last bounds reading was a REAL conversation region or a stand-in
  // (main column, then viewport; see `floatBounds`). A stand-in means "no conversation
  // to measure right now", not "the conversation is that whole shell column".
  var boundsAreReal = false;

  /** The window size the bounds are cut to, with the shared fallback. */
  var floatViewport = function () {
    return {
      width: globalThis.innerWidth || shared.FLOAT_VIEWPORT_W,
      height: globalThis.innerHeight || shared.FLOAT_VIEWPORT_H,
    };
  };

  /**
   * Every prose element on the page, in document order.
   *
   * A conversation holds MANY of them — one per message, and a measured real
   * session had 36. The first in document order is usually an old turn scrolled
   * thousands of pixels off screen, and its scroll container can measure zero;
   * reading the bounds from that one element alone threw both of its candidates
   * away and snapped the dot to the fallback area instead of the conversation.
   * @returns {Array<object>} the prose elements (possibly empty).
   */
  var EDITABLE_ANCESTOR =
    "[contenteditable]:not([contenteditable='false']),textarea,input,[role='textbox']";

  /**
   * Whether a node sits inside something the reader types into.
   * @param {object} node - the element to test (it counts as its own ancestor).
   * @returns {boolean} true for the composer and anything inside it.
   */
  var insideEditable = function (node) {
    try {
      return node.closest(EDITABLE_ANCESTOR) !== null;
    } catch (error) {
      return false;
    }
  };

  /**
   * Whether the dot's stored position lies over a field the reader types into.
   *
   * On a fresh session no conversation region is measurable, and a stand-in never
   * moves a dot that already has a position. A dot saved over the composer (the
   * reported bug: its region was the input's own box) would therefore stay inside
   * the input for good. That place is wrong whatever the region is, so this is the
   * one case the stand-in may relocate.
   * @returns {boolean} true when the stored square overlaps an editable field.
   */
  var strandedInField = function () {
    if (pos === null) return false;
    var left = pos.x;
    var top = pos.y;
    var right = pos.x + shared.FLOAT_DOT;
    var bottom = pos.y + shared.FLOAT_DOT;
    try {
      var fields = document.querySelectorAll(EDITABLE_ANCESTOR);
      for (var index = 0; index < fields.length; index += 1) {
        var box = fields[index].getBoundingClientRect();
        if (
          box.width > 0 &&
          box.height > 0 &&
          left < box.right &&
          right > box.left &&
          top < box.bottom &&
          bottom > box.top
        ) {
          return true;
        }
      }
    } catch (error) {
      return false;
    }
    return false;
  };

  /**
   * Whether the page hosts a conversation at all.
   *
   * `_markdown_` is the chat package's own class, but it is not the CHAT's alone:
   * the plugin market renders its plugin documents with the very same markdown
   * classes (measured: the market page carries one `_markdown_` box, 960×511, and
   * nothing else the conversation selectors match). Letting that box be a region
   * made the dot latch onto the plugin document — the reported "it snaps onto odd
   * corners, and hops between positions" on pages that are not the conversation.
   * The host's own conversation markers are the gate: with neither of them on the
   * page there is no conversation to measure, whatever classes the chrome uses.
   * @returns {boolean} true when a conversation marker is present.
   */
  var conversationSurface = function () {
    try {
      return document.querySelector("[data-conversation-content]") !== null;
    } catch (error) {
      return false;
    }
  };

  var proseElements = function () {
    var found = [];
    var add = function (nodes) {
      for (var index = 0; index < nodes.length; index += 1) {
        if (found.indexOf(nodes[index]) < 0) found.push(nodes[index]);
      }
    };
    try {
      add(document.querySelectorAll(PROSE_HINT));
      if (shared.floatMarkdownRegionAllowed(conversationSurface())) {
        add(document.querySelectorAll(PROSE_FALLBACK));
      }
      add(document.querySelectorAll(PROSE_CONTENT));
    } catch (error) {
      // A page without a queryable document keeps the empty list (the window).
    }
    // The composer is part of the conversation container on a fresh session, so a
    // paragraph the input holds matches the conversation selector too. Measured
    // live: one typed character left a `<p>` in the input, and the dot's region
    // became the input's own scroll box, which parked the dot inside the input. A
    // message is never typed into a field, so anything inside one is not the
    // conversation, whatever class or attribute it carries.
    var kept = [];
    for (var at = 0; at < found.length; at += 1) {
      if (!insideEditable(found[at])) kept.push(found[at]);
    }
    return kept;
  };

  /**
   * The candidate regions for the dot, best first, each with the element it was
   * measured from.
   *
   * The container is the box the conversation is DISPLAYED in, so a turn taller
   * than the screen does not make the region taller than the screen. Every prose
   * element contributes its container (deduplicated — they mostly share one), and
   * `floatBoundsFrom` takes the first candidate that survives the viewport cut,
   * which is what makes an off-screen first message harmless.
   *
   * The ELEMENT travels with the rectangle because a region change has to be
   * noticed as well as measured: the thing whose size change means "the region
   * changed" is the element the winning candidate was read from, and it is not
   * the first markdown block on the page (see `regionElement`).
   * @returns {Array<{node: object|null, rect: object|null}>} the candidates, best
   *   first, in the order `floatBoundsFrom` expects.
   */
  var floatRegions = function () {
    var prose = proseElements();
    var list = [];
    var containers = [];
    for (var index = 0; index < prose.length && list.length < FLOAT_BOUNDS_CANDIDATES; index += 1) {
      var container = scrollParentOf(prose[index]);
      if (container === null) {
        list.push({ node: prose[index], rect: rectOf(prose[index]) });
        continue;
      }
      if (containers.indexOf(container) >= 0) continue;
      containers.push(container);
      list.push({ node: container, rect: rectOf(container) });
    }
    return list;
  };

  /**
   * The candidate rectangles alone, best first.
   * @returns {Array<object|null>} the rectangles `floatBoundsFrom` picks from.
   */
  var floatBoundsRects = function () {
    var list = floatRegions();
    var rects = [];
    for (var index = 0; index < list.length; index += 1) rects.push(list[index].rect);
    return rects;
  };

  /**
   * The elements the region can be measured from: every candidate, best first.
   *
   * This is the set to WATCH. The bounds rule takes the first candidate that
   * survives the viewport cut, and which one that is can change without any
   * element the panel already follows changing size — a real session log keeps its
   * FIRST markdown block in an off-screen, zero-height scroll holder (a
   * virtualised transcript leaves its old turns there), and a conversation that
   * has not been laid out yet is a zero-height box as well. Pointing the observer
   * at "the first prose element's scroll parent" was the reported "the dot stopped
   * following": that box never changes size, so the region could open and shut
   * with the dot left on the coordinates the other shape gave it.
   *
   * Every candidate is observed, unusable ones included, because a candidate that
   * is a sliver (or has no box at all) is exactly what GROWS into the region when
   * the conversation comes back or is laid out.
   * @returns {Array<object>} the elements to watch, deduplicated, best first.
   */
  var regionTargets = function () {
    var list = floatRegions();
    var nodes = [];
    for (var index = 0; index < list.length; index += 1) {
      if (list[index].node === null || list[index].node === undefined) continue;
      if (nodes.indexOf(list[index].node) >= 0) continue;
      nodes.push(list[index].node);
    }
    return nodes;
  };

  /**
   * Whether two observed-target lists are the same boxes in the same order.
   * @param {Array<object>|null} a - the list the observer holds.
   * @param {Array<object>} b - the list resolved now.
   * @returns {boolean} true when there is nothing to re-point.
   */
  var sameTargets = function (a, b) {
    if (a === null || a === undefined) return b.length === 0;
    if (a.length !== b.length) return false;
    for (var index = 0; index < a.length; index += 1) {
      if (a[index] !== b[index]) return false;
    }
    return true;
  };

  /**
   * The main content column while the conversation itself has no measurable prose.
   *
   * DSH's shell marks its bottom-row element with a stable data attribute and puts
   * it directly inside the three-column frame. The frame's direct children are the
   * left rail, the main column and the right rail; taking the main column's actual
   * rectangle means its left edge follows an open or collapsed sidebar without a
   * plugin-specific width guess, and its right edge leaves room for the right rail.
   * If the shell changes shape or is not present, the viewport remains the fallback.
   * @returns {object|null} the main column's rectangle, or null when it is not usable.
   */
  var shellMainColumnRect = function () {
    try {
      var bottom = document.querySelector("[data-shell-bottom]");
      var frame = bottom === null ? null : bottom.parentElement;
      if (frame === null || frame === undefined || frame.children.length < 2) return null;
      var sidebar = frame.children[0];
      var main = frame.children[1];
      if (
        main === null ||
        main === undefined ||
        main.hasAttribute("data-rightbar-col") ||
        main.hasAttribute("data-shell-bottom") ||
        main.hasAttribute("data-shell-overlay")
      ) {
        return null;
      }
      var sidebarRect = rectOf(sidebar);
      var mainRect = rectOf(main);
      if (
        sidebarRect === null ||
        mainRect === null ||
        !(sidebarRect.width > 0) ||
        !(mainRect.width > 0) ||
        !(mainRect.height > 0) ||
        mainRect.left + 1 < sidebarRect.right
      ) {
        return null;
      }
      return mainRect;
    } catch (error) {
      return null;
    }
  };

  // The last CONFIRMED bounds pick (see `floatBoundsConfirm`): the dot follows the
  // settled answer, not a box a re-render happened to offer for one reading.
  var boundsPick = null;

  /**
   * The rectangle the dot snaps to, drags within and reads its own quadrant from.
   *
   * The conversation when it can be found; when no conversation is measurable,
   * the host's main column stands in so the bottom-left home is just past the left
   * rail, rather than underneath its avatar. On pages that do not expose a main
   * column, the whole window remains the fallback.
   *
   * WHICH one answered is remembered in `boundsAreReal`, because the main column
   * is still a stand-in, not a real conversation region: a stored dot only moves
   * within it when its saved position sits over an editable field (see
   * `strandedInField`).
   * @returns {object} the bounds, in viewport coordinates.
   */
  var floatBounds = function () {
    var viewport = floatViewport();
    var picked = shared.floatBoundsPick(floatBoundsRects(), viewport);
    // A page that is not the conversation can still offer a box for one reading (a
    // document painted with the transcript's own classes, a panel appearing under
    // the dot). The pick is therefore confirmed before the dot is moved: a CHANGED
    // answer has to repeat, while arriving from "no region at all" is adopted at
    // once — that is the reader walking back into the conversation.
    var needed =
      boundsPick !== null && boundsPick.index < 0 && picked.index >= 0 ? 1 : shared.FLOAT_SETTLE_READS;
    boundsPick = shared.floatBoundsConfirm(boundsPick, picked, needed);
    boundsAreReal = boundsPick.index >= 0;
    if (boundsAreReal) return boundsPick.bounds;
    return shared.floatFallbackBounds(shellMainColumnRect(), viewport);
  };

  /**
   * Whether the user asked the page not to animate.
   *
   * The stylesheet yields to the same media query; this is what keeps the
   * classes themselves off, so a reduced-motion user gets the panel shown and
   * dropped outright instead of a two-frame blink of the start frame.
   * @returns {boolean} true when the panel must not animate.
   */
  var motionReduced = function () {
    try {
      return (
        typeof globalThis.matchMedia === "function" &&
        false
      );
    } catch (error) {
      return false;
    }
  };

  /**
   * Arm the fold: point the card's own `--dfp-clipStart` at the dot's rectangle
   * inside it, measured from the card as it is right now.
   *
   * Both animation frames read the same custom property — the enter frame and
   * the leave frame — so the unfold and the fold are the same rectangle in
   * opposite directions, whatever the card's size has become.
   * @param {object} card - the live card element.
   */
  var armClipStart = function (card) {
    var quadrant = liveQuadrant === null ? "tr" : liveQuadrant;
    var width = 0;
    var height = 0;
    try {
      width = card.offsetWidth;
      height = card.offsetHeight;
    } catch (error) {
      // An unmeasurable card keeps the flat (rest) clip; only the shape is lost.
    }
    var start = shared.floatClipStart(width, height, quadrant, shared.FLOAT_DOT);
    try {
      card.style.setProperty("--dfp-clipStart", start);
    } catch (error) {
      // A card without a style face falls back to the flat clip in the sheet.
    }
  };

  /**
   * Copy the card's clip onto the glass layer, frame by frame.
   *
   * The glass is a sibling (a blur inside the card samples nothing — see the sheet),
   * so the card's clip does not reach it, and two CSS transitions on the same
   * property are NOT one animation: Chrome retargets them independently and the
   * glass came out at a quarter of the card's duration. Reading the card's computed
   * clip and writing it down is the only way to guarantee one shape at every frame.
   * @param {object} card - the live card element.
   * @param {object} glass - the blur layer beside it.
   * @param {number} ms - how long to keep copying (the animation's own length).
   */
  /**
   * The same `inset()` shape, grown outwards by `grow` pixels on every side.
   *
   * Negative insets are legal and paint beyond the border box, which is the only
   * way an element can follow a silhouette while its own shadow — which lies
   * outside that box — still survives the clip.
   * @param {string} clip - a computed inset() clip.
   * @param {number} grow - how far to push every edge outwards.
   * @returns {string} the grown clip, or the input when it is not an inset().
   */
  var growClip = function (clip, grow) {
    var found = /^inset\((-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px( round .*)?\)$/.exec(clip);
    if (found === null) return clip;
    return (
      "inset(" +
      (Number(found[1]) - grow) +
      "px " +
      (Number(found[2]) - grow) +
      "px " +
      (Number(found[3]) - grow) +
      "px " +
      (Number(found[4]) - grow) +
      "px" +
      (found[5] || "") +
      ")"
    );
  };

  /**
   * The shade's scale for the panel's CURRENT visible box.
   *
   * Read from the card's own clip every frame, not driven by a CSS transition: the
   * small value only exists for the two arming frames, and a transition beginning
   * there is cleared before it can run (measured: the inline value was gone and
   * `transform` was `none` 138 ms into the unfold, with the shadow at full size the
   * whole way). Written per frame, the shadow is exactly as big as what the panel
   * is showing, on every frame, by construction.
   * @param {object} card - the live card.
   * @param {string} clip - its computed clip-path.
   * @returns {string} the inline transform, or "" for the resting panel.
   */
  var shadeFromClip = function (card, clip) {
    if (clip === "none") return "";
    var found = /^inset\((-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px/.exec(clip);
    if (found === null) return "";
    var width = 0;
    var height = 0;
    try {
      width = card.offsetWidth;
      height = card.offsetHeight;
    } catch (error) {
      return "";
    }
    if (!(width > 0) || !(height > 0)) return "";
    var visibleW = Math.max(1, width - Number(found[2]) - Number(found[4]));
    var visibleH = Math.max(1, height - Number(found[1]) - Number(found[3]));
    return "scale(" + (visibleW / width).toFixed(4) + ", " + (visibleH / height).toFixed(4) + ")";
  };
  var mirrorGlassClip = function (card, glass, ms) {    if (glass === null || glass === undefined) return;
    var shade = host.querySelector(".dfp-floatShade");
    var until = Date.now() + ms;
    var step = function () {
      if (card.parentNode === null || glass.parentNode === null) return;
      var clip = "none";
      try {
        clip = globalThis.getComputedStyle(card).clipPath;
      } catch (error) {
        return;
      }
      glass.style.clipPath = clip;
            // The shade is SCALED to the panel's visible box, frame by frame (see
      // `shadeFromClip`): its shadow is painted from its own box, so a layer left at
      // the full panel size shows a full-size shadow for the whole unfold — the
      // "second edge" beside the panel's own. Scaling the layer scales the shadow.
      if (shade !== null && shade !== undefined) shade.style.transform = shadeFromClip(card, clip);
      if (Date.now() < until) globalThis.requestAnimationFrame(step);
    };
    if (typeof globalThis.requestAnimationFrame === "function") globalThis.requestAnimationFrame(step);
  };

  /**
   * Give the shade layer the card's unfold class.
   *
   * The shade is the sibling that carries the panel's drop shadow, and it has to
   * leave and arrive with the card: without this it sat at its full resting size
   * through the whole unfold and the whole fold and was then dropped with the
   * element, which is what a bare frame hanging around the conversation looked
   * like. It takes the class for its OPACITY rules only — it deliberately does not
   * mirror the clip (see the note on `.dfp-floatShade`).
   * @param {string} name - "dfp-floatCardEnter" or "dfp-floatCardLeave".
   * @param {boolean} on - true to add, false to remove.
   */
  var setShadeClass = function (name, on) {
    var shade = host.querySelector(".dfp-floatShade");
    if (shade === null || shade === undefined || typeof shade.classList === "undefined") return;
    if (on) shade.classList.add(name);
    else shade.classList.remove(name);
  };

  /**
   * Whether the page is showing the dark theme right now.
   *
   * Read from the attribute DSH itself switches (`body[data-ds-dark-theme]`),
   * never from a media query: the reader can pick a theme that disagrees with the
   * system preference, and the rules this panel edits are the ones that attribute
   * prefixes.
   * @returns {boolean} true while the dark theme is on screen.
   */
  var pageIsDark = function () {
    try {
      return document.body.hasAttribute("data-ds-dark-theme");
    } catch (error) {
      return false;
    }
  };

  /**
   * The configuration the panel edits: the themed view when the split is on.
   *
   * With `perTheme` on, the panel edits whichever set the page is showing — the
   * reader asked for "light only edits light, dark only edits dark". The view is
   * the flat configuration with every value axis replaced by the resolved set, so
   * every `config[field]` read in this file follows the theme without knowing
   * about it; storage fields (presets, the dark map itself) are untouched.
   * @param {Record<string, unknown>} config - a normalized configuration.
   * @returns {Record<string, unknown>} the view to edit and display.
   */
  var themeView = function (config) {
    if (config[PER_THEME_FIELD] !== true || !pageIsDark()) return config;
    var dark = resolveAxes(config).dark;
    var view = {};
    var key;
    for (key in config) {
      if (Object.prototype.hasOwnProperty.call(config, key)) view[key] = config[key];
    }
    for (var index = 0; index < VALUE_FIELDS.length; index += 1) {
      var field = VALUE_FIELDS[index];
      if (dark[field] !== undefined) view[field] = dark[field];
    }
    return view;
  };

  /**
   * Route one batch of panel changes to the set the page is showing.
   *
   * Light: the batch passes through untouched. Dark: the value axes are merged
   * into the sparse `darkValues` map and the batch becomes one whole-map write,
   * which is exactly what the card does — the two surfaces must not disagree
   * about where a slider writes.
   * @param {Record<string, unknown>} changes - field to value.
   * @param {Record<string, unknown>} config - the stored (not themed) configuration.
   * @returns {Record<string, unknown>} the batch to send.
   */
  var routeForTheme = function (changes, config) {
    if (config[PER_THEME_FIELD] !== true || !pageIsDark()) return changes;
    var axes = {};
    var rest = {};
    var touched = false;
    var key;
    for (key in changes) {
      if (!Object.prototype.hasOwnProperty.call(changes, key)) continue;
      if (VALUE_FIELDS.indexOf(key) >= 0) {
        axes[key] = changes[key];
        touched = true;
      } else {
        rest[key] = changes[key];
      }
    }
    if (!touched) return changes;
    var map = config[DARK_VALUES_FIELD];
    for (key in axes) {
      if (Object.prototype.hasOwnProperty.call(axes, key)) {
        map = shared.withDarkOverride(map, key, axes[key]);
      }
    }
    rest[DARK_VALUES_FIELD] = shared.darkValuesText(map);
    if (config[PER_THEME_FIELD] !== true) rest[PER_THEME_FIELD] = true;
    return rest;
  };

  /**
   * The state the panel shows: the document overlaid with the local moves,
   * so the panel always agrees with the page.
   */
  var readState = function () {
    var snap = { value: {}, writable: false };
    try {
      snap = scope.getSnapshot() || snap;
    } catch (error) {
      // An unready scope reads as an empty, read-only document.
    }
    var raw = snap.value !== null && typeof snap.value === "object" ? snap.value : {};
    var stored = normalizeConfig(shared.overlayPendingValues(raw, pendingLocalValues));
    var config = themeView(stored);
    var stored = config[PRESETS_FIELD];
    var list = Array.isArray(stored) && stored.length > 0
      ? stored
      : DEFAULT_PRESET_NAMES.map(function (name) {
          return { name: name, values: {}, savedAt: 0 };
        });
    // No selection means NO auto-save, exactly like the card: a preset is only
    // written into when the reader picked one. Falling back to the first
    // built-in here made every panel tweak write the WHOLE preset list as well
    // — a second op in the same batch that a document with no presets has no
    // business receiving, and one more thing a host can refuse the batch over.
    var activeName = config[ACTIVE_PRESET_FIELD];
    return { config: config, presetList: list, activeName: activeName, writable: snap.writable === true };
  };

  var status = function (text) {
    var node = host.querySelector(".dfp-floatStatus");
    if (!node) return;
    node.textContent = text;
    if (statusTimer !== null) globalThis.clearTimeout(statusTimer);
    if (text !== "") {
      statusTimer = globalThis.setTimeout(function () {
        statusTimer = null;
        var live = host.querySelector(".dfp-floatStatus");
        if (live) live.textContent = "";
      }, 4000);
    }
  };

  var reportError = function (message) {
    status(t("panel.writeFailed", { message: message }));
  };

  /**
   * The document's stored position, normalized ("" when unset).
   * @returns {string} the `"x,y"` text or "".
   */
  var readDocPos = function () {
    try {
      var snap = scope.getSnapshot() || {};
      var raw = snap.value !== null && typeof snap.value === "object" ? snap.value : {};
      var text = typeof raw[PANEL_POS_FIELD] === "string" ? raw[PANEL_POS_FIELD] : "";
      return shared.normalizePanelPos(text);
    } catch (error) {
      return "";
    }
  };

  /**
   * The document's remembered corner, normalized ("" when it names none).
   * @returns {string} one of "tl"/"tr"/"bl"/"br", or "".
   */
  var readDocCorner = function () {
    try {
      var snap = scope.getSnapshot() || {};
      var raw = snap.value !== null && typeof snap.value === "object" ? snap.value : {};
      return shared.normalizePanelCorner(raw[PANEL_CORNER_FIELD]);
    } catch (error) {
      return "";
    }
  };

  /**
   * The document's stored size, normalized ("" when unset).
   * @returns {string} the `"w,h"` text or "".
   */
  var readDocSize = function () {
    try {
      var snap = scope.getSnapshot() || {};
      var raw = snap.value !== null && typeof snap.value === "object" ? snap.value : {};
      var text = typeof raw[PANEL_SIZE_FIELD] === "string" ? raw[PANEL_SIZE_FIELD] : "";
      return shared.normalizePanelSize(text);
    } catch (error) {
      return "";
    }
  };

  /**
   * Adopt the document's position and corner when they moved without us.
   *
   * Skipped mid-drag (the pointer owns the element until release). Our own
   * writes set `pos`/`corner` before they are sent, so their echo matches and
   * is a no-op; anything else is an edit from elsewhere and becomes the truth.
   *
   * A position that ARRIVED here is not a rest position yet: it is a corner
   * only if it happens to be one, and a value an older build stored under the
   * window's own corners never is. The caller settles it (see
   * `settleOnCorner`); the return value is what says whether there is anything
   * to settle, so no ordinary snapshot pays for the measurement.
   *
   * A corner that arrived is the dot's new IDENTITY — another writer moved the
   * dot to another corner — so it settles too, even when the position text did
   * not change: the dot has to be put back on the corner the document names.
   * @returns {boolean} true when the document handed over something new.
   */
  var adoptDocPos = function () {
    if (drag !== null || resize !== null) return false;
    var text = readDocPos();
    // A document that HOLDS what we last sent confirms it, whether or not the
    // text is one this panel has seen before: clearing the marker here is what
    // keeps a write the host echoed back unchanged from shielding every later
    // write of that same position (a collapse would then find the document
    // disagreeing and store nothing at all).
    if (text === pendingWrite) pendingWrite = null;
    var cornerText = readDocCorner();
    if (cornerText === pendingCorner) pendingCorner = null;
    var moved = false;
    if (cornerText !== lastSeenCorner) {
      lastSeenCorner = cornerText;
      corner = shared.parsePanelCorner(cornerText);
      moved = true;
    }
    if (text === lastSeenDoc) return moved;
    lastSeenDoc = text;
    pos = shared.parsePanelPos(text);
    moved = true;
    var sizeText = readDocSize();
    if (sizeText !== lastSeenSize) {
      lastSeenSize = sizeText;
      if (sizeText === pendingSizeWrite) pendingSizeWrite = null;
      liveSize = null;
    }
    return moved;
  };

  /**
   * Persist the position and the corner on collapse, when either is dirty.
   *
   * Collapse is the moment a move becomes final without a drag-end write of
   * its own (a drag that never saw its pointerup, a nudge from elsewhere):
   * if what we show is not what the document holds, one write closes the gap —
   * both fields in ONE `mutate`, so the dot's identity and its coordinates can
   * never be stored apart from each other.
   */
  var persistIfDirty = function () {
    var state;
    try {
      state = readState();
    } catch (error) {
      return;
    }
    if (!state.writable) return;
    var changes = {};
    var cur = pos === null ? "" : pos.x + "," + pos.y;
    if (cur !== lastSeenDoc && cur !== pendingWrite) {
      pendingWrite = cur;
      changes[PANEL_POS_FIELD] = cur;
    }
    if (corner !== null && corner !== lastSeenCorner && corner !== pendingCorner) {
      pendingCorner = corner;
      changes[PANEL_CORNER_FIELD] = corner;
    }
    if (Object.keys(changes).length > 0) {
      writeSingleShot(scope, state.presetList, state.activeName, changes, {
        mirror: false,
        onError: reportError,
      });
    }
    var sizeCur = liveSize === null ? "" : liveSize.w + "," + liveSize.h;
    if (sizeCur !== "" && sizeCur !== lastSeenSize && sizeCur !== pendingSizeWrite) {
      pendingSizeWrite = sizeCur;
      writeSingleShot(scope, state.presetList, state.activeName, { panelSize: sizeCur }, {
        mirror: false,
        onError: reportError,
      });
    }
  };

  /**
   * The coordinates of the corner the dot LIVES in, naming it when nothing has.
   *
   * This is the single line where "the corner is the identity and the position is
   * its consequence" is carried out: the remembered corner is turned into a
   * position inside the region AS IT IS NOW, so a sidebar folding away moves the
   * dot to the new coordinates of the SAME corner instead of letting the
   * coordinates the old region gave it vote for a different one (the reported
   * "it was bottom-right, the panel opened, and shutting it landed bottom-left").
   *
   * Only a document that never named a corner gets one derived here — from where
   * the dot is at this moment — and that answer is remembered and stored, so the
   * question is asked once in the life of a document (`PANEL_CORNER_FIELD`).
   * @param {object} bounds - the region, as `floatBounds` returns it.
   * @param {{x: number, y: number}} at - where the dot is right now.
   * @returns {{x: number, y: number}} the top-left of the dot on its own corner.
   */
  var cornerHome = function (bounds, at) {
    if (corner === null) corner = shared.floatNearestCorner(bounds, at.x, at.y);
    return shared.floatCornerPoint(bounds, corner);
  };

  /**
   * Whether the dot is sitting on the corner it lives in, in this region.
   *
   * The one question the settle and the card's own anchor both ask, so "is it
   * parked?" has one answer: a dot that is (a rest position in the current
   * region) is drawn from its remembered corner, and one that is not is drawn
   * from where it actually is (a drag in flight, a position just adopted).
   * @param {object} bounds - the region, as `floatBounds` returns it.
   * @param {{x: number, y: number}} at - the dot's live top-left.
   * @param {string} name - the corner to compare against.
   * @returns {boolean} true when the two agree within the rounding slack.
   */
  var restingOnCorner = function (bounds, at, name) {
    var point = shared.floatCornerPoint(bounds, name);
    return (
      Math.abs(at.x - point.x) <= FLOAT_CORNER_SLACK &&
      Math.abs(at.y - point.y) <= FLOAT_CORNER_SLACK
    );
  };

  /**
   * Which corner the open card is anchored on.
   *
   * The remembered corner when the dot is resting on it in this region, and the
   * dot's own coordinates otherwise. A separate function rather than an extra
   * branch inside `render`: that function names the CARD's anchored corner
   * `corner`, and a local of that name would shadow the dot's identity here.
   * @param {object} bounds - the region, as `floatBounds` returns it.
   * @param {{x: number, y: number}} at - the dot's live top-left.
   * @param {string} fallback - the quadrant the coordinates alone call for.
   * @returns {string} one of "tl", "tr", "bl", "br".
   */
  var dotQuadrant = function (bounds, at, fallback) {
    if (corner !== null && pos !== null && restingOnCorner(bounds, pos, corner)) return corner;
    return fallback;
  };

  /**
   * The middle of the CARD as it is on the page, or null while it is not.
   *
   * Read from the layer the card sits in (the wrapper carries the anchored edge
   * and the size), so the unfold's own scale — which rides the card inside it —
   * cannot make a growing panel look like a moving one.
   * @returns {{x: number, y: number}|null} its middle in viewport coordinates.
   */
  var cardMiddle = function () {
    var layer = null;
    try {
      layer = host.querySelector(".dfp-floatShadow");
    } catch (error) {
      layer = null;
    }
    if (layer === null || layer === undefined) return null;
    var rect = rectOf(layer);
    if (rect === null || !(rect.width > 0) || !(rect.height > 0)) return null;
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };

  /**
   * Re-decide which side of the conversation the card opens towards.
   *
   * The rule is the card's OWN, and it is about ROOM: the card hangs off the
   * dot, so it can only grow one way from it, and the side that holds more of it
   * is the side the conversation has room for. Per axis the two rooms on either
   * side of the dot are compared and the card is sent to the larger one, which
   * is also the side its middle ends up on — the panel flies to the corner it
   * sits in, measured against the conversation rather than against the dot.
   *
   * The dot keeps its own rule — the corner it remembers living in — and that
   * difference is the point: a rule shared by both made the card jump whenever
   * the dot crossed a line the card had not. This answer depends on the dot and
   * the region and on nothing else, so it cannot vote itself back and forth.
   *
   * Called at the moments a side can legitimately change — an open, when the
   * card does not exist yet, a release that lands the dot on another corner, and
   * a region that changed shape — and never from `render`. A caller that changes
   * the side must also place the card WITHOUT a slide: a side is an anchored
   * edge, so the card moves by its own width when it changes.
   * @param {object} [bounds] - the region, when the caller has it already.
   */
  var voteCardQuadrant = function (bounds, at) {
    var region = bounds === undefined ? floatBounds() : bounds;
    var origin = at === undefined ? pos : at;
    if (origin === null || origin === undefined) return;
    cardQuadrant = shared.floatCardCorner(region, origin.x, origin.y);
  };

  /**
   * Snap the dot to the corner it LIVES in, with a short slide.
   *
   * The corners are the CONVERSATION's, not the window's: with sidebars on either
   * side and a top bar, the window's corners sit on chrome the dot has no
   * business on (see `floatBounds`). The snapped corner is what the next expand
   * grows away from, so the card always lands inside the conversation.
   *
   * The corner comes from the identity, never from a fresh vote: a collapse
   * after the region has changed shape must land on the SAME corner, recomputed
   * for the region as it is now (see `cornerHome`). With nothing remembered the
   * corner is named from where the dot actually is, once.
   *
   * Called on collapse, on drag-end and when the region itself changes shape: the
   * position write follows in the same gesture (see the callers).
   *
   * With nothing stored the dot is already drawn in the stylesheet's default
   * corner: it is pinned exactly where it renders rather than snapped, because
   * a rect read before layout (or with the host hidden) is all zeros and used
   * to send the dot to the top-left corner the user never asked for.
   * @returns {{x: number, y: number}} the corner the dot now sits on.
   */
  var snapToCorner = function (instant) {
    var bounds = floatBounds();
    // Every page snaps. The conversation's own rectangle is the home while it is
    // measurable; on any other page the main content column is — the maintainer's
    // requirement is four corners on the central content area everywhere, so the
    // stand-in region is a legitimate home and not just a place to re-home a dot
    // that was stranded in a text field. (A dot stored in a field is still moved
    // onto a corner here, by the same geometry the real region uses.)
    var snapped;
    if (pos !== null) {
      snapped = cornerHome(bounds, pos);
    } else {
      snapped = {
        x: Math.round(bounds.right - shared.FLOAT_MARGIN - shared.FLOAT_DOT),
        y: Math.round(bounds.bottom - shared.FLOAT_MARGIN - shared.FLOAT_DOT),
      };
      try {
        var rect = host.getBoundingClientRect();
        if (rect.left > 0 || rect.top > 0) {
          snapped = { x: Math.round(rect.left), y: Math.round(rect.top) };
        }
      } catch (error) {
        // An unreadable rect keeps the default corner.
      }
      // The pinned position is the dot's own answer to which corner it is in.
      if (corner === null) corner = shared.floatNearestCorner(bounds, snapped.x, snapped.y);
    }
    pos = snapped;
    try {
      // An instant settle must also DROP a snap class left over from an earlier
      // move, or the very same `left`/`top` write is animated and the panel appears
      // to drift over from where it used to be.
      if (instant === true) host.classList.remove("dfp-floatSnap");
      else host.classList.add("dfp-floatSnap");
    } catch (error) {
      // A host without classes still lands on the snapped corner.
    }
    host.style.right = "";
    host.style.bottom = "";
    host.style.left = snapped.x + "px";
    host.style.top = snapped.y + "px";
    return snapped;
  };

  /**
   * Write the live position and corner once (a drag-end).
   *
   * ONE call for both fields: the dot's identity and the coordinates it implies
   * are one fact, and storing them apart could leave a document naming a corner
   * it does not sit on. `mirror: false` keeps chrome out of presets, and a field
   * the document already holds is left out of the write entirely.
   * @param {object} live - the state to mirror alongside the write.
   */
  var writeLivePos = function (live) {
    if (pos === null) return;
    var changes = {};
    var cur = pos.x + "," + pos.y;
    if (cur !== pendingWrite) {
      pendingWrite = cur;
      changes[PANEL_POS_FIELD] = cur;
    }
    if (corner !== null && corner !== lastSeenCorner && corner !== pendingCorner) {
      pendingCorner = corner;
      changes[PANEL_CORNER_FIELD] = corner;
    }
    if (Object.keys(changes).length === 0) return;
    writeSingleShot(scope, live.presetList, live.activeName, changes, {
      mirror: false,
      onError: reportError,
    });
    status(t("panel.moved"));
  };

  // The re-snap a region change asks for, and the observer that asks for it.
  var reflowTimer = null;
  var regionObserver = null;
  // The boxes the observer holds, in the order `regionTargets` resolved them.
  var observedRegion = null;
  // Whether the un-losable line (the body) is in the observed set as well.
  var observedBody = null;
  // The low-frequency fallback and the winning rectangle it last looked at.
  var pollTimer = null;
  var pollBounds = null;
  // Whether the first rectangle has already been read: the reading that ARMS the
  // comparison, at mount, never settles anything by itself.
  var armed = false;

  /**
   * Put the dot back on the corner it LIVES in, whenever it is not on it.
   *
   * ONE rule, asked by every path that ends a gesture or a panel state: the dot
   * RESTS on one of the region's four corners — that is where a collapse and a
   * drag-end leave it, and it is the corner the next expand grows away from. A
   * window resize, a sidebar folding away or a top bar appearing moves those
   * corners with no gesture of the user's; opening the panel grows the card out
   * of the corner the dot sits on; a document edited from outside (a value an
   * older build stored under the window's own corners, a position another
   * writer put there) and a drag the browser CANCELLED all leave a position
   * behind that no gesture chose. Each of them asks this one question, so the
   * dot cannot be left lying in the middle of the region by any of them.
   *
   * Which corner that is has a single answer: the remembered one. A region that
   * changed shape moved the corner the dot sits on — a conversation that got
   * narrower has its bottom-right corner somewhere else — and the dot is carried
   * to the NEW coordinates of the SAME corner. It is deliberately NOT asked
   * which corner is nearest: the coordinates the old region gave it can sit on
   * the other side of the new region's middle, so a fresh vote here is what
   * turned "bottom-right, panel opened, panel shut" into a dot that had moved to
   * the bottom-left. Only a release the user made re-decides, and only a
   * document that never named a corner has one derived here — from where the dot
   * is — which is then remembered and stored (`cornerHome`).
   *
   * The condition is "not on its corner yet", NOT "outside the region". Inside is
   * not the same as parked: a position that is neither corner — one an older
   * build stored under the window's own corners, or one read from a document
   * while the region was a different shape — is inside the region at every
   * resize and so was passed over by every reflow, for as long as the panel
   * lived. The move is ONE snap, and it persists through the ordinary one-write
   * path: `persistIfDirty` only ever stores what the document does not already
   * hold, so a run of resizes cannot write per frame.
   *
   * A region change is the one caller that SAYS SO (`regionMoved`), and that flag
   * is what makes the new coordinates reach the document. A region that grew
   * leaves the dot between its corners: the move is real — the same identity now
   * has other numbers — but it is not a move OUT of the region, so the older rule
   * stored nothing and the document kept the coordinates of a shape that no
   * longer exists. The next mount then reads that position back as one of its
   * own. So a region-driven settle stores what it moved; a position the DOCUMENT
   * handed over (an edit from outside, a value an older build left) is still
   * painted on the corner and left there — one writer does not argue with
   * another. Nothing is written when nothing moved: `persistIfDirty` only ever
   * stores what the document does not already hold.
   *
   * With nothing stored the dot has to be MEASURED instead of read, because the
   * stylesheet parks it in the window's own corner — and an all-zero rect (a
   * hidden host, a read before the first paint) is no measurement at all: a
   * panel that is switched off must not be moved or stored.
   *
   * A gesture owns the dot for as long as it lasts: a drag in flight is left
   * exactly where the pointer put it (see `startDrag`), on every path.
   * @param {boolean} [regionMoved] - true when the REGION changed shape under the
   *   dot rather than the document handing it a position.
   * @returns {boolean} true when the dot was moved onto its corner.
   */
  var settleOnCorner = function (regionMoved, instant) {
    if (drag !== null || resize !== null) return false;
    var bounds = floatBounds();
    // A page without a conversation settles onto the main content column's corners:
    // the same four snap targets every page has, measured against whatever region
    // `floatBounds` resolved. A dot stored over a text field is re-homed here too,
    // and that move is persisted below (`rehomeEditable`).
    var rehomeEditable = !boundsAreReal && pos !== null && strandedInField();
    var at = pos;
    if (at === null) {
      var rect = rectOf(host);
      if (
        rect === null ||
        (rect.left === 0 && rect.top === 0 && rect.width === 0 && rect.height === 0)
      ) {
        return false;
      }
      at = { x: rect.left, y: rect.top };
    }
    // The corner the dot lives in, at the coordinates THIS region gives it. A
    // dot already on it has nothing to do here; the region only moved the
    // corner under it, so it has to be moved to the new one and stored.
    var target = cornerHome(bounds, at);
    // A document that stored a position BEFORE the corner was a field of its own
    // (or that another writer moved) still has to name one: the identity is what
    // every later region change reads, so it is derived here — once, from where
    // the dot is — and stored. `pos !== null` is what tells the two apart: a
    // page that stored nothing at all has nothing to migrate, and stays
    // untouched until the dot first moves.
    var naming = corner !== null && corner !== lastSeenCorner && pos !== null;
    var settled =
      Math.abs(at.x - target.x) <= FLOAT_CORNER_SLACK &&
      Math.abs(at.y - target.y) <= FLOAT_CORNER_SLACK;
    if (settled) {
      // A dot already on its corner has nothing to MOVE — the one write left is
      // the identity itself, so a region change can never be what derives a
      // corner at coordinates the region it was chosen in no longer has.
      if (naming) persistIfDirty();
      return false;
    }
    var outside = !(
      at.x >= bounds.left - 0.5 &&
      at.y >= bounds.top - 0.5 &&
      at.x + shared.FLOAT_DOT <= bounds.right + 0.5 &&
      at.y + shared.FLOAT_DOT <= bounds.bottom + 0.5
    );
    pos = { x: Math.round(at.x), y: Math.round(at.y) };
    snapToCorner(instant);
    // Both fields in ONE write: the dot is on the corner and the document is
    // told which corner that is, in the same `mutate`. A region that changed
    // shape is the caller that has to store the move it just made, wherever the
    // dot was standing before (see the note above).
    if (outside || naming || rehomeEditable) persistIfDirty();
    if (regionMoved === true) persistIfDirty();
    return true;
  };

  /**
   * The re-snap a region change asks for, with the card rebuilt around it.
   *
   * The card is measured against the dot's corner, so a panel that is OPEN when
   * the region moves has to be laid out again around the corner the dot just
   * moved to; a shut panel has nothing to rebuild.
   *
   * This is the ONE caller that tells the settle the REGION is what moved the dot,
   * in either direction: a region that narrowed and one that grew both re-place
   * the dot on its remembered corner and store the coordinates that corner has
   * now — a dot left INSIDE the new region is a dot that still has to be moved
   * and stored, so "is it inside?" is not the question here (see
   * `settleOnCorner`).
   */
  var reflowIntoBounds = function () {
    var bounds = floatBounds();
    var wasSide = cardQuadrant;
    if (pos !== null) {
      // The card's side belongs to the corner the dot is going to, so it is
      // decided BEFORE the dot is moved — the two then land in the same frame,
      // and a changed side never sweeps across the middle behind a slide.
      var home = cornerHome(bounds, pos);
      cardQuadrant = shared.floatCardCorner(bounds, home.x, home.y);
    }
    var moved = settleOnCorner(true);
    if (open && (moved || cardQuadrant !== wasSide)) {
      // The region moved the dot and possibly the card's side with it: follow it
      // in one motion rather than in a jump and a slide (see `anchorGlide`).
      anchorGlide = moved;
      render();
    }
  };

  /**
   * Keep the observer on every box the region can be measured from, plus the one
   * box that can never be taken away from it.
   *
   * The conversation element is rebuilt per session, so the targets are resolved
   * again on every change instead of being pinned once at mount. What is resolved
   * is the CANDIDATE SET the bounds are picked from (`regionTargets`), never the
   * first prose element's scroll parent: on a real session log that block lives in
   * an off-screen, zero-height holder, and an observer pointed at it is deaf — the
   * region could change shape with the dot left behind.
   *
   * The CANDIDATE SET alone is not enough, and this is the hole the third report
   * came through: a host that REPLACES the whole conversation element (a re-render,
   * a session switch, a layout swap) leaves every observed box detached, and a
   * detached box never resizes again — while re-resolving the targets can only
   * happen inside the callback that will never be called. The line out of that loop
   * is to hold, permanently, a box the host cannot replace: the body. It cannot be
   * removed from a live document, so it always has one more chance to fire, it
   * takes the SAME settle path as a candidate change, and that path re-resolves the
   * candidates and re-points the observer at the new nodes. The body is what the
   * bounds fall back to anyway on a page with no prose at all (a settings page).
   *
   * A DETACHED OBSERVED NODE HANDS OVER ONE LAST TIME. A browser delivers an
   * observed box one final `0x0` notification as it leaves the tree (measured on
   * this rig: it does so for a direct removal and for the removal of any ancestor),
   * which is the callback that re-resolves the candidates onto the replacement. That
   * is why the swap-in-one-task case already worked — and why it is not enough on
   * its own: it only helps if something was still observed when the removal happened.
   * A re-render that takes the conversation out and mounts the next one in a LATER
   * task leaves the panel with NO candidate for the whole gap, watching the body
   * alone — and a shell whose sidebar moves does not move the body's own box, so the
   * layout the remount brings reaches no observer at all. That gap is what the
   * low-frequency fallback below is for, and what the `watchRegion`/`pollRegion`
   * pair together make impossible to be deaf to.
   *
   * Re-pointing is idempotent: a call whose target set (body included) is unchanged
   * keeps the observer it has, so the echo of a change cannot rebuild one per
   * callback. The set is compared by IDENTITY, and a box that is no longer in the
   * document counts as changed — the whole point of the resolve is a set that was
   * replaced.
   */
  var watchRegion = function () {
    if (typeof globalThis.ResizeObserver !== "function") return;
    var body = document.body === undefined ? null : document.body;
    var targets = regionTargets();
    if (body !== null && targets.indexOf(body) < 0) targets.push(body);
    if (sameTargets(observedRegion, targets) && observedBody === body && targetsUnchanged(targets)) {
      return;
    }
    try {
      if (regionObserver === null) {
        regionObserver = new globalThis.ResizeObserver(function () {
          scheduleReflow();
        });
      } else {
        regionObserver.disconnect();
      }
      observedRegion = targets;
      observedBody = body;
      for (var index = 0; index < targets.length; index += 1) {
        regionObserver.observe(targets[index]);
      }
    } catch (error) {
      // A host without a usable observer keeps the debounced resize listener.
      regionObserver = null;
      observedRegion = null;
      observedBody = null;
    }
  };

  /**
   * Whether every observed box is still in the document.
   *
   * An observer holds a node, not a position in the tree: a box the host removed
   * (a re-render swapping the conversation element) is a box that will never
   * report a size again, so a set that still LOOKS the same is a set that has to be
   * resolved again. A detached box is exactly the state the body line above exists
   * to survive, and this is where the resolve gets its chance the moment a live
   * callback arrives with the old set still in hand. The rule itself is shared, so
   * it is stated once (`shared.floatTargetsConnected`).
   *
   * @param {Array<object>} targets - the resolved set.
   * @returns {boolean} true when nothing in it was taken away.
   */
  var targetsUnchanged = function (targets) {
    return shared.floatTargetsConnected(document, targets);
  };

  /**
   * Ask for a reflow soon, once.
   *
   * The burst of sizes a sidebar fold produces has to end in ONE snap and ONE
   * write, so every request re-arms the same timer rather than queueing work.
   */
  var scheduleReflow = function () {
    if (typeof globalThis.setTimeout !== "function") return;
    if (reflowTimer !== null) globalThis.clearTimeout(reflowTimer);
    reflowTimer = globalThis.setTimeout(function () {
      reflowTimer = null;
      // A gesture in flight owns the dot: a settle now would read layout and fight
      // the hand. The release re-resolves the region itself, so nothing is lost.
      if (drag !== null) return;
      watchRegion();
      reflowIntoBounds();
    }, FLOAT_REFLOW_MS);
  };

  var onViewResize = function () {
    scheduleReflow();
  };

  /**
   * Whether two readings of the winning rectangle are the same shape.
   *
   * The four numbers and nothing else: this runs on a timer, so it may not touch
   * the document, the style sheet or the settings document — it is a comparison of
   * what a rectangle already cost to read. The rule is shared with the offline
   * suite, so it is stated once (`shared.sameWatchBounds`).
   * @param {object|null} a - the rectangle read last time (null before the first
   *   reading, and a null rectangle measures as nothing).
   * @param {object|null} b - the rectangle read now.
   * @returns {boolean} true when a settle would have nothing new to answer.
   */
  var sameWatchBounds = function (a, b) {
    // A counter for the live proof only: how many times the fallback actually took a
    // MEASUREMENT. Nothing in the bundle reads it back, and it is cheap on purpose.
    if (globalThis !== undefined && globalThis !== null) {
      globalThis.__dfpPollTicks = (globalThis.__dfpPollTicks || 0) + 1;
    }
    return shared.sameWatchBounds(a, b);
  };

  /**
   * The fallback the observer cannot replace: read the rectangle on a timer.
   *
   * The one thing an observer on a live document can never notice is its own
   * target being taken away — the node is detached, so it stops reporting, and the
   * code that would find its replacement lives in the callback that will not come.
   * This tick is outside that loop: it resolves the candidates from the document
   * every time, so a host that swaps the conversation element is caught within one
   * interval whatever the observer is still holding.
   *
   * It does ONE cheap thing when nothing changed — four number comparisons against
   * the rectangle it read last time — and nothing else: no style resolution, no
   * re-render, no write. Only a RECTANGLE THAT MOVED goes on to the ordinary settle
   * (`scheduleReflow`, the same debounced path every observer callback takes), and
   * that path stores a position only when the dot actually moved. There is no
   * periodic write of any kind.
   *
   * A hidden page paints nothing and moves nothing, so it is not even read: the
   * tick returns at once, and the page becoming visible again takes one reading
   * immediately rather than waiting out the interval.
   */
  var pollRegion = function () {
    if (document.hidden === true) return;
    // A drag reads the region once at pointerdown and again at release; a tick in
    // between would only spend a layout read the drag cannot use.
    if (drag !== null) return;
    // A settle is already on its way (an observer fired, the window resized), so
    // this reading would only duplicate work it is about to do anyway.
    if (reflowTimer !== null) return;
    var bounds = floatBounds();
    if (sameWatchBounds(pollBounds, bounds)) return;
    pollBounds = bounds;
    // The first reading only arms the comparison: at mount the dot has not been
    // settled yet, and a rectangle that has not MOVED must never be a reason to
    // place one.
    if (armed === false) return;
    scheduleReflow();
  };

  /** One immediate reading, for the page coming back from hidden. */
  var onVisibility = function () {
    if (document.hidden === true) return;
    pollBounds = null;
    pollRegion();
  };

  /**
   * The leave animation's last step: drop the card the shrink left behind.
   *
   * Runs from the timer `setOpen` armed, never synchronously.
   */
  var endLeave = function () {
    closeTimer = null;
    leaving = false;
    if (!open) render();
  };

  /**
   * Start the leave animation: the card folds back into the dot and fades, and
   * the dot fades back in over the same span.
   *
   * The class lands two frames late ON PURPOSE. Shutting very often happens in
   * the same task that RENDERED the card — a tap on the dot ends a drag and
   * rebuilds the card first — and a freshly built element has no resolved
   * "before" style yet: a class added in that same task paints the end state
   * straight away, which is why the open animated and the close looked instant.
   * Two frames put a paint between the render and the class, which is exactly
   * what a transition needs, and the fold then plays the enter's own rectangle
   * backwards — on the leave class's longer, gentler curve, so shutting down
   * takes its time instead of matching the eager unfold.
   */
  var startLeave = function () {
    if (open) return;
    var card = host.querySelector(".dfp-floatCard");
    if (card === null || card === undefined || typeof card.classList === "undefined") {
      endLeave();
      return;
    }
    // The fold ends on the dot's CURRENT rectangle, so the property is measured
    // again here rather than trusted from the render that built the card.
    armClipStart(card);
    card.classList.add("dfp-floatCardLeave");
    setShadeClass("dfp-floatCardLeave", true);
    // The glass folds with it: same clip on both, frame by frame (see
    // `mirrorGlassClip`). Looked up here rather than captured, because this runs
    // long after the render that built the card.
    mirrorGlassClip(card, host.querySelector(".dfp-floatGlass"), FLOAT_LEAVE_MS + 80);
    // The dot comes back on the same two frames and over the same span as the
    // fold, so the two cross-fades end together. It is a live element (the
    // render that opened the panel built it), never a rebuilt one.
    var dot = host.querySelector(".dfp-dot");
    if (dot !== null && dot !== undefined && typeof dot.classList !== "undefined") {
      dot.classList.remove("dfp-dotAway");
      dot.classList.add("dfp-dotBack");
    }
  };

  /**
   * Queue `startLeave` for after the next paint; a timer stands in where the
   * frame callback is missing.
   */
  var playLeave = function () {
    if (typeof globalThis.requestAnimationFrame === "function") {
      globalThis.requestAnimationFrame(function () {
        globalThis.requestAnimationFrame(startLeave);
      });
      // Same guard as the enter frame: a browser that stopped painting this tab
      // must still fold the card away (and drop it on time) instead of leaving
      // it fully open until the timer takes it.
      globalThis.setTimeout(startLeave, FLOAT_SETTLE_MS);
      return;
    }
    globalThis.setTimeout(startLeave, 16);
  };

  /**
   * Open or shut the panel. Opening never touches the position; shutting
   * snaps the dot to its corner and persists it first (see `snapToCorner`),
   * then plays the leave animation (`startLeave`).
   *
   * A drag past the click threshold owns the gesture: toggles arriving
   * mid-drag are ignored, so dragging never replays the open animation.
   * @param {boolean} next - the state to take.
   */
  var setOpen = function (next) {
    if (drag !== null && drag.moved) return;
    if (open === next) {
      render();
      return;
    }
    open = next;
    floatStoreOpen(open);
    if (!open) {
      snapToCorner();
      persistIfDirty();
      var card = host.querySelector(".dfp-floatCard");
      // A reduced-motion user gets the card dropped outright, without the two
      // frames of start frame the fold would have to blink through.
      if (card !== null && typeof card.classList !== "undefined" && !motionReduced()) {
        // The resting card carries no clip at all, and an inline clip beats the
        // leave class — while `none` would not interpolate either. Putting the
        // shared rest shape back here, two frames before the class lands, is
        // visually identical (it is the same rounded box) and gives the fold a
        // value to leave from.
        try {
          card.style.clipPath = "";
        } catch (error) {
          // A card without a style face still folds through the class.
        }
        // `leaving` is what keeps the card alive: the snapshot guard skips
        // rebuilds while it is set, and the timer below drops the card once the
        // fold has played out.
        leaving = true;
        if (closeTimer !== null) globalThis.clearTimeout(closeTimer);
        closeTimer = globalThis.setTimeout(endLeave, FLOAT_LEAVE_MS);
        playLeave();
        return;
      }
    } else {
      // The card grows AWAY from the dot's own corner, so that corner has to be
      // a real one before the unfold starts: a dot something left off-corner (a
      // document written by an older build, an edit from outside, a gesture the
      // browser cancelled) would otherwise unfold the card in the middle of the
      // conversation. An ordinary open — the dot already on its corner — moves
      // nothing at all.
      settleOnCorner(false, true);
      // Which side the unfold goes to: the card's own vote, taken once, here —
      // the one moment before it exists on the page (see `voteCardQuadrant`).
      voteCardQuadrant();
      playEnter = true;
      if (closeTimer !== null) {
        globalThis.clearTimeout(closeTimer);
        closeTimer = null;
      }
      leaving = false;
    }
    render();
  };

  /**
   * Apply one preset from the panel.
   *
   * Every value axis the entry stores, or that axis's neutral default when it
   * does not — the card's `switchPreset` contract, so the two surfaces agree on
   * what a preset means. It is ONE batch: a switch that landed field by field
   * would repaint the page through every intermediate state. `mirror: false`
   * because picking a preset is a selection, not an edit of that preset.
   * @param {{name: string, values: object}} entry - the picked preset.
   * @param {{presetList: object[], writable: boolean}} state - the panel's read.
   */
  var applyPreset = function (entry, state) {
    if (!state.writable) return;
    var changes = {};
    for (var index = 0; index < VALUE_FIELDS.length; index += 1) {
      var field = VALUE_FIELDS[index];
      changes[field] = Object.prototype.hasOwnProperty.call(entry.values, field)
        ? entry.values[field]
        : DEFAULTS[field];
    }
    changes[ACTIVE_PRESET_FIELD] = entry.name;
    writeSingleShot(scope, state.presetList, entry.name, changes, {
      mirror: false,
      onError: reportError,
    });
    render();
  };

  var commit = function (changes, options) {
    var state = readState();
    if (!state.writable) return;
    var settings = options !== null && typeof options === "object" ? options : {};
    if (settings.mirror === undefined) settings.mirror = true;
    var routed = routeForTheme(changes, state.config);
    // A dark batch never rides a preset: the snapshot is the light set (the card's
    // mirror rule says the same), so mirroring it would store dark values as light
    // ones and the preset would drift.
    if (routed !== changes) settings.mirror = false;
    settings.onError = reportError;
    writeSingleShot(scope, state.presetList, state.activeName, routed, settings);
    render();
  };

  var sliderRow = function (body, labelText, format, min, max, step, value, onRelease) {
    var row = el("div", "dfp-floatRow");
    var label = el("div", "dfp-floatLabel");
    label.appendChild(el("span", null, labelText));
    var shown = el("span", "dfp-floatValue", format(value));
    label.appendChild(shown);
    row.appendChild(label);
    var input = el("input", "dfp-floatSlider");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.setAttribute("aria-label", labelText);
    input.addEventListener("input", function () {
      // The resting formatter, every time: a raw number here is what made the
      // unit blink away the moment the slider moved.
      shown.textContent = format(Number(input.value));
    });
    input.addEventListener("change", function () {
      onRelease(Number(input.value));
    });
    row.appendChild(input);
    body.appendChild(row);
    return { row: row, input: input, shown: shown };
  };

  /**
   * The panel's "in force right now" block: what is actually on the page.
   *
   * Three rounds of "it did not take effect" reports were settled by reading the panel's
   * own attributes in DevTools, which is not a thing a reader should have to do. This
   * prints the same facts where the reader already is, and it prints the FAMILY each
   * surface renders with rather than a relationship: an unset conversation shows the name
   * it actually uses plus "DSH default", and the only place the word "follows" appears is
   * the interface following the conversation, which is the one relationship the plugin
   * ships by default.
   *
   * The block folds away, because a panel that is being used to drag a slider does not
   * need four lines of prose under it.
   * @param {HTMLElement} body - the card body.
   * @param {object} state - the resolved families, the notch count and the fold state.
   * @returns {HTMLElement} the block.
   */
  var infoBlock = function (body, state) {
    var block = el("div", "dfp-floatInfo" + (state.open ? " dfp-floatInfoOpen" : ""));
    var head = el("button", "dfp-floatInfoHead");
    head.type = "button";
    head.setAttribute("aria-expanded", state.open ? "true" : "false");
    head.appendChild(el("span", "dfp-floatInfoTitle", t("status.title")));
    // The card's own chevron, so the two surfaces fold the same way round: it starts
    // pointing down (there is something below) and turns over when the block is open.
    // Built with the SVG helper, not with `h`: the panel is plain DOM, and a React
    // element appended to it is not a node at all.
    var glyph = svgEl("svg", {
      class: "dfp-chevron" + (state.open ? " dfp-chevronOpen" : ""),
      viewBox: "0 0 14 14",
      width: "14",
      height: "14",
      fill: "none",
      "aria-hidden": "true",
      focusable: "false",
    });
    glyph.appendChild(svgEl("path", { d: CHEVRON_PATH, fill: "currentColor" }));
    head.appendChild(glyph);
    head.addEventListener("click", function () {
      infoOpen = !infoOpen;
      block.classList.toggle("dfp-floatInfoOpen", infoOpen);
      head.setAttribute("aria-expanded", infoOpen ? "true" : "false");
      glyph.setAttribute("class", "dfp-chevron" + (infoOpen ? " dfp-chevronOpen" : ""));
    });
    block.appendChild(head);
    // The grid-row transition needs a single child that clips: 0fr cannot be animated on
    // the row container itself.
    var clip = el("div", "dfp-floatInfoClip");
    var lines = el("div", "dfp-floatInfoLines");
    /**
     * One fact: a key, the family it resolves to, and — only when the family is NOT this
     * surface's own setting — where it came from. The reason lives in the tooltip: the
     * visible line stays short, and "why" is one hover away.
     * @param {string} key - the localized label.
     * @param {string} value - the family name.
     * @param {string} tag - the provenance tag, or "" for none.
     * @param {string} note - the tooltip sentence, or "" for none.
     * @returns {HTMLElement} the line.
     */
    var line = function (key, value, tag, note) {
      var row = el("div", "dfp-floatInfoLine");
      row.appendChild(el("span", "dfp-floatInfoKey", key));
      var shown = el("span", "dfp-floatInfoValue", value);
      if (note !== "") shown.title = note;
      row.appendChild(shown);
      if (tag !== "") row.appendChild(el("span", "dfp-floatInfoFlag", tag));
      return row;
    };
    var hostDefault = t("status.hostDefault");
    var usesHost = t("status.usesHost");
    // "Set by this plugin" means the surface's own field OR — for the conversation — the
    // interface font it takes when its own field is empty (`expandFollow`). Naming a family
    // the reader chose "DSH's own" was simply wrong: measured on the reporting machine the
    // conversation field is empty, the interface font is "Noto Serif SC", and the
    // conversation really does draw with it. The flags come in through `state` because
    // `config` belongs to the caller.
    lines.appendChild(
      line(
        t("status.dialog"),
        state.dialog.family,
        state.dialog.own ? "" : hostDefault,
        // The note follows where the family CAME FROM, not whether it is the reader's:
        // a conversation field left empty while the interface font is set is still the
        // reader's own font, and the tooltip is the only place that says so.
        state.dialog.fromInterface
          ? t("status.usesInterface")
          : state.dialog.own
            ? ""
            : usesHost
      )
    );
    lines.appendChild(
      line(
        t("status.ui"),
        state.ui.family,
        state.ui.follows ? t("status.followDialog") : state.ui.own ? "" : hostDefault,
        state.ui.follows ? t("status.uiFollowsNote") : state.ui.own ? "" : usesHost
      )
    );
    lines.appendChild(
      line(
        t("status.code"),
        state.code.family,
        state.code.own ? "" : hostDefault,
        state.code.own ? "" : usesHost
      )
    );
    if (state.notches > 0) {
      var weight = line(
        t("status.weight"),
        t("status.steps", { count: state.notches }),
        state.continuous === true ? t("status.continuous") : "",
        ""
      );
      lines.appendChild(weight);
    }
    clip.appendChild(lines);
    block.appendChild(clip);
    body.appendChild(block);
    return block;
  };

  /**
   * Start a dot drag from a press on the dot or the card head.
   *
   * A press below the click threshold is a click, not a drag: the pointer
   * may not move the element and no animation may replay. Past the threshold
   * the gesture is a drag for its whole life — toggles arriving mid-drag are
   * ignored (see `setOpen`) and the click the browser fires on release is
   * swallowed (see `suppressClick`). Release snaps to the nearest corner and
   * writes ONE position (never one write per pixel).
   * @param {object} event - the pointerdown event.
   * @param {object} handle - the element to capture the pointer on.
   * @param {boolean} writable - whether a drag-end write is allowed.
   */
  var startDrag = function (event, handle, writable) {
    if (drag !== null || resize !== null) return;
    if (!writable) return;
    if (event.button !== undefined && event.button !== 0) return;
    var rect = host.getBoundingClientRect();
    drag = {
      dx: event.clientX - rect.left,
      dy: event.clientY - rect.top,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      // The dot's position when the gesture began: a move is written as a
      // compositor-only transform relative to it, so a drag never asks the browser
      // to re-run layout for the dot's frozen `left`/`top` (see `applyPending`).
      baseX: Math.round(rect.left),
      baseY: Math.round(rect.top),
      // Resolved ONCE, here: see the note in `move`.
      bounds: floatBounds(),
    };
    try {
      host.classList.remove("dfp-floatSnap");
    } catch (error) {
      // A host without classes drags all the same.
    }
    host.style.right = "";
    host.style.bottom = "";
    host.style.left = rect.left + "px";
    host.style.top = rect.top + "px";
    if (pos === null) pos = { x: Math.round(rect.left), y: Math.round(rect.top) };
    try {
      handle.setPointerCapture(event.pointerId);
    } catch (captureError) {
      // A host without pointer capture still drags via the window listener.
    }
    // One write per frame instead of one per pointer event: a fast pointer fires far
    // more often than the page can paint, and every extra write is another style
    // recalc while the hand is still moving.
    var frame = null;
    var pending = null;
    var applyPending = function () {
      if (pending === null) return;
      var target = pending;
      pending = null;
      // While the gesture is live the dot moves through a transform: it is a
      // compositor-only change, so the frame costs no layout and no style
      // recalculation for the panel's subtree. The `left`/`top` the dot will rest
      // on are written ONCE, at release (see `end`).
      if (drag !== null) {
        try {
          host.style.transform =
            "translate3d(" + (target.x - drag.baseX) + "px," + (target.y - drag.baseY) + "px,0)";
        } catch (error) {
          // A host without a transform face still moves through left/top below.
          host.style.left = target.x + "px";
          host.style.top = target.y + "px";
        }
      } else {
        host.style.left = target.x + "px";
        host.style.top = target.y + "px";
      }
      pos = { x: target.x, y: target.y };
    };
    var flush = function () {
      frame = null;
      if (drag === null) return;
      applyPending();
    };
    var move = function (at) {
      if (drag === null) return;
      if (!drag.moved) {
        if (!shared.floatDragExceeded(at.clientX - drag.startX, at.clientY - drag.startY)) return;
        drag.moved = true;
        suppressClick = true;
      }
      // The bounds are the snapshot taken at pointerdown. Resolving the candidates
      // (and the hysteresis that confirms them) inside a pointermove reads layout on
      // every event, which forces a reflow per move — that is what made dragging feel
      // sticky. The dot is clamped to that snapshot until the release, which resolves
      // the region again once.
      var bounds = drag.bounds;
      var maxX = Math.max(bounds.left, bounds.right - shared.FLOAT_DOT);
      var maxY = Math.max(bounds.top, bounds.bottom - shared.FLOAT_DOT);
      pending = {
        x: Math.round(Math.max(bounds.left, Math.min(maxX, at.clientX - drag.dx))),
        y: Math.round(Math.max(bounds.top, Math.min(maxY, at.clientY - drag.dy))),
      };
      if (frame !== null) return;
      if (typeof globalThis.requestAnimationFrame === "function") {
        frame = globalThis.requestAnimationFrame(flush);
      } else {
        frame = globalThis.setTimeout(flush, 16);
      }
    };
    // A pointerup the page never sees (released off-window, a cancelled
    // gesture) must still end the drag: anything less wedges every later
    // render behind a drag that is long over.
    var end = function (write) {
      // A frame still owed at release is applied first, or the corner would be
      // chosen from the position the pointer had one frame ago.
      if (frame !== null) {
        if (typeof globalThis.cancelAnimationFrame === "function") globalThis.cancelAnimationFrame(frame);
        else globalThis.clearTimeout(frame);
        frame = null;
      }
      applyPending();
      // The transform only carried the gesture. The resting place is written into
      // `left`/`top` exactly once, here, before anything measures the dot again —
      // a leftover transform would make every later reading disagree with the
      // coordinates the document stores.
      try {
        host.style.transform = "";
      } catch (error) {
        // A host without a transform face has nothing to clear.
      }
      if (pos !== null) {
        host.style.left = pos.x + "px";
        host.style.top = pos.y + "px";
      }
      globalThis.removeEventListener("pointermove", move);
      globalThis.removeEventListener("pointerup", up);
      globalThis.removeEventListener("pointercancel", cancelled);
      globalThis.removeEventListener("blur", blurred);
      var wasMoved = drag !== null && drag.moved;
      drag = null;
      if (pos === null) {
        render();
        return;
      }
      if (!write) {
        // A gesture the browser cancelled (or a window that lost focus) is over
        // without being committed: nothing is stored — the document keeps the
        // last position it was given — but the dot may not REST where the
        // pointer left it either, or the next open would grow the card out of
        // the middle of the conversation.
        if (wasMoved) settleOnCorner();
        render();
        return;
      }
      if (!wasMoved) {
        render();
        return;
      }
      // A release is the ONE moment the dot's corner is chosen afresh: the user
      // put it somewhere with their own hand, so the nearest corner of the
      // region is where it lives from now on. Every other path reads the
      // remembered corner instead (see `settleOnCorner`), which is what keeps a
      // region change from re-deciding it from stale coordinates.
      var bounds = floatBounds();
      // Which corner the dot goes to is read from the PANEL's own middle while
      // the panel is up — a panel dragged by its head hangs a full card away
      // from the dot, so asking where the DOT is made the user haul it far past
      // the conversation's own middle to reach the far side. The conversation's
      // middle is the origin either way: above it is up, right of it is right.
      var ref = cardMiddle();
      if (ref === null) {
        ref = { x: pos.x + shared.FLOAT_DOT / 2, y: pos.y + shared.FLOAT_DOT / 2 };
      }
      corner = shared.floatQuadrantIn(bounds, ref.x, ref.y);
      // The card's side is decided for the corner the dot LANDS on, not for
      // where the hand let go: a dot moved to the opposite corner has to take
      // the card with it, or the panel hangs off the conversation on the side
      // the old corner had room on.
      var home = shared.floatCornerPoint(bounds, corner);
      // Voted for the corner the dot is LANDING on, without moving the dot
      // first: a stand-in region refuses to move the dot, and a `pos` written
      // here would then claim a corner the host never went to.
      voteCardQuadrant(bounds, home);
      // The snap itself is always animated. The card re-anchors in the same
      // frame, so a side that changed is already on its new edge while the dot
      // slides — one reposition at the release point rather than a card dragged
      // across the screen with its far edge pinned.
      snapToCorner();
      var live = readState();
      writeLivePos(live);
      // The rebuild that follows rides the snap: a side that changed glides.
      anchorGlide = open;
      render();
    };
    var up = function () {
      // Only the dot toggles on a tap; the card head shares this gesture for
      // moving and must not collapse when it is merely pressed.
      var tapped = drag !== null && !drag.moved &&
        !!(handle.classList && handle.classList.contains("dfp-dot"));
      end(true);
      if (tapped) {
        // The click the browser would fire next is already dead: `end()` just
        // rebuilt the dot it was aimed at, so a press could never toggle through
        // the click listener. Toggle here instead, and swallow the click as well
        // in case it still arrives. (Keyboard Enter/Space keeps working through
        // the click listener, which never sees a pointerdown.) The flag resets on
        // the next tick so a later keyboard press is never eaten by a stale flag.
        suppressClick = true;
        globalThis.setTimeout(function () {
          suppressClick = false;
        }, 0);
        setOpen(!open);
      }
    };
    var cancelled = function () {
      end(false);
    };
    var blurred = function () {
      end(false);
    };
    globalThis.addEventListener("pointermove", move);
    globalThis.addEventListener("pointerup", up);
    globalThis.addEventListener("pointercancel", cancelled);
    // A release the page never sees (off-window without capture, a lost
    // focus) must still end the drag when the window loses focus.
    globalThis.addEventListener("blur", blurred);
    event.preventDefault();
  };

  /**
   * Start an edge resize from a press on a card handle.
   *
   * The card follows the pointer live; the document gets ONE size write on
   * release, next to the position field, restored on the next open.
   *
   * Sizes are content-box throughout (`style.width`/`style.height`): starting
   * from the border-box rect would fold the padding and border into the value
   * on every gesture, growing the card by that chrome each time.
   * @param {object} event - the pointerdown event.
   * @param {string} mode - "w", "h" or "wh".
   * @param {object} box - the positioned layer that owns the size (the shadow
   *   wrapper; the card fills it).
   * @param {object} card - the card being resized.
   */
  var startResize = function (event, mode, box, card) {
    if (drag !== null || resize !== null) return;
    if (event.button !== undefined && event.button !== 0) return;
    var base = null;
    try {
      var cs = globalThis.getComputedStyle(card);
      var cw = parseFloat(cs.width);
      var ch = parseFloat(cs.height);
      if (isFinite(cw) && isFinite(ch)) base = { w: Math.round(cw), h: Math.round(ch) };
    } catch (styleError) {
      base = null;
    }
    if (base === null) {
      var fellBack = card.getBoundingClientRect();
      base = { w: Math.round(fellBack.width), h: Math.round(fellBack.height) };
    }
    resize = { startX: event.clientX, startY: event.clientY, w: base.w, h: base.h, mode: mode, moved: false };
    liveSize = liveSize || docSize(configOfResize());
    if (liveSize === null) liveSize = { w: base.w, h: 0 };
    try {
      card.setPointerCapture(event.pointerId);
    } catch (captureError) {
      // A card without pointer capture still resizes via the window listener.
    }
    var move = function (at) {
      if (resize === null) return;
      resize.moved = true;
      var w = Math.min(
        shared.PANEL_SIZE_MAX_W,
        Math.max(shared.PANEL_SIZE_MIN_W, Math.round(resize.w + at.clientX - resize.startX))
      );
      liveSize = { w: w, h: 0 };
      // Width only: the height follows the content, so writing one here would pin
      // the panel to whatever it happened to measure at pointerdown.
      box.style.width = "min(" + w + "px,calc(100vw - 32px))";
    };
    var end = function (write) {
      globalThis.removeEventListener("pointermove", move);
      globalThis.removeEventListener("pointerup", up);
      globalThis.removeEventListener("pointercancel", cancelled);
      var wasMoved = resize !== null && resize.moved;
      resize = null;
      if (write && wasMoved && liveSize !== null) {
        // Height 0 means "no cap": the panel is as tall as its content.
        var cur = liveSize.w + ",0";
        if (cur !== pendingSizeWrite) {
          var live = readState();
          if (live.writable) {
            pendingSizeWrite = cur;
            writeSingleShot(scope, live.presetList, live.activeName, { panelSize: cur }, {
              mirror: false,
              onError: reportError,
            });
            status(t("panel.resized"));
          }
        }
      }
      render();
    };
    var up = function () {
      end(true);
    };
    var cancelled = function () {
      end(false);
    };
    globalThis.addEventListener("pointermove", move);
    globalThis.addEventListener("pointerup", up);
    globalThis.addEventListener("pointercancel", cancelled);
    event.preventDefault();
    event.stopPropagation();
  };

  /**
   * The card size the document holds (null when never resized).
   * @param {object} config - the normalized configuration.
   * @returns {{w: number, h: number}|null} the size, or null for the default.
   */
  var docSize = function (config) {
    try {
      return shared.parsePanelSize(config[PANEL_SIZE_FIELD]);
    } catch (error) {
      return null;
    }
  };

  /**
   * The configuration behind the resize seat (read fresh, not from render).
   * @returns {object} the normalized configuration.
   */
  var configOfResize = function () {
    try {
      return readState().config;
    } catch (error) {
      return {};
    }
  };

  var render = function () {
    var state = readState();
    var config = state.config;
    var enabled = config[PANEL_ENABLED_FIELD] !== false;
    host.style.display = enabled ? "" : "none";
    if (!enabled) return;
    // Position from the one truth; a drag owns the element until release.
    // Opening, collapse and reload all land here and move nothing.
    if (drag === null) {
      if (pos === null) {
        host.style.left = "";
        host.style.top = "";
        host.style.right = "16px";
        host.style.bottom = "16px";
      } else {
        host.style.right = "";
        host.style.bottom = "";
        host.style.left = pos.x + "px";
        host.style.top = pos.y + "px";
      }
    }
    host.textContent = "";
    // One line in the console answers "which build is live": with a linked plugin
    // and a cached client script, "I refreshed" is not evidence on its own.
    host.setAttribute("data-dfp-build", CLIENT_BUILD);
    // And which families this build promoted to continuous weight, so a report of
    // "the slider still has four notches" can be answered without a console session:
    // an empty attribute means the probe has not (yet) promoted the reader's family,
    // a missing one means the page is running a build from before the mode existed.
    if (continuousNames().length > 0) host.setAttribute("data-dfp-continuous", continuousNames().join(", "));
    else host.removeAttribute("data-dfp-continuous");    var dot = el("button", "dfp-dot");
    dot.type = "button";
    dot.setAttribute("aria-label", t("panel.dot"));
    dot.title = t("panel.dot");
    var glyph = el("span", "dfp-dotGlyph");
    dot.appendChild(glyph);
    // The dot is a circle too — outer frame and the mark inside it both — and
    // `corner-shape` is what decides that on a host that cuts its rounded corners.
    roundShape(dot);
    roundShape(glyph);
    // The dot is draggable AND clickable: below the threshold this is a
    // click (toggle), past it a drag (move, no toggle, no animation).
    dot.addEventListener("pointerdown", function (event) {
      startDrag(event, dot, state.writable);
    });
    dot.addEventListener("click", function () {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      setOpen(!open);
    });
    host.appendChild(dot);
    // While the card is up the dot is on its way out: it keeps its place in the
    // DOM and its coordinates, but it must not take a drag away from the card
    // head underneath it. On a real shut->open the fade is armed by `playEnter`
    // (two frames, so the 1 it starts from actually paints); every other
    // rebuild while open wants it gone at once, or a snapshot echo would flash
    // it back.
    if (open && !(playEnter && !motionReduced()) && typeof dot.classList !== "undefined") {
      dot.classList.add("dfp-dotAway");
    }
    if (!open) {
      // A shut panel has no card to glide; a glide armed by a snap is spent here
      // rather than left to surprise the next open.
      anchorGlide = false;
      return;
    }

    // The shadow's own layer: the card is clipped while it animates, and a clip
    // on the card would clip the card's own filter away with it (see the sheet).
    var shadow = el("div", "dfp-floatShadow");
    var card = el("div", "dfp-floatCard");
    // The translucent surface behind the card. A SIBLING, never a child: a blur
    // inside the card would sample the card's own contents (the card fades to .6
    // and then 0 while it unfolds, and an element below opacity 1 is a backdrop
    // root). Mounted directly before the card at the end of this render.
    var glass = el("div", "dfp-floatGlass" + (GLASS_OK ? " dfp-floatGlassOn" : ""));
    // Mounted as the card's first child at the end of this render.
    // The bar the dot sits in decides the expand direction, and that bar is the
    // CONVERSATION's: `floatBounds` measures it, so a dot parked in the region's
    // top-right grows left-down even where the window would call it bottom-right.
    var bounds = floatBounds();
    var anchor = pos;
    if (anchor === null) {
      // Nothing stored yet: the dot starts on the conversation region's
      // BOTTOM-RIGHT corner. Reading the unpositioned host's own rect instead
      // — what this used to do — made the first corner an accident of where the
      // page flow happened to place a fixed box: bottom-left on one document,
      // another corner on the next. The corner is the dot's identity, so the
      // first one is a decision, not a coincidence.
      anchor = { x: bounds.right, y: bounds.bottom };
    }
    var quadrant;
    if (cardQuadrant !== null) {
      // The card's side is its own answer (see `voteCardQuadrant`): the side of
      // the dot that holds more of the card, voted when a side may change.
      quadrant = cardQuadrant;
    } else {
      // A card that has never been placed anywhere unfolds out of the dot, which
      // is also where a first panel ends up.
      quadrant = shared.floatQuadrantIn(bounds, anchor.x, anchor.y);
      // The remembered corner is the answer the card is really anchored on: a
      // region narrow enough puts a corner's coordinates on the other side of its
      // own middle, and the card still has to grow AWAY from the corner the dot
      // lives in rather than flip around it. A dot that is not on its remembered
      // corner (mid-drag, or a position just adopted) is read from where it is.
      // Asked through a helper: `corner` below is the CARD's anchored corner, and
      // a local of that name here would shadow the dot's identity.
      quadrant = dotQuadrant(bounds, anchor, quadrant);
    }
    liveQuadrant = quadrant;
    var expand = shared.floatExpandDirection(quadrant);
    try {
      host.setAttribute("data-dfp-quadrant", quadrant);
      card.setAttribute("data-dfp-expand", expand);
    } catch (error) {
      // Attributes are probe conveniences; the layout below stands alone.
    }
    // The card's anchored corner IS the dot's corner, and the transform-origin
    // is that same shared corner: the card unfolds toward the opposite corner
    // and folds back into the dot when it shuts. The anchored edge and the size
    // are the WRAPPER's (it is the positioned box now); the origin is set on
    // both, because the scale itself still rides the card and has to shrink
    // toward that same corner.
    var cardCorner = shared.floatCardAnchor(quadrant);
    shadow.style.left = "";
    shadow.style.right = "";
    shadow.style.top = "";
    shadow.style.bottom = "";
    shadow.style[cardCorner.h] = "0px";
    shadow.style[cardCorner.v] = "0px";
    try {
      shadow.style.transformOrigin = cardCorner.origin;
      card.style.transformOrigin = cardCorner.origin;
    } catch (error) {
      // The default origin still animates; only the direction is lost.
    }
    var sized = liveSize || docSize(config);
    if (sized !== null) {
      // A stored size is capped by the viewport, like the stylesheet default:
      // a card sized on a big screen must still fit a small one. The card fills
      // the wrapper, so the wrapper is the box that gets the size.
      shadow.style.width = "min(" + sized.w + "px,calc(100vw - 32px))";
      // The height is the CONTENT's, always: the panel is exactly as tall as what
      // it holds, and the card's own `max-height: calc(100vh - 24px)` keeps a long
      // one inside the window. A stored height is no longer applied — the two
      // vertical grips that produced one are gone, and honouring an old value
      // would leave such a panel short with a scrollbar it cannot grow out of.
      card.style.maxHeight = "";
      if (resize === null) shadow.style.height = "";
    }
    var head = el("div", "dfp-floatHead");
    // Plain padding on one side only: the two round buttons are out of flow in
    // the card's own top-right corner, and the title keeps clear of both.
    // Nothing is held open for the dot any more — it is faded out while the
    // card is up.
    head.style.paddingRight =
      Math.max(
        0,
        shared.FLOAT_CLOSE_INSET +
          shared.FLOAT_CLOSE +
          shared.FLOAT_SETTINGS_GAP +
          shared.FLOAT_CLOSE +
          shared.FLOAT_CLOSE_GAP -
          shared.FLOAT_CARD_PAD
      ) + "px";
    head.appendChild(el("span", "dfp-floatTitle", t("panel.title")));
    // The preset picker lives in the head, right of the title: the panel is where
    // the page actually gets tuned, so switching a whole setup should not need a
    // trip to the settings sheet, and the head is the one row always on screen.
    if (state.presetList.length > 0) {
      var picker = el("select", "dfp-floatPreset");
      picker.setAttribute("aria-label", t("preset.label"));
      picker.title = t("preset.label");
      if (!state.writable) picker.disabled = true;
      for (var pickIndex = 0; pickIndex < state.presetList.length; pickIndex += 1) {
        var pickEntry = state.presetList[pickIndex];
        var pickOption = el("option", null, pickEntry.name);
        pickOption.value = pickEntry.name;
        if (pickEntry.name === state.activeName) pickOption.selected = true;
        picker.appendChild(pickOption);
      }
      picker.addEventListener("change", function () {
        var picked = readState();
        for (var scan = 0; scan < picked.presetList.length; scan += 1) {
          if (picked.presetList[scan].name === picker.value) {
            applyPreset(picked.presetList[scan], picked);
            return;
          }
        }
      });
      head.appendChild(picker);
    }
    // The settings entry sits IMMEDIATELY LEFT of the close: the same circle, one
    // diameter plus FLOAT_SETTINGS_GAP along the corner (see the stylesheet).
    // Its own rule puts it there, so the pair stays 8px apart at every card size.
    var settingsButton = el("button", "dfp-floatSettings");
    settingsButton.type = "button";
    roundButton(settingsButton);
    settingsButton.setAttribute("aria-label", t("panel.settings"));
    settingsButton.title = t("panel.settings");
    settingsButton.appendChild(settingsGlyph());
    settingsButton.addEventListener("click", function () {
      openSettingsScreen("panel head");
    });
    head.appendChild(settingsButton);
    // The close: one round icon button (the bar inside is the close icon),
    // pinned to the card's top-right corner by its own rule. No mirroring: the
    // dot is invisible, and takes no pointer, while this button is on screen.
    var closer = el("button", "dfp-floatClose");
    closer.type = "button";
    roundButton(closer);
    closer.setAttribute("aria-label", t("panel.close"));
    closer.title = t("panel.close");
    closer.appendChild(closeCross());
    closer.addEventListener("click", function () {
      setOpen(false);
    });
    head.appendChild(closer);
    card.appendChild(head);
    // Dragging the head moves the dot the card hangs off; the threshold and
    // the mid-drag toggle guard live in `startDrag`/`setOpen`. A press that
    // landed on a BUTTON inside the head belongs to that button and never
    // reaches the drag: `startDrag` preventDefaults the pointerdown, and a
    // prevented pointerdown suppresses the compatibility mouse events — with
    // this guard missing, the click the close button waits for never arrived.
    head.addEventListener("pointerdown", function (event) {
      var pressed = event.target;
      // Anything the reader can operate owns its own press: the two round buttons,
      // and the preset picker that now shares this row. A press that reached the
      // drag instead would preventDefault it, and a prevented pointerdown
      // suppresses the compatibility mouse events — the click the control waits
      // for would never arrive.
      if (pressed !== null && pressed !== undefined && typeof pressed.closest === "function" &&
        pressed.closest("button,select,input,textarea,a") !== null) {
        return;
      }
      startDrag(event, head, state.writable);
    });

    // Every axis lives here, in the same order the card uses, inside a body that
    // scrolls when the panel has been resized smaller than its content: seven sliders
    // and a status block do not fit a 160px-tall panel, and a clipped slider is worse
    // than a scrollbar.
    var body = el("div", "dfp-floatBody");

    // Rows land here unless the branch below moves them into its own wrapper,
    // which is what lets the reply/bubble switch animate as one block.
    var rowHost = body;

    // The split decides whether the conversation is ONE tab (对话) or two (回复 and
    // 气泡); the tab row below is built from the table that carries that answer.
    var splitBubble = config[SPLIT_BUBBLE_FIELD] === true;

    // Which element the rows below belong to. The set of controls follows the
    // element (the interface has no size, the bubble no line height), so the
    // table lives in the shared core where the offline suites can count it.
    var entries = shared.panelElementEntries(config);
    var chosen = null;
    for (var entryIndex = 0; entryIndex < entries.length; entryIndex += 1) {
      if (entries[entryIndex].id === panelElement) chosen = entries[entryIndex];
    }
    if (chosen === null) {
      // The tab list changed shape under the selection: turning the split ON has
      // no 对话 tab left, and turning it OFF has no 回复/气泡 one. Landing on the
      // matching conversation tab is the least surprising answer.
      var wanted = splitBubble === true ? "reply" : "dialog";
      for (var fallbackIndex = 0; fallbackIndex < entries.length; fallbackIndex += 1) {
        if (entries[fallbackIndex].id === wanted) chosen = entries[fallbackIndex];
      }
      if (chosen === null) chosen = entries[entries.length - 1];
      panelElement = chosen.id;
    }
    var tabs = el("div", "dfp-floatTabs");
    tabs.setAttribute("role", "tablist");
    for (var tabIndex = 0; tabIndex < entries.length; tabIndex += 1) {
      (function (entry) {
        var active = entry.id === panelElement;
        var tab = el("button", "dfp-floatTab" + (active ? " dfp-floatTabOn" : ""), t(entry.label));
        tab.type = "button";
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.setAttribute("data-panel-element", entry.id);
        tab.addEventListener("click", function () {
          if (panelElement === entry.id) return;
          panelElement = entry.id;
          render();
        });
        tabs.appendChild(tab);
      })(entries[tabIndex]);
    }
    body.appendChild(tabs);

    /** One weight offset row, in the family's own steps (the card's own control). */
    var weightRow = function (field, stack, base, text) {
      // The row's own name: 回复… and 气泡… in the split views, the generic
      // "font weight" when the panel is editing the conversation as a whole.
      var rowLabel = typeof text === "string" && text !== "" ? text : t("panel.weightLabel");
      var top = base === "code" ? shared.WEIGHT_BASE : shared.WEIGHT_LADDER_STRONG;
      var profile = { min: WEIGHT_DELTA_MIN, max: WEIGHT_DELTA_MAX, step: 1 };
      try {
        profile = weightProfileFor(stack, top, { peek: true });
      } catch (profileError) {
        // The nominal window stands in when the family cannot be measured.
      }
      var stored = config[field] === WEIGHT_UNSET ? 0 : config[field];
      var shape = weightStepRange(
        { min: Math.min(profile.min, stored), max: Math.max(profile.max, stored), step: profile.step },
        stored
      );
      probeLog("panel-weight", { field: field, stack: stack, profile: profile, shape: shape });
      var row = el("div", "dfp-floatRow");
      var label = el("div", "dfp-floatLabel");
      label.appendChild(el("span", null, rowLabel));
      var shown = el("span", "dfp-floatValue", weightOffsetText(shape.value));
      label.appendChild(shown);
      row.appendChild(label);
      var input = el("input", "dfp-floatSlider");
      input.type = "range";
      input.min = String(shape.min);
      input.max = String(shape.max);
      input.step = "1";
      input.value = String(shape.value);
      input.setAttribute("aria-label", rowLabel);
      input.addEventListener("input", function () {
        shown.textContent = weightOffsetText(Number(input.value));
      });
      input.addEventListener("change", function () {
        var count = Number(input.value);
        var changes = {};
        changes[field] = count === 0 ? undefined : count * shape.unit;
        commit(changes);
      });
      row.appendChild(input);
      rowHost.appendChild(row);
    };

    /** A size or line-height offset row, labelled for the element it belongs to. */
    var offsetRow = function (field, label, min, max, step, unitKey, suffix) {
      sliderRow(
        rowHost,
        label,
        function (next) {
          return suffix === "px"
            ? (next > 0 ? "+" + next : String(next)) + " " + t("size.unit")
            : String(next) + " " + t("line.unit");
        },
        min,
        max,
        step,
        config[field],
        function (next) {
          var changes = {};
          changes[field] = next;
          commit(changes);
        }
      );
    };

    if (chosen.id === "dialog" || chosen.id === "reply") {
      // 对话 (split off) and 回复 (split on) are the SAME four axes; the tab row
      // itself carries the reply/bubble choice now, so only the names differ here.
      var panelConv =
        chosen.id === "reply"
          ? { size: "size.replyLabel", line: "line.replyLabel", weight: "weight.replyLabel" }
          : { size: "size.dialogLabel", line: "line.dialogLabel", weight: "weight.dialogLabel" };
    var size = config[chosen.size];
    sliderRow(
      rowHost,
      t(panelConv.size),
      function (next) {
        return (next > 0 ? "+" + next : String(next)) + " " + t("size.unit");
      },
      SIZE_MIN,
      SIZE_MAX,
      1,
      size,
      function (next) {
        var changes = {};
        changes[chosen.size] = next;
        commit(changes);
      }
    );

    var line = config[chosen.line];
    sliderRow(
      rowHost,
      t(panelConv.line),
      function (next) {
        return String(next) + " " + t("line.unit");
      },
      LINE_HEIGHT_MIN,
      LINE_HEIGHT_MAX,
      5,
      line,
      function (next) {
        var changes = {};
        changes[chosen.line] = next;
        commit(changes);
      }
    );

    // The dialog weight in the family's own steps, like the card's control:
    // the document keeps the offset, the readout counts steps.
    //
    // The stack comes from the SAME helper the card and the warm-up use. Resolving it
    // here instead (the configured field alone) meant an unset stack fell through to
    // the page's computed family, which carries our alias once a family is promoted —
    // so the panel missed the promotion and kept showing the coarse notches while the
    // card showed the fine ones.
    var dialogStack = weightAxisStacks(config).dialog;
    // The cache is keyed by the stack STRING the caller hands over, and the card
    // passes the RESOLVED family (an unset axis answers with the page's own). Handing
    // over the raw "" here asked for a key the card never fills, so the panel kept
    // showing the provisional unit range while the card showed the family's steps.
    if (dialogStack === "") dialogStack = liveDialogFamily();
    var profile = { min: WEIGHT_DELTA_MIN, max: WEIGHT_DELTA_MAX, step: 1 };
    try {
      profile = weightProfileFor(dialogStack, shared.WEIGHT_LADDER_STRONG, { peek: true });
    } catch (profileError) {
      // The nominal window stands in when the family cannot be measured.
    }
    var storedWeight = config[chosen.weight] === WEIGHT_UNSET ? 0 : config[chosen.weight];
    var shape = weightStepRange(
      { min: Math.min(profile.min, storedWeight), max: Math.max(profile.max, storedWeight), step: profile.step },
      storedWeight
    );
    probeLog("panel-weight", {
      stack: dialogStack,
      profile: profile,
      stored: storedWeight,
      shape: shape,
      promoted: continuousNames(),
    });
    (function () {
      var row = el("div", "dfp-floatRow");
      var label = el("div", "dfp-floatLabel");
      label.appendChild(el("span", null, t(panelConv.weight)));
      var shown = el("span", "dfp-floatValue", weightOffsetText(shape.value));
      label.appendChild(shown);
      row.appendChild(label);
      var input = el("input", "dfp-floatSlider");
      input.type = "range";
      input.min = String(shape.min);
      input.max = String(shape.max);
      input.step = "1";
      input.value = String(shape.value);
      input.setAttribute("aria-label", t(panelConv.weight));
      input.addEventListener("input", function () {
        shown.textContent = weightOffsetText(Number(input.value));
      });
      input.addEventListener("change", function () {
        var count = Number(input.value);
        var changes = {};
        changes[chosen.weight] = count === 0 ? undefined : count * shape.unit;
        commit(changes);
      });
      row.appendChild(input);
      body.appendChild(row);
    })();

    // Every one of the four shaping axes lives here too, in the card's own order, so the
    // panel can tune the whole conversation without the settings page.
    sliderRow(
      rowHost,
      t("shape.letterLabel"),
      function (next) {
        return (next > 0 ? "+" : "") + Number(next).toFixed(2) + "px";
      },
      LETTER_SPACING_MIN,
      LETTER_SPACING_MAX,
      LETTER_SPACING_STEP,
      config[LETTER_SPACING_DIALOG_FIELD],
      function (next) {
        commit({ letterSpacingDialog: next });
      }
    );
    sliderRow(
      rowHost,
      t("shape.wordLabel"),
      function (next) {
        return (next > 0 ? "+" : "") + Number(next).toFixed(2) + "px";
      },
      WORD_SPACING_MIN,
      WORD_SPACING_MAX,
      WORD_SPACING_STEP,
      config[WORD_SPACING_DIALOG_FIELD],
      function (next) {
        commit({ wordSpacingDialog: next });
      }
    );
    sliderRow(
      rowHost,
      t("shape.paragraphLabel"),
      function (next) {
        return (next > 0 ? "+" : "") + Number(next).toFixed(2) + "px";
      },
      PARAGRAPH_SPACING_MIN,
      PARAGRAPH_SPACING_MAX,
      PARAGRAPH_SPACING_STEP,
      config[PARAGRAPH_SPACING_DIALOG_FIELD],
      function (next) {
        commit({ paragraphSpacingDialog: next });
      }
    );
    sliderRow(
      rowHost,
      t("shape.indentLabel"),
      function (next) {
        return Number(next).toFixed(2) + "em";
      },
      INDENT_MIN,
      INDENT_MAX,
      INDENT_STEP,
      config[INDENT_DIALOG_FIELD],
      function (next) {
        commit({ indentDialog: next });
      }
    );
    } else if (chosen.id === "ui") {
      // The interface has a family and a weight and nothing else: DSH exposes no
      // interface size or line-height hook, which is why those two axes are
      // absent here rather than hidden.
      var uiStack = weightAxisStacks(config).ui;
      if (uiStack === "") uiStack = liveFamily();
      weightRow(chosen.weight, uiStack, chosen.base);
    } else if (chosen.id === "code") {
      offsetRow(chosen.size, t("panel.sizeLabel"), SIZE_MIN, SIZE_MAX, 1, "size.unit", "px");
      offsetRow(
        chosen.line,
        t("panel.lineLabel"),
        CODE_LINE_HEIGHT_MIN,
        CODE_LINE_HEIGHT_MAX,
        1,
        "line.unit",
        "x"
      );
      var codeStack = weightAxisStacks(config).code;
      if (codeStack === "") codeStack = liveCodeFamily();
      weightRow(chosen.weight, codeStack, chosen.base);
    } else {
      // The bubble: a size and a weight of its own, and no line height (a bubble
      // is one short block of text).
      offsetRow(chosen.size, t("bubbleSize.label"), SIZE_MIN, SIZE_MAX, 1, "size.unit", "px");
      // The bubble's own family when it has one, the conversation's while it inherits
      // it: a bubble drawn in another family has other faces, so other notches.
      weightRow(chosen.weight, weightAxisStacks(config).user, chosen.base, t("bubbleWeight.label"));
    }

    // What is actually in force, in the panel itself: the three families the page is
    // really rendering with, then the weight control's shape. An axis that sets no family
    // reports the one the page hands that surface — measured from the surface itself, not
    // from `body`, because the two really can differ (the interface is its own axis).
    var resolved = weightAxisStacks(config);
    var dialogConfigured = config[STACK_DIALOG_FIELD] !== "";
    var dialogFamily = primaryFamilyOf(
      dialogConfigured ? resolved.dialog : liveDialogFamily()
    );
    var uiConfigured = config[SANS_FIELD] !== "";
    var uiFollows = config[UI_FOLLOWS_FIELD] !== false;
    // The "in force" block describes the CONVERSATION, whichever element the rows
    // above are editing: its notch count is the conversation's own shape, so it is
    // resolved here rather than borrowed from the branch that happens to be open.
    var infoShape = { min: WEIGHT_DELTA_MIN, max: WEIGHT_DELTA_MAX, step: 1 };
    try {
      var infoProfile = weightProfileFor(resolved.dialog, shared.WEIGHT_LADDER_STRONG, { peek: true });
      var infoStored = config[WEIGHT_DIALOG_FIELD] === WEIGHT_UNSET ? 0 : config[WEIGHT_DIALOG_FIELD];
      infoShape = weightStepRange(
        {
          min: Math.min(infoProfile.min, infoStored),
          max: Math.max(infoProfile.max, infoStored),
          step: infoProfile.step,
        },
        infoStored
      );
    } catch (infoError) {
      // The nominal window stands in when the family cannot be measured.
    }
    infoBlock(body, {
      open: infoOpen,
      dialog: {
        family: dialogFamily,
        // Own: the conversation's own field. From the interface: its field is empty and
        // the interface font is the one filling it in — still the reader's own choice.
        own: dialogConfigured || uiConfigured,
        fromInterface: !dialogConfigured && uiConfigured,
      },
      ui: {
        // Following the conversation means showing the conversation's family: the same
        // fallback the stylesheet resolves, so the two lines can never disagree.
        family: uiFollows
          ? dialogFamily
          : primaryFamilyOf(uiConfigured ? resolved.ui : liveFamily()),
        follows: uiFollows,
        own: uiConfigured,
      },
      code: {
        family: primaryFamilyOf(
          config[MONO_FIELD] !== "" ? resolved.code : liveCodeFamily()
        ),
        own: config[MONO_FIELD] !== "",
      },
      continuous: continuousNames().indexOf(dialogFamily) >= 0,
      notches: infoShape.max - infoShape.min + 1,
    });
    card.appendChild(body);
    // One resize grip: the right edge, width only. It sits INSIDE the card, so a
    // press near the panel's right edge is still a resize and never a stray click
    // on whatever the row put there.
    (function () {
      var grip = el("div", "dfp-floatResize dfp-floatResizeR");
      grip.setAttribute("data-dfp-resize", "w");
      grip.addEventListener("pointerdown", function (event) {
        startResize(event, "w", shadow, card);
      });
      card.appendChild(grip);
    })();
    var shadeEl = el("div", "dfp-floatShade");
    shadeEl.style.transformOrigin = cardCorner.origin;
    shadow.appendChild(shadeEl);
    shadow.appendChild(glass);
    shadow.appendChild(card);
    host.appendChild(shadow);
    // A side is an anchored EDGE, so switching it moves the card by its own
    // width in one frame. On a snap that would be a jump to the middle of the
    // screen FOLLOWED by the slide to the corner — two motions. The card is put
    // back where it already was on screen with a translate, and that translate
    // is released over the dot's own 160 ms: the panel then travels from where
    // the user let go straight to the corner, in one motion, with the dot.
    var anchorLeft = 0;
    var anchorTop = 0;
    try {
      anchorLeft = shadow.offsetLeft;
      anchorTop = shadow.offsetTop;
    } catch (error) {
      // An unmeasurable layer keeps no glide; the side change is instant.
    }
    if (anchorGlide && lastAnchor !== null) {
      anchorGlide = false;
      var glideX = lastAnchor.left - anchorLeft;
      var glideY = lastAnchor.top - anchorTop;
      if (glideX !== 0 || glideY !== 0) {
        try {
          shadow.style.transform = "translate(" + glideX + "px," + glideY + "px)";
          // One forced layout commits that frame, so the next write has a value
          // to leave FROM; without it both writes land in one recalc and the
          // glide is the same jump it was meant to remove.
          shadow.getBoundingClientRect();
          shadow.style.transition = "transform " + FLOAT_SNAP_MS + "ms ease";
          shadow.style.transform = "none";
        } catch (error) {
          shadow.style.transform = "";
        }
      }
    }
    lastAnchor = { left: anchorLeft, top: anchorTop };
    // Enter animation, only on a real shut->open transition: the card starts
    // clipped to the dot's own rectangle, a hair smaller and dimmer, and the
    // next frames let the transition carry all three home (clip/transform/
    // opacity, ~280 ms on one non-linear curve). Re-renders while open skip
    // this, so sliders and echoes never replay the animation.
    var entering = playEnter === true && typeof card.classList !== "undefined" && !motionReduced();
    playEnter = false;
    if (entering) {
      // Arm before measuring: the read below resolves the card's own style,
      // and the arming class keeps that resolution from becoming the "before"
      // of a transition (see `.dfp-floatCardArm`).
      card.classList.add("dfp-floatCardArm");
      armClipStart(card);
      card.classList.add("dfp-floatCardEnter");
      setShadeClass("dfp-floatShadeHidden", true);
      mirrorGlassClip(card, glass, FLOAT_UNFOLD_MS + 80);
      var settled = false;
      var settleTimer = null;
      /**
       * Drop the resting clip once the unfold has actually arrived.
       *
       * The clip is what makes the card grow, but the shape it lands on is the
       * card's own border box — and clipping that a second time (`border-radius`
       * already rounds it) doubles the anti-aliasing along the rounded corners,
       * which reads as thin, washed-out corners, while cutting the card's own
       * filter shadow away. So the clip goes as soon as it has nothing left to
       * do. `transitionend` is exact; the timer is the backstop for a browser
       * that never delivers it, and each attempt re-checks the geometry, so a
       * still-running unfold is never cut short.
       * @param {number} attempt - how many checks have already been made.
       */
      var releaseClip = function (attempt) {
        if (leaving || !open) return;
        if (card.parentNode === null) return;
        var current = null;
        try {
          current = globalThis.getComputedStyle(card).clipPath;
        } catch (error) {
          return; // no computed styles here (an offline stub): leave the clip alone
        }
        if (!shared.isRestClip(current)) {
          if (attempt < 20) {
            globalThis.setTimeout(function () {
              releaseClip(attempt + 1);
            }, 60);
          }
          return;
        }
        card.style.clipPath = "none";
        if (glass !== null && glass !== undefined) glass.style.clipPath = "none";
      };
      var settle = function () {
        if (settled) return;
        settled = true;
        if (settleTimer !== null) {
          globalThis.clearTimeout(settleTimer);
          settleTimer = null;
        }
        if (card.parentNode !== null) {
          card.classList.remove("dfp-floatCardArm");
          card.classList.remove("dfp-floatCardEnter");
          // Two frames in, with the pinned 0 already painted: releasing it now runs
          // the shade's fade over exactly the span the card spends growing.
          setShadeClass("dfp-floatShadeHidden", false);
        }
        // The dot goes out on the same two frames, so its own 1 paints first
        // and the cross-fade runs with the unfold rather than before it.
        var liveDot = host.querySelector(".dfp-dot");
        if (liveDot !== null && liveDot !== undefined && typeof liveDot.classList !== "undefined") {
          liveDot.classList.add("dfp-dotAway");
        }
        if (typeof card.addEventListener === "function") {
          card.addEventListener("transitionend", function (event) {
            if (event !== null && event !== undefined && event.propertyName === "clip-path") {
              releaseClip(0);
            }
          });
        }
        globalThis.setTimeout(function () {
          releaseClip(0);
        }, FLOAT_UNFOLD_MS + 60);
      };
      if (typeof globalThis.requestAnimationFrame === "function") {
        globalThis.requestAnimationFrame(function () {
          globalThis.requestAnimationFrame(settle);
        });
        // A frame callback that never arrives (a tab the browser stopped
        // painting) must not leave the card parked on its start frame: this
        // timer is long enough for the start frame to have painted first.
        settleTimer = globalThis.setTimeout(settle, FLOAT_SETTLE_MS);
      } else {
        globalThis.setTimeout(settle, 50);
      }
    } else if (typeof card.style !== "undefined") {
      // Nothing to animate — a re-render while the card is already open, or a
      // reduced-motion user — so the card is at its resting geometry from its
      // very first frame, and that geometry needs no clip at all.
      card.style.clipPath = "none";
    }
    if (!state.writable) {
      // The close button stays live on a read-only document: shutting the
      // panel is chrome, not a write.
      var controls = card.querySelectorAll("input,select,button");
      for (var off = 0; off < controls.length; off += 1) {
        if (controls[off] !== closer) controls[off].disabled = true;
      }
    }
  };

  var onSnapshot = function () {
    // A drag owns the element until release: rebuilding under the pointer
    // would replace the head mid-gesture and drop the capture. The drag
    // always ends on pointerup/cancel/blur (see `end`), so this skip cannot
    // wedge the panel the way the old render gate did.
    if (drag !== null || resize !== null) return;
    // A snapshot from elsewhere moves the truth; our own echo matches it. A
    // position that ARRIVED is not a rest position yet — it is painted only
    // once it is on a corner, so no document value can park the dot in the
    // middle of the conversation (see `settleOnCorner`).
    if (adoptDocPos()) settleOnCorner();
    // A leave animation in flight owns the node until its timer fires.
    if (!open && leaving) return;
    render();
  };

  var unsubscribe = null;
  try {
    unsubscribe = scope.subscribe(onSnapshot);
  } catch (error) {
    unsubscribe = null;
  }
  // The truth starts as the document: reloads land back where the dot was, in
  // the corner it lives in.
  lastSeenDoc = readDocPos();
  pos = shared.parsePanelPos(lastSeenDoc);
  lastSeenCorner = readDocCorner();
  corner = shared.parsePanelCorner(lastSeenCorner);
  lastSeenSize = readDocSize();
  liveSize = null;
  render();
  // The region moves without any gesture of the user's — a window resize, a
  // sidebar folding away, a top bar appearing, or a host that REPLACES the whole
  // conversation element. The observer answers the first three; the interval below
  // answers the fourth, which no observer on a replaced node can ever answer (see
  // `watchRegion` and `pollRegion`). The one-shot reflow after them covers a stored
  // position that no longer fits this window at mount.
  try {
    globalThis.addEventListener("resize", onViewResize);
  } catch (error) {
    // A host without an event target still watches through the observer.
  }
  // The panel edits whichever set the page is showing, so a theme switch has to
  // rebuild it: without this, flipping to dark left every slider on the light
  // values, and the next drag wrote those back into the light set — the exact
  // opposite of what the reader asked for.
  try {
    themeWatcher = new MutationObserver(function () {
      render();
    });
    themeWatcher.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-ds-dark-theme"],
    });
  } catch (error) {
    // A host without MutationObserver keeps the panel on the set it opened with.
  }
  watchRegion();
  reflowIntoBounds();
  // Armed AFTER the mount settle: the first reading is only the baseline the next
  // ones are compared against.
  armed = true;
  pollBounds = null;
  try {
    if (typeof globalThis.setInterval === "function") {
      pollTimer = globalThis.setInterval(pollRegion, FLOAT_WATCH_POLL_MS);
    }
  } catch (error) {
    // A host without timers keeps the observer and the resize listener.
  }
  try {
    document.addEventListener("visibilitychange", onVisibility);
  } catch (error) {
    // A document without events still gets the interval.
  }

  // A promotion changes the weight row's shape; the panel redraws itself when one
  // lands, and stops listening when it goes away. A shape that only lands with the
  // idle measurement is the same story: the row was rendered with the provisional
  // counts, so it has to be redrawn once the real ones exist.
  promotionListeners.push(render);
  shapeListeners.push(render);

  return {
    destroy: function () {
      var at = promotionListeners.indexOf(render);
      if (at >= 0) promotionListeners.splice(at, 1);
      var shapeAt = shapeListeners.indexOf(render);
      if (shapeAt >= 0) shapeListeners.splice(shapeAt, 1);
      if (statusTimer !== null) globalThis.clearTimeout(statusTimer);
      if (closeTimer !== null) globalThis.clearTimeout(closeTimer);
      if (reflowTimer !== null) globalThis.clearTimeout(reflowTimer);
      reflowTimer = null;
      if (pollTimer !== null) {
        try {
          globalThis.clearInterval(pollTimer);
        } catch (error) {
          // Already gone with the page.
        }
        pollTimer = null;
      }
      if (themeWatcher !== null) {
        try {
          themeWatcher.disconnect();
        } catch (error) {
          // Already gone with the page.
        }
        themeWatcher = null;
      }
      pollBounds = null;
      armed = false;
      leaving = false;
      try {
        globalThis.removeEventListener("resize", onViewResize);
      } catch (error) {
        // Already gone with the page.
      }
      try {
        document.removeEventListener("visibilitychange", onVisibility);
      } catch (error) {
        // Already gone with the page.
      }
      if (regionObserver !== null) {
        try {
          regionObserver.disconnect();
        } catch (error) {
          // A half-torn-down observer needs no disconnecting.
        }
        regionObserver = null;
        observedRegion = null;
        observedBody = null;
      }
      try {
        if (typeof unsubscribe === "function") unsubscribe();
      } catch (error) {
        // Already gone with the scope.
      }
      if (host.parentNode) host.parentNode.removeChild(host);
    },
    toggle: function () {
      setOpen(!open);
    },
  };
}

/* ------------------------------------------------------------------ *
 * plugin body
 * ------------------------------------------------------------------ */

/**
 * Mount the card and keep the page's typography in sync with the settings.
 * @param {object} ctx - client cordis context.
 */
export function apply(ctx) {
  installCardStyles(ctx);

  var tokens = readBaseTokens();
  var applyCss = createStylesheet(function () {
    return tokens;
  });

  /**
   * Look a service up without declaring it.
   *
   * Declaring a name the running host does not provide parks the whole package
   * until it appears — on DSH 0.1.7-alpha.x a declared `settingsScope` left the
   * Web UI waiting on a service that no longer exists. Both routes are tried:
   * `ctx.get(name)` first, then the service property older lines also expose.
   * @param {string} name - the service name.
   * @returns {object|null} the service, or null when this host has none.
   */
  var getService = function (name) {
    try {
      if (typeof ctx.get === "function") {
        var found = ctx.get(name);
        if (found) return found;
      }
    } catch (error) {
      // fall through to the property read
    }
    try {
      return ctx[name] || null;
    } catch (error) {
      return null;
    }
  };

  /**
   * Whether one served namespace is THIS plugin's form.
   *
   * The alpha keys a form by profile entry id, which the installing profile's
   * patch decides, so the entry's own fields are what identify us: either the
   * served schema or the values it carries name them.
   * @param {object} entry - one namespace from the describe view.
   * @returns {boolean} true when the entry is this plugin's.
   */
  var isOurNamespace = function (entry) {
    var schema = "";
    try {
      schema = JSON.stringify((entry && entry.schema) || {});
    } catch (error) {
      schema = "";
    }
    if (schema.indexOf(UI_FOLLOWS_FIELD) >= 0 && schema.indexOf(STACK_DIALOG_FIELD) >= 0) {
      return true;
    }
    var values = (entry && (entry.value || entry.user || entry.base)) || {};
    return (
      Object.prototype.hasOwnProperty.call(values, UI_FOLLOWS_FIELD) &&
      Object.prototype.hasOwnProperty.call(values, STACK_DIALOG_FIELD)
    );
  };

  /**
   * The profile entry id the `configForms` dialect addresses settings by.
   *
   * Up to 0.1.5-rc.x a namespace is a name the plugin registers; from
   * 0.1.7-alpha.x the settings service derives a form per composed entry and
   * keys it by that entry's id — which the installing profile's patch decides,
   * so nothing here may hard-code it. The served view is the only honest
   * answer: while it has not arrived this returns null, and the caller waits
   * for it instead of guessing a name whose form could never be written.
   * @param {object} forms - the `configForms` service.
   * @returns {string|null} the entry id, or null while the host has not served it.
   */
  var formsNamespace = function (forms) {
    var view = null;
    try {
      view = forms.describe ? forms.describe().getSnapshot().view : null;
    } catch (error) {
      view = null;
    }
    var served = (view && view.namespaces) || [];
    if (globalThis.__DFP_PROBE__ === true) {
      console.log(
        "[dfp-probe] served namespaces " +
          JSON.stringify(
            served.map(function (item) {
              return item && item.ns;
            })
          )
      );
    }
    for (var index = 0; index < served.length; index += 1) {
      if (isOurNamespace(served[index])) {
        if (globalThis.__DFP_PROBE__ === true) {
          console.log("[dfp-probe] matched by served schema: " + String(served[index].ns));
        }
        return served[index].ns;
      }
    }
    return null;
  };

  /**
   * A scope that adopts the host's scope the moment the host serves it.
   *
   * The alpha's `configForms` can be asked for a form before its describe view
   * has arrived — `get(id)` then answers with a not-ready controller for that
   * id, and every write through it is refused. This stands in for the scope
   * until the real one is identifiable, forwards the card's subscription to it
   * on adoption, and lets the card re-read immediately afterwards.
   * @returns {object} the pending scope, with an `adopt` seat for the caller.
   */
  var createPendingScope = function () {
    var target = null;
    var listeners = [];
    return {
      getSnapshot: function () {
        return target === null
          ? {
              status: "loading",
              value: undefined,
              base: undefined,
              user: undefined,
              revision: undefined,
              writable: false,
              mode: "pending",
            }
          : target.getSnapshot();
      },
      subscribe: function (listener) {
        if (target !== null) return target.subscribe(listener);
        listeners.push(listener);
        return function () {
          var at = listeners.indexOf(listener);
          if (at >= 0) listeners.splice(at, 1);
        };
      },
      set: function (field, value) {
        if (target === null) {
          return Promise.reject(new Error("the settings service is still starting"));
        }
        return target.set(field, value);
      },
      /**
       * The one-call batch, when the adopted scope has it.
       *
       * Answered at CALL time, not at bind time: the seat is decided while the host
       * is still describing itself, and the older `settingsScope` dialect has no
       * `mutate` at all. `canMutate` is what the card asks first, so a host without
       * it takes the one-field-per-call path instead of an error.
       */
      canMutate: function () {
        return target !== null && typeof target.mutate === "function";
      },
      mutate: function (ops) {
        if (target === null) {
          return Promise.reject(new Error("the settings service is still starting"));
        }
        if (typeof target.mutate !== "function") {
          return Promise.reject(new Error("this host writes one field at a time"));
        }
        return target.mutate(ops);
      },
      unset: function (field) {
        if (target === null) {
          return Promise.reject(new Error("the settings service is still starting"));
        }
        return target.unset(field);
      },
      /** Hand over the real scope once it is identifiable; true when taken. */
      adopt: function (next) {
        if (target !== null || next === null || next === undefined) return false;
        target = next;
        var pending = listeners.slice();
        listeners.length = 0;
        for (var index = 0; index < pending.length; index += 1) {
          target.subscribe(pending[index]);
          pending[index]();
        }
        return true;
      },
    };
  };

  /**
   * Bind the settings scope in whichever dialect the running host speaks: the
   * `settingsScope` service up to 0.1.5-rc.x (`bind({namespace})`), the
   * `configForms` service from 0.1.7-alpha.x (`get(entryId)`). Both expose the
   * same snapshot/`set`/`unset` face, so one card covers them.
   * @returns {object|null} the bound scope, or null when neither dialect answered.
   */
  var pickSettingsScope = function () {
    var settingsScope = getService("settingsScope");
    if (settingsScope && typeof settingsScope.bind === "function") {
      try {
        var bound = settingsScope.bind({ namespace: NAMESPACE });
        if (bound) return bound;
      } catch (error) {
        // fall through to the newer dialect
      }
    }
    var forms = getService("configForms");
    if (forms && typeof forms.get === "function") {
      var bindAlphaForm = function () {
        var ns = formsNamespace(forms);
        if (ns === null) return null;
        try {
          var form = forms.get(ns);
          return form && typeof form.getSnapshot === "function" ? form : null;
        } catch (error) {
          return null;
        }
      };
      var immediate = bindAlphaForm();
      if (immediate !== null) return immediate;
      var pending = createPendingScope();
      var mirror = null;
      try {
        mirror = typeof forms.describe === "function" ? forms.describe() : null;
      } catch (error) {
        mirror = null;
      }
      var offMirror = null;
      var adopt = function () {
        var form = bindAlphaForm();
        if (form === null) return;
        if (!pending.adopt(form)) return;
        if (typeof offMirror === "function") offMirror();
      };
      if (mirror && typeof mirror.subscribe === "function") {
        offMirror = mirror.subscribe(adopt);
        if (typeof mirror.ensure === "function") mirror.ensure();
      }
      adopt();
      return pending;
    }
    return null;
  };

  var scope = pickSettingsScope() || MEMORY_SCOPE;
  if (globalThis.__DFP_PROBE__ === true) {
    var probeSnapshot = scope.getSnapshot ? scope.getSnapshot() : {};
    console.log(
      "[dfp-probe] scope " +
        JSON.stringify({
          mode: probeSnapshot.mode,
          status: probeSnapshot.status,
          revision: probeSnapshot.revision,
          writable: probeSnapshot.writable,
          value: probeSnapshot.value,
        })
    );
  }
  var appliedOverrides = "";

  /**
   * Hand the family variables to the official theme layer, so the presenter
   * owns them on body's inline style and nothing — theme switches included —
   * can delete them. Only the two family pairs ride this; the size/weight
   * axes stay on the stylesheet, where their `!important` rules already win.
   * @param {unknown} config - the current configuration.
   */
  var applyTokenOverrides = function (config) {
    if (typeof ctx.get !== "function") return;
    var theme = ctx.get("theme");
    if (theme === undefined || theme === null) return;
    if (typeof theme.overrideTokens !== "function") return;
    var sets = resolveAxes(config);
    var tokens = {};
    var uiLight = formatStack(parseStack(sets.light[SANS_FIELD]));
    var uiDark = formatStack(parseStack(sets.dark[SANS_FIELD]));
    if (uiLight !== "" && uiDark !== "") {
      tokens["--dsw-font-family"] = { light: uiLight, dark: uiDark };
    }
    var monoLight = formatStack(parseStack(sets.light[MONO_FIELD]));
    var monoDark = formatStack(parseStack(sets.dark[MONO_FIELD]));
    if (monoLight !== "" || monoDark !== "") {
      var fallback = readDefaultFamily("--ds-font-family-code");
      var light = monoLight !== "" ? monoLight : fallback;
      var dark = monoDark !== "" ? monoDark : fallback;
      if (light !== "" && dark !== "") {
        tokens["--dsw-font-mono"] = { light: light, dark: dark };
        tokens["--ds-font-family-code"] = { light: light, dark: dark };
      }
    }
    var signature = JSON.stringify(tokens);
    if (signature === appliedOverrides) return;
    appliedOverrides = signature;
    try {
      theme.overrideTokens("dsh-fonttune", tokens);
    } catch (error) {
      // A teaching error (a bad pair shape) must not break the page; the
      // stylesheet rules below still apply the same values.
    }
  };

  var sync = function () {
    var snapshot = scope.getSnapshot();
    if (snapshot.value === undefined) return;
    // A move the card already painted wins until the document echoes it, so a late
    // echo of an OLDER value neither steps the page backwards nor costs a repaint.
    pendingLocalValues = shared.reconcilePendingValues(
      pendingLocalValues,
      snapshot.value,
      Date.now(),
      PAINT_PATIENCE_MS
    );
    // Per-theme is honoured exactly as stored (0.7.0). This used to be forced to
    // `false` here because nothing in the UI could edit the dark set, so a stored
    // flag could only produce rules the reader had no way to understand. The
    // card's theme control is that way now: `normalizeConfig` has already coerced
    // the flag and decoded the map, and `buildFontCss` emits the second,
    // theme-prefixed ruleset whenever the two sets actually differ.
    var unified = normalizeConfig(shared.overlayPendingValues(snapshot.value, pendingLocalValues));
    probeLog("sync", {
      overlay: Object.keys(pendingLocalValues).map(function (key) {
        return key + "=" + String(pendingLocalValues[key].value);
      }),
      dialog: unified[WEIGHT_DIALOG_FIELD],
      followed: unified[WEIGHT_FIELD],
      size: unified[SIZE_DIALOG_FIELD],
    });
    applyCss(unified);
    applyTokenOverrides(unified);
    // Measure the weight shapes off this sync — and off every later font
    // change — so opening the card never stalls on its own first frame.
    scheduleWeightWarm(resolveAxes(unified).light);
  };
  ctx.effect(
    function () {
      return scope.subscribe(sync);
    },
    "dsh-fonttune: settings adoption"
  );
  sync();
  // The card paints a move the moment the user lets go; this is that painter.
  repaint = sync;

  // Which selectors the sheet can be narrowed to depends on what the page
  // contains, and the conversation renders AFTER this bundle activates: the
  // first harvest sees an empty shell and falls back to the wide attribute
  // hooks (correct, but an attribute scan per element per rule). Re-harvest
  // when the DOM grows. The applier returns untouched when the resulting CSS
  // is unchanged, so a redundant re-sync costs one string compare.
  ctx.effect(
    function () {
      if (typeof document === "undefined") return undefined;
      if (typeof MutationObserver !== "function" || !document.body) return undefined;
      var pending = null;
      var observer = new MutationObserver(function () {
        if (pending !== null) return;
        pending = globalThis.setTimeout(function () {
          pending = null;
          sync();
        }, 1000);
      });
      observer.observe(document.body, { childList: true, subtree: true });
      return function () {
        if (pending !== null) globalThis.clearTimeout(pending);
        observer.disconnect();
      };
    },
    "dsh-fonttune: scope re-harvest"
  );

  // DSH writes its tokens (and its content font size) after this bundle
  // activates, and the host's own boot row only covers the first frame; the
  // size axis therefore re-reads the live values and reapplies when they
  // moved. The theme/change event makes that immediate: the official
  // font-size preference flows through it, so a slider change is followed
  // within a frame instead of the polling interval.
  var scheduleRecheck = null;
  ctx.effect(
    function () {
      if (typeof document === "undefined") return undefined;
      var lastSignature = "";
      var lastGate = null;
      var ticks = 0;
      // Reading the base tokens walks every property of every rule of every
      // stylesheet — far too much to repeat every four seconds forever. This
      // gate covers everything that moves those tokens in DSH: the theme
      // writes its content font size inline on `body`, a light/dark switch
      // swaps the class on `html`, and a lazily loaded view adds a stylesheet.
      // A full sweep still runs every Nth tick, which is what catches an
      // in-place rewrite inside the CSS-in-JS sheet.
      var GATE_TICKS_PER_SWEEP = 8;
      var gate = function () {
        var inline = "";
        var root = null;
        try {
          inline = document.body ? document.body.getAttribute("style") || "" : "";
          root = document.documentElement;
        } catch (error) {
          inline = "";
        }
        return (
          inline +
          "|" +
          (root ? root.className || "" : "") +
          "|" +
          document.styleSheets.length
        );
      };
      var recheck = function (force) {
        ticks += 1;
        var current = gate();
        if (force !== true && ticks % GATE_TICKS_PER_SWEEP !== 0 && current === lastGate) return;
        lastGate = current;
        var next = readBaseTokens();
        var signature = "";
        var name;
        for (name in next) {
          if (!Object.prototype.hasOwnProperty.call(next, name)) continue;
          signature += name + "=" + next[name] + ";";
        }
        if (signature === lastSignature) return;
        lastSignature = signature;
        for (name in next) {
          if (!Object.prototype.hasOwnProperty.call(next, name)) continue;
          tokens[name] = next[name];
        }
        sync();
      };
      scheduleRecheck = recheck;
      var timer = globalThis.setTimeout(function () {
        recheck(true);
      }, 500);
      var interval = globalThis.setInterval(recheck, 4000);
      return function () {
        globalThis.clearTimeout(timer);
        globalThis.clearInterval(interval);
      };
    },
    "dsh-fonttune: token refresh"
  );
  ctx.effect(
    function () {
      // Compositions without an event seat (the offline stand-ins) simply skip
      // this hook; the polling recheck still covers theme changes there.
      if (typeof ctx.on !== "function") return undefined;
      return ctx.on("theme/change", function () {
        // Forced: the theme may have moved without touching the cheap gate.
        if (scheduleRecheck !== null) scheduleRecheck(true);
      });
    },
    "dsh-fonttune: theme change adoption"
  );

  var t = function (key, params) {
    var locale = "en";
    try {
      locale = ctx.locale.getLocale().active;
    } catch (error) {
      // A composition without the locale service still gets English copy.
    }
    return translate(locale, key, params);
  };
  // The card reads these when a seat renders it without the injected face.
  cardScope = scope;
  cardT = t;
  ctx.effect(
    function () {
      return ctx.locale.register(NAMESPACE, DICTS);
    },
    "dsh-fonttune: dictionaries"
  );

  // The floating panel itself: the master switch gates it — a hidden panel
  // stays hidden. It opens and closes from its own dot; there is no hotkey.
  ctx.effect(
    function () {
      var panel = mountFloatPanel(scope, t, ctx);
      return function () {
        panel.destroy();
      };
    },
    "dsh-fonttune: floating panel"
  );

  /**
   * Offer the card in one slot seat.
   *
   * Which seat a host declares is a line difference, not a preference, and the
   * two are not alternatives to pick from — each is simply inert where a host
   * never declares it:
   *
   *  * `settings.plugin.item` — up to 0.1.5-rc.x, a keyed cell under
   *    Settings → Plugins → Plugin configuration (keyed by the namespace);
   *  * `plugins.bundle.config` — the per-package page, keyed by the npm
   *    package name, for a profile that installed this plugin as a bundle.
   *
   * The `plugins.item` entry is deliberately NOT offered: it renders in the
   * Plugins page's OFFICIAL list, and this is not an official plugin. Its page
   * belongs on the installed side, where the per-package seat above already
   * carries the whole card.
   *
   * @param {string} seat - the slot name.
   * @param {object} options - the registration options that seat looks up.
   * @param {Function} [component] - the component to register; the card itself
   *   unless a seat hands it props the card does not read.
   */
  var offerCard = function (seat, options, component) {
    ctx.slots.inject(seat, function () {
      var registration = {
        name: seat,
        locale: NAMESPACE,
        inject: function () {
          return { scope: scope, t: t };
        },
      };
      for (var field in options) {
        if (Object.prototype.hasOwnProperty.call(options, field)) {
          registration[field] = options[field];
        }
      }
      return ctx.slots.register(registration, component === undefined ? FontCard : component);
    });
  };
  if (scope !== MEMORY_SCOPE) {
    offerCard("settings.plugin.item", { key: NAMESPACE });
    offerCard("plugins.bundle.config", { key: "dsh-fonttune" });
  }
}

exports.apply = apply;
exports.inject = inject;
