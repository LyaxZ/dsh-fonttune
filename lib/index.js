/**
 * dsh-fonttune — host half.
 *
 * Two jobs, both small:
 *
 * 1. Register the `dsh-fonttune` settings namespace so the durable values live
 *    in the Host user-settings document next to every other preference. The
 *    plugin's own composition entry is the base layer, so a value the user
 *    clears falls back to the profile's config rather than to nothing.
 * 2. Contribute the first-frame stylesheet to the served index as an `html` row.
 *    The browser half applies the same declarations once it activates, but that
 *    is after the shell has already painted; injecting here is what keeps the
 *    first frame from flashing DSH's default typography. The row carries this
 *    plugin's `data-plugin-css` stamp on purpose: the browser half adopts that
 *    element instead of appending a second copy, because a served copy is only
 *    rebuilt on the next index render and could never drop a rule the settings
 *    no longer produce. When `perTheme` is on, the row carries the dark theme's
 *    rules prefixed with the dark-theme attribute, so the first paint of each
 *    theme already uses that theme's own values.
 *
 * @module dsh-fonttune
 */
import { createRequire } from "node:module";
import { dirname, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
// Default import, not named: `shared.cjs` is a CommonJS module, and Node's
// CJS-to-ESM interop only guarantees `module.exports` as the default binding
// (statically-detected named exports would break this half at boot).
import shared from "./shared.cjs";

/**
 * The schema library, taken from the HOST whenever the host can be reached.
 *
 * `@deepseek-ai/schemastery` is an optional peer dependency — DSH supplies the
 * schema library, this package never ships its own copy into a profile. Node's
 * bare-specifier resolution does not know that: when this package is linked or
 * junctioned into a profile (the development setup) the specifier resolves
 * inside this package's own `node_modules`, i.e. to the devDependency. That is
 * a SECOND instance of the library, and — worse — a newer one than the running
 * host may carry: its `.volatile()` marking lands on a schema the rc line's
 * settings controller cannot digest, so the namespace is never served (no card
 * in the settings sheet, an empty first-frame stylesheet). Measured on
 * 0.1.5-rc.3: linked → nothing, installed → works.
 *
 * Resolving from the host first keeps one instance and one dialect, which is
 * exactly what an installed package gets. `process.argv[1]` is the host's own
 * entry (its `node_modules` holds the authoritative copy); anything resolving
 * back inside THIS package is skipped, so the offline suites — which have no
 * host — still fall through to the devDependency.
 *
 * RESOLVE with `require`, LOAD with the ESM loader. The package resolves to its
 * CommonJS build, and that build `require`s `@deepseek-ai/cosmokit`, which ships
 * as ES module only. Requiring it while the host is still loading that same
 * module graph throws `ERR_REQUIRE_ESM_RACE_CONDITION` — "Cannot require() ES
 * Module … because it is not yet fully loaded" — and then the whole host half
 * fails to import: no settings namespace, no first-frame stylesheet, while the
 * browser half keeps working and hides the damage (issue #7, reproduced here).
 * `import()` waits for the graph instead of racing it, and it lands on the same
 * instance: a `.cjs` file loaded through the ESM loader goes through the
 * CommonJS cache, so the host's copy is still the only copy.
 * @returns {Promise<object>} the schemastery export.
 */
async function loadSchemastery() {
  const own = dirname(dirname(fileURLToPath(import.meta.url))) + sep;
  const bases = [process.argv[1], fileURLToPath(import.meta.url)];
  for (const base of bases) {
    if (typeof base !== "string" || base === "") continue;
    const resolved = resolveSchemastery(createRequire(base), own);
    if (resolved !== null) return importSchemastery(resolved);
  }
  // Nothing outside this package offers it (the offline suites have no host), so
  // the devDependency is the answer — still loaded through the ESM loader.
  const fallback = resolveSchemastery(createRequire(import.meta.url), "");
  if (fallback === null) {
    throw new Error("@deepseek-ai/schemastery is not resolvable from the host or this package");
  }
  return importSchemastery(fallback);
}

/**
 * Locate the schema library from one anchor WITHOUT loading it.
 *
 * Only the resolution is anchored to the host: `createRequire(base).resolve()`
 * answers "which file would the host use", while nothing is executed. An answer
 * that points back inside this package is refused, so a linked install cannot
 * shadow the host's copy with this package's devDependency.
 * @param {NodeRequire} from - the resolver anchored at the host entry.
 * @param {string} own - this package's directory prefix, "" to accept anything.
 * @returns {string|null} the file to load, or null when this anchor cannot offer it.
 */
function resolveSchemastery(from, own) {
  try {
    const resolved = from.resolve("@deepseek-ai/schemastery");
    if (typeof resolved !== "string" || resolved === "") return null;
    if (own !== "" && resolved.startsWith(own)) return null;
    return resolved;
  } catch {
    // Not resolvable from that anchor (or has no `require` entry): try the next.
    return null;
  }
}

/**
 * Load one resolved file through the ESM loader.
 *
 * A CommonJS build arrives as its `default` binding, which is the module's own
 * `module.exports`; a build that is already ESM answers with itself.
 * @param {string} resolved - an absolute path, from `resolveSchemastery`.
 * @returns {Promise<object>} the schemastery export.
 */
async function importSchemastery(resolved) {
  const loaded = await import(pathToFileURL(resolved).href);
  return loaded.default ?? loaded;
}

const z = await loadSchemastery();

const {
  buildFontCss,
  CODE_LINE_HEIGHT_FIELD,
  CODE_SIZE_FIELD,
  CODE_WEIGHT_FIELD,
  DARK_VALUES_FIELD,
  FALLBACK_TOKENS,
  FEATURES_FIELD,
  LIGATURES_FIELD,
  LINE_HEIGHT_DIALOG_FIELD,
  LINE_HEIGHT_FIELD,
  MAX_FEATURES_LENGTH,
  MAX_STACK_LENGTH,
  MONO_FIELD,
  NAMESPACE,
  normalizeConfig,
  NO_SYNTHETIC_BOLD_FIELD,
  NO_SYNTHETIC_ITALIC_FIELD,
  PER_THEME_FIELD,
  SANS_FIELD,
  SIZE_DIALOG_FIELD,
  SIZE_FIELD,
  STACK_DIALOG_FIELD,
  STYLE_TAG,
  USER_SIZE_FIELD,
  USER_STACK_FIELD,
  WEIGHT_DIALOG_FIELD,
  WEIGHT_FIELD,
  WEIGHT_USER_FIELD,
} = shared;

/**
 * Characters a declaration cannot survive: they would close the declaration,
 * the rule, or the `<style>` element the row is rendered into.
 */
const SAFE_STACK = /^[^{};<>\\]*$/;

/**
 * Stack length accepted by the durable schema, in characters.
 */
const MAX_STACK = 200;

/**
 * A `font-feature-settings` value may only carry feature tags, on/off/number
 * and the entry separators — anything else cannot appear in a valid value.
 */
const SAFE_FEATURES = /^[a-zA-Z0-9"' ,]*$/;

/**
 * Mark a schema editable without reloading, where the running schemastery
 * knows the modifier.
 *
 * DSH 0.1.7-alpha.x derives a settings page from one form per composed entry
 * and only projects the fields under a node marked `.volatile()` — an entry
 * whose schema has no such node is skipped entirely, so the plugin would have
 * no configuration page there. The modifier arrived in schemastery 3.18.x for
 * the alpha line; the 0.1.5-rc.x line ships 3.18.2, where calling it while
 * this module is imported would throw. Feature-detecting it is therefore the
 * whole compatibility shim: the rc line keeps the plain schema it has always
 * used, and the alpha gets the marking it needs.
 *
 * Marking the ROOT object makes every field below it live-editable; schemastery
 * refuses a volatile node nested inside another volatile one, so nothing below
 * may carry the modifier as well.
 *
 * @param {object} schema - the object schema.
 * @returns {object} the schema, marked when the modifier exists.
 */
function volatileWhenSupported(schema) {
  return typeof schema.volatile === "function" ? schema.volatile() : schema;
}

/**
 * The durable settings section.
 *
 * Every field defaults to "leave DSH alone": an empty stack injects no family
 * rule, a zero offset injects no size rule, a ratio of 100 injects no
 * line-height rule, and a zero weight injects no weight rule (an unset code
 * weight still writes the rule that keeps code out of the interface/dialog
 * weights). A dialog field left at its neutral value follows the interface
 * value. Installing the plugin therefore changes nothing until the user asks
 * for something.
 */
export const Config = volatileWhenSupported(z.object({
  [SANS_FIELD]: z
    .string()
    .max(MAX_STACK)
    .pattern(SAFE_STACK)
    .default("")
    .description("CSS font-family list for the interface text"),
  [STACK_DIALOG_FIELD]: z
    .string()
    .max(MAX_STACK)
    .pattern(SAFE_STACK)
    .default("")
    .description(
      "CSS font-family list for the conversation markdown; empty follows the interface stack"
    ),
  [USER_STACK_FIELD]: z
    .string()
    .max(MAX_STACK)
    .pattern(SAFE_STACK)
    .default("")
    .description(
      "CSS font-family list for the messages you send; empty keeps the family the conversation already gives them"
    ),
  [MONO_FIELD]: z
    .string()
    .max(MAX_STACK)
    .pattern(SAFE_STACK)
    .default("")
    .description("CSS font-family list for code and monospaced text"),
  [SIZE_FIELD]: z
    .number()
    .min(shared.SIZE_MIN)
    .max(shared.SIZE_MAX)
    .default(0)
    .description(
      `Interface font-size offset in px (${shared.SIZE_MIN}..${shared.SIZE_MAX}, 0 keeps DSH's own sizes)`
    ),
  [SIZE_DIALOG_FIELD]: z
    .number()
    .min(shared.SIZE_MIN)
    .max(shared.SIZE_MAX)
    .default(0)
    .description(
      "Conversation font-size offset in px; 0 follows the interface offset"
    ),
  [USER_SIZE_FIELD]: z
    .number()
    .min(shared.SIZE_MIN)
    .max(shared.SIZE_MAX)
    .default(0)
    .description(
      "Font-size offset in px for the messages you send; 0 keeps the size the conversation already gives them"
    ),
  [CODE_SIZE_FIELD]: z
    .number()
    .min(shared.SIZE_MIN)
    .max(shared.SIZE_MAX)
    .default(0)
    .description(
      `Code font-size offset in px (${shared.SIZE_MIN}..${shared.SIZE_MAX}, 0 keeps DSH's own sizes; independent of the interface offset)`
    ),
  [WEIGHT_FIELD]: z
    .number()
    .min(shared.WEIGHT_DELTA_FLOOR)
    .max(shared.WEIGHT_MAX)
    .default(shared.WEIGHT_UNSET)
    .description(
      `Interface font-weight offset, added to each element's own weight (code is not affected); the slider spans whatever weights the chosen font can render, ${shared.WEIGHT_UNSET} keeps DSH's own weights. A legacy absolute weight (${shared.WEIGHT_MIN}..${shared.WEIGHT_MAX}) is accepted and converted to its offset.`
    ),
  [WEIGHT_DIALOG_FIELD]: z
    .number()
    .min(shared.WEIGHT_DELTA_FLOOR)
    .max(shared.WEIGHT_MAX)
    .default(shared.WEIGHT_UNSET)
    .description(
      `Conversation font-weight offset; each element keeps its own weight plus this offset (the slider spans whatever weights the chosen font can render), ${shared.WEIGHT_UNSET} follows the interface offset. A legacy absolute weight (${shared.WEIGHT_MIN}..${shared.WEIGHT_MAX}) is accepted and converted to its offset.`
    ),
  [WEIGHT_USER_FIELD]: z
    .number()
    .min(shared.WEIGHT_DELTA_FLOOR)
    .max(shared.WEIGHT_MAX)
    .default(shared.WEIGHT_UNSET)
    .description(
      `Font-weight offset for the messages you send; each element inside one keeps its own weight plus this offset (the slider spans whatever weights the chosen font can render), ${shared.WEIGHT_UNSET} keeps DSH's own weights. A legacy absolute weight (${shared.WEIGHT_MIN}..${shared.WEIGHT_MAX}) is accepted and converted to its offset.`
    ),
  [CODE_WEIGHT_FIELD]: z
    .number()
    .min(shared.WEIGHT_DELTA_FLOOR)
    .max(shared.WEIGHT_MAX)
    .default(shared.WEIGHT_UNSET)
    .description(
      `Code font-weight offset; added to each code surface's own weight and independent of the interface weight (the slider spans whatever weights the chosen font can render), ${shared.WEIGHT_UNSET} keeps DSH's own weights. A legacy absolute weight (${shared.WEIGHT_MIN}..${shared.WEIGHT_MAX}) is accepted and converted to its offset.`
    ),
  [shared.WEIGHT_OFFSETS_FIELD]: z
    .boolean()
    .default(false)
    .description(
      "Scale marker: the three weight fields hold offsets, not legacy absolute weights (set automatically the first time the card writes a weight)"
    ),
  [LINE_HEIGHT_FIELD]: z
    .number()
    .min(shared.LINE_HEIGHT_MIN)
    .max(shared.LINE_HEIGHT_MAX)
    .default(shared.LINE_HEIGHT_MIN)
    .description(
      "Interface line-height ratio in percent (100 keeps DSH's own line heights)"
    ),
  [LINE_HEIGHT_DIALOG_FIELD]: z
    .number()
    .min(shared.LINE_HEIGHT_MIN)
    .max(shared.LINE_HEIGHT_MAX)
    .default(shared.LINE_HEIGHT_MIN)
    .description(
      "Conversation line-height ratio in percent; 100 follows the interface ratio"
    ),
  [CODE_LINE_HEIGHT_FIELD]: z
    .number()
    .min(shared.CODE_LINE_HEIGHT_MIN)
    .max(shared.CODE_LINE_HEIGHT_MAX)
    .default(0)
    .description(
      "Code line-height offset in px (0 keeps DSH's own line heights)"
    ),
  [shared.LETTER_SPACING_DIALOG_FIELD]: z
    .number()
    .min(shared.LETTER_SPACING_MIN)
    .max(shared.LETTER_SPACING_MAX)
    .default(0)
    .description(
      "Conversation letter-spacing offset in px (0 keeps DSH's own tracking)"
    ),
  [shared.WORD_SPACING_DIALOG_FIELD]: z
    .number()
    .min(shared.WORD_SPACING_MIN)
    .max(shared.WORD_SPACING_MAX)
    .default(0)
    .description(
      "Conversation word-spacing offset in px (0 keeps DSH's own word gaps)"
    ),
  [shared.PARAGRAPH_SPACING_DIALOG_FIELD]: z
    .number()
    .min(shared.PARAGRAPH_SPACING_MIN)
    .max(shared.PARAGRAPH_SPACING_MAX)
    .default(0)
    .description(
      "Conversation paragraph-gap offset in px, added to DSH's own paragraph spacing (0 keeps it)"
    ),
  [shared.INDENT_DIALOG_FIELD]: z
    .number()
    .min(shared.INDENT_MIN)
    .max(shared.INDENT_MAX)
    .default(0)
    .description(
      "Conversation first-line indent in em (0 keeps DSH's own flush-left paragraphs)"
    ),
  [shared.INDENT_LIST_FIELD]: z
    .boolean()
    .default(false)
    .description(
      "Move lists with the first-line indent, markers travelling with their text (needs a non-zero indent)"
    ),
  [shared.LINE_BREAK_STRICT_FIELD]: z
    .boolean()
    .default(false)
    .description(
      "Strict CJK line breaking in the conversation: keeps punctuation and small kana off the start of a line"
    ),
  [LIGATURES_FIELD]: z
    .number()
    .min(0)
    .max(2)
    .default(0)
    .description("Code ligatures: 0 DSH default, 1 forced on, 2 forced off"),
  [FEATURES_FIELD]: z
    .string()
    .max(MAX_FEATURES_LENGTH)
    .pattern(SAFE_FEATURES)
    .default("")
    .description("Advanced font-feature-settings value for code"),
  [NO_SYNTHETIC_ITALIC_FIELD]: z
    .boolean()
    .default(false)
    .description("Refuse synthetic italic (stops CJK text from being tilted)"),
  [NO_SYNTHETIC_BOLD_FIELD]: z
    .boolean()
    .default(false)
    .description("Refuse synthetic bold (for faces without a real bold)"),
  [shared.UI_FOLLOWS_FIELD]: z
    .boolean()
    .default(true)
    .description(
      "The interface follows the conversation: its family and weight take the conversation's values (off = the interface keeps its own)"
    ),
  [shared.SPLIT_BUBBLE_FIELD]: z
    .boolean()
    .default(false)
    .description(
      "Split the conversation typography: the messages you send get a family, size and weight of their own instead of following the answers you read"
    ),
  [shared.PANEL_ENABLED_FIELD]: z
    .boolean()
    .default(true)
    .description(
      "Master switch of the floating tune panel (off hides its dot everywhere)"
    ),
  [shared.PANEL_POS_FIELD]: z
    .string()
    .max(32)
    .pattern(/^(\d{1,4},\d{1,4})?$/)
    .default("")
    .description(
      "Last floating panel position as x,y in CSS pixels (empty = the default corner)"
    ),
  [shared.PANEL_CORNER_FIELD]: z
    .string()
    .max(2)
    .pattern(/^(tl|tr|bl|br)?$/)
    .default("")
    .description(
      "The corner the floating dot lives in, tl/tr/bl/br (empty = no corner chosen yet; the position is only its consequence)"
    ),
  [shared.PANEL_SIZE_FIELD]: z
    .string()
    .max(32)
    .pattern(/^(\d{1,3},\d{1,3})?$/)
    .default("")
    .description(
      "Last floating panel size as width,height in CSS pixels (empty = the default size)"
    ),
  [shared.SMOOTHING_FIELD]: z
    .string()
    .max(8)
    .pattern(/^(auto|sharp|smooth)$/)
    .default("auto")
    .description(
      "How the browser draws the strokes: auto = the system's own rendering, sharp = crisp subpixel, smooth = soft grayscale"
    ),
  [PER_THEME_FIELD]: z
    .boolean()
    .default(false)
    .description("Keep a separate value set for the dark theme"),
  [DARK_VALUES_FIELD]: z
    .string()
    .max(8000)
    .default("{}")
    .description("Dark theme sparse overrides (JSON map of axis field to value)"),
  [shared.PRESETS_FIELD]: z
    .string()
    .max(20000)
    .default("[]")
    .description("Saved presets (JSON array of {name, values, savedAt})"),
  [shared.ACTIVE_PRESET_FIELD]: z
    .string()
    .max(shared.MAX_PRESET_NAME)
    .default("")
    .description("Name of the preset the card currently edits (edits auto-save into it)"),
}));

/**
 * One row of the structured index injection table.
 * @typedef {{kind: "style", text: string} | {kind: "html", placement: "head", html: string}} StyleRow
 */

/**
 * The cosmokit volatile-reference protocol: a parsed config field may be a
 * frozen `{ get(), [write](value) }` reference rather than a plain value.
 *
 * DSH 0.1.7-alpha.x marks the plugin's whole schema `.volatile()` so a settings
 * write can land without remounting the entry, and the loader then hands this
 * plugin a config whose fields ARE those references. Reading them as plain data
 * (which `normalizeConfig` expects) would see objects where strings belong and
 * emit nothing, so the references are unwrapped first. On the 0.1.5-rc.x line
 * no field is a reference and this is a plain deep copy.
 */
const VOLATILE_WRITE = Symbol.for("cosmokit.volatile.write");

/**
 * Every key a parsed settings document may legitimately carry: the durable
 * axes, the retired pair, the scale marker, the panel chrome, and the storage
 * fields. Anything else is a leftover from a removed field (0.4.0 was never
 * released, so no migration exists) and is read-skipped here — never stored
 * back, never thrown on.
 */
const KNOWN_CONFIG_KEYS = new Set(
  shared.DURABLE_FIELDS.concat([
    shared.PER_THEME_FIELD,
    shared.DARK_VALUES_FIELD,
    shared.PRESETS_FIELD,
    shared.ACTIVE_PRESET_FIELD,
  ])
);

/**
 * Replace every volatile reference in a parsed config with its current value.
 *
 * Exported because it is half of this plugin's host-line contract: a caller that
 * wants to read a resolved config — a test, or a later composition — has to go
 * through it, since on the alpha a parsed field is a reference rather than data.
 * @param {unknown} value - a parsed config value, or a reference to one.
 * @returns {unknown} the same shape, references unwrapped.
 */
export function plainConfigValue(value) {
  return copyPlainConfig(value, true);
}

/**
 * The recursive worker behind `plainConfigValue`.
 *
 * Only the top level is a config object, so only it is filtered: nested maps
 * (none exist in the config today) pass through untouched. Schemastery keeps
 * unknown keys instead of rejecting them, so without this filter a removed
 * field lingering in an older document would be handed back as live data.
 * @param {unknown} value - the node to copy.
 * @param {boolean} top - true for the outermost call only.
 * @returns {unknown} the copied node.
 */
function copyPlainConfig(value, top) {
  if (value === null || typeof value !== "object") return value;
  if (VOLATILE_WRITE in value && typeof value.get === "function") {
    return copyPlainConfig(value.get(), top);
  }
  if (Array.isArray(value)) return value.map((entry) => copyPlainConfig(entry, false));
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (top && !KNOWN_CONFIG_KEYS.has(key)) continue;
    out[key] = copyPlainConfig(child, false);
  }
  return out;
}

/**
 * The style row carrying one configuration.
 *
 * Deliberately an `html` row rather than a `style` row: the served `<style>`
 * has to carry the same `data-plugin-css` stamp the browser half writes, so the
 * browser half can ADOPT this element instead of appending a second one. Two
 * copies of the stylesheet cannot be kept in sync — the served row is only
 * rebuilt on the next index render, so a rule the settings no longer produce
 * would keep applying from the stale copy until the user reloads the page.
 * @param {unknown} resolved - the current settings section.
 * @returns {StyleRow} the row the web server renders into `<head>`.
 */
function styleRow(resolved) {
  const cfg = normalizeConfig(plainConfigValue(resolved));
  // 0.2.0 ships the per-theme editor out; light and dark stay one value set
  // (the dark fields remain in the schema, dormant, for a future release).
  cfg[PER_THEME_FIELD] = false;
  const text = buildFontCss(cfg, FALLBACK_TOKENS);
  // The family sanitizer already refuses `<`, `>` and `/`, so no configuration
  // can close the element early; the guard is here because this row is raw
  // markup and a future input path must not be able to break out of it.
  const safe = text.includes("</style") ? "" : text;
  return {
    kind: "html",
    placement: "head",
    html: `<style data-plugin="${NAMESPACE}" data-plugin-css="${STYLE_TAG}">${safe}</style>`,
  };
}

/**
 * Register the settings section and keep the index in sync with it.
 *
 * TWO HOST DIALECTS. Up to DSH 0.1.5-rc.x the settings service registers a
 * named section with a schema and reads it back by that name
 * (`settings.installSection`), and the section name is what the browser half
 * binds. From 0.1.7-alpha.x the service derives one form per composed entry and
 * addresses it by the PROFILE ENTRY ID — there is no `installSection` at all,
 * and an instance announces its page policy with `settings.configure` instead.
 * Both are pure registrations that the browser half then reads through its own
 * service, so which one ran does not change anything else here.
 *
 * @param {object} ctx - host cordis context.
 * @param {unknown} config - the plugin entry's composition config (base layer).
 */
export function apply(ctx, config) {
  let current = () => config;
  ctx.inject(["settings"], (settingsCtx) => {
    const settings = settingsCtx.settings;
    if (settings && typeof settings.installSection === "function") {
      settings.installSection(ctx, NAMESPACE, Config, config ?? {}, {
        setSource: (source) => {
          current = source;
        },
        // The row table is rebuilt on every index render and every worker boot
        // payload, so each read is already fresh; nothing to invalidate here.
        onChange: () => {},
      });
      return;
    }
    if (settings && typeof settings.configure === "function") {
      // `auto: true` keeps the host's generated page as the fallback wherever
      // no custom page of ours is reachable.
      settingsCtx.effect(() => settings.configure({ auto: true }, ctx.fiber));
      // This dialect has no registered reader: the entry's live, merged value
      // is the fiber's own resolved config, which is what the settings service
      // shows a form as well. The browser half adopts and rewrites the served
      // element on activation either way, so this only decides the first frame.
      current = () => {
        const live = ctx.fiber && ctx.fiber.config;
        return live === undefined || live === null ? config : live;
      };
    }
  });
  ctx.on("webserver/index-inject", (table) => {
    table.push(styleRow(current()));
  });
}
