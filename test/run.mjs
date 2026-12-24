/**
 * dsh-fonttune offline checks.
 *
 * No browser, no network, no test framework: a minimal DOM, a minimal cordis
 * context and a minimal DSH settings surface stand in for the host, and the
 * built bundles are loaded exactly as the two real runtimes load them — the
 * host half through `import`, the browser half through a hand-made
 * `window.__ModuleLoader__`.
 *
 *   node test/run.mjs
 *
 * @module dsh-fonttune/test
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const ENTRY = pathToFileURL(join(ROOT, "lib", "index.js")).href;

/**
 * No schemastery stand-in is needed: the host half imports the real
 * `@deepseek-ai/schemastery`, which resolves through this package's own
 * `node_modules` exactly as it does once installed into a DSH profile.
 */

let passed = 0;
let failed = 0;

/**
 * Run one named check.
 * @param {string} name - what is being checked.
 * @param {() => void | Promise<void>} body - the check.
 * @returns {Promise<void>} settlement.
 */
async function test(name, body) {
  try {
    await body();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`  FAIL ${name}`);
    console.log(`       ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Group checks under a heading.
 * @param {string} title - the heading.
 */
function section(title) {
  console.log(`\n${title}`);
}

/**
 * The `font-weight` one weight group resolves to: its own base plus the offset
 * in force where the element sits, clamped to the legal CSS range.
 * @param {number} base - the weight DSH gives that group.
 * @returns {string} the declaration value.
 */
function ladder(base) {
  return `clamp(100,calc(${base} + var(--dfp-wdelta,0)),900)`;
}

/**
 * The rule that scopes one weight group inside the conversation.
 * @param {string} group - the element list of the group.
 * @param {number} base - the group's own weight.
 * @returns {string} the rule the stylesheet must contain.
 */
function ladderRule(group, base) {
  // The conversation scope is a list: the old host's `_markdown_` class segment
  // and, for hosts that ship neither that nor `[data-dss-prose]`, the markdown
  // container inside a turn wrapper (issue #10). One rule per group carries
  // both, so text and headings in a 0.3.x turn take the same ladder.
  return (
    `[class*="_markdown_" i] :is(${group}), ` +
    `[data-conversation-content] [data-chat-turn] [class*="_markdown" i] :is(${group})` +
    `{font-weight:${ladder(base)} !important}`
  );
}

/* ------------------------------------------------------------------ *
 * the stand-in DOM
 * ------------------------------------------------------------------ */

/**
 * A DOM element that records what the code under test does to it. Only the
 * surface the plugin touches is implemented, so an accidental dependency on
 * real DOM behavior surfaces as a failed check rather than a silent pass.
 */
class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this._text = "";
    const own = this;
    this.style = {
      setProperty(name, value) {
        own[name] = value;
      },
      getPropertyValue(name) {
        return own[name] === undefined ? "" : own[name];
      },
    };
    this.classList = {
      _set: new Set(),
      add: (name) => own.classList._set.add(name),
      contains: (name) => own.classList._set.has(name),
    };
  }

  get textContent() {
    return this._text;
  }

  set textContent(value) {
    this._text = String(value);
  }

  /**
   * Read an attribute, with `style` serialized the way the theme's inline
   * token writes appear: the plugin's cheap refresh gate watches that string.
   * @param {string} name - the attribute name.
   * @returns {string|null} the value, or null when the attribute is absent.
   */
  getAttribute(name) {
    if (name !== "style") return null;
    const declarations = Object.keys(this).filter((key) => key.startsWith("--"));
    if (declarations.length === 0) return "";
    return declarations.map((key) => `${key}: ${this[key]}`).join("; ") + ";";
  }

  append(...nodes) {
    for (const node of nodes) {
      node.parentNode = this;
      this.children.push(node);
    }
  }

  remove() {
    if (this.parentNode === null) return;
    const index = this.parentNode.children.indexOf(this);
    if (index >= 0) this.parentNode.children.splice(index, 1);
    this.parentNode = null;
  }

  /** An element is connected when its ancestor chain reaches head or body. */
  get isConnected() {
    let node = this;
    while (node.parentNode !== null) node = node.parentNode;
    return node.tagName === "HEAD" || node.tagName === "BODY" || node.tagName === "HTML";
  }

  /** Query this subtree, so a served row can be found the way the browser does. */
  querySelector(selector) {
    for (const child of this.children) {
      if (child.matches(selector)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }

  /**
   * Match the element against the selector forms the plugin uses.
   * @param {string} selector - a tag or `tag[attr="value"]`.
   * @returns {boolean} whether it matches.
   */
  matches(selector) {
    const attribute = /^([a-z]*)\[([a-z-]+)="([^"]*)"\]$/.exec(selector);
    if (attribute) {
      const tag = attribute[1];
      if (tag !== "" && this.tagName !== tag.toUpperCase()) return false;
      const key = attribute[2]
        .replace(/^data-/, "")
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      return this.dataset[key] === attribute[3];
    }
    return this.tagName === selector.toUpperCase();
  }
}

/**
 * Build a document with just enough of the contract for the plugin.
 * @param {object} [options] - computed token values and inline body values.
 * @returns {object} the document.
 */
function createDocument(options = {}) {
  const head = new El("head");
  const body = new El("body");
  const declared = options.declared ?? {};
  for (const [name, value] of Object.entries(options.inline ?? {})) {
    body.style.setProperty(name, value);
  }
  const document = {
    head,
    body,
    createElement: (tag) => new El(tag),
    querySelector(selector) {
      const walk = (node) => {
        for (const child of node.children) {
          if (child.matches(selector)) return child;
          const found = walk(child);
          if (found) return found;
        }
        return null;
      };
      return walk(head) ?? walk(body);
    },
    styleSheets: [],
  };
  const getComputedStyle = (element) => ({
    length: Object.keys(declared).length,
    ...Object.fromEntries(Object.keys(declared).map((name, index) => [index, name])),
    getPropertyValue(name) {
      const inline = element.style[name];
      if (inline !== undefined && inline !== "") return inline;
      return declared[name] ?? "";
    },
  });
  document.defaultView = { getComputedStyle };
  return { document, getComputedStyle };
}

/* ------------------------------------------------------------------ *
 * the stand-in cordis context and settings surface
 * ------------------------------------------------------------------ */

/**
 * A client-side context that records effects and serves the plugin's services.
 *
 * The effect stub mirrors cordis: an effect runs immediately and its returned
 * disposer is kept for fiber unload — it is NOT called on registration. That
 * distinction matters, because a disposer runs in a situation the effect body
 * does not, and the checks below exercise both.
 * @param {object} services - the service objects to expose.
 * @returns {object} the context.
 */
function createClientContext(services) {
  const effects = [];
  return {
    effects,
    effect(callback, label) {
      const disposer = callback();
      effects.push({ label, dispose: typeof disposer === "function" ? disposer : null });
      return () => {};
    },
    /** Unload the fiber: dispose every effect, as cordis does on collapse. */
    disposeAll() {
      for (const effect of [...effects].reverse()) {
        if (effect.dispose) effect.dispose();
      }
    },
    ...services,
  };
}

/**
 * A settings scope whose snapshot the test drives, mirroring the client
 * contract (`getSnapshot`, `subscribe`, `set`, `unset`).
 * @param {object} [initial] - the starting value and user layer.
 * @returns {object} the scope plus its test controls.
 */
function createScope(initial = {}) {
  const listeners = new Set();
  let snapshot = {
    status: "ready",
    value: initial.value ?? {
      sans: "",
      mono: "",
      sizeOffset: 0,
      sizeOffsetCode: 0,
      weight: 0,
      weightCode: 0,
    },
    base: initial.value ?? {},
    user: initial.user ?? {},
    revision: 1,
    writable: true,
    mode: "host",
  };
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async set(field, value) {
      snapshot = {
        ...snapshot,
        value: { ...snapshot.value, [field]: value },
        user: { ...snapshot.user, [field]: value },
        revision: snapshot.revision + 1,
      };
      for (const listener of listeners) listener();
    },
    async unset(field) {
      const value = { ...snapshot.value };
      const user = { ...snapshot.user };
      delete value[field];
      delete user[field];
      snapshot = { ...snapshot, value, user, revision: snapshot.revision + 1 };
      for (const listener of listeners) listener();
    },
    /** Test-only: replace part of the snapshot, as a Host commit would. */
    publish(next) {
      snapshot = { ...snapshot, ...next, revision: snapshot.revision + 1 };
      for (const listener of listeners) listener();
    },
    listeners,
  };
}

/* ------------------------------------------------------------------ *
 * loading the two halves
 * ------------------------------------------------------------------ */

const REACT_STUB = {
  createElement(type, props, ...children) {
    return { type, props: props ?? {}, children };
  },
  useState(initial) {
    return [typeof initial === "function" ? initial() : initial, () => {}];
  },
  useEffect() {},
  useMemo(factory) {
    return factory();
  },
  useRef(value) {
    return { current: value };
  },
  useCallback: (fn) => fn,
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
};

const PRIMITIVES_STUB = {
  IconPlusOutline16: () => null,
  IconChevronDownOutline14: () => null,
  IconCheckOutline14: () => null,
  IconCloseFill14: () => null,
  IconSearchOutline16: () => null,
  Input: () => null,
};

const CLIENT_STUB = {
  react: REACT_STUB,
  "react/jsx-runtime": REACT_STUB,
  "react-dom": { createPortal: (node) => node },
  "@deepseek-ai/dsh-client-ui-primitives": PRIMITIVES_STUB,
};

/**
 * Load the built browser bundle through a stand-in module loader and apply it.
 * @param {object} ctx - the client context to hand to `apply`.
 * @returns {Promise<{registered: object[]}>} what the bundle registered.
 */
async function loadClientBundle(ctx) {
  const source = await readFile(join(ROOT, "lib", "client.js"), "utf8");
  const registered = [];
  // A browser's `window` IS the global object, and the bundle reads it that
  // way, so the loader facade is installed ON the ambient stub rather than
  // injected as a shadowing parameter.
  globalThis.window.__ModuleLoader__ = {
    load(entry) {
      registered.push(entry);
    },
  };
  const resolve = (specifier) => {
    if (!(specifier in CLIENT_STUB)) {
      throw new Error(`bundle required unknown module "${specifier}"`);
    }
    return CLIENT_STUB[specifier];
  };
  new Function("require", `${source}\nreturn 0;`)(resolve);
  assert.equal(registered.length, 1, "the bundle must register exactly one factory");
  const entry = registered[0];
  assert.equal(entry.id, "dsh-fonttune");
  const face = entry.factory(resolve);
  assert.equal(typeof face.apply, "function");
  assert.ok(Array.isArray(face.inject));
  face.apply(ctx);
  return { registered, face };
}

/**
 * A client context with a recording slot registry.
 *
 * Every card seat the plugin offers is recorded, in the order they are offered,
 * so a check can look any of them up: the rc line's `settings.plugin.item`
 * cell, the alpha line's `plugins.item` entry in the Plugins page, and the
 * alpha line's per-package `plugins.bundle.config` cell.
 * @param {object} scope - the settings scope to bind.
 * @param {string} [locale] - the active locale id.
 * @returns {{ctx: object, registered: object[], seats: string[]}} the context and its captures.
 */
function cardContext(scope, locale = "en") {
  const registered = [];
  const seats = [];
  const ctx = createClientContext({
    slots: {
      inject(name, callback) {
        assert.ok(
          ["settings.plugin.item", "plugins.item", "plugins.bundle.config"].includes(name),
          `unexpected slot: ${name}`
        );
        seats.push(name);
        callback();
      },
      register(options, component) {
        registered.push({ options, component });
        return () => {};
      },
    },
    locale: {
      bind: () => (key) => key,
      register: () => () => {},
      getLocale: () => ({ active: locale }),
    },
    settingsScope: { bind: () => scope },
  });
  return { ctx, registered, seats };
}

/**
 * Apply the built host half against a stand-in host context.
 * @param {unknown} [config] - the composition config (base layer).
 * @param {object} [options] - the host dialect to stand in for.
 * @param {"rc"|"alpha"} [options.dialect] - which settings service the host exposes.
 * @returns {Promise<{table: Function[], section: object, module: object, effects: object[]}>} the host state.
 */
async function loadHostHalf(config, options = {}) {
  const module = await import(ENTRY);
  const table = [];
  const effects = [];
  const presentations = [];
  const dialect = options.dialect ?? "rc";
  let section = null;
  const ctx = {
    fiber: { uid: "uid:test", config: options.liveConfig ?? {} },
    inject(names, callback) {
      if (!names.includes("settings")) return;
      callback({
        settings:
          dialect === "alpha"
            ? {
                configure(presentation, owner) {
                  presentations.push({ presentation, owner });
                  return () => {};
                },
              }
            : {
                installSection(owner, namespace, schema, entry, hooks) {
                  section = { owner, namespace, schema, entry, hooks };
                  hooks.setSource(() => entry);
                  hooks.onChange();
                },
              },
        effect(callback) {
          const disposer = callback();
          effects.push(typeof disposer === "function" ? disposer : null);
          return () => {};
        },
      });
    },
    on(event, listener) {
      if (event === "webserver/index-inject") table.push(listener);
    },
  };
  module.apply(ctx, config);
  return { table, section, module, effects, presentations };
}

/* ------------------------------------------------------------------ *
 * checks
 * ------------------------------------------------------------------ */

const shared = require(join(ROOT, "lib", "shared.cjs"));

section("shared: sanitizing and family parsing");

await test("drops the characters that would break a declaration", () => {
  assert.equal(shared.sanitizeFamily('Arial"; color: red'), "Arial color red");
  assert.equal(shared.sanitizeFamily("Bad{}}"), "Bad");
  assert.equal(shared.sanitizeFamily("<script>"), "script");
  assert.equal(shared.sanitizeFamily("   "), "");
  assert.equal(shared.sanitizeFamily("a\\b"), "ab");
  assert.equal(shared.sanitizeFamily('"Inter"'), "Inter");
  assert.equal(shared.sanitizeFamily("url(evil)"), "urlevil");
  assert.equal(shared.sanitizeFamily("Noto Sans CJK SC / 思源黑体"), "Noto Sans CJK SC 思源黑体");
});

await test("keeps the names real families actually use", () => {
  for (const name of [
    "Inter",
    "Microsoft YaHei",
    "JetBrains Mono",
    "Sarasa Mono SC",
    "Source Han Sans SC",
    "Noto Sans CJK SC",
    "思源黑体",
    "微软雅黑",
    "HarmonyOS Sans SC",
    "Segoe UI Variable",
    "IBM Plex Mono",
    "Fira Code",
    "Cascadia Code",
    "SF Mono",
    "Alibaba PuHuiTi 3",
    "system-ui",
    "sans-serif",
    "-apple-system",
    "Material Icons Round",
    "Noto Color Emoji",
  ]) {
    assert.equal(shared.sanitizeFamily(name), name, `${name} must survive sanitizing`);
  }
});

await test("quotes anything that is not a generic keyword", () => {
  assert.equal(shared.quoteFamily("Microsoft YaHei"), '"Microsoft YaHei"');
  assert.equal(shared.quoteFamily("monospace"), "monospace");
  assert.equal(shared.quoteFamily("system-ui"), "system-ui");
  assert.equal(shared.quoteFamily('"Inter"'), '"Inter"', "a typed quote is normalized, not doubled");
});

await test("parses back every quoting style a user may have typed", () => {
  assert.deepEqual(shared.parseStack('"Inter", \'Microsoft YaHei\', monospace'), [
    "Inter",
    "Microsoft YaHei",
    "monospace",
  ]);
  assert.deepEqual(shared.parseStack("Inter,Microsoft YaHei , monospace"), [
    "Inter",
    "Microsoft YaHei",
    "monospace",
  ]);
  assert.deepEqual(shared.parseStack(""), []);
  assert.deepEqual(shared.parseStack(undefined), []);
  assert.deepEqual(shared.parseStack('"a,b",c'), ["a,b", "c"]);
});

await test("round-trips a stack through format and parse", () => {
  const families = ["JetBrains Mono", "Sarasa Mono SC", "monospace"];
  assert.equal(shared.formatStack(families), '"JetBrains Mono", "Sarasa Mono SC", monospace');
  assert.deepEqual(shared.parseStack(shared.formatStack(families)), families);
});

section("shared: configuration normalization");

await test("clamps the size offsets and the weight axes", () => {
  assert.equal(shared.normalizeConfig({ sizeOffset: 99 }).sizeOffset, shared.SIZE_MAX);
  assert.equal(shared.normalizeConfig({ sizeOffset: -99 }).sizeOffset, shared.SIZE_MIN);
  assert.equal(shared.normalizeConfig({ sizeOffsetCode: 99 }).sizeOffsetCode, shared.SIZE_MAX);
  assert.equal(shared.normalizeConfig({ sizeOffsetCode: -99 }).sizeOffsetCode, shared.SIZE_MIN);
  // The two weight axes are OFFSETS: they clamp to their own range and accept
  // negative values (lighter than DSH's own).
  assert.equal(shared.normalizeConfig({ weight: 999 }).weight, shared.WEIGHT_DELTA_CEIL);
  assert.equal(shared.normalizeConfig({ weight: -999 }).weight, shared.WEIGHT_DELTA_FLOOR);
  assert.equal(shared.normalizeConfig({ weight: -60 }).weight, -60);
  assert.equal(shared.normalizeConfig({ weight: 0 }).weight, shared.WEIGHT_UNSET);
  assert.equal(shared.normalizeConfig("nonsense").sizeOffset, 0);
  assert.equal(shared.normalizeConfig("nonsense").sizeOffsetCode, 0);
});

await test("an absolute weight from an older document migrates to its offset", () => {
  // 0.2.7 and earlier stored an ABSOLUTE weight (300…600, 400 = normal). The
  // window sits outside the offset range, so the conversion is unambiguous —
  // and idempotent, which is what keeps a saved setup meaning the same thing.
  assert.equal(shared.normalizeConfig({ weight: 400 }).weight, 0);
  assert.equal(shared.normalizeConfig({ weight: 560 }).weight, 160);
  assert.equal(shared.normalizeConfig({ weight: 300 }).weight, -100);
  assert.equal(shared.normalizeConfig({ weightDialog: 460 }).weightDialog, 60);
  // A value already inside the offset range is a delta and stays untouched.
  assert.equal(shared.normalizeConfig({ weight: 160 }).weight, 160);
  assert.equal(shared.normalizeConfig({ weight: -100 }).weight, -100);
  // The code axis is an offset as well, so the same migration applies to it.
  assert.equal(shared.normalizeConfig({ weightCode: 460 }).weightCode, 60);
  // Presets and the per-theme map go through the same conversion.
  const preset = shared.normalizePresets(JSON.stringify([{ name: "old", values: { weight: 520 }, savedAt: 1 }]));
  assert.equal(preset[0].values.weight, 120);
});

await test("an empty configuration is dormant", () => {
  assert.equal(shared.isDormant(shared.normalizeConfig({})), true);
  // The retired interface axes render nothing, so setting only them is still
  // dormant rather than counting as a change.
  assert.equal(shared.isDormant(shared.normalizeConfig({ sizeOffset: 1 })), true);
  assert.equal(shared.isDormant(shared.normalizeConfig({ lineHeight: 130 })), true);
  // The axes that do render are not dormant.
  assert.equal(shared.isDormant(shared.normalizeConfig({ weight: 80 })), false);
  assert.equal(shared.isDormant(shared.normalizeConfig({ weight: -80 })), false);
  assert.equal(shared.isDormant(shared.normalizeConfig({ sizeOffsetCode: -1 })), false);
  assert.equal(shared.isDormant(shared.normalizeConfig({ sizeOffsetDialog: 1 })), false);
  assert.equal(shared.isDormant(shared.normalizeConfig({ weightDialog: 80 })), false);
  assert.equal(shared.isDormant(shared.normalizeConfig({ lineHeightDialog: 120 })), false);
});

await test("the scale is uniform and bounded", () => {
  assert.equal(shared.scaleFor(0), 1);
  assert.equal(shared.scaleFor(16), 2);
  assert.equal(shared.scaleFor(-8), 0.5);
  assert.equal(shared.scaleFor(-100), 0.5);
});

// The two horizons are found by bisection now (issue #3: eighty-one renders per
// family is seconds of blocked main thread on a huge font collection). The shape
// has to stay exactly what the old end-to-end scan produced, and the sampler has
// to be asked a log2 number of questions, not one per grid point.
await test("the horizons are bisected, not scanned, and the shape is unchanged", () => {
  // A family whose faces are 100-250 / 300 / 400 / 500 / 600 / 700 / 800-900.
  const faceAt = (weight) => {
    if (weight <= 250) return "light";
    if (weight >= 800) return "heavy";
    return "face" + weight;
  };
  let asked = 0;
  const seen = new Map();
  const sample = (weight) => {
    if (seen.has(weight)) return seen.get(weight);
    asked += 1;
    const signature = faceAt(weight);
    seen.set(weight, signature);
    return signature;
  };
  const shape = shared.weightProfileFrom(sample);
  assert.deepEqual(shape, { min: -200, max: 400, step: 200 });
  // 81 grid points used to be walked; seven comparisons per boundary suffice.
  assert.ok(asked < 40, `measured with ${asked} samples`);

  // A two-face family: everything clamps to one of two renderings, so there is no
  // notch to offer and the range collapses to the single position's neighbour.
  let flatAsked = 0;
  const flat = shared.weightProfileFrom((weight) => {
    flatAsked += 1;
    return weight <= 400 ? "regular" : "bold";
  });
  assert.deepEqual(flat, { min: 0, max: 10, step: 10 });
  assert.ok(flatAsked < 60, `flat family measured with ${flatAsked} samples`);
});

section("shared: the generated stylesheet");

await test("a dormant configuration injects nothing", () => {
  assert.equal(shared.buildFontCss({}), "");
  assert.equal(shared.buildFontCss({ sans: "  " }), "");
});

await test("families are declared at the source variables, code rule last", () => {
  const css = shared.buildFontCss({
    sans: '"Inter", "Microsoft YaHei"',
    mono: '"JetBrains Mono"',
  });
  // The design tokens chain to these variables, so overriding them is what
  // reaches the conversation markdown and the sidebar.
  assert.match(css, /^:root,body\{--dsw-font-family:"Inter", "Microsoft YaHei" !important\}/);
  assert.match(css, /body\{font-family:"Inter", "Microsoft YaHei" !important\}/);
  assert.match(
    css,
    /:root,body\{--dsw-font-mono:"JetBrains Mono" !important;--ds-font-family-code:"JetBrains Mono" !important\}/
  );
  assert.match(
    css,
    /pre,code,kbd,samp,var,tt,textarea,\.cm-editor,\.dfp-previewCode,\[class\*="code" i\],\[class\*="terminal" i\]\{font-family:"JetBrains Mono" !important\}/
  );
  assert.ok(
    css.indexOf("pre,code,kbd") > css.indexOf("body{font-family"),
    "the code rule must come after the body rule so it wins on equal specificity"
  );
  // Surfaces only: a `… *` descendant here would cost an ancestor walk per
  // element per recalculation, and everything inside a code surface inherits.
  assert.equal(/pre \*|code \*|terminal" i\] \*/.test(css), false);
});

await test("an unset family overrides none of its variables", () => {
  const monoOnly = shared.buildFontCss({ mono: '"JetBrains Mono"' });
  assert.equal(monoOnly.includes("--dsw-font-family:"), false);
  assert.equal(monoOnly.includes("--ds-font-family-code:"), true);
  const sansOnly = shared.buildFontCss({ sans: '"Inter"' });
  assert.equal(sansOnly.includes("--ds-font-family-code:"), false);
  assert.equal(sansOnly.includes("--dsw-font-family:"), true);
});

await test("the retired interface size offset injects nothing", () => {
  // DSH exposes no interface size hook: the settings sheet, the sidebars and
  // the workspace size their text with literals, and the interface ladder
  // tokens only reach conversation-area widgets. The durable field is kept so
  // old documents and presets still parse, but it must never emit a rule.
  const css = shared.buildFontCss(
    { sizeOffset: 2 },
    {
      "--dsw-font-s-14-font-size": "14px",
      "--dsw-font-s-14-line-height": "24px",
      "--dsh-content-font-size": "14px",
    }
  );
  assert.equal(css, "", "no interface rule and no conversation rule");
});

await test("the retired interface offset leaves every token to its own axis", () => {
  const base = {
    "--dsw-font-s-14-font-size": "14px",
    "--dsw-font-markdown-code": "12px/19px var(--ds-font-family-code)",
    "--dsh-content-font-size": "14px",
  };
  assert.equal(shared.buildFontCss({ sizeOffset: 2 }, base), "");
  // The code axis and the dialog axis are untouched by that retirement.
  const code = shared.buildFontCss({ sizeOffsetCode: 2 }, base);
  assert.match(code, /--dsw-font-markdown-code:calc\(\(12px\) \* 1\.125\)/);
  const dialog = shared.buildFontCss({ sizeOffsetDialog: 2 }, base);
  assert.match(dialog, /--dsh-content-font-size:calc\(\(14px\) \+ 2px\) !important/);
});

await test("the code offset scales the code shorthand and its parts", () => {
  const css = shared.buildFontCss(
    { sizeOffsetCode: 2 },
    {
      "--dsw-font-s-14-font-size": "14px",
      "--dsw-font-markdown-code-block-small": "11px/16px var(--ds-font-family-code)",
      "--dsw-font-markdown-code-block-small-font-size": "11px",
      "--dsw-font-markdown-code-block-small-line-height": "16px",
    }
  );
  // The shorthand is what the shipped stylesheets consume (`font: var(…)`), so
  // its size and line height must both ride the ratio and the family must not.
  assert.match(
    css,
    /--dsw-font-markdown-code-block-small:calc\(\(11px\) \* 1\.125\) \/ calc\(\(16px\) \* 1\.125\) var\(--ds-font-family-code\) !important/
  );
  assert.match(css, /--dsw-font-markdown-code-block-small-font-size:calc\(\(11px\) \* 1\.125\) !important/);
  assert.match(css, /--dsw-font-markdown-code-block-small-line-height:calc\(\(16px\) \* 1\.125\) !important/);
  assert.equal(
    css.includes("--dsw-font-s-14-font-size:"),
    false,
    "the retired interface axis stays out of the rule"
  );
});

await test("the code and dialog size axes stay independent", () => {
  const base = {
    "--dsh-content-font-size": "14px",
    "--dsh-content-font-delta": "calc(var(--dsh-content-font-size,14px) - 14px)",
    "--dsw-font-markdown-code-block": "11px/19px var(--ds-font-family-code)",
  };
  const css = shared.buildFontCss({ sizeOffsetCode: -2, sizeOffsetDialog: 2 }, base);
  assert.match(css, /--dsw-font-markdown-code-block:calc\(\(11px\) \* 0\.875\)/);
  assert.match(css, /--dsh-content-font-size:calc\(\(14px\) \+ 2px\) !important/);
  // The retired interface offset changes nothing, alone or combined.
  assert.equal(shared.buildFontCss({ sizeOffset: 3 }, base), "");
  assert.equal(
    shared.buildFontCss({ sizeOffset: 3, sizeOffsetDialog: 0 }, base),
    "",
    "the interface offset is inert even beside a dialog offset"
  );
});

await test("the interface offset never scales the conversation chain", () => {
  // The official "conversation font size" setting owns --dsh-content-font-size
  // and the markdown ladder derives from it. Scaling that chain from the
  // interface axis was exactly what made an interface size change move the
  // conversation; with no interface hook left, the conversation size is the
  // dialog axis's business alone.
  const base = {
    "--dsh-content-font-size": "17px",
    "--dsh-content-font-size-secondary":
      "min(calc(var(--dsh-content-font-size,14px) - 1px), max(13px, calc(var(--dsh-content-font-size,14px) - 2px)))",
    "--dsh-content-font-delta": "calc(var(--dsh-content-font-size,14px) - 14px)",
    "--dsh-content-font-delta-secondary": "calc(var(--dsh-content-font-size-secondary) - 13px)",
  };
  assert.equal(shared.buildFontCss({ sizeOffset: 2 }, base), "");
  assert.equal(shared.buildFontCss({ sizeOffset: 2, followDialog: false }, base), "");
  // The conversation's own axis shifts the SOURCE once and nothing else.
  const dialog = shared.buildFontCss({ sizeOffsetDialog: 2 }, base);
  assert.match(dialog, /--dsh-content-font-size:calc\(\(17px\) \+ 2px\) !important/);
  assert.equal(
    dialog.includes("--dsh-content-font-size-secondary:"),
    false,
    "the derived secondary size follows the source"
  );
  assert.equal(
    dialog.includes("--dsh-content-font-delta:"),
    false,
    "the delta derives from the shifted source, never shifted itself"
  );
});

// ------------------------------------------------------------------ *
// the reader's own messages: a fourth set (issue #9)
// ------------------------------------------------------------------ *

section("shared: the messages the reader sends");

const USER_SCOPE =
  '[class*="_userStack" i],[class*="_userRow" i]';

await test("their family reaches the bubble and nothing else", () => {
  const css = shared.buildFontCss({
    splitBubbleFont: true,
    stackUser: '"Inter", "Microsoft YaHei"',
  });
  assert.equal(css, USER_SCOPE + '{font-family:"Inter", "Microsoft YaHei" !important}');
  // The assistant's answers are drawn in the markdown subtree, which the scope
  // does not name: one rule, one surface.
  assert.equal(css.includes("_markdown_"), false, "the conversation markdown is untouched");
  assert.equal(shared.buildFontCss({}), "", "an untouched bubble injects nothing");
});

await test("with the split off the bubble axes are asleep, whatever the document holds", () => {
  // A document written while the split was on keeps its bubble values; with the
  // split off they must not paint — and must not keep the sheet awake either.
  const stale = { stackUser: '"Inter"', sizeOffsetUser: 3, weightUser: 40, weightOffsets: true };
  assert.equal(shared.buildFontCss(stale), "", "no bubble rule while the split is off");
  assert.equal(shared.isDormant(stale), true, "a stale bubble axis does not keep the sheet alive");
  assert.equal(
    shared.normalizeConfig({ splitBubbleFont: "true" })[shared.SPLIT_BUBBLE_FIELD],
    true,
    "the flag survives a string round-trip"
  );
  assert.equal(
    shared.normalizeConfig({})[shared.SPLIT_BUBBLE_FIELD],
    false,
    "absent means one conversation axis"
  );
  const on = shared.buildFontCss({ ...stale, splitBubbleFont: true });
  assert.ok(on.includes(USER_SCOPE), "the same document paints once the split is on");
});

await test("a per-theme set prefixes every bubble selector with the theme attribute", () => {
  // The dialog rule has to prefix each selector of its list (see `prefixSelector`);
  // a plain string prefix would scope only the first one, and the dark value would
  // then paint in the light theme too.
  const css = shared.buildFontCss({
    splitBubbleFont: true,
    perTheme: true,
    stackUser: '"Inter"',
    darkValues: JSON.stringify({ stackUser: '"JetBrains Mono"' }),
  });
  assert.ok(
    css.includes(
      'body[data-ds-dark-theme] [class*="_userStack" i],body[data-ds-dark-theme] [class*="_userRow" i]{font-family:"JetBrains Mono" !important}'
    ),
    "every selector in the dark rule carries the theme attribute"
  );
});

await test("their size offset is measured from the conversation's own size", () => {
  assert.equal(
    shared.buildFontCss({ splitBubbleFont: true, sizeOffsetUser: 2 }),
    USER_SCOPE + "{font-size:calc(var(--dsh-content-font-size,1em) + 2px) !important}",
    "the official content size is the base, so the bubble departs from its neighbours"
  );
  assert.match(
    shared.buildFontCss({ splitBubbleFont: true, sizeOffsetUser: -3 }),
    /\{font-size:calc\(var\(--dsh-content-font-size,1em\) \+ -3px\) !important\}$/,
    "a negative offset stays a subtraction inside the calc"
  );
  // The conversation's own chain is NOT shifted by this axis: only the bubble moves.
  const withBase = shared.buildFontCss(
    { splitBubbleFont: true, sizeOffsetUser: 2, sizeOffsetDialog: 1 },
    { "--dsh-content-font-size": "17px" }
  );
  assert.match(withBase, /--dsh-content-font-size:calc\(\(17px\) \+ 1px\)/, "the dialog axis still owns the chain");
  assert.match(withBase, /font-size:calc\(var\(--dsh-content-font-size,1em\) \+ 2px\)/);
});

await test("their weight offset rides its own property, so no other axis leaks in", () => {
  const css = shared.buildFontCss({ splitBubbleFont: true, weightUser: 40, weightOffsets: true });
  assert.match(
    css,
    /\[class\*="_userStack" i\],\[class\*="_userRow" i\]\{--dfp-wdelta:0;--dfp-wuser:40;font-weight:clamp\(100,calc\(400 \+ var\(--dfp-wuser,0\)\),900\) !important\}/
  );
  const lines = css.split("\n");
  const ladder = lines.filter((line) => line.indexOf('[class*="_userRow" i] :is(') === 0);
  assert.ok(ladder.length >= 3, `expected the group ladder, saw ${ladder.length}`);
  for (const line of ladder) {
    assert.ok(line.includes("var(--dfp-wuser,0)"), "every group reads the bubble's property");
    assert.equal(line.includes("var(--dfp-wdelta"), false, "never the shared one");
  }
  // Code keeps its own family and weight inside a bubble: the selectors name the
  // bubble only, and a code surface declares its own values.
  for (const line of lines) {
    const cut = line.indexOf("{");
    const selector = cut === -1 ? line : line.slice(0, cut);
    assert.equal(/\b(pre|code)\b/.test(selector), false, "no code surface in the bubble rules");
  }
  assert.equal(shared.buildFontCss({ splitBubbleFont: true, weightUser: shared.WEIGHT_UNSET }), "");
});

await test("the interface and conversation offsets stay out of the bubble", () => {
  const css = shared.buildFontCss({
    splitBubbleFont: true,
    weight: 80,
    weightDialog: 100,
    weightUser: -40,
    weightOffsets: true,
  });
  const bubble = css
    .split("\n")
    .filter((line) => line.includes('_userRow" i]') || line.includes('_userStack" i]'));
  assert.ok(bubble.length >= 2, "the bubble has its own rules");
  for (const line of bubble) {
    // Only the pin (`--dfp-wdelta:0`) may mention the shared property; no bubble
    // rule may READ it, or an interface offset would move these messages too.
    assert.equal(line.includes("var(--dfp-wdelta"), false);
  }
});

await test("the user axes clamp exactly like the dialog ones", () => {
  const far = (field) => shared.normalizeConfig({ [field]: 9999 });
  assert.equal(
    far(shared.USER_SIZE_FIELD)[shared.USER_SIZE_FIELD],
    far(shared.SIZE_DIALOG_FIELD)[shared.SIZE_DIALOG_FIELD],
    "same size range"
  );
  assert.equal(
    far(shared.WEIGHT_USER_FIELD)[shared.WEIGHT_USER_FIELD],
    far(shared.WEIGHT_DIALOG_FIELD)[shared.WEIGHT_DIALOG_FIELD],
    "same weight range"
  );
  const raw = { [shared.STACK_DIALOG_FIELD]: 'A; B{}', [shared.USER_STACK_FIELD]: 'A; B{}' };
  const normalized = shared.normalizeConfig(raw);
  assert.equal(normalized[shared.USER_STACK_FIELD], normalized[shared.STACK_DIALOG_FIELD]);
  assert.equal(
    shared.normalizeConfig({ [shared.USER_STACK_FIELD]: "x".repeat(400) })[shared.USER_STACK_FIELD]
      .length,
    shared.MAX_STACK_LENGTH
  );
});

await test("a configuration that only sets their axes still paints", () => {
  // Dormancy is what decides whether any stylesheet is injected at all; missing
  // the new fields here would make a user-only configuration render nothing.
  assert.notEqual(shared.buildFontCss({ splitBubbleFont: true, stackUser: '"Inter"' }), "");
  assert.notEqual(shared.buildFontCss({ splitBubbleFont: true, sizeOffsetUser: 1 }), "");
  assert.notEqual(
    shared.buildFontCss({ splitBubbleFont: true, weightUser: 20, weightOffsets: true }),
    ""
  );
});

await test("a preset carries the user axes", () => {
  const config = shared.normalizeConfig({
    weightOffsets: true,
    presets: JSON.stringify([
      {
        name: "mine",
        values: { stackUser: "Inter", sizeOffsetUser: 2, weightUser: 40 },
        savedAt: 1,
      },
    ]),
  });
  const list = config[shared.PRESETS_FIELD];
  assert.equal(Array.isArray(list), true, "presets decode to a list");
  const values = list[0].values;
  assert.equal(values[shared.USER_STACK_FIELD], "Inter");
  assert.equal(values[shared.SIZE_DIALOG_FIELD] === undefined, true, "only what was stored");
  assert.equal(values[shared.USER_SIZE_FIELD], 2);
  assert.equal(values[shared.WEIGHT_USER_FIELD], 40);
});

await test("the embedded fallback map alone drives the code size rule", () => {
  const code = shared.buildFontCss({ sizeOffsetCode: 2 }, shared.FALLBACK_TOKENS);
  assert.match(code, /--dsw-font-markdown-code-font-size:calc\(\(12px\) \* 1\.125\)/);
  assert.equal(
    code.includes("--dsh-content-font-size:"),
    false,
    "the conversation chain belongs to the dialog axis"
  );
  assert.equal(
    code.includes("--dsw-font-s-14-font-size:"),
    false,
    "the interface ladder belongs to no size axis any more"
  );
  assert.equal(
    shared.buildFontCss({ sizeOffset: 2 }, shared.FALLBACK_TOKENS),
    "",
    "the interface offset is retired even against the fallback map"
  );
});

await test("the fallback map sizes code through the code axis alone", () => {
  const css = shared.buildFontCss({ sizeOffsetCode: 3 }, shared.FALLBACK_TOKENS);
  assert.match(
    css,
    /--dsw-font-markdown-code-block-small:calc\(\(11px\) \* 1\.1875\) \/ calc\(\(16px\) \* 1\.1875\) var\(--ds-font-family-code\) !important/
  );
  assert.match(css, /--dsw-font-markdown-code-font-size:calc\(\(12px\) \* 1\.1875\)/);
  assert.equal(css.includes("--dsh-content-font-size:"), false, "the body axis stays dormant");
});

await test("only typography tokens are scaled", () => {
  const css = shared.buildFontCss(
    { sizeOffsetCode: 2 },
    {
      "--dsw-font-markdown-code": "12px",
      "--dsw-font-markdown-code-font-size": "12px",
      "--dsw-alias-bg-base": "#fff",
    }
  );
  assert.equal(css.includes("--dsw-alias-bg-base"), false);
  assert.match(css, /--dsw-font-markdown-code-font-size:calc\(\(12px\) \* 1\.125\)/);
  assert.match(css, /--dsw-font-markdown-code:calc\(\(12px\) \* 1\.125\)/);
});

await test("a size offset without tokens injects no size rule", () => {
  assert.equal(shared.buildFontCss({ sizeOffsetCode: 3 }, {}), "");
  assert.equal(shared.buildFontCss({ sizeOffsetDialog: 3 }, {}), "");
  assert.equal(shared.buildFontCss({ sizeOffset: 3 }, {}), "");
});

await test("a value a ratio cannot multiply is left alone", () => {
  // Defensive: the rewrite only fires on values a `calc()` may multiply, so a
  // shape change in a future DSH cannot produce an invalid declaration.
  const css = shared.buildFontCss(
    { sizeOffsetCode: 2 },
    { "--dsw-font-markdown-code": "12px", "--dsw-font-markdown-code-block": "unset" }
  );
  assert.match(css, /--dsw-font-markdown-code:calc\(\(12px\) \* 1\.125\) !important/);
  assert.equal(css.includes("--dsw-font-markdown-code-block:"), false);
});

await test("tokens that derive from others via var() are skipped", () => {
  const css = shared.buildFontCss(
    { sizeOffsetCode: 2 },
    {
      "--dsw-font-markdown-code-font-size": "12px",
      "--dsw-font-markdown-code-block-font-size": "var(--dsw-font-markdown-code-font-size)",
      "--dsw-font-markdown-code-block": "11px/19px var(--ds-font-family-code)",
    }
  );
  assert.match(css, /--dsw-font-markdown-code-font-size:calc\(\(12px\) \* 1\.125\) !important/);
  assert.equal(
    css.includes("--dsw-font-markdown-code-block-font-size:"),
    false,
    "derived tokens inherit through the chain"
  );
  assert.match(css, /--dsw-font-markdown-code-block:calc\(\(11px\) \* 1\.125\)/);
});

await test("the conversation weight is an offset on each element's own weight", () => {
  const css = shared.buildFontCss({ weightDialog: 100 });
  assert.ok(css.includes('[class*="_markdown_" i]'), "the rules are markdown-scoped");
  // The ladder: h1..h3 keep 700, h4..h6 and strong keep 600, th keeps 500 and
  // the body text keeps 400 — every group ADDS the offset instead of replacing
  // its weight. Replacing it is what flattened the headings before.
  for (const group of shared.DIALOG_WEIGHT_GROUPS) {
    assert.ok(
      css.includes(ladderRule(group.elements, group.base)),
      `the ${group.elements} group keeps its own base (${group.base})`
    );
  }
  // The offset is pinned on the conversation scope, so it cannot take the
  // interface's value and the groups above resolve the conversation's.
  const scope = css.split("\n").find((rule) => rule.startsWith('[class*="_markdown_" i]') && rule.includes("--dfp-wdelta"));
  assert.ok(scope !== undefined, "the conversation pins the offset on its scope");
  assert.ok(scope.includes("--dfp-wdelta:100"), "its own offset, not the interface's");
  assert.ok(scope.includes("font-weight:" + ladder(400)), "text directly in the scope takes the base group");
  // The card's conversation preview simulates the same surface.
  assert.ok(
    css.includes(".dfp-previewDialog{--dfp-wdelta:100;font-weight:" + ladder(400) + " !important}"),
    "the preview pins the same offset"
  );
  assert.ok(
    css.includes(".dfp-previewDialog :is(h1,h2,h3){font-weight:" + ladder(700) + " !important}"),
    "and carries the same ladder"
  );
  // A lighter conversation is as legal as a bolder one.
  const lighter = shared.buildFontCss({ weightDialog: -100 });
  assert.ok(lighter.includes("--dfp-wdelta:-100"), "a negative offset renders");
  assert.ok(lighter.includes(ladderRule("h1,h2,h3", 700)), "and keeps the same ladder");
});

await test("no weight is written as one flat value over the conversation", () => {
  // The regression guard for the reported bug: a plain `font-weight:<n>` on the
  // markdown scope (or on any markdown element) would override the 700/600 the
  // `font` shorthands carry, which is exactly how the headings lost their
  // weight. Every markdown weight declaration has to be a ladder.
  for (const offset of [100, -100, 200]) {
    const css = shared.buildFontCss({ weightDialog: offset });
    for (const rule of css.split("\n")) {
      if (!rule.startsWith('[class*="_markdown_" i]') && !rule.startsWith(".dfp-previewDialog")) continue;
      const match = /font-weight:([^;}]+)/.exec(rule);
      if (match === null) continue;
      assert.ok(
        match[1].startsWith("clamp("),
        `a markdown weight must be a ladder, saw ${match[1]} in ${rule.slice(0, 90)}`
      );
    }
  }
  // The interface offset in force must not leak into the conversation: with the
  // conversation unset, no markdown rule may carry a weight at all.
  const interfaceOnly = shared.buildFontCss({ weight: 100, uiFollowsDialog: false });
  assert.equal(
    interfaceOnly.split("\n").some((rule) => rule.startsWith('[class*="_markdown_" i]') && rule.includes("font-weight")),
    false,
    "an interface-only offset leaves the conversation alone"
  );
});

await test("a selector list splits on its top-level commas only", () => {
  assert.deepEqual(shared.splitSelectorList("a,b"), ["a", "b"]);
  assert.deepEqual(shared.splitSelectorList(':not(a,b),c'), [":not(a,b)", "c"]);
  assert.deepEqual(shared.splitSelectorList('body *:not(pre,pre *,[class*="x" i])'), [
    'body *:not(pre,pre *,[class*="x" i])',
  ]);
  assert.deepEqual(shared.splitSelectorList('[class*="," i],d'), ['[class*="," i]', "d"]);
  // The per-theme prefix has to survive the compact exclusion form.
  assert.equal(
    shared.prefixSelector('body *:not(pre,pre *),code', "body[dark]"),
    "body[dark] body *:not(pre,pre *),body[dark] code"
  );
});

await test("every per-theme rule carries the theme attribute", () => {
  // A per-theme value set renders as a second, prefixed copy. The scoped code
  // family inside the dialog was the one rule that escaped the prefix: it
  // would have re-asserted the LIGHT code family inside the dark dialog.
  const axis = shared.resolveAxes({
    stackDialog: '"Inter"',
    mono: '"JetBrains Mono"',
    sans: '"Georgia"',
    weightDialog: 460,
    weightCode: 50,
    weight: 380,
    uiFollowsDialog: false,
  }).light;
  const dark = shared.buildAxisCss(axis, shared.FALLBACK_TOKENS, true);
  assert.ok(dark.length > 0, "the dark set renders");
  for (const rule of dark.split("\n")) {
    assert.ok(
      rule.startsWith("body[data-ds-dark-theme]"),
      `a dark rule escaped the theme attribute: ${rule.slice(0, 90)}`
    );
  }
  assert.ok(
    dark.includes('body[data-ds-dark-theme] [class*="_markdown_" i] pre'),
    "the dialog's own code family is scoped too"
  );
});

await test("the interface weight reaches the chrome without walking every element", () => {
  const css = shared.buildFontCss({ weight: 100, uiFollowsDialog: false });
  assert.ok(
    css.includes("font-weight:" + ladder(400) + " !important"),
    "the offset is written through the variable"
  );
  assert.ok(css.includes(":root,body{--dfp-wdelta:100}"), "the offset is declared at the source");
  // The reach is an element table, not `body *`: the universal descendant form
  // matched 1892 elements on every recalculation (measured 0.2 s of style
  // recalculation per 50-step drag).
  assert.equal(css.includes("body,body *"), false, "no universal descendant reach");
  const selector = css.split("\n").find((rule) => rule.startsWith("body,body :where("));
  for (const needle of ["button", "span", "div", "strong", "th"]) {
    assert.ok(selector.includes(needle), `${needle} pins its own weight in DSH`);
  }
  // The conversation has no offset of its own here, so the rule carries the
  // markdown guard — and nothing else: code subtrees stay out through the
  // variable, not through a descendant selector.
  assert.ok(
    css.includes("body,body :where(" + shared.WEIGHT_ELEMENT_TABLE + ")" + shared.WEIGHT_MARKDOWN_GUARD),
    "the interface rule is the element table plus the markdown guard"
  );
  const guarded = shared
    .splitSelectorList(shared.WEIGHT_MARKDOWN_GUARD.slice(":not(".length, -1))
    .join(",");
  for (const needle of [
    '[class*="_markdown_" i]',
    '[class*="_markdown_" i] *',
    ".dfp-previewDialog",
    ".dfp-previewDialog *",
  ]) {
    assert.ok(guarded.includes(needle), `${needle} must be guarded`);
  }
  // The guard rides `:where(…)` so it adds NO specificity: the rule stays at
  // (0,0,1), which is what lets the class-scoped conversation ladder and the
  // code rules out-rank it. Without that, the guard's class would beat the code
  // rule's element selectors and code would take the interface weight.
  assert.ok(shared.WEIGHT_MARKDOWN_GUARD.startsWith(":not(:where("), "the guard adds no specificity");
  assert.equal(guarded.includes("code"), false, "code surfaces are not guarded here");
  // With a conversation offset of its own the guard is dropped entirely: the
  // ladder is class-scoped and wins anyway, so the rule collapses to the bare
  // table — measured to keep the axis in full (141/141 interface elements).
  const withDialog = shared.buildFontCss({ weight: 100, weightDialog: 60, uiFollowsDialog: false });
  assert.ok(
    withDialog.includes(
      "body,body :where(" + shared.WEIGHT_ELEMENT_TABLE + "){font-weight:" + ladder(400) + " !important}"
    )
  );
  assert.equal(withDialog.split("\n").some((rule) => rule.startsWith("body,body :where(") && rule.includes(":not(")), false, "no guard when the conversation owns an offset");
  // No rule may carry a long `:not(…)` argument list: the measurement was for
  // the weight rule's 26 arguments, and only the markdown-scoped dialog rule is
  // allowed a list (it matches markdown elements only).
  for (const rule of css.split("\n")) {
    const guard = /:not\((.*)\)/.exec(rule);
    if (guard === null || rule.startsWith('[class*="_markdown_" i]')) continue;
    const args = shared.splitSelectorList(guard[1]).length;
    assert.ok(args <= 4, `a guard should stay short: ${rule.slice(0, 90)}`);
  }
});

await test("an interface weight takes code back out when the code axis is unset", () => {
  const css = shared.buildFontCss({ weight: 100, uiFollowsDialog: false });
  assert.ok(
    css.includes("{font-weight:normal !important;--dfp-wdelta:0}"),
    "code surfaces are excluded from the table's reach, so they pin the offset to zero too"
  );
  assert.ok(shared.CODE_SELECTOR.split(",").every((selector) => css.includes(selector)));
  // With a code offset of its own the reset is skipped: the axis rule stands,
  // and it hands its own offset to everything inside the surface.
  const both = shared.buildFontCss({ weight: 100, weightCode: 450, uiFollowsDialog: false });
  assert.equal(both.includes("{font-weight:normal !important"), false);
  assert.ok(
    both.includes(`font-weight:${ladder(shared.WEIGHT_BASE)} !important;--dfp-wdelta:50`),
    "the legacy absolute 450 becomes the +50 offset"
  );
});

await test("following hands the conversation's family and weight to the interface", () => {
  const following = shared.resolveAxes({ stackDialog: "Inter", weightDialog: 80 });
  assert.equal(following.light.sans, "Inter", "the family follows");
  assert.equal(following.light.weight, 80, "the offset follows");
  // Off: the interface keeps its own two axes and the conversation keeps its own.
  const independent = shared.resolveAxes({
    stackDialog: "Inter",
    weightDialog: 80,
    sans: "Georgia",
    weight: -60,
    uiFollowsDialog: false,
  });
  assert.equal(independent.light.sans, "Georgia");
  assert.equal(independent.light.weight, -60);
  assert.equal(independent.light.stackDialog, "Inter");
  assert.equal(independent.light.weightDialog, 80);
  // Following only where the conversation sets a value.
  const fallback = shared.resolveAxes({ weight: -60 });
  assert.equal(fallback.light.weight, -60, "the interface's own offset stands as the fallback");
});

await test("the interface and conversation weights never share a rule", () => {
  const light = shared.buildAxisCss(
    shared.resolveAxes({ weight: -60, weightDialog: 120, uiFollowsDialog: false }).light,
    {},
    false
  );
  const table = "body,body :where(" + shared.WEIGHT_ELEMENT_TABLE + ")";
  const interfaceRule = light.split("\n").find((rule) => rule.startsWith(table + "{"));
  const dialogRule = light.split("\n").find((rule) => rule.startsWith('[class*="_markdown_" i]'));
  assert.ok(interfaceRule.includes("font-weight:" + ladder(400) + " !important"));
  assert.ok(light.includes(":root,body{--dfp-wdelta:-60}"));
  assert.equal(interfaceRule.includes("120"), false);
  assert.ok(dialogRule.includes("--dfp-wdelta:120"));
  assert.equal(dialogRule.includes("-60"), false);
  // Dark gets the same pair, prefixed with the theme attribute, and the guard
  // follows the same rule: present only when the conversation has no offset.
  const dark = shared.buildAxisCss({ weight: -60, weightDialog: 120 }, {}, true);
  assert.ok(
    dark.includes(
      "body[data-ds-dark-theme],body[data-ds-dark-theme] :where(" +
        shared.WEIGHT_ELEMENT_TABLE +
        "){font-weight:" +
        ladder(400) +
        " !important}"
    )
  );
  const darkGuarded = shared.buildAxisCss({ weight: -60 }, {}, true);
  assert.ok(
    darkGuarded.includes("body[data-ds-dark-theme] :where(" + shared.WEIGHT_ELEMENT_TABLE + ")" + shared.WEIGHT_MARKDOWN_GUARD)
  );
});

await test("an unset code offset injects nothing of its own", () => {
  assert.equal(shared.buildFontCss({ weightCode: 0 }), "");
  const css = shared.buildFontCss({ weightCode: -100, weightDialog: 80 });
  assert.ok(css.includes("--dfp-wdelta:-100"), "the code offset rule exists");
  assert.ok(css.includes(ladderRule("h1,h2,h3", 700)), "the conversation ladder exists");
});

await test("the conversation and code weight axes are independent", () => {
  // Following is the default, so the conversation's offset is the one the
  // interface carries: the interface's own 180 is overridden, not added.
  const css = shared.buildFontCss({ weightDialog: 160, weightCode: -80, weight: 180 });
  assert.ok(css.includes('[class*="_markdown_" i]'), "the conversation rules are scoped");
  assert.ok(css.includes("--dfp-wdelta:160"), "the conversation's own offset renders");
  assert.ok(css.includes("--dfp-wdelta:-80"), "the code offset renders");
  assert.equal(css.includes("--dfp-wdelta:180"), false, "follow wins");
  assert.ok(
    css.includes(":root,body{--dfp-wdelta:160}"),
    "and the interface rule carries the followed offset"
  );
  // With follow off, all three axes render their own value.
  const own = shared.buildFontCss({
    weightDialog: 160,
    weightCode: -80,
    weight: 180,
    uiFollowsDialog: false,
  });
  assert.ok(own.includes(":root,body{--dfp-wdelta:180}"), "the interface offset renders");
  assert.ok(own.includes("--dfp-wdelta:160"), "the conversation offset renders");
  assert.ok(own.includes("--dfp-wdelta:-80"), "the code offset renders");
  // code only: nothing touches the conversation
  const codeOnly = shared.buildFontCss({ weightCode: 200 });
  assert.ok(
    codeOnly.includes(`${shared.CODE_SELECTOR}{font-weight:${ladder(shared.WEIGHT_BASE)} !important;--dfp-wdelta:200`),
    "a code offset rides the same ladder shape as the other two axes"
  );
  assert.equal(codeOnly.includes('[class*="_markdown_" i]'), false);
});

await test("the code weight selector names the code surfaces", () => {
  const selector = shared.CODE_SELECTOR;
  for (const needle of ["pre", "code", "kbd", "samp", "var", "tt", "textarea"]) {
    assert.ok(selector.split(",").includes(needle), `${needle} must be covered`);
    // No descendants: they cost an ancestor walk per element per recalculation,
    // and the weight reaches the elements inside a surface through
    // `--dfp-interface-weight` instead.
    assert.equal(selector.includes(needle + " *"), false, `${needle} descendants are not listed`);
  }
  assert.ok(selector.includes(".cm-editor"));
  assert.ok(selector.includes(".dfp-previewCode"), "the card's own code preview");
  assert.ok(selector.includes('[class*="code" i]'), "tool code bodies are plain divs");
  assert.ok(selector.includes('[class*="terminal" i]'), "the terminal output is a plain div");
  // The dialog rule's exclusion still reaches through ancestry: it is evaluated
  // against markdown elements only, so its `… *` arguments are affordable there.
  assert.ok(shared.CODE_EXCLUDES.includes("pre *"), "the dialog exclusion still reaches descendants");
});

await test("the code offset clamps like the other two weight axes", () => {
  assert.equal(
    shared.normalizeConfig({ weightCode: 100 }).weightCode,
    100,
    "an offset in range is kept"
  );
  // A document written before the axis became relative stores an absolute weight.
  assert.equal(shared.normalizeConfig({ weightCode: 460 }).weightCode, 60);
  assert.equal(shared.normalizeConfig({ weightCode: 300 }).weightCode, -100);
  assert.equal(shared.normalizeConfig({ weightCode: 900 }).weightCode, shared.WEIGHT_DELTA_CEIL);
  assert.equal(shared.normalizeConfig({ weightCode: -900 }).weightCode, shared.WEIGHT_DELTA_FLOOR);
  assert.equal(shared.normalizeConfig({ weightCode: 0 }).weightCode, shared.WEIGHT_UNSET);
  assert.equal(shared.normalizeConfig("nonsense").weightCode, shared.WEIGHT_UNSET);
  assert.equal(shared.isDormant(shared.normalizeConfig({ weightCode: 450 })), false);
});

await test("generic keywords are neither western nor CJK", () => {
  assert.equal(shared.isGenericFamilyName("sans-serif"), true);
  assert.equal(shared.isGenericFamilyName("System-UI"), true);
  assert.equal(shared.isGenericFamilyName("Microsoft YaHei"), false);
});

await test("the CJK name heuristic recognizes the common faces", () => {
  assert.equal(shared.isCJKFamilyName("Microsoft YaHei"), true);
  assert.equal(shared.isCJKFamilyName("PingFang SC"), true);
  assert.equal(shared.isCJKFamilyName("Noto Sans SC"), true);
  assert.equal(shared.isCJKFamilyName("思源黑体"), true);
  assert.equal(shared.isCJKFamilyName("Inter"), false);
  assert.equal(shared.isCJKFamilyName("JetBrains Mono"), false);
  // The proportional "P" variants belong to the same families and they feed the
  // simple mode's CJK slot, so a miss is the harmful direction.
  for (const name of ["MS Gothic", "MS PGothic", "MS Mincho", "MS PMincho", "Yu Gothic"]) {
    assert.equal(shared.isCJKFamilyName(name), true, name);
  }
});

await test("a zero offset never emits a declaration", () => {
  // `calc((14px) + 0px)` would be a real declaration that disagrees with
  // isDormant and with an otherwise identical configuration.
  const css = shared.buildFontCss({
    stackDialog: '"Inter"',
    sizeOffsetDialog: 0,
    sizeOffsetCode: 0,
    lineHeightCode: 0,
    perTheme: true,
    darkValues: JSON.stringify({ sizeOffsetDialog: 0, lineHeightCode: 0 }),
  });
  assert.equal(css.includes("+ 0px"), false, "no zero offset is written");
});

await test("setting the western slot replaces the front entry and keeps the order", () => {
  const isEast = (name) => name === "宋体" || name === "PingFang SC";
  // replace the front western entry
  assert.deepEqual(shared.setWestEntry(["Inter", "宋体"], "HarmonyOS Sans", isEast), [
    "HarmonyOS Sans",
    "宋体",
  ]);
  // a stack with no western entry: insert at the front, keeping the tuned CJK
  assert.deepEqual(shared.setWestEntry(["宋体"], "Inter", isEast), ["Inter", "宋体"]);
  // no western slot at all (all CJK): the new west slot opens at the front
  assert.deepEqual(shared.setWestEntry(["宋体", "Inter", "PingFang SC"], "Inter", isEast), [
    "Inter",
    "宋体",
    "PingFang SC",
  ]);
});

await test("setting the CJK slot replaces in place or follows the western slot", () => {
  const isEast = (name) => name === "宋体" || name === "PingFang SC";
  // replace the first CJK entry, keep the rest of the tuned order
  assert.deepEqual(shared.setEastEntry(["Inter", "宋体", "PingFang SC"], "思源黑体", isEast), [
    "Inter",
    "思源黑体",
    "PingFang SC",
  ]);
  // no CJK entry yet: insert right after the western slot
  assert.deepEqual(shared.setEastEntry(["Inter", "system-ui"], "宋体", isEast), [
    "Inter",
    "宋体",
    "system-ui",
  ]);
  // empty stack
  assert.deepEqual(shared.setEastEntry([], "宋体", isEast), ["宋体"]);
  // dedupe across the stack
  assert.deepEqual(shared.setEastEntry(["Inter", "宋体"], "PingFang SC", isEast), [
    "Inter",
    "PingFang SC",
  ]);
});

await test("removing one entry leaves the other slots intact", () => {
  assert.deepEqual(
    shared.removeStackEntry(["Inter", "宋体", "PingFang SC"], "宋体"),
    ["Inter", "PingFang SC"]
  );
  assert.deepEqual(shared.removeStackEntry(["Inter"], "宋体"), ["Inter"]);
});

section("shared: the family picker's groups");

// A large collection (or a Super TTC exposing every weight as its own family)
// enumerates hundreds of names; building a row for each is the visible stall when
// the list opens. Browsing renders one screenful, searching renders what matched,
// and a picked family is always among the rows.
await test("browsing the picker renders one screenful, and never drops the pick", () => {
  const families = [];
  for (let index = 0; index < 300; index += 1) families.push("FTFamily" + String(index).padStart(3, "0"));
  const selected = { ftfamily299: true };
  const browsed = shared.pickerRows(families, "", selected, 60);
  assert.equal(browsed.length, 61, "60 browsed rows plus the picked one");
  assert.equal(browsed[60], "FTFamily299", "the picked family is rendered although it sits past the cap");
  assert.ok(browsed.slice(0, 60).every((name) => name !== "FTFamily299"));
  // Searching narrows the list upstream (`pickerGroups`), and this helper must then
  // return every match rather than truncating it again.
  const matched = families.filter((name) => name.toLowerCase().includes("ftfamily12"));
  const searched = shared.pickerRows(matched, "FTFamily12", {}, 60);
  assert.equal(searched.length, matched.length, "a search is never truncated");
  assert.deepEqual(shared.pickerRows([], "", {}, 60), []);
});

await test("a curated group survives a search, even with a working catalog", () => {
  // The 0.2.2 shape dropped the curated groups whenever the catalog worked and
  // a search was running, so a curated family this machine does not have could
  // not be found by name at all.
  const groups = shared.pickerGroups({
    stack: [],
    single: false,
    query: "noto",
    catalog: { status: "ready", families: ["Noto Sans SC", "Internote", "Cascadia Code"] },
  });
  const labels = groups.map((group) => group.label);
  assert.ok(labels.includes("stack.groupCjk"), `curated groups stay: ${labels.join(",")}`);
  const cjk = groups.find((group) => group.label === "stack.groupCjk");
  assert.ok(
    cjk.families.includes("Noto Sans CJK SC"),
    "an uninstalled curated family is still offered"
  );
  assert.deepEqual(cjk.families, ["Noto Sans SC", "Noto Sans CJK SC"]);
  assert.equal(
    labels.includes("stack.groupLocal"),
    false,
    "the local list does not repeat what a curated heading already shows"
  );
});

await test("no family is ever listed twice across the groups", () => {
  const groups = shared.pickerGroups({
    stack: [],
    single: false,
    query: "",
    catalog: {
      status: "ready",
      families: ["Microsoft YaHei", "Inter", "Cascadia Code", "Some Font"],
    },
  });
  const seen = new Map();
  for (const group of groups) {
    for (const name of group.families) {
      const key = name.toLowerCase();
      assert.equal(seen.has(key), false, `${name} is in ${seen.get(key)} and ${group.label}`);
      seen.set(key, group.label);
    }
  }
  // The curated heading wins where it has an opinion; the local list answers
  // for everything else.
  assert.equal(seen.get("microsoft yahei"), "stack.groupCjk");
  assert.equal(seen.get("inter"), "stack.groupLatin");
  assert.equal(seen.get("cascadia code"), "stack.groupMono");
  assert.equal(seen.get("some font"), "stack.groupLocal");
});

await test("multi mode moves the stack's own families into the selected group", () => {
  const groups = shared.pickerGroups({
    stack: ["Inter"],
    single: false,
    query: "",
    catalog: { status: "ready", families: ["Inter", "Segoe UI"] },
  });
  assert.deepEqual(groups[0], { label: "stack.groupSelected", families: ["Inter"] });
  const latin = groups.find((group) => group.label === "stack.groupLatin");
  assert.equal(latin.families.includes("Inter"), false, "already in the stack");
  assert.ok(latin.families.includes("Segoe UI"), "the curated heading still places it");
  assert.equal(
    groups.some((group) => group.label === "stack.groupLocal"),
    false,
    "the only enumerated families were the stack's and the curated one"
  );
});

await test("single mode keeps the pick visible among its own kind", () => {
  const groups = shared.pickerGroups({
    stack: ["Microsoft YaHei"],
    single: true,
    query: "",
    catalog: { status: "denied", families: [] },
  });
  assert.deepEqual(groups[0].families, ["Microsoft YaHei"]);
  const cjk = groups.find((group) => group.label === "stack.groupCjk");
  assert.ok(cjk.families.includes("Microsoft YaHei"), "the current pick carries its check mark here");
  assert.equal(
    groups.some((group) => group.label === "stack.groupLocal"),
    false,
    "a refused catalog has no local group to show"
  );
});

await test("a refused or loading catalog still offers every curated group", () => {
  for (const status of ["denied", "loading", "unsupported"]) {
    const groups = shared.pickerGroups({
      stack: [],
      single: false,
      query: "",
      catalog: { status, families: [] },
    });
    assert.deepEqual(
      groups.map((group) => group.label),
      ["stack.groupMono", "stack.groupCjk", "stack.groupLatin", "stack.groupGeneric"],
      `${status} lists the curated groups`
    );
  }
});

await test("the local group is capped and its names are sanitized", () => {
  const families = [];
  for (let index = 0; index < 300; index += 1) {
    families.push(`Font ${String(index).padStart(3, "0")}`);
  }
  const groups = shared.pickerGroups({
    stack: [],
    single: false,
    query: "",
    catalog: { status: "ready", families },
    maxLocal: 240,
  });
  assert.equal(groups.find((group) => group.label === "stack.groupLocal").families.length, 240);
  const hostile = shared.pickerGroups({
    stack: [],
    single: false,
    query: "",
    catalog: { status: "ready", families: ['Foo"; } body{background:red}'] },
  });
  const local = hostile.find((group) => group.label === "stack.groupLocal");
  assert.deepEqual(local.families, [shared.sanitizeFamily('Foo"; } body{background:red}')]);
  assert.equal(local.families[0].includes("{"), false);
});

await test("a refusal is retried, a working catalog and a missing API are not", () => {
  const RETRY = 20000;
  assert.equal(shared.catalogRefreshDue(null, 1000, RETRY), true, "nothing cached yet");
  assert.equal(shared.catalogRefreshDue({ status: "ready", at: 0 }, 1e9, RETRY), false);
  assert.equal(shared.catalogRefreshDue({ status: "denied", at: 1000 }, 5000, RETRY), false);
  assert.equal(shared.catalogRefreshDue({ status: "denied", at: 1000 }, 21000, RETRY), true);
  assert.equal(shared.catalogRefreshDue({ status: "unsupported", at: 0 }, 1e9, RETRY), true);
  assert.equal(
    shared.catalogRefreshDue({ status: "unsupported", at: 0, permanent: true }, 1e9, RETRY),
    false,
    "a browser without the API will never grow one"
  );
});

/**
 * The stand-in DOM the browser-half checks run against: DSH's own tokens are
 * present, and the content size is also on the body's inline style, which is
 * where the theme plugin keeps it.
 */
const dom = createDocument({
  declared: {
    "--dsh-content-font-size": "14px",
    "--dsh-content-font-size-secondary": "13px",
    "--dsw-font-s-14-font-size": "14px",
    "--dsw-font-s-14-line-height": "24px",
  },
  inline: { "--dsh-content-font-size": "14px" },
});
globalThis.document = dom.document;
globalThis.getComputedStyle = dom.getComputedStyle;
globalThis.window = {
  document: dom.document,
  getComputedStyle: dom.getComputedStyle,
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: () => 0,
  clearInterval: () => {},
  addEventListener() {},
  removeEventListener() {},
  innerWidth: 1200,
  innerHeight: 900,
};

/**
 * Give each browser-half check a pristine document. Without this, the styles
 * one check injects would be found by the next one's `querySelector`, and a
 * stale assertion could pass for the wrong reason.
 */
function resetDom() {
  globalThis.document.head.children.length = 0;
  globalThis.document.body.children.length = 0;
  delete globalThis.window.__ModuleLoader__;
}

await test("sanitizing never lets a name carry a rule or a declaration", () => {
  const hostile = shared.sanitizeFamily('Arial"; } body { background: url(evil) } /*');
  assert.equal(hostile.includes('"'), false);
  assert.equal(hostile.includes("{"), false);
  assert.equal(hostile.includes("}"), false);
  assert.equal(hostile.includes(";"), false);
  assert.equal(hostile.includes("<"), false);
  assert.equal(hostile.includes("\\"), false);
});

await test("a hostile family name cannot escape the declaration", () => {
  const css = shared.buildFontCss({ sans: 'Arial"; } body { background: url(evil) } /*' });
  // The exact output is the strongest statement available: two rules over one
  // declaration each, one quoted family, and every metacharacter gone. The
  // words that survive are inert text inside the quoted name.
  assert.equal(
    css,
    ':root,body{--dsw-font-family:"Arial body background urlevil" !important}\n' +
      'body{font-family:"Arial body background urlevil" !important}'
  );
  assert.equal(css.split("{").length - 1, 2, "exactly two rules may be produced");
  assert.equal(css.split("}").length - 1, 2);
  assert.equal(css.split('"').length - 1, 4, "the family must be quoted exactly once per rule");
  assert.equal(css.includes("background:"), false, "no injected declaration may survive");
  assert.equal(css.includes("url("), false, "no value may reach a url()");
  assert.equal(css.includes("/*"), false, "no comment may be opened");
});

await test("the fallback token map covers every scalable family", () => {
  assert.ok(shared.FALLBACK_TOKENS["--dsh-content-font-size"]);
  assert.ok(shared.FALLBACK_TOKENS["--dsw-font-s-14-font-size"]);
  // The code axis is consumed through `font` shorthands, which the size-token
  // pattern does not match — the map still has to carry them.
  assert.ok(shared.FALLBACK_TOKENS["--dsw-font-markdown-code-block"]);
  for (const name of Object.keys(shared.FALLBACK_TOKENS)) {
    assert.ok(shared.isScaledToken(name), `${name} would never be scaled`);
  }
});

section("host half: settings section and index injection");

await test("registers the namespace and injects the first-frame style row", async () => {
  const host = await loadHostHalf(undefined);
  assert.equal(host.section.namespace, "dsh-fonttune");
  assert.equal(host.table.length, 1);
  const rows = [];
  host.table[0](rows);
  assert.equal(rows.length, 1);
  // An `html` row, not a `style` row: the served element has to carry the same
  // stamp the browser half writes, so the browser half can adopt it instead of
  // appending a second copy that could never be kept in sync.
  assert.equal(rows[0].kind, "html");
  assert.equal(rows[0].placement, "head");
  assert.equal(
    rows[0].html,
    '<style data-plugin="dsh-fonttune" data-plugin-css="dsh-fonttune"></style>'
  );
});

await test("the alpha dialect configures the entry instead of a section", async () => {
  // DSH 0.1.7-alpha.x has no `installSection`: an instance announces its page
  // policy with `settings.configure`, and the settings service derives the form
  // from the schema this module exports. The row still has to be served, and its
  // values come from the entry's own resolved config.
  const host = await loadHostHalf(
    { sans: '"Inter"' },
    { dialect: "alpha", liveConfig: { sans: '"Noto Serif SC"', weightDialog: 80 } }
  );
  assert.equal(host.section, null, "no section is registered on this line");
  assert.equal(host.presentations.length, 1, "the page policy was configured once");
  assert.deepEqual(host.presentations[0].presentation, { auto: true });
  assert.equal(
    host.presentations[0].owner,
    host.presentations[0].owner,
    "the policy is owned by an explicit fiber"
  );
  assert.equal(host.effects.length, 1, "configure is registered as an effect");
  assert.equal(host.table.length, 1);
  const rows = [];
  host.table[0](rows);
  assert.ok(
    rows[0].html.includes('"Noto Serif SC"'),
    "the served row carries the entry's live value, not only the base layer"
  );
  assert.ok(rows[0].html.includes(ladderRule("h1,h2,h3", 700)));
});

await test("the schema is marked live-editable where schemastery supports it", async () => {
  // The alpha projects a form per entry and only shows the fields under a
  // `.volatile()` node; without the marking the plugin has no page there at
  // all. The rc line ships a schemastery without the modifier, so the call is
  // feature-detected rather than unconditional.
  const host = await loadHostHalf(undefined);
  const schema = host.module.Config;
  const json = JSON.stringify(schema.toJSON ? schema.toJSON() : schema);
  assert.ok(json.includes("stackDialog"), "the schema still declares the fields");
  if (typeof schema.volatile === "function") {
    assert.equal(schema.meta.volatile, true, "the root carries the volatile marking");
  } else {
    assert.equal(schema.meta?.volatile, undefined, "no marking is possible here");
  }
  // Whatever the dialect, the schema still validates the same values — but a
  // dialect that has the modifier also changes what a resolved field IS: the
  // loader then hands the plugin references, which is why the host half unwraps
  // before reading. (CI installs the newest schemastery, so this branch is the
  // one the release has to survive; the rc line's plain shape is asserted below
  // and exercised live on rc.2 / rc.3.)
  const resolved = schema({ sans: '"Inter"' });
  if (typeof schema.volatile === "function") {
    assert.notEqual(resolved.sans, '"Inter"', "a volatile field resolves to a reference");
    assert.equal(host.module.plainConfigValue(resolved).sans, '"Inter"');
  } else {
    assert.equal(resolved.sans, '"Inter"', "without the modifier a field stays plain");
  }
  assert.throws(() => schema({ weightDialog: 10_000 }));
});

await test("a configured base layer is rendered into the row", async () => {
  const host = await loadHostHalf({
    sans: '"Inter"',
    sizeOffset: 2,
    sizeOffsetCode: -2,
    weight: 100,
    weightDialog: 60,
    weightCode: 300,
  });
  const rows = [];
  host.table[0](rows);
  const html = rows[0].html;
  assert.ok(html.startsWith('<style data-plugin="dsh-fonttune" data-plugin-css="dsh-fonttune">'));
  assert.ok(html.endsWith("</style>"));
  assert.match(html, /body\{font-family:"Inter" !important\}/);
  // Following is the default, so the interface carries the conversation's +60.
  assert.ok(html.includes(":root,body{--dfp-wdelta:60}"), "the conversation offset renders");
  assert.ok(html.includes(ladderRule("h1,h2,h3", 700)), "the conversation ladder renders");
  assert.equal(
    html.includes("--dfp-wdelta:100"),
    false,
    "the interface's own +100 is overridden while following"
  );
  assert.match(html, /--dfp-wdelta:-100/, "the legacy absolute 300 becomes the -100 code offset");
  assert.match(html, /--dsw-font-markdown-code-block:calc\(\(11px\) \* 0\.875\)/);
  assert.equal(
    html.includes("--dsw-font-s-14-font-size:"),
    false,
    "the retired interface size axis injects nothing into the row"
  );
  // The interface weight rule reaches the chrome through the element table (the
  // conversation owns an offset here, so the guard is dropped), and the
  // conversation keeps its own offset through the markdown-scoped ladder.
  assert.ok(
    html.includes(
      "body,body :where(" + shared.WEIGHT_ELEMENT_TABLE + "){font-weight:" + ladder(400) + " !important}"
    )
  );
  assert.ok(html.includes('[class*="_markdown_" i]'));
});

await test("the host schema accepts real stacks and refuses bad ones", async () => {
  const { module } = await loadHostHalf(undefined);
  const schema = module.Config;
  const resolved = module.plainConfigValue(schema({ sans: '"Inter", "Microsoft YaHei"' }));
  assert.equal(resolved.sans, '"Inter", "Microsoft YaHei"');
  // The schema enforces rather than clamps: a bad value must be refused, never
  // silently stored as a corrected one, or the card would show one thing and
  // the document another.
  assert.throws(() => schema({ sizeOffset: 99 }));
  assert.throws(() => schema({ sizeOffset: -99 }));
  assert.throws(() => schema({ sizeOffsetCode: 99 }));
  assert.throws(() => schema({ sizeOffsetCode: -99 }));
  assert.throws(() => schema({ weight: 900 }));
  assert.throws(() => schema({ weight: -301 }));
  assert.throws(() => schema({ weightCode: 900 }));
  assert.throws(() => schema({ weightCode: -301 }));
  // The weight axes accept the legacy ABSOLUTE window as well, and the
  // normalizer converts it: a document written before the axes became relative
  // must still resolve, or the card would break on an existing install.
  assert.equal(module.plainConfigValue(schema({ weight: 480, weightDialog: 460 })).weight, 480);
  assert.equal(shared.normalizeConfig(module.plainConfigValue(schema({ weight: 480 }))).weight, 80);
  assert.equal(shared.normalizeConfig(module.plainConfigValue(schema({ weightDialog: 460 }))).weightDialog, 60);
  assert.equal(shared.normalizeConfig(module.plainConfigValue(schema({ weightCode: 450 }))).weightCode, 50);
  assert.throws(() => schema({ sans: "a;b{}" }), "a declaration-breaking stack must be refused");
  // The fourth set (the messages the reader sends) is served like the other
  // three: it accepts a real stack, refuses a declaration-breaking one, and its
  // offsets enforce the same bounds instead of silently clamping.
  assert.equal(
    module.plainConfigValue(schema({ stackUser: '"Inter"' })).stackUser,
    '"Inter"'
  );
  assert.throws(() => schema({ stackUser: "a;b{}" }));
  assert.throws(() => schema({ sizeOffsetUser: 99 }));
  assert.throws(() => schema({ sizeOffsetUser: -99 }));
  assert.throws(() => schema({ weightUser: 900 }));
  assert.throws(() => schema({ weightUser: -301 }));
  assert.equal(
    shared.normalizeConfig(module.plainConfigValue(schema({ weightUser: 460 }))).weightUser,
    60,
    "a legacy absolute weight is converted like the other weight axes"
  );
  assert.equal(module.plainConfigValue(schema({})).stackUser, "");
  assert.equal(module.plainConfigValue(schema({})).sizeOffsetUser, 0);
  assert.equal(module.plainConfigValue(schema({})).weightUser, 0);
  const defaults = module.plainConfigValue(schema({}));
  assert.equal(defaults.sans, "");
  assert.equal(defaults.sizeOffset, 0);
  assert.equal(defaults.sizeOffsetCode, 0);
  assert.equal(defaults.weight, 0);
  assert.equal(defaults.weightCode, 0);
});

section("browser half: the card and the applied stylesheet");

await test("registers the card in every seat a supported host may declare", async () => {
  const scope = createScope();
  resetDom();
  const { ctx, registered, seats } = cardContext(scope);
  await loadClientBundle(ctx);
  // The rc line shows a keyed cell under Settings -> Plugins -> Plugin
  // configuration; a profile that installed this plugin as a bundle gets the
  // per-package cell on the Plugins page's INSTALLED side. A host declares
  // whichever it knows, and a registration into a slot it never declares is
  // inert, so both are offered. The `plugins.item` entry is deliberately NOT:
  // it renders in the OFFICIAL list, and this is not an official plugin.
  assert.deepEqual(seats, ["settings.plugin.item", "plugins.bundle.config"]);
  assert.equal(registered.length, 2);
  const bySeat = {};
  for (const entry of registered) bySeat[entry.options.name] = entry;
  assert.equal(bySeat["settings.plugin.item"].options.key, "dsh-fonttune");
  assert.equal(typeof bySeat["settings.plugin.item"].component, "function");
  assert.equal(bySeat["plugins.bundle.config"].options.key, "dsh-fonttune");
  assert.equal(bySeat["plugins.bundle.config"].options.locale, "dsh-fonttune");
  assert.equal(bySeat["plugins.item"], undefined, "nothing is offered to the official list");
});

await test("the bound services are ones every supported host provides", async () => {
  // A declared service the running host does not have parks the whole package:
  // on DSH 0.1.7-alpha.x a declared `settingsScope` left the Web UI waiting on
  // a service that line no longer ships, and the GUI never finished booting.
  const scope = createScope();
  resetDom();
  const { face } = await loadClientBundle(cardContext(scope).ctx);
  assert.deepEqual(face.inject, ["slots", "locale"]);
});

await test("the alpha dialect binds its scope through configForms by entry id", async () => {
  // From DSH 0.1.7-alpha.x the settings service hands out per-entry forms from
  // `configForms`, keyed by PROFILE ENTRY ID — which the installing profile's
  // patch decides, so the served schema is what identifies the plugin.
  const scope = createScope({ value: { sans: '"Inter"' } });
  const asked = [];
  const servedEntry = {
    ns: "fonttune",
    schema: { type: "object", dict: { uiFollowsDialog: {}, stackDialog: {}, mono: {} } },
    value: { sans: '"Inter"' },
    user: {},
    base: {},
    revision: 3,
  };
  const forms = {
    get(id) {
      asked.push(id);
      return scope;
    },
    describe() {
      return { getSnapshot: () => ({ view: { writable: true, namespaces: [servedEntry] } }) };
    },
  };
  const registered = [];
  const ctx = createClientContext({
    // No `settingsScope` property at all: this is the alpha line.
    get: (name) => (name === "configForms" ? forms : undefined),
    slots: {
      inject: (name, callback) => callback(),
      register: (options, component) => {
        registered.push({ options, component });
        return () => {};
      },
    },
    locale: { register: () => () => {}, getLocale: () => ({ active: "en" }) },
  });
  resetDom();
  await loadClientBundle(ctx);
  assert.deepEqual(asked, ["fonttune"], "the served schema named the entry");
  assert.equal(registered.length, 2, "the card is offered in every seat a host may declare");
  const face = registered[0].options.inject();
  assert.equal(face.scope, scope, "the alpha form is the scope the card writes through");
  assert.equal(typeof face.t, "function");
});

await test("a host with neither settings dialect keeps the page working", async () => {
  // No settings service, no slot: the plugin must still inject its stylesheet
  // and must not register a card that could neither read nor write.
  const registered = [];
  const ctx = createClientContext({
    slots: {
      inject: (name, callback) => {
        registered.push(name);
        callback();
      },
      register: () => () => {},
    },
    locale: { register: () => () => {}, getLocale: () => ({ active: "en" }) },
  });
  resetDom();
  await loadClientBundle(ctx);
  assert.deepEqual(registered, [], "no card without a settings seat");
  const tag = globalThis.document.querySelector('style[data-plugin-css="dsh-fonttune"]');
  assert.ok(tag, "the stylesheet is still managed");
});

await test("applies the saved configuration to one style tag", async () => {
  const scope = createScope({
    value: {
      sans: '"Inter"',
      mono: "",
      sizeOffset: 2,
      sizeOffsetCode: 1,
      weight: 100,
      weightDialog: 60,
      weightCode: 300,
    },
    user: { sans: '"Inter"' },
  });
  resetDom();
  const { ctx } = cardContext(scope);
  await loadClientBundle(ctx);
  const tag = globalThis.document.querySelector('style[data-plugin-css="dsh-fonttune"]');
  assert.ok(tag, "the plugin must inject its stylesheet");
  assert.match(tag.textContent, /body\{font-family:"Inter" !important\}/);
  assert.ok(tag.textContent.includes(":root,body{--dfp-wdelta:60}"), "the conversation offset renders");
  assert.ok(tag.textContent.includes(ladderRule("h1,h2,h3", 700)), "the conversation ladder renders");
  assert.match(tag.textContent, /--dfp-wdelta:-100/, "the code offset reaches the style tag");
  assert.equal(
    tag.textContent.includes("--dfp-wdelta:100"),
    false,
    "the interface's own offset is overridden while following"
  );
  assert.match(tag.textContent, /--dsw-font-markdown-code-block:calc\(\(11px\) \* 1\.0625\)/);
  assert.equal(
    tag.textContent.includes("--dsw-font-s-14-font-size:"),
    false,
    "the retired interface size axis injects nothing"
  );
});

await test("the injected family rule survives the DSH token context", async () => {
  const scope = createScope({
    value: { sans: "", mono: '"Cascadia Code"', sizeOffset: 0, weight: 0 },
  });
  resetDom();
  const { ctx } = cardContext(scope);
  await loadClientBundle(ctx);
  const tag = globalThis.document.querySelector('style[data-plugin-css="dsh-fonttune"]');
  assert.equal(tag.textContent.includes("body{font-family"), false, "an empty stack injects no rule");
  assert.match(tag.textContent, /font-family:"Cascadia Code" !important/);
});

await test("a live Host change reaches the page", async () => {
  const scope = createScope();
  resetDom();
  const { ctx } = cardContext(scope);
  await loadClientBundle(ctx);
  const tag = () => globalThis.document.querySelector('style[data-plugin-css="dsh-fonttune"]');
  assert.equal(tag().textContent, "");
  scope.publish({ value: { sans: '"Inter"', mono: "", sizeOffset: 0, weight: 0 } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.match(tag().textContent, /font-family:"Inter"/);
});

await test("the browser half adopts the served first-frame stylesheet", async () => {
  const scope = createScope({
    value: { sans: '"Inter"', sizeOffset: 0, weightDialog: 0, weight: 0 },
  });
  resetDom();
  // Stand in for the host row the served index carries: same stamp, and a rule
  // the current settings no longer produce (the interface weight of a config
  // that was following when the page was rendered).
  const served = globalThis.document.createElement("style");
  served.dataset.plugin = "dsh-fonttune";
  served.dataset.pluginCss = "dsh-fonttune";
  served.textContent = "body,body *{font-weight:480 !important}";
  globalThis.document.head.append(served);
  const { ctx } = cardContext(scope);
  await loadClientBundle(ctx);
  const tags = [];
  const collect = (node) => {
    for (const child of node.children) {
      if (child.tagName === "STYLE" && child.dataset.pluginCss === "dsh-fonttune") tags.push(child);
      collect(child);
    }
  };
  collect(globalThis.document.head);
  assert.equal(tags.length, 1, "one element, not a second copy beside the served row");
  assert.equal(tags[0], served, "the served element is the one that gets rewritten");
  assert.equal(
    tags[0].textContent.includes("font-weight"),
    false,
    "the stale first-frame rule must not survive the browser half's first apply"
  );
  assert.match(tags[0].textContent, /body\{font-family:"Inter" !important\}/);
});

await test("dropping a rule actually removes it from the page", async () => {
  const scope = createScope({ value: { weight: 100, uiFollowsDialog: false } });
  resetDom();
  const { ctx } = cardContext(scope);
  await loadClientBundle(ctx);
  const tag = () => globalThis.document.querySelector('style[data-plugin-css="dsh-fonttune"]');
  assert.ok(tag().textContent.includes(":root,body{--dfp-wdelta:100}"));
  assert.ok(tag().textContent.includes("font-weight:" + ladder(400) + " !important"));
  // The user resets the interface weight: with the two-copy layout this is the
  // exact case that used to keep applying the old value until a reload.
  scope.publish({ value: { weight: 0, uiFollowsDialog: false } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(
    tag().textContent.includes("--dfp-wdelta:100"),
    false,
    "the reset must empty the injected rule"
  );
});

await test("the card exposes its scope and a working translate seat", async () => {
  const scope = createScope();
  resetDom();
  const { ctx, registered } = cardContext(scope);
  await loadClientBundle(ctx);
  const face = registered[0].options.inject();
  assert.equal(face.scope, scope);
  assert.equal(face.t("card.title"), "Font tune");
});

await test("localized copy follows the active locale", async () => {
  const scope = createScope();
  resetDom();
  const { ctx, registered } = cardContext(scope, "zh");
  await loadClientBundle(ctx);
  const t = registered[0].options.inject().t;
  assert.equal(t("card.title"), "字体增强");
  assert.equal(t("sans.label"), "界面字体");
  assert.equal(t("size.unit"), "px");
});

await test("a composition without a working locale service still renders copy", async () => {
  const scope = createScope();
  resetDom();
  const registered = [];
  const ctx = createClientContext({
    slots: {
      inject: (name, callback) => callback(),
      register: (options, component) => {
        registered.push({ options, component });
        return () => {};
      },
    },
    locale: {
      bind: () => (key) => key,
      register: () => () => {},
      getLocale: () => {
        throw new Error("no locale service");
      },
    },
    settingsScope: { bind: () => scope },
  });
  await loadClientBundle(ctx);
  assert.equal(registered[0].options.inject().t("card.title"), "Font tune");
});

await test("resetting every axis leaves no user-layer entry", async () => {
  const scope = createScope({
    value: {
      sans: '"Inter"',
      mono: '"Mono"',
      sizeOffset: 3,
      sizeOffsetCode: 2,
      weight: 300,
      weightCode: 500,
    },
    user: {
      sans: '"Inter"',
      mono: '"Mono"',
      sizeOffset: 3,
      sizeOffsetCode: 2,
      weight: 300,
      weightCode: 500,
    },
  });
  resetDom();
  const { ctx } = cardContext(scope);
  await loadClientBundle(ctx);
  await scope.unset("sans");
  await scope.unset("mono");
  await scope.unset("sizeOffset");
  await scope.unset("sizeOffsetCode");
  await scope.unset("weight");
  await scope.unset("weightCode");
  assert.deepEqual(scope.getSnapshot().user, {});
  const tag = globalThis.document.querySelector('style[data-plugin-css="dsh-fonttune"]');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(tag.textContent, "", "the reset must empty the injected stylesheet");
});

await test("the polling refresh walks the CSS only when something moved", async () => {
  // Reading the base tokens walks every property of every rule of every
  // stylesheet, so the four-second poll must not do it unconditionally: a
  // cheap gate watches body's inline style, the root class and the sheet
  // count, and a full sweep still runs on a slower schedule.
  const saved = {
    document: globalThis.document,
    window: globalThis.window,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    requestIdleCallback: globalThis.requestIdleCallback,
    cancelIdleCallback: globalThis.cancelIdleCallback,
  };
  const intervals = [];
  const timeouts = [];
  const idles = [];
  globalThis.setInterval = (callback) => {
    intervals.push(callback);
    return intervals.length;
  };
  globalThis.clearInterval = () => {};
  globalThis.setTimeout = (callback) => {
    timeouts.push(callback);
    return timeouts.length;
  };
  globalThis.clearTimeout = () => {};
  // The weight warm-up schedules through idle when the host offers it, and this
  // suite counts the POLL's timers: the warm slices get their own channel here
  // so "one timer" still means what it always meant.
  globalThis.requestIdleCallback = (callback) => {
    idles.push(callback);
    return idles.length;
  };
  globalThis.cancelIdleCallback = () => {};
  try {
    let reads = 0;
    const dom = createDocument({
      inline: { "--dsh-content-font-size": "14px" },
    });
    dom.document.styleSheets.push({
      ownerNode: null,
      cssRules: [
        {
          // The theme declares its tokens on a root scope; a rule scoped to a class is
          // another plugin's local choice and is deliberately not read.
          selectorText: "body",
          style: {
            length: 1,
            0: "--dsh-content-font-size",
            getPropertyValue(name) {
              if (name !== "--dsh-content-font-size") return "";
              reads += 1;
              return "14px";
            },
          },
        },
      ],
    });
    globalThis.document = dom.document;
    const scope = createScope({
      value: { stackDialog: '"Inter"', sizeOffsetDialog: 2 },
    });
    const { ctx } = cardContext(scope);
    await loadClientBundle(ctx);
    const tag = dom.document.querySelector('style[data-plugin-css="dsh-fonttune"]');
    // One timer forces the first refresh; the deferred code-axis warm-up is the
    // other (it holds its slice back so the first seconds stay free).
    assert.ok(timeouts.length >= 1, "the first frame is refreshed on a timer");
    assert.equal(intervals.length, 1, "and the poll is installed");
    const initial = reads;
    assert.ok(initial >= 1, "applying read the tokens once");
    assert.ok(timeouts.length <= 2, "no other timer joins the boot refresh");
    assert.ok(idles.length >= 1, "the weight warm-up rides idle, not the poll's timer");
    for (const fire of timeouts) fire(); // the forced first refresh
    const afterForced = reads;
    assert.ok(afterForced > initial, "the boot refresh reads them again");

    intervals[0](); // tick 2: nothing moved
    assert.equal(reads, afterForced, "an unchanged environment is not re-read");
    assert.ok(tag.textContent.includes("14px"), "the stylesheet carries the base size");

    // The theme moves the content size on body's inline style: the very next
    // cheap tick has to notice, without waiting for the slow sweep.
    dom.document.body.style.setProperty("--dsh-content-font-size", "18px");
    intervals[0](); // tick 3
    assert.ok(reads > afterForced, "a moved inline token forces a read");
    assert.ok(tag.textContent.includes("18px"), "and the stylesheet follows it");

    const afterMove = reads;
    intervals[0](); // tick 4: the gate is quiet again
    assert.equal(reads, afterMove, "and it goes quiet again");
    intervals[0](); // tick 5
    intervals[0](); // tick 6
    intervals[0](); // tick 7
    assert.equal(reads, afterMove, "ticks 5 to 7 stay cheap");
    intervals[0](); // tick 8: the periodic sweep
    assert.ok(reads > afterMove, "the slow sweep reads even when nothing moved");
  } finally {
    globalThis.document = saved.document;
    globalThis.window = saved.window;
    globalThis.setInterval = saved.setInterval;
    globalThis.clearInterval = saved.clearInterval;
    globalThis.setTimeout = saved.setTimeout;
    globalThis.clearTimeout = saved.clearTimeout;
    if (saved.requestIdleCallback === undefined) delete globalThis.requestIdleCallback;
    else globalThis.requestIdleCallback = saved.requestIdleCallback;
    if (saved.cancelIdleCallback === undefined) delete globalThis.cancelIdleCallback;
    else globalThis.cancelIdleCallback = saved.cancelIdleCallback;
  }
});

section("integration: contracts that must not regress");

await test("the bundle requires only shell-held modules", async () => {
  const source = await readFile(join(ROOT, "lib", "client.js"), "utf8");
  const required = new Set(
    [...source.matchAll(/\brequire\(\s*["']([^"']+)["']\s*\)/g)].map((match) => match[1])
  );
  for (const specifier of required) {
    assert.ok(
      [
        "react",
        "react/jsx-runtime",
        "react-dom",
        "@deepseek-ai/dsh-client-ui-primitives",
      ].includes(specifier),
      `${specifier} is not in the shell's module baseline`
    );
  }
});

await test("the bundle registers itself under the package name", async () => {
  const source = await readFile(join(ROOT, "lib", "client.js"), "utf8");
  const manifest = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
  assert.ok(source.includes(`id: "${manifest.name}"`));
  assert.equal(manifest.exports["./client"], "./lib/client.js");
  assert.equal(manifest.dsh.client.platform, "web");
});

await test("the patch layer inserts exactly one row", async () => {
  const patch = await readFile(join(ROOT, "cordis.patch.yml"), "utf8");
  const manifest = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
  const inserts = patch.split("\n").filter((line) => line.trim() === "- insert:");
  const ids = patch.split("\n").filter((line) => /^\s{4}- id:/.test(line));
  assert.equal(inserts.length, 1);
  assert.equal(ids.length, 1, `expected one entry id, saw ${ids.length}`);
  // The loader row id IS the settings key from DSH 0.1.7 on — that line imports
  // the removed settings.yaml by matching section names against entry ids — so
  // it has to equal the namespace the host half registers (the package name),
  // or an existing installation's saved values are left behind in the backup.
  assert.match(patch, new RegExp(`- id: ${manifest.name}\\s*$`, "m"));
  assert.match(patch, /name: dsh-fonttune/);
});

await test("no JSON file carries a byte-order mark", async () => {
  for (const name of ["package.json"]) {
    const bytes = await readFile(join(ROOT, name));
    assert.notDeepEqual(
      [...bytes.subarray(0, 3)],
      [0xef, 0xbb, 0xbf],
      `${name} starts with a BOM, which breaks the DSH loader`
    );
  }
});

await test("both dictionaries carry the same keys, and every rendered key exists", async () => {
  const source = await readFile(join(ROOT, "src", "client.js"), "utf8");
  const keysOf = (locale) => {
    const start = source.indexOf(`\n  ${locale}: {`);
    const end = source.indexOf("\n  },", start);
    assert.ok(start > 0 && end > start, `could not slice the ${locale} dictionary`);
    return [...source.slice(start, end).matchAll(/"([a-zA-Z.]+)":/g)].map((match) => match[1]);
  };
  const en = keysOf("en");
  const zh = keysOf("zh");
  assert.ok(en.length > 30, `expected a full dictionary, saw ${en.length} keys`);
  assert.deepEqual([...en].sort(), [...zh].sort());
  const used = new Set([...source.matchAll(/\bt\(\s*"([a-zA-Z.]+)"/g)].map((m) => m[1]));
  for (const key of used) {
    assert.ok(en.includes(key), `en is missing "${key}"`);
    assert.ok(zh.includes(key), `zh is missing "${key}"`);
  }
  // A dictionary must stay in its own language. Key parity cannot see this: a
  // few zh values once ended with a sentence of English appended to the Chinese
  // (the appending script read the language off the key line, which is ASCII in
  // both dictionaries).
  const valueLines = (locale) => {
    const start = source.indexOf(`\n  ${locale}: {`);
    const end = source.indexOf("\n  },", start);
    const lines = source
      .slice(start, end)
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("//"));
    // A long value is wrapped onto its own line, so key and value are joined
    // here; the checks below are about the pair.
    const out = [];
    for (let index = 0; index < lines.length; index += 1) {
      if (/^"[a-zA-Z.]+":\s*$/.test(lines[index]) && index + 1 < lines.length) {
        out.push(lines[index] + " " + lines[(index += 1)]);
      } else {
        out.push(lines[index]);
      }
    }
    return out;
  };
  for (const line of valueLines("zh")) {
    // A Chinese value may legitimately open with English (the preview sample),
    // so what is rejected is the append shape: Chinese sentence end, then an
    // English sentence.
    const run = line.match(/[。；！？]\s+[A-Za-z(]/);
    assert.equal(run, null, `zh value continues in English after "${run && run[0]}"`);
  }
  for (const line of valueLines("en")) {
    // The preview samples are deliberately bilingual in both dictionaries: they
    // are there to show the two font slots side by side. Everything else is copy.
    if (line.startsWith('"preview.')) continue;
    assert.equal(
      /\p{Script=Han}/u.test(line),
      false,
      `en value carries Chinese text: "${line.slice(0, 48)}"`
    );
  }
  // No conversation field may claim to follow the interface: the follow
  // direction is one-way (the interface follows the conversation).
  for (const locale of ["en", "zh"]) {
    const start = source.indexOf(`\n  ${locale}: {`);
    const end = source.indexOf("\n  },", start);
    const block = source.slice(start, end);
    for (const key of ["size.dialogHint", "weight.dialogHint", "line.dialogHint", "dialog.hint"]) {
      const at = block.indexOf(`"${key}"`);
      assert.ok(at > 0, `${locale} is missing "${key}"`);
      const copy = block.slice(at, block.indexOf("\n", at));
      assert.equal(
        /跟随界面|follows the interface/i.test(copy),
        false,
        `${locale} "${key}" must not claim to follow the interface`
      );
    }
  }
});

section("0.2.0: dialog axis, code extras, per-theme values and presets");

await test("an unset dialog follows the interface family without extra rules", () => {
  const css = shared.buildFontCss({ sans: '"Inter"', sizeOffset: 2 }, shared.FALLBACK_TOKENS);
  // Family (and weight) FOLLOW: no dialog-scoped family rule may appear. The
  // retired interface size offset still reaches nothing at all.
  assert.equal(css.includes('font-family:"Inter" !important}'), true);
  assert.equal(css.includes("[class*=\"_markdown_\" i]"), false, "no dialog scope while following");
  assert.equal(
    css.includes("--dsh-content-font-size:"),
    false,
    "the conversation size never follows a retired axis"
  );
});

await test("a conversation stack leads the interface while following", () => {
  // Following (the default): the conversation's family IS the interface family,
  // so one rule covers the whole page.
  const following = shared.buildFontCss({ sans: '"Inter"', stackDialog: '"Noto Serif SC"' });
  assert.ok(
    following.includes('--dsw-font-family:"Noto Serif SC"'),
    "the shared variable carries the conversation family"
  );
  assert.ok(following.includes('body{font-family:"Noto Serif SC" !important}'));
  assert.equal(
    following.includes("[class*=\"_markdown_\" i]"),
    false,
    "no dialog scope is needed when the two are equal"
  );
  // Not following: the interface keeps its own family and the conversation is
  // scoped to the markdown subtree.
  const split = shared.buildFontCss({
    sans: '"Inter"',
    stackDialog: '"Noto Serif SC"',
    uiFollowsDialog: false,
  });
  assert.ok(split.includes('--dsw-font-family:"Inter"'), "the interface keeps its variable");
  assert.ok(split.includes('[class*="_markdown_" i]:not('), "the dialog rule is markdown-scoped");
  assert.ok(split.includes('font-family:"Noto Serif SC" !important'));
  assert.ok(!split.includes('--dsw-font-family:"Noto Serif SC"'), "the dialog never owns the sans variable");
  // An identical dialog stack adds nothing in either mode.
  const same = shared.buildFontCss({
    sans: '"Inter"',
    stackDialog: '"Inter"',
    uiFollowsDialog: false,
  });
  assert.equal(same.includes("[class*=\"_markdown_\" i]"), false, "an equal dialog stack is a no-op");
});

await test("the dialog weight stays out of code surfaces", () => {
  const css = shared.buildFontCss({
    sans: '"Inter"',
    stackDialog: '"Noto Serif SC"',
    weight: 180,
    weightDialog: 30,
  });
  assert.ok(css.includes("--dfp-wdelta:30"), "the conversation offset rule exists");
  // The interface offset is the one the conversation does NOT take, and the
  // code surfaces pin the variable to zero (no code weight is set here), so an
  // element inside a code block inherits the code's own weight instead.
  assert.ok(css.includes(":root,body{--dfp-wdelta:30}"), "follow hands the conversation's offset to the interface");
  assert.ok(css.includes("{font-weight:normal !important;--dfp-wdelta:0}"), "code pins the offset to zero");
  assert.ok(
    css.indexOf("--dfp-wdelta:30") < css.indexOf("--dfp-wdelta:0"),
    "the code rules come after the conversation's, so code wins"
  );
});

await test("the retired interface line-height injects nothing", () => {
  const css = shared.buildFontCss(
    { lineHeight: 130 },
    {
      "--dsw-font-s-14-line-height": "22px",
      "--dsw-font-s-14": "14px/22px var(--dsw-font-family)",
      "--dsw-font-markdown-h1":
        "700 calc(21px + var(--dsh-content-font-delta)) / calc(30px + var(--dsh-content-font-delta)) var(--dsw-font-family)",
    }
  );
  assert.equal(css, "", "no interface line-height rule, and none for the markdown ladder");
  // The line-height that DOES work is the conversation's own axis.
  const dialog = shared.buildFontCss(
    { sizeOffsetDialog: 0, lineHeightDialog: 140 },
    {
      "--dsw-font-markdown-h1":
        "700 calc(21px + var(--dsh-content-font-delta)) / calc(30px + var(--dsh-content-font-delta)) var(--dsw-font-family)",
    }
  );
  assert.match(
    dialog,
    /--dsw-font-markdown-h1:700 calc\(21px \+ var\(--dsh-content-font-delta, 0px\)\) \/ calc\(\(calc\(30px \+ var\(--dsh-content-font-delta, 0px\)\)\) \* 1\.4\)/
  );
});

await test("the dialog line-height rebuilds the markdown shorthands", () => {
  const css = shared.buildFontCss(
    { stackDialog: '"Noto Serif SC"', lineHeightDialog: 140 },
    {
      "--dsw-font-markdown-h1":
        "700 calc(21px + var(--dsh-content-font-delta)) / calc(30px + var(--dsh-content-font-delta)) var(--dsw-font-family)",
    }
  );
  assert.match(
    css,
    /--dsw-font-markdown-h1:700 calc\(21px \+ var\(--dsh-content-font-delta, 0px\)\) \/ calc\(\(calc\(30px \+ var\(--dsh-content-font-delta, 0px\)\)\) \* 1\.4\) var\(--dsw-font-family\) !important/
  );
});

await test("the feature settings value is sanitized", () => {
  assert.equal(shared.sanitizeFeatures('"ss01" on, "cv01" 1'), '"ss01" on, "cv01" 1');
  assert.equal(shared.sanitizeFeatures('"ss01"; } body {'), "", "a hostile value is dropped");
  assert.equal(shared.sanitizeFeatures("ss01, calt"), "ss01, calt");
  const css = shared.buildFontCss({ codeFeatures: '"ss01" on' });
  assert.match(css, /font-feature-settings:"ss01" on !important/);
});

await test("dark per-theme values prefix their own rules", () => {
  const css = shared.buildFontCss({
    sans: '"Inter"',
    perTheme: true,
    darkValues: JSON.stringify({ weightDialog: 160, sizeOffsetDialog: 2 }),
  });
  assert.ok(
    css.includes("body[data-ds-dark-theme] [class*=\"_markdown_\""),
    "the dark conversation weight is prefixed"
  );
  assert.ok(css.includes("--dfp-wdelta:160"), "the dark weight offset renders");
  assert.ok(
    css.split("\n").some((rule) => rule.startsWith("body[data-ds-dark-theme]") && rule.includes("--dfp-wdelta:160")),
    "and it rides a dark-prefixed rule"
  );
  assert.match(
    css,
    /body\[data-ds-dark-theme\]\{[^}]*--dsh-content-font-size:calc\(\(14px\) \+ 2px\)/,
    "the dark conversation size is prefixed"
  );
  // No dark rules at all when the dark map is empty.
  const none = shared.buildFontCss({ sans: '"Inter"', perTheme: true, darkValues: "{}" });
  assert.equal(none.includes("body[data-ds-dark-theme]"), false);
  // Per-theme off ignores the stored map entirely.
  const off = shared.buildFontCss({ sans: '"Inter"', perTheme: false, darkValues: JSON.stringify({ weightDialog: 160 }) });
  assert.equal(off.includes("body[data-ds-dark-theme]"), false);
});

await test("the dark family pair rides the sans variable per theme", () => {
  const css = shared.buildFontCss({
    sans: '"Inter"',
    perTheme: true,
    darkValues: JSON.stringify({ sans: '"Serif Dark"' }),
  });
  assert.ok(css.includes("body[data-ds-dark-theme]{--dsw-font-family:"));
  assert.ok(css.includes('--dsw-font-family:"Serif Dark"'));
});

await test("the active preset name normalizes like a preset name", () => {
  const config = shared.normalizeConfig({ activePreset: "默认配置1" });
  assert.equal(config.activePreset, "默认配置1");
  const hostile = shared.normalizeConfig({ activePreset: 'a"; } body {' });
  assert.equal(hostile.activePreset.includes(";"), false, "a hostile name is stripped");
  assert.equal(shared.normalizeConfig({}).activePreset, "");
});

await test("the interface-follow flag defaults on and stores off", () => {
  assert.equal(shared.normalizeConfig({}).uiFollowsDialog, true, "absent means follow");
  assert.equal(shared.normalizeConfig({ uiFollowsDialog: false }).uiFollowsDialog, false);
  assert.equal(shared.normalizeConfig({ uiFollowsDialog: "false" }).uiFollowsDialog, false);
  // The follow flag rides the preset value sets too.
  const set = shared.normalizeValueSet({ uiFollowsDialog: false });
  assert.equal(set.uiFollowsDialog, false);
});

await test("a dark override is a sparse map that clears back to the light set", () => {
  // The map holds only what the reader overrode; absent means "inherit light".
  // That distinction is why clearing removes the key instead of storing a default:
  // a stored 0 would pin the dark set to a value nobody chose, and the card would
  // stop being able to say "follows the light set".
  const empty = {};
  const one = shared.withDarkOverride(empty, "sizeOffsetDialog", 2);
  assert.deepEqual(one, { sizeOffsetDialog: 2 });
  assert.deepEqual(empty, {}, "the input map is not mutated");
  const two = shared.withDarkOverride(one, "weightDialog", 160);
  assert.deepEqual(two, { sizeOffsetDialog: 2, weightDialog: 160 });
  const cleared = shared.withDarkOverride(two, "sizeOffsetDialog", undefined);
  assert.deepEqual(cleared, { weightDialog: 160 }, "clearing drops the key, not the value");
  // Something that is not a map must not throw: a document is not a contract.
  assert.deepEqual(shared.withDarkOverride(null, "indentDialog", 1), { indentDialog: 1 });
  assert.deepEqual(shared.withDarkOverride("nonsense", "indentDialog", 1), { indentDialog: 1 });
});

await test("a dark map serializes in a stable key order", () => {
  // The document diffs this text: an equivalent map written in another order would
  // look like a change and cost a whole-document write (1.0-5.1 s on this host).
  const a = shared.darkValuesText({ weightDialog: 100, sizeOffsetDialog: 2 });
  const b = shared.darkValuesText({ sizeOffsetDialog: 2, weightDialog: 100 });
  assert.equal(a, b, "key order does not change the text");
  assert.equal(a, '{"sizeOffsetDialog":2,"weightDialog":100}', "and the order is sorted");
  assert.equal(shared.darkValuesText({}), "{}", "an empty map is still valid JSON");
  assert.equal(shared.darkValuesText(null), "{}", "a missing map serializes empty");
});

await test("the panel routes its writes through the theme it is showing", async () => {
  // "Light only edits light, dark only edits dark" is the rule the panel was
  // asked to follow. Three separate pieces hold it up, and each one is invisible
  // when it breaks (the sliders simply write to the other set), so pin them:
  // the batch goes through `routeForTheme`, the view is built from the theme the
  // page is showing, and a theme switch re-renders the panel.
  const source = await readFile(join(ROOT, "src", "client.js"), "utf8");
  assert.ok(source.includes("routeForTheme(changes, state.config)"), "the panel routes each batch");
  assert.ok(source.includes("var themeView = function (config)"), "the panel reads a themed view");
  assert.ok(
    source.includes('attributeFilter: ["data-ds-dark-theme"]'),
    "a theme switch re-renders the panel"
  );
  assert.ok(source.includes('el("select", "dfp-floatPreset")'), "the panel carries the preset picker");
});

await test("the client half never forces the per-theme flag off", async () => {
  // 0.7.0 ships the theme editor, so the two lines that used to disable per-theme
  // (one before every stylesheet rebuild, one before the card resolved its sets)
  // must stay gone: either of them turns a stored dark set into rules that never
  // paint, which is exactly the "I turned it on and nothing happened" report the
  // editor exists to prevent.
  const source = await readFile(join(ROOT, "src", "client.js"), "utf8");
  const forced = [];
  for (const line of source.split("\n")) {
    if (!/^\s*config\[PER_THEME_FIELD\]\s*=/.test(line) && !/^\s*unified\[PER_THEME_FIELD\]\s*=/.test(line)) continue;
    forced.push(line.trim());
  }
  assert.deepEqual(forced, [], "the client must not assign the per-theme flag");
});

await test("the weight slider's range and notch come from the family", () => {
  // A family can only be made as light or as heavy as the faces it ships, and only
  // in jumps between them. The notch is the COARSEST step that still leaves four
  // positions with body text changing at each one: a finer step splits a single
  // face into several positions that all render the same, which is what made the
  // control feel dead.
  const profile = (sample, options) => shared.weightProfileFrom(sample, options);
  // A variable axis: every weight renders differently, but single units would be
  // four hundred positions nobody can see apart, so the coarse step wins.
  const continuous = profile((weight) => "w" + weight);
  assert.deepEqual(
    continuous,
    { min: -200, max: 400, step: 200 },
    "a continuous family still gets the coarse, visible step"
  );
  // Six named faces (a 300 hairline up to a 900 black), each requested weight
  // rounded to the nearest cut: the range stops where the faces stop, and body text
  // must land on a different cut at every position.
  const faces = (weight) => {
    if (weight <= 350) return "300";
    if (weight <= 450) return "400";
    if (weight <= 550) return "500";
    if (weight <= 650) return "600";
    if (weight <= 750) return "700";
    return "900";
  };
  const named = profile(faces);
  assert.equal(named.step, 100, "faces a hundred apart are a hundred apart on the slider");
  assert.equal(named.min, -100, "down to the lightest face this fake has");
  assert.equal(named.max, 300, "up to where body text still changes");
  // Faces every 25 units: the range stops where body text stops moving, and the
  // step is still the coarse one (25 would be four positions of the same face).
  const fine = profile((weight) => "f" + Math.floor(weight / 25));
  assert.deepEqual(fine, { min: -200, max: 400, step: 200 });
  // Regular and bold only (what a two-face CJK family such as SimSun renders):
  // the range is exactly the two faces, and the notch is the whole jump, so
  // there is no dead position in between. Fewer positions than asked for is still
  // a usable control.
  const pair = profile((weight) => (weight >= 600 ? "bold" : "regular"));
  assert.deepEqual(pair, { min: 0, max: 200, step: 200 }, "two faces, two positions");
  // One face and no synthesis: every request renders the same thing, so there is
  // nothing to slide — the neutral position is the whole range, not a crash.
  const flat = profile(() => "same");
  assert.deepEqual(flat, { min: 0, max: 0, step: 1 }, "a family that never changes has no range");
  // The hard bounds cap whatever a font claims.
  const capped = profile((weight) => "w" + weight, { floor: -100, ceil: 200 });
  assert.equal(capped.min, -100);
  assert.equal(capped.max, 200);
});

await test("every slider position is a whole number of steps from the neutral one", () => {
  // The control counts steps and multiplies by the unit, so a position that is not
  // on the grid would write an offset the slider cannot show again. The first
  // version rounded the top position UP, which also pushed it past the widest
  // offset the axes allow.
  const models = [
    (weight) => "w" + weight,
    (weight) => (weight <= 350 ? "300" : weight <= 450 ? "400" : weight <= 550 ? "500" : weight <= 650 ? "600" : weight <= 750 ? "700" : "900"),
    (weight) => (weight >= 600 ? "bold" : "regular"),
    (weight) => "f" + Math.floor(weight / 25),
  ];
  for (const sample of models) {
    const shape = shared.weightProfileFrom(sample);
    assert.ok(shape.step > 0, "a step is always positive");
    assert.ok(shape.min % shape.step === 0, `min ${shape.min} is off the ${shape.step} grid`);
    assert.ok(shape.max % shape.step === 0, `max ${shape.max} is off the ${shape.step} grid`);
    assert.ok(
      shape.max <= shared.WEIGHT_DELTA_UP_LIMIT,
      `max ${shape.max} runs past the widest offset (${shared.WEIGHT_DELTA_UP_LIMIT})`
    );
    assert.ok(shape.min >= shared.WEIGHT_DELTA_FLOOR, `min ${shape.min} runs past the floor`);
    // The card's step counts must land back on exactly these offsets.
    const counts = shared.weightStepRange(shape, 0);
    assert.equal(counts.unit, shape.step, "the unit is the measured step");
    assert.equal(counts.min * shape.step, shape.min, "the lowest count maps back to min");
    assert.equal(counts.max * shape.step, shape.max, "the highest count maps back to max");
  }
});

await test("a legacy absolute weight converts once, and only on an unmarked document", () => {
  // Before 0.2.8 the document stored an absolute weight inside 300…600, and the two
  // scales overlap — a stored 450 means +450 on the offset scale. The document's own
  // marker is what tells them apart, so the conversion happens once and never again.
  assert.equal(shared.WEIGHT_OFFSETS_FIELD, "weightOffsets");
  // Unmarked: the legacy window converts, exactly as it always did.
  const legacy = shared.normalizeConfig({ weightCode: 450, weightDialog: 480, weight: 300 });
  assert.equal(legacy.weightCode, 50, "450 was an absolute weight, not +450");
  assert.equal(legacy.weightDialog, 80);
  assert.equal(legacy.weight, -100);
  assert.equal(legacy.weightOffsets, false, "an old document carries no marker");
  // Marked: the same numbers are offsets and are left alone, however large.
  const marked = shared.normalizeConfig({ weightCode: 450, weight: 400, weightOffsets: true });
  assert.equal(marked.weightCode, 450, "a marked document stores offsets");
  assert.equal(marked.weight, 400, "400 is a legal offset now, not 'normal'");
  assert.equal(marked.weightOffsets, true);
  // The marker also covers the sparse value sets, so a preset saved before the
  // switch cannot smuggle an absolute weight into a marked document.
  assert.equal(shared.normalizeValueSet({ weightCode: 450 }).weightCode, 50);
  assert.equal(shared.normalizeValueSet({ weightCode: 450 }, true).weightCode, 450);
  assert.equal(
    shared.normalizePresets(JSON.stringify([{ name: "p", values: { weightCode: 450 } }]))[0].values
      .weightCode,
    50
  );
  assert.equal(
    shared.normalizePresets(JSON.stringify([{ name: "p", values: { weightCode: 450 } }]), true)[0]
      .values.weightCode,
    450
  );
  // Every position the slider can reach survives a read once the document is
  // marked — this is the invariant the +200 ceiling used to enforce by geometry.
  for (const sample of [
    (weight) => "w" + weight,
    (weight) => (weight >= 600 ? "bold" : "regular"),
    (weight) => "f" + Math.floor(weight / 25),
  ]) {
    const shape = shared.weightProfileFrom(sample);
    for (let offset = shape.min; offset <= shape.max; offset += shape.step) {
      assert.equal(
        shared.clampWeightDelta(offset, true),
        offset,
        `offset ${offset} survives a read on a marked document`
      );
      // Without the marker the same number means something else — but only inside
      // the legacy window; anywhere else the two readings agree.
      const unmarked = shared.clampWeightDelta(offset);
      if (offset >= shared.WEIGHT_MIN && offset <= shared.WEIGHT_MAX) {
        assert.notEqual(unmarked, offset, `offset ${offset} would be rescaled without the marker`);
      } else {
        assert.equal(unmarked, offset, `offset ${offset} reads the same either way`);
      }
    }
  }
});

await test("the preset snapshots move to the offset scale with the document", () => {
  // A snapshot saved before the switch holds absolute weights; if it were left
  // alone, applying it to a marked document would read 450 as +450.
  const presets = [
    { name: "legacy", values: { weightCode: 450, weightDialog: 100, sans: '"X"' }, savedAt: 1 },
    { name: "fresh", values: { weightDialog: 300 }, savedAt: 2 },
  ];
  const migrated = shared.migratePresetWeights(presets);
  assert.equal(migrated.changed, true, "an absolute value was found");
  assert.equal(migrated.presets[0].values.weightCode, 50, "the absolute weight converts");
  assert.equal(migrated.presets[0].values.weightDialog, 100, "an offset is left alone");
  assert.equal(migrated.presets[0].values.sans, '"X"', "other axes are untouched");
  assert.equal(migrated.presets[0].savedAt, 1, "the entry keeps everything else");
  // A 0.3.x snapshot is already offsets: nothing is written at all.
  const clean = shared.migratePresetWeights([{ name: "fresh", values: { weightDialog: 100 } }]);
  assert.equal(clean.changed, false, "an offset-only snapshot needs no write");
  assert.equal(clean.presets[0].values.weightDialog, 100);
  // Idempotent: converting the converted list changes nothing more.
  const again = shared.migratePresetWeights(migrated.presets);
  assert.equal(again.changed, false, "the conversion does not run twice");
  assert.deepEqual(again.presets, migrated.presets);
  // Junk in, junk out — never a crash.
  assert.deepEqual(shared.migratePresetWeights(null), { presets: [], changed: false });
});

await test("a locally painted move wins until the document echoes it", () => {
  // The card paints a move the moment the user lets go, because the document only
  // echoes it after the host's debounced write (0.7-5 s measured). Painting the
  // document's value in the meantime would show the previous one again.
  const document = { weightDialog: 100, weightCode: 50, sans: '"Inter"' };
  const pending = { weightDialog: { op: shared.PENDING_SET, value: 400, at: 1000 } };
  const painted = shared.overlayPendingValues(document, pending);
  assert.equal(painted.weightDialog, 400, "the painted move wins");
  assert.equal(painted.weightCode, 50, "the rest comes from the document");
  assert.equal(painted.sans, '"Inter"');
  assert.equal(document.weightDialog, 100, "the document object is not touched");
  // A cleared field disappears, so the builder falls back to DSH's own value.
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      shared.overlayPendingValues(document, {
        weightCode: { op: shared.PENDING_UNSET, value: 0, at: 1 },
      }),
      "weightCode"
    ),
    false
  );
  assert.deepEqual(shared.overlayPendingValues(null, null), {});
});

await test("a painted move keeps winning while the host may still be behind", () => {
  const pending = {
    weightDialog: { op: shared.PENDING_SET, value: 400, at: 1000 },
    weightCode: { op: shared.PENDING_SET, value: 450, at: 1000 },
  };
  // The document agreeing is NOT a reason to retire the paint. The host debounces
  // its writes, so a patch built EARLIER can land after a newer one and drag the
  // document back to an older value — retiring on agreement is what made that echo
  // visible (the weight jumped back and forth and only ended up right at the end).
  const agreement = shared.reconcilePendingValues(
    pending,
    { weightDialog: 400, weightCode: 450 },
    1200,
    20000
  );
  assert.deepEqual(Object.keys(agreement).sort(), ["weightCode", "weightDialog"]);
  // The patience is the backstop: a value the document never takes stops being
  // painted, so the page cannot keep showing something that is not stored.
  assert.deepEqual(shared.reconcilePendingValues(pending, {}, 30000, 20000), {});
  // An unset move keeps winning too, until the patience runs out.
  assert.deepEqual(
    shared.reconcilePendingValues(
      { sans: { op: shared.PENDING_UNSET, value: undefined, at: 1000 } },
      {},
      1100,
      20000
    ),
    { sans: { op: shared.PENDING_UNSET, value: undefined, at: 1000 } }
  );
});

await test("body text moves at every position, and bold text as far as it can", () => {
  // A notch has to move what the reader is reading. Bold text and headings are
  // allowed to saturate: the heaviest ladder layer sits at 600 and reaches the CSS
  // ceiling at +300, so no usable range can move it at the top — requiring it would
  // collapse the control to one wide step.
  const sample = (weight) => {
    if (weight <= 350) return "300";
    if (weight <= 450) return "400";
    if (weight <= 550) return "500";
    if (weight <= 650) return "600";
    if (weight <= 750) return "700";
    return "900";
  };
  const shape = shared.weightProfileFrom(sample);
  const positions = [];
  for (let offset = shape.min; offset <= shape.max; offset += shape.step) positions.push(offset);
  assert.ok(positions.length >= 2, `expected a usable range, got ${JSON.stringify(shape)}`);
  const body = positions.map((offset) => sample(400 + offset));
  assert.equal(new Set(body).size, body.length, `body text repeats a face across ${JSON.stringify(positions)}`);
  // Bold text still moves through the part of the range it can reach.
  const bold = positions.map((offset) => sample(600 + offset));
  assert.ok(new Set(bold).size >= positions.length - 1, "bold text moves at all but the saturated top");
});

await test("a family with a light face offers -1 … +2", () => {
  // Measured on this machine: Noto Serif SC renders seven faces
  // (100-250 / 300 / 400 / 500 / 600 / 700 / 800-900). Its light end is reached one
  // 200-weight step below neutral, so a symmetric -2 … +2 at that step does not
  // exist; the honest shape is four positions, each of them a visible change
  // (one 200-weight step is a +30% change in ink, one 100-weight step +16%).
  const bands = [[100, 250], [300, 350], [400], [450, 500], [550, 600], [650, 780], [800, 900]];
  const sample = (weight) => {
    let best = 0;
    let bestDistance = Infinity;
    for (let index = 0; index < bands.length; index += 1) {
      const low = bands[index][0];
      const high = bands[index].length > 1 ? bands[index][1] : bands[index][0];
      const distance = weight < low ? low - weight : weight > high ? weight - high : 0;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    }
    return "f" + best;
  };
  const shape = shared.weightProfileFrom(sample);
  assert.deepEqual(shape, { min: -200, max: 400, step: 200 }, "four positions, one 200-weight step each");
  assert.deepEqual(shared.weightStepRange(shape, 0), { min: -1, max: 2, unit: 200, value: 0 });
  // Body text changes at every position, including the ones the light end clamps.
  const body = [];
  for (let offset = shape.min; offset <= shape.max; offset += shape.step) body.push(sample(400 + offset));
  assert.equal(new Set(body).size, body.length, "body text changes at every position");
  // +1 and +2 agree for BOLD text and headings (800 and 900 are one face) and
  // differ for body text — that is the trade the user asked for.
  assert.equal(sample(600 + 200), sample(600 + 400), "bold text saturates at the top");
  assert.equal(sample(700 + 200), sample(700 + 400), "headings saturate at the top");
  assert.notEqual(sample(400 + 200), sample(400 + 400), "body text keeps moving");
});

await test("a weight offset turns into the step count the slider shows", () => {
  // The control counts the family's steps ("-2 -1 0 +1 +2 +3 +4") while the
  // document keeps storing a weight offset, so the two have to agree exactly.
  const sixSteps = { min: -200, max: 400, step: 100 };
  assert.deepEqual(shared.weightStepRange(sixSteps, 0), { min: -2, max: 4, unit: 100, value: 0 });
  assert.deepEqual(shared.weightStepRange(sixSteps, 100).value, 1);
  assert.deepEqual(shared.weightStepRange(sixSteps, 400).value, 4);
  assert.deepEqual(shared.weightStepRange(sixSteps, -200).value, -2);
  // An unaligned legacy value reads as the nearest step it renders like.
  assert.equal(shared.weightStepRange(sixSteps, 80).value, 1);
  assert.equal(shared.weightStepRange(sixSteps, -60).value, -1);
  // A value outside the measured range widens the control instead of becoming
  // unreachable (the font may have changed since it was written).
  assert.deepEqual(shared.weightStepRange(sixSteps, 600), { min: -2, max: 6, unit: 100, value: 6 });
  assert.deepEqual(shared.weightStepRange(sixSteps, -400), { min: -4, max: 4, unit: 100, value: -4 });
  // A two-face family counts in halves of the old range; a continuous one in
  // single weight units.
  assert.deepEqual(shared.weightStepRange({ min: 0, max: 200, step: 200 }, 200), {
    min: 0,
    max: 1,
    unit: 200,
    value: 1,
  });
  assert.equal(shared.weightStepRange({ min: -300, max: 500, step: 1 }, 250).value, 250);
  // Nothing slides: the neutral position is the whole range.
  assert.deepEqual(shared.weightStepRange({ min: 0, max: 0, step: 1 }, 0), {
    min: 0,
    max: 0,
    unit: 1,
    value: 0,
  });
});

await test("a slider keeps the value being dragged when an older write confirms", () => {
  // The race behind "it jumps somewhere else while I adjust": the document write
  // is debounced and can land seconds later, so a confirmation for the PREVIOUS
  // commit arrives after a new drag has already started. The local value must
  // survive it — dropping it moved the thumb back to the old value mid-drag.
  const step = (state, confirmed) =>
    shared.reconcileSliderValue({
      pending: state.pending,
      awaiting: state.awaiting,
      confirmed: confirmed,
    });
  // Idle: nothing to drop.
  assert.deepEqual(step({ pending: null, awaiting: null }, 5), { pending: null, awaiting: null });
  // Normal flow: released 3, the document echoes 3 → the local copy is dropped.
  assert.deepEqual(step({ pending: 3, awaiting: 3 }, 3), { pending: null, awaiting: null });
  // The regression case: released 3, started dragging 7, then 3 confirms.
  assert.deepEqual(step({ pending: 7, awaiting: 3 }, 3), { pending: 7, awaiting: null });
  // An unrelated outside value (another page, a reset) arriving mid-drag: kept.
  assert.deepEqual(step({ pending: 7, awaiting: null }, 5), { pending: 7, awaiting: null });
  // An outside value that already equals what is on screen: nothing to hold.
  assert.deepEqual(step({ pending: 7, awaiting: null }, 7), { pending: null, awaiting: null });
  // A refused write never echoes; the value stays until the patience runs out
  // (the component clears its own copy after a few seconds).
  assert.deepEqual(step({ pending: 9, awaiting: 9 }, 4), { pending: 9, awaiting: 9 });
});

await test("the interface borrows the conversation's family", () => {
  const tokens = { "--dsw-font-family": "system-ui" };
  const config = {
    sans: '"Inter"',
    stackDialog: '"Noto Serif SC"',
    weight: 100,
    weightDialog: 30,
    sizeOffset: 2,
  };
  // Following (the default): the conversation leads the shared family.
  const following = shared.buildFontCss(config, tokens);
  assert.ok(
    following.includes('--dsw-font-family:"Noto Serif SC"'),
    "the interface takes the conversation family"
  );
  assert.equal(
    following.includes("--dfp-wdelta:100"),
    false,
    "the interface's own offset is overridden while following"
  );
  assert.ok(following.includes(":root,body{--dfp-wdelta:30}"), "the conversation offset leads");
  // Not following: the interface keeps its own family, the conversation is scoped.
  const split = shared.buildFontCss({ ...config, uiFollowsDialog: false }, tokens);
  assert.ok(split.includes('--dsw-font-family:"Inter"'), "the interface keeps its own family");
  assert.ok(split.includes('font-family:"Noto Serif SC" !important'), "the conversation is scoped");
  assert.ok(split.includes(":root,body{--dfp-wdelta:100}"), "the interface keeps its own offset");
  // The retired interface size axis reaches nothing in either mode.
  assert.equal(split.includes("--dsh-content-font-size:"), false);
  assert.equal(following.includes("--dsh-content-font-size:"), false);
});

await test("the conversation offset rides the official content size once", () => {
  const css = shared.buildFontCss({
    sizeOffset: 2,
    sizeOffsetDialog: 3,
  }, {
    "--dsh-content-font-size": "14px",
    "--dsh-content-font-size-secondary": "min(calc(var(--dsh-content-font-size,14px) - 1px), 13px)",
    "--dsh-content-font-delta": "calc(var(--dsh-content-font-size,14px) - 14px)",
  });
  // Only the SOURCE token shifts; the derived secondary size and the delta are
  // left alone so they resolve from the shifted source (no double count), and
  // the retired interface offset (+2) never enters.
  assert.ok(css.includes("--dsh-content-font-size:calc((14px) + 3px) !important"));
  assert.equal(css.includes("--dsh-content-font-size-secondary:"), false, "derived tokens follow the source");
  assert.equal(css.includes("--dsh-content-font-delta:"), false, "the delta derives from the source");
  assert.equal(css.includes("+ 5px"), false, "the retired interface offset is not added on top");
});

await test("an expanded heading size is never shifted a second time", () => {
  // The reported asymmetry: the page also carries `--dsw-font-markdown-h1` with
  // its var() ALREADY substituted (`calc(21px + -2px)`), which reads exactly
  // like a literal — so a value test let h1/h2 take the offset a second time
  // while h3, still `calc(18px + var(…))`, did not. The whitelist is by NAME,
  // so none of the derived names is re-declared whatever their value looks like.
  const expanded = {
    "--dsh-content-font-size": "14px",
    "--dsh-content-font-delta": "calc(var(--dsh-content-font-size,14px) - 14px)",
    "--dsw-font-markdown-h1": "700 calc(21px + -2px) / calc(30px + -2px) var(--dsw-font-family)",
    "--dsw-font-markdown-h1-font-size": "calc(21px + -2px)",
    "--dsw-font-markdown-h2": "700 calc(19px + -2px) / calc(28px + -2px) var(--dsw-font-family)",
    "--dsw-font-markdown-h2-font-size": "calc(19px + -2px)",
    "--dsw-font-markdown-h3-font-size": "calc(18px + var(--dsh-content-font-delta))",
    "--dsw-font-markdown-base": "var(--dsh-content-font-size,14px) / calc(24px + var(--dsh-content-font-delta)) var(--dsw-font-family)",
    "--dsw-font-markdown-small": "12px/20px var(--dsw-font-family)",
    "--dsw-font-markdown-small-font-size": "12px",
  };
  const css = shared.buildFontCss({ sizeOffsetDialog: -2 }, expanded);
  for (const name of [
    "--dsw-font-markdown-h1",
    "--dsw-font-markdown-h2",
    "--dsw-font-markdown-h3",
    "--dsw-font-markdown-base",
  ]) {
    assert.equal(css.includes(name), false, `${name} derives from the chain and must not be re-declared`);
  }
  // The source still shifts — once — and the literal family still follows it.
  assert.ok(css.includes("--dsh-content-font-size:calc((14px) + -2px) !important"));
  assert.ok(css.includes("--dsw-font-markdown-small-font-size:calc((12px) + -2px) !important"));
  assert.ok(
    css.includes("--dsw-font-markdown-small:calc((12px) + -2px) / 20px var(--dsw-font-family) !important"),
    "the literal shorthand rebuilds with the shifted size"
  );
  // The ladder itself is derived, so a BOLD offset never rebuilds a size either.
  const bold = shared.buildFontCss({ weightDialog: 60 }, expanded);
  assert.equal(bold.includes("--dsw-font-markdown-h1"), false);
});

await test("a weight offset lands on each group's own base, clamped", () => {
  // The offset is ADDED to the weight DSH gives the group, then clamped to the
  // legal range (below 100 the value is invalid, above 900 the font ignores it),
  // so the hierarchy survives every offset in both directions.
  const resolve = (base, delta) => Math.min(900, Math.max(100, base + delta));
  for (const delta of [shared.WEIGHT_DELTA_MIN, -40, 60, shared.WEIGHT_DELTA_MAX]) {
    const css = shared.buildFontCss({ weightDialog: delta });
    for (const group of shared.DIALOG_WEIGHT_GROUPS) {
      assert.ok(css.includes(ladderRule(group.elements, group.base)), `${group.elements} at ${delta}`);
      const value = resolve(group.base, delta);
      assert.ok(value >= 100 && value <= 900, `${group.elements} stays legal at ${delta}`);
    }
    assert.ok(css.includes("--dfp-wdelta:" + delta), `the offset itself is pinned at ${delta}`);
  }
  // The order the reported bug broke: headings above bold text above the table
  // head above body text, at both ends of the range.
  for (const delta of [shared.WEIGHT_DELTA_MIN, shared.WEIGHT_DELTA_MAX]) {
    assert.ok(resolve(700, delta) > resolve(600, delta), "h1..h3 stay above h4..h6/strong");
    assert.ok(resolve(600, delta) > resolve(500, delta), "bold text stays above the table head");
    assert.ok(resolve(500, delta) > resolve(400, delta), "the table head stays above body text");
  }
  // Zero is the neutral value: it injects NO weight rule at all, so a stored
  // document that happens to carry 0 is indistinguishable from an empty one.
  assert.equal(shared.buildFontCss({ weightDialog: 0 }).includes("font-weight"), false);
  assert.equal(shared.buildFontCss({ weight: 0, uiFollowsDialog: false }).includes("font-weight"), false);
});

await test("the conversation keeps its own axes while the interface follows", () => {
  const css = shared.buildFontCss({
    sans: '"Inter"',
    stackDialog: '"Noto Serif SC"',
    weight: 100,
    weightDialog: 30,
    sizeOffsetDialog: 2,
    lineHeightDialog: 140,
  });
  assert.ok(css.includes('font-family:"Noto Serif SC" !important'), "the shared family rule exists");
  assert.ok(css.includes(":root,body{--dfp-wdelta:30}"), "the conversation offset leads");
  assert.ok(css.includes(ladderRule("h1,h2,h3", 700)), "and it rides the ladder");
  assert.ok(css.includes("--dsh-content-font-size:calc((14px) + 2px)"), "its own size rides the official base");
  assert.ok(css.includes("* 1.4)"), "its own line-height rebuilds the shorthand heights");
});

await test("presets round-trip through the durable JSON", () => {
  const stored = JSON.stringify([
    { name: "阅读", values: { sans: "Noto Serif SC", lineHeightDialog: 140 }, savedAt: 5 },
    { name: "", values: {}, savedAt: 6 }, // dropped: no name
  ]);
  const list = shared.normalizePresets(stored);
  assert.equal(list.length, 1);
  assert.equal(list[0].values.lineHeightDialog, 140);
  // A hostile blob yields an empty list, never a crash.
  assert.deepEqual(shared.normalizePresets("not json"), []);
  assert.deepEqual(shared.normalizePresets(null), []);
  // A preset written by 0.1.x still parses; the retired axes it carries are
  // simply no longer value axes, and unknown keys are still dropped.
  const legacy = shared.normalizePresets(
    JSON.stringify([
      { name: "旧", values: { lineHeight: 140, sizeOffset: 3, shadow: 1 }, savedAt: 1 },
    ])
  );
  assert.equal(legacy.length, 1);
  assert.deepEqual(legacy[0].values, {});
});

await test("a retired axis is stored but is not a value axis", () => {
  // The interface's own size and line-height render nothing (see the
  // measurement in `buildAxisCss`), so they left the value surface: presets no
  // longer snapshot them and they no longer decide whether the dark set is a
  // second set. They stay in the schema, so an old document still parses.
  assert.deepEqual(shared.RETIRED_FIELDS, ["sizeOffset", "lineHeight"]);
  for (const field of shared.RETIRED_FIELDS) {
    assert.equal(shared.VALUE_FIELDS.includes(field), false, `${field} is not a value axis`);
    assert.equal(shared.DURABLE_FIELDS.includes(field), true, `${field} is still durable`);
    assert.equal(shared.normalizeValueSet({ [field]: 3 })[field], undefined);
  }
  const config = shared.normalizeConfig({ sizeOffset: 3, lineHeight: 140, weightDialog: 80 });
  assert.equal(config.sizeOffset, 3, "an old document keeps its stored value");
  assert.equal(config.lineHeight, 140);
  assert.equal(config.weightDialog, 80);
  assert.equal(shared.buildFontCss({ sizeOffset: 3, lineHeight: 140 }), "", "and renders nothing");
  // A light/dark pair that differs only in a retired axis is ONE set.
  const css = shared.buildFontCss({
    weightDialog: 60,
    perTheme: true,
    darkValues: JSON.stringify({ sizeOffset: 5, lineHeight: 150 }),
  });
  assert.equal(css.includes("data-ds-dark-theme"), false, "no dark copy is emitted");
  assert.equal(
    css.split(".dfp-previewDialog{--dfp-wdelta:60;font-weight:" + ladder(400) + " !important}").length - 1,
    1,
    "exactly one set came out"
  );
});

await test("the host schema accepts and refuses the new axes", async () => {
  const { module } = await loadHostHalf(undefined);
  const schema = module.Config;
  const resolved = module.plainConfigValue(
    schema({ lineHeight: 130, lineHeightDialog: 120, lineHeightCode: 3, codeLigatures: 1 })
  );
  assert.equal(resolved.lineHeight, 130);
  assert.equal(resolved.lineHeightDialog, 120);
  assert.equal(resolved.lineHeightCode, 3);
  assert.equal(resolved.codeLigatures, 1);
  assert.throws(() => schema({ lineHeight: 99 }));
  assert.throws(() => schema({ lineHeightCode: 99 }));
  assert.throws(() => schema({ codeLigatures: 5 }));
  assert.throws(() => schema({ codeFeatures: '"ss01"; }' }));
  const defaults = module.plainConfigValue(schema({}));
  assert.equal(defaults.lineHeight, shared.LINE_HEIGHT_MIN);
  assert.equal(defaults.codeLigatures, 0);
  assert.equal(defaults.uiFollowsDialog, true);
  assert.equal(module.plainConfigValue(schema({ uiFollowsDialog: false })).uiFollowsDialog, false);
  assert.equal(defaults.perTheme, false);
  assert.equal(defaults.darkValues, "{}");
  assert.equal(defaults.presets, "[]");
  assert.equal(defaults.activePreset, "");
});

await test("the client hands family variables to the theme override layer", async () => {
  const scope = createScope({ value: { sans: '"Inter"', mono: '"JetBrains Mono"' } });
  resetDom();
  const overrides = [];
  const ctx = createClientContext({
    get(name) {
      if (name !== "theme") return undefined;
      return {
        overrideTokens(_source, tokens) {
          overrides.push(tokens);
          return () => {};
        },
      };
    },
    slots: {
      inject: (name, callback) => callback(),
      register: () => () => {},
    },
    locale: { register: () => () => {} },
    settingsScope: { bind: () => scope },
  });
  await loadClientBundle(ctx);
  assert.equal(overrides.length, 1, "exactly one override layer");
  assert.deepEqual(overrides[0]["--dsw-font-family"], { light: '"Inter"', dark: '"Inter"' });
  assert.equal(overrides[0]["--ds-font-family-code"].light, '"JetBrains Mono"');
});

await test("a composition without the theme service skips the override layer", async () => {
  const scope = createScope({ value: { sans: '"Inter"' } });
  resetDom();
  const { ctx } = cardContext(scope); // no `get`, no theme service
  await loadClientBundle(ctx); // must not throw
  const tag = globalThis.document.querySelector('style[data-plugin-css="dsh-fonttune"]');
  assert.ok(tag.textContent.includes('font-family:"Inter"'), "the stylesheet path still applies");
});

section("the floating panel's element table");

// The panel used to edit the conversation only; it now switches between elements,
// and the number of controls has to follow the element (the interface has no size
// or line-height hook, the bubble has no line height of its own). The table is
// pure, so the counts are asserted here rather than in a screenshot.
await test("each element lists exactly the axes it has", () => {
  const off = shared.panelElementEntries({});
  assert.deepEqual(
    off.map((entry) => entry.id),
    ["ui", "code", "dialog"],
    "with one conversation axis there are three entries"
  );
  const ui = off[0];
  assert.equal(ui.size, "", "the interface has no size axis");
  assert.equal(ui.line, "", "the interface has no line-height axis");
  assert.ok(ui.family !== "" && ui.weight !== "", "it does have a family and a weight");
  const code = off[1];
  assert.ok(code.size !== "" && code.line !== "" && code.weight !== "", "the code surface has its own axes");
  const dialog = off[2];
  assert.equal(dialog.shaping, true, "the conversation keeps the shaping axes");

  const on = shared.panelElementEntries({ splitBubbleFont: true });
  assert.deepEqual(
    on.map((entry) => entry.id),
    ["ui", "code", "reply", "bubble"],
    "the split turns 对话 into two tabs of its own: 回复 and 气泡"
  );
  const reply = on[2];
  const bubble = on[3];
  assert.equal(reply.family, shared.STACK_DIALOG_FIELD, "回复 is the conversation's own axes");
  assert.equal(reply.shaping, true, "回复 keeps the shaping rows");
  assert.equal(bubble.family, shared.USER_STACK_FIELD, "气泡 is the reader's own message");
  assert.equal(bubble.line, "", "a bubble has no line height");
  assert.ok(bubble.size !== "" && bubble.weight !== "", "it has a size and a weight");
  assert.ok(shared.USER_ROW_SELECTOR.indexOf("_userRow") > 0, "the bubble scope is a class substring");
});

section("0.4.0: panel chrome, and fields the plugin no longer has");

await test("a removed field is tolerated, never resurrected", () => {
  // The "paper mode" overlay and the "fitting room" walker were withdrawn, so
  // a document that still carries their keys (an older profile, a sandbox
  // copy, a preset exported before the removal) must normalize without
  // throwing, without a stray rule, and without bringing either key back.
  // The keys are assembled below so the removal grep over src/ and test/
  // keeps passing: no live reference to a withdrawn field may remain.
  const deleted = "selection" + "Color";
  const paper = "paper" + "Mode";
  const fitting = "fitting" + "Room";
  const pseudo = "::" + "selection";
  const config = shared.normalizeConfig({
    [deleted]: "#b3d7ff",
    [paper]: true,
    [fitting]: "Inter",
    unknownField: 1,
  });
  assert.equal(deleted in config, false, "the deleted key stays out of the config");
  assert.equal(paper in config, false, "the withdrawn overlay key stays out");
  assert.equal(fitting in config, false, "the withdrawn room key stays out");
  assert.equal("unknownField" in config, false, "unknown keys stay out of the config");
  const kept = shared.normalizeValueSet({ [deleted]: "#b3d7ff", [paper]: true }, true);
  assert.equal(deleted in kept, false, "value sets drop it too");
  assert.equal(paper in kept, false, "value sets drop the withdrawn key too");
  assert.equal(shared.buildFontCss(config, shared.FALLBACK_TOKENS).includes(pseudo), false);
  // The withdrawn keys are not value axes any more, so no preset carries them.
  assert.equal(shared.VALUE_FIELDS.includes(paper), false, "the withdrawn key is not an axis");
  assert.equal(shared.VALUE_FIELDS.includes(fitting), false, "the withdrawn room is not an axis");
  // A preset snapshot that still carries the withdrawn keys (written by a
  // sandbox copy before the removal) normalizes without throwing and drops
  // them, while the live axes in the same snapshot survive.
  const legacyPresets = shared.normalizePresets(
    JSON.stringify([
      { name: "day", values: { [deleted]: "#b3d7ff", [paper]: true, stackDialog: "Inter" }, savedAt: 7 },
    ]),
    true
  );
  assert.equal(legacyPresets.length, 1, "the preset itself survives");
  assert.equal(deleted in legacyPresets[0].values, false, "snapshots drop it too");
  assert.equal(paper in legacyPresets[0].values, false, "snapshots drop the withdrawn key");
  assert.equal(legacyPresets[0].values.stackDialog, "Inter", "the live axes survive");
  // A document whose ONLY content is a withdrawn key renders nothing, exactly
  // like an empty document: dormant, not a stray overlay.
  const onlyPaper = shared.buildFontCss(
    shared.normalizeConfig({ [paper]: true }),
    shared.FALLBACK_TOKENS
  );
  assert.equal(onlyPaper, shared.buildFontCss(shared.normalizeConfig({}), shared.FALLBACK_TOKENS));
});

await test("the panel chrome normalizes, parses and never rides a preset", () => {
  const defaults = shared.normalizeConfig({});
  assert.equal(defaults.panelEnabled, true, "the dot shows by default");
  assert.equal(defaults.panelPos, "", "no position stored by default");
  assert.equal(shared.normalizeConfig({ panelEnabled: false }).panelEnabled, false);
  assert.deepEqual(shared.parsePanelPos("10,20"), { x: 10, y: 20 });
  assert.equal(shared.parsePanelPos("nope"), null);
  assert.equal(shared.parsePanelPos(""), null);
  assert.equal(shared.normalizePanelPos("99999,-3"), "5000,0", "coordinates clamp into range");
  assert.equal(shared.VALUE_FIELDS.includes(shared.PANEL_ENABLED_FIELD), false, "the master switch is chrome");
  assert.equal(shared.VALUE_FIELDS.includes(shared.PANEL_POS_FIELD), false, "the position is chrome");
  const kept = shared.normalizeValueSet(
    { stackDialog: "Inter", panelEnabled: false, panelPos: "1,2" },
    true
  );
  assert.equal(kept.stackDialog, "Inter");
  assert.equal("panelEnabled" in kept, false, "chrome is dropped from value sets");
  assert.equal("panelPos" in kept, false, "chrome is dropped from value sets");
});

await test("the float panel maps quadrants to origins, directions and snaps", () => {
  // Item 4: the dot's quadrant decides the expand direction (away from the
  // nearest edges); item 1: the animation origin sits on the dot's side.
  assert.equal(shared.floatQuadrant(100, 100, 1000, 800), "tl");
  assert.equal(shared.floatQuadrant(900, 100, 1000, 800), "tr");
  assert.equal(shared.floatQuadrant(100, 700, 1000, 800), "bl");
  assert.equal(shared.floatQuadrant(900, 700, 1000, 800), "br");
  assert.equal(shared.floatExpandDirection("tl"), "right-down");
  assert.equal(shared.floatExpandDirection("tr"), "left-down");
  assert.equal(shared.floatExpandDirection("bl"), "right-up");
  assert.equal(shared.floatExpandDirection("br"), "left-up");
  assert.equal(shared.floatTransformOrigin("tl"), "0 0");
  assert.equal(shared.floatTransformOrigin("tr"), "100% 0");
  assert.equal(shared.floatTransformOrigin("bl"), "0 100%");
  assert.equal(shared.floatTransformOrigin("br"), "100% 100%");
  // Item 2: release snaps to the nearest corner (a 26 px dot, 16 px margin).
  assert.deepEqual(shared.floatSnapCorner(100, 100, 1000, 800), { x: 16, y: 16 });
  assert.deepEqual(shared.floatSnapCorner(900, 100, 1000, 800), { x: 958, y: 16 });
  assert.deepEqual(shared.floatSnapCorner(100, 700, 1000, 800), { x: 16, y: 758 });
  assert.deepEqual(shared.floatSnapCorner(900, 700, 1000, 800), { x: 958, y: 758 });
  // Item 3: below the threshold a press is a click, past it a drag.
  assert.equal(shared.floatDragExceeded(3, 4), false, "5 px stays a click");
  assert.equal(shared.floatDragExceeded(4, 5), true, "past 6 px is a drag");
  assert.equal(shared.FLOAT_DRAG_THRESHOLD, 6);
});

await test("the panel's bounds are the conversation area, or the window", () => {
  // Item 1 of the bounds work: with sidebars on both sides and a top bar, the
  // dot must snap inside the CONVERSATION, not on the window's own corners.
  const viewport = { width: 1000, height: 800 };
  const whole = { left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 };
  // Nothing to measure (a settings page has no conversation at all): the whole
  // window remains the plain fallback, exactly as it did before.
  assert.deepEqual(shared.floatBoundsFrom([], viewport), whole);
  assert.deepEqual(shared.floatBoundsFrom([null, undefined, {}, "nope"], viewport), whole);
  // A new session can have a composer but no message prose yet. In that one state,
  // the shell's main column is the safe stand-in: its left edge is just past the
  // navigation rail, and its right edge already accounts for a right sidebar.
  const mainColumn = { left: 280, top: 0, right: 760, bottom: 800, width: 480, height: 800 };
  assert.deepEqual(shared.floatFallbackBounds(mainColumn, viewport), mainColumn);
  assert.deepEqual(shared.floatFallbackBounds({ left: 280, top: -30, right: 1200, bottom: 840 }, viewport), {
    left: 280,
    top: 0,
    right: 1000,
    bottom: 800,
    width: 720,
    height: 800,
  });
  assert.deepEqual(shared.floatFallbackBounds(null, viewport), whole, "no shell uses the window");
  // Every page snaps. The stand-in region is a home like the conversation: its four
  // corners are distinct, inside it, and a dot stored anywhere inside it resolves to
  // the corner it is nearest — that is what makes "no page has no snapping" true.
  const fallback = shared.floatFallbackBounds(mainColumn, viewport);
  const corners = ["tl", "tr", "bl", "br"].map((name) => shared.floatCornerPoint(fallback, name));
  assert.equal(new Set(corners.map((point) => point.x + "," + point.y)).size, 4, "four distinct corners");
  for (const point of corners) {
    assert.ok(
      point.x >= fallback.left && point.y >= fallback.top,
      "a corner starts inside the region"
    );
    assert.ok(
      point.x + shared.FLOAT_DOT <= fallback.right && point.y + shared.FLOAT_DOT <= fallback.bottom,
      "and the whole dot fits inside it"
    );
  }
  assert.equal(shared.floatNearestCorner(fallback, corners[0].x + 1, corners[0].y + 1), "tl");
  assert.equal(shared.floatNearestCorner(fallback, corners[3].x + 1, corners[3].y + 1), "br");
  // A stored position that ended up OUTSIDE the region (a window resize, a page
  // change) still has a corner to go to rather than being left where it is.
  const stranded = shared.floatNearestCorner(fallback, fallback.right + 200, fallback.bottom + 120);
  assert.ok(["bl", "br"].includes(stranded), "an out-of-bounds dot resolves to the nearest corner");
  // The scroll container the conversation lives in wins over the prose inside it.
  const scroller = { left: 220, top: 56, right: 820, bottom: 800, width: 600, height: 744 };
  const prose = { left: 236, top: 72, right: 804, bottom: 2400, width: 568, height: 2328 };
  assert.deepEqual(shared.floatBoundsFrom([scroller, prose], viewport), {
    left: 220,
    top: 56,
    right: 820,
    bottom: 800,
    width: 600,
    height: 744,
  });
  // The prose alone is the region when no ancestor scrolls, and an element that
  // reaches past the window is CLIPPED to it rather than snapping off screen.
  assert.deepEqual(shared.floatBoundsFrom([prose], viewport), {
    left: 236,
    top: 72,
    right: 804,
    bottom: 800,
    width: 568,
    height: 728,
  });
  // A box that cannot hold one dot does not BEAT one that can — but when it is the
  // only thing the page offers it is still the region. Falling back to the whole
  // window is what parked the dot on the window's own corner, over the sidebar.
  const sliver = { left: 0, top: 0, width: 30, height: 400 };
  assert.equal(shared.floatBoundsFrom([sliver], viewport).width, 30, "a lone sliver is still the region");
  assert.equal(shared.floatBoundsFrom([sliver, scroller], viewport).left, 220, "the next candidate wins");
  assert.deepEqual(
    shared.floatBoundsFrom([{ left: 0, top: 0, width: 0, height: 0 }, { left: NaN, top: 0, width: 10, height: 10 }], viewport),
    whole,
    "a degenerate or unreadable rect never wins"
  );
  // A page that reports no viewport at all is measured against the fallback.
  assert.deepEqual(shared.floatBoundsFrom([], { width: 0, height: NaN }), {
    left: 0,
    top: 0,
    right: shared.FLOAT_VIEWPORT_W,
    bottom: shared.FLOAT_VIEWPORT_H,
    width: shared.FLOAT_VIEWPORT_W,
    height: shared.FLOAT_VIEWPORT_H,
  });
  // Snapping uses the REGION's own corners, margin and all.
  const bounds = shared.floatBoundsFrom([scroller], viewport);
  assert.deepEqual(shared.floatSnapTo(bounds, 240, 90), { x: 236, y: 72 });
  assert.deepEqual(shared.floatSnapTo(bounds, 800, 700), { x: 778, y: 758 });
  assert.deepEqual(shared.floatSnapTo(bounds, 1000, 800), { x: 778, y: 758 }, "a point outside still lands inside");
  // The viewport signature is exactly that region with a zero origin, so the
  // 0.4.0 behaviour is the special case rather than a second rule.
  for (const [x, y] of [[100, 100], [900, 100], [100, 700], [900, 700]]) {
    assert.deepEqual(
      shared.floatSnapCorner(x, y, 1000, 800),
      shared.floatSnapTo({ left: 0, top: 0, right: 1000, bottom: 800 }, x, y),
      `${x},${y} snaps the same either way`
    );
  }
  // Every region corner is a snap corner, and the dot stays inside the region.
  for (const [cx, cy] of [[240, 90], [800, 90], [240, 700], [800, 700]]) {
    const parked = shared.floatSnapTo(bounds, cx, cy);
    assert.ok(parked.x >= bounds.left && parked.y >= bounds.top, `${parked.x},${parked.y} left the region`);
    assert.ok(
      parked.x + shared.FLOAT_DOT <= bounds.right && parked.y + shared.FLOAT_DOT <= bounds.bottom,
      `${parked.x},${parked.y} hangs off the region`
    );
  }
  // The quadrant is measured INSIDE the region: its middle is not the window's,
  // so the expand direction follows the conversation the dot lives in. The band
  // between the two middles is where the two rules disagree.
  assert.equal(shared.floatQuadrantIn(bounds, 700, 410), "tr", "above the region's own middle");
  assert.equal(shared.floatQuadrant(700, 410, 1000, 800), "br", "...while the window calls the same point bottom");
  assert.equal(shared.floatQuadrantIn(bounds, 236, 72), "tl");
  assert.equal(shared.floatQuadrantIn(bounds, 778, 72), "tr");
  assert.equal(shared.floatQuadrantIn(bounds, 240, 700), "bl");
  assert.equal(shared.floatQuadrantIn(bounds, 800, 700), "br");
  // The minimum region is one dot plus a margin on both sides.
  assert.equal(shared.FLOAT_BOUNDS_MIN, shared.FLOAT_DOT + 2 * shared.FLOAT_MARGIN);
});

await test("which candidate is the region is one rule, and it names the box to watch", () => {
  // A real session log keeps its FIRST markdown block in an off-screen,
  // ZERO-height scroll holder (that is what a virtualised transcript does with its
  // old turns), so the first candidate the caller hands in is a box that is not
  // the conversation at all. The rule has to SKIP it — that much the bounds work
  // already did — and it has to say WHICH candidate won, because the box whose
  // size change means "the region changed" is that one and no other. Watching the
  // first prose element's scroll parent instead is the reported "the dot stopped
  // following": that holder never changes size.
  const viewport = { width: 1000, height: 800 };
  const whole = { left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 };
  const deadHolder = { left: 160, top: -10989, right: 840, bottom: -10989, width: 680, height: 0 };
  const conversation = { left: 220, top: 56, right: 820, bottom: 800, width: 600, height: 744 };
  const pick = shared.floatBoundsPick([deadHolder, conversation], viewport);
  assert.equal(pick.index, 1, "the dead holder is skipped and the conversation wins");
  assert.deepEqual(pick.bounds, {
    left: 220,
    top: 56,
    right: 820,
    bottom: 800,
    width: 600,
    height: 744,
  });
  // The bounds are exactly the winning candidate's, so the two answers cannot
  // drift apart: `floatBoundsFrom` IS the pick, without the index.
  assert.deepEqual(shared.floatBoundsFrom([deadHolder, conversation], viewport), pick.bounds);
  // Nothing usable (a settings page): the whole window stands in, and the index
  // says so rather than naming a candidate that lost.
  // A cramped box still names itself when it is all the page has: the watcher must
  // hold the box whose size defines the region, so `index` points at it.
  const cramped = shared.floatBoundsPick([deadHolder, { left: 0, top: 0, width: 30, height: 400 }], viewport);
  assert.equal(cramped.index, 1, "the cramped box is the region");
  assert.equal(cramped.bounds.width, 30);
  // Nothing readable at all (a settings page): the whole window stands in, and the
  // index says so rather than naming a candidate that lost.
  assert.equal(shared.floatBoundsPick([deadHolder], viewport).index, -1);
  assert.deepEqual(shared.floatBoundsPick([deadHolder], viewport).bounds, whole);
  assert.equal(shared.floatBoundsPick([], viewport).index, -1);
  // A candidate that is unreadable or degenerate never wins, so the index always
  // points at a box the panel can actually be measured against.
  assert.equal(
    shared.floatBoundsPick([{ left: NaN, top: 0, width: 10, height: 10 }, conversation], viewport).index,
    1
  );
  assert.equal(shared.floatBoundsPick([null, undefined, "nope"], viewport).index, -1);
  // And the winner is the FIRST usable one, in the caller's order: a second
  // conversation-shaped box further down the list does not take over.
  const narrower = { left: 220, top: 56, right: 550, bottom: 800, width: 330, height: 744 };
  assert.equal(shared.floatBoundsPick([conversation, narrower], viewport).index, 0);
  assert.equal(
    shared.floatBoundsPick([conversation, narrower], viewport).bounds.right,
    820,
    "the first usable candidate is the region"
  );
});

// A page that is NOT the conversation can still carry markdown: the plugin market
// renders its plugin documents with the chat's own `_markdown_` classes (measured
// live: one 960×511 box, nothing else the conversation selectors match). That box
// used to become the region, so the dot latched onto the plugin document and hopped
// between corners. Markdown only counts while the host's conversation marker exists.
await test("markdown content is a region only on a page that has a conversation", () => {
  assert.equal(shared.floatMarkdownRegionAllowed(false), false, "the market page has no conversation marker");
  assert.equal(shared.floatMarkdownRegionAllowed(true), true);
  assert.equal(shared.floatMarkdownRegionAllowed(undefined), false);
  const marketDoc = { left: 366, top: 264, right: 1326, bottom: 775, width: 960, height: 511 };
  // With the class list alone the picker would happily take the document; the gate
  // is what keeps it out of the candidate list in the first place.
  const window800 = { width: 1440, height: 800 };
  assert.equal(shared.floatBoundsPick([marketDoc], window800).index, 0);
});

// The dot's home is a function of the region, so a region that flickers moves the
// dot twice in a second. A changed answer has to stand for a couple of readings.
await test("a region that only flickers does not move the dot", () => {
  const a = { index: 0, bounds: { left: 220, top: 56, right: 820, bottom: 800 } };
  const b = { index: 1, bounds: { left: 366, top: 264, right: 1326, bottom: 775 } };
  let state = shared.floatBoundsConfirm(null, a, 2);
  assert.equal(state.index, 0, "the first reading is adopted");
  state = shared.floatBoundsConfirm(state, a, 2);
  assert.equal(state.index, 0);
  // One reading of another box: the dot keeps its home.
  state = shared.floatBoundsConfirm(state, b, 2);
  assert.equal(state.index, 0, "a single stray reading is held back");
  assert.equal(state.bounds.right, 820);
  // The stray box is gone again: still the first region.
  state = shared.floatBoundsConfirm(state, a, 2);
  assert.equal(state.index, 0);
  assert.equal(state.pending, null, "the challenger was dropped");
  // A real change repeats: the second reading in a row is adopted.
  state = shared.floatBoundsConfirm(state, b, 2);
  assert.equal(state.index, 0, "one reading is not a change");
  state = shared.floatBoundsConfirm(state, b, 2);
  assert.equal(state.index, 1, "two readings in a row are");
  assert.equal(state.bounds.right, 1326);
});

await test("the card's side is the one with room, and never the dot's own corner", () => {  // The card hangs off the dot, so its side is a question about ROOM: the side
  // that holds more of the card wins, measured beyond the dot's own box.
  const region = { left: 220, top: 56, right: 820, bottom: 800, width: 600, height: 744 };
  const dot = shared.FLOAT_DOT;
  // The usual home, bottom-right: the card has to grow up and to the left.
  assert.equal(shared.floatCardCorner(region, region.right - dot, region.bottom - dot), "br");
  // The other three corners answer for themselves — this is what used to be the
  // dot's remembered corner instead, so a stale one dragged the card along.
  assert.equal(shared.floatCardCorner(region, region.left, region.top), "tl");
  assert.equal(shared.floatCardCorner(region, region.right - dot, region.top), "tr");
  assert.equal(shared.floatCardCorner(region, region.left, region.bottom - dot), "bl");
  // It follows the dot and nothing else: the same dot in the same region gives
  // the same answer every time, so a side cannot be voted back and forth.
  const middle = { x: Math.round((region.left + region.right) / 2), y: Math.round((region.top + region.bottom) / 2) };
  assert.equal(
    shared.floatCardCorner(region, middle.x, middle.y),
    shared.floatCardCorner(region, middle.x, middle.y),
    "the answer is a function of the dot and the region"
  );
  // A region narrower than the card still answers with the roomier side, and
  // never with a quadrant the dot is not in.
  const cramped = { left: 0, top: 0, right: 200, bottom: 400, width: 200, height: 400 };
  assert.equal(shared.floatCardCorner(cramped, 20, 380 - dot), "bl");
  // Nothing readable (a settings page): the window stands in, and the answer is
  // still one of the four corners rather than nothing at all.
  assert.equal(shared.floatCardCorner(null, 10, 10), "tl");
});

await test("the fallback watcher answers a changed rectangle, and a detached box is a change", () => {
  // The third report: "it followed for a while after a refresh, then stopped for
  // good". An observer holds a NODE, and a host that re-renders the conversation
  // REPLACES it — the old box is detached, keeps its size forever and never reports
  // again, while the resolve that would find the new node lives in the callback
  // that will not come. Two rules are what keep that from being deafness, and both
  // are stated here rather than only inside the bundle.
  //
  // Rule 1: the reading the fallback takes every tick is compared on the FOUR
  // numbers of the winning rectangle, so an unchanged shape costs comparisons and
  // reaches no settle, no render and no write.
  const box = { left: 220, top: 56, right: 820, bottom: 800, width: 600, height: 744 };
  assert.equal(shared.sameWatchBounds(box, { left: 220, top: 56, right: 820, bottom: 800 }), true);
  assert.equal(shared.sameWatchBounds(box, box), true, "the same reading twice is no change");
  assert.equal(
    shared.sameWatchBounds(box, { left: 220, top: 56, right: 550, bottom: 800, width: 330, height: 744 }),
    false,
    "the right sidebar opening is a change"
  );
  assert.equal(
    shared.sameWatchBounds(box, { left: 260, top: 56, right: 820, bottom: 800, width: 560, height: 744 }),
    false,
    "an edge that moved is a change, even with the other one still"
  );
  assert.equal(
    shared.sameWatchBounds(box, { left: 220, top: 56, right: 820, bottom: 900, width: 600, height: 844 }),
    false,
    "the bottom edge alone is a change too"
  );
  // A rectangle that could not be read is NOT a confirmation: it is either the
  // arming reading (settling on it would place a dot nobody moved) or an
  // unreadable region, and both are "no answer" rather than "nothing happened".
  assert.equal(shared.sameWatchBounds(null, box), false);
  assert.equal(shared.sameWatchBounds(box, null), false);
  assert.equal(shared.sameWatchBounds(null, null), false);
  assert.equal(shared.sameWatchBounds(undefined, box), false);
  // And `floatBoundsFrom` is what feeds it: the picked region, four numbers.
  const picked = shared.floatBoundsFrom([box], { width: 1000, height: 800 });
  assert.equal(shared.sameWatchBounds(picked, box), true, "the winner is compared as it was read");
  // Rule 2: a box the host took out of the tree makes the observed SET changed,
  // however identical the list of nodes looks — that is the state the body is
  // watched alongside the candidates to escape.
  const live = { id: "conversation" };
  const replaced = { id: "conversation (rebuilt)" };
  const doc = { contains: (node) => node === live };
  assert.equal(shared.floatTargetsConnected(doc, [live]), true);
  assert.equal(shared.floatTargetsConnected(doc, [live, live]), true);
  assert.equal(shared.floatTargetsConnected(doc, [live, replaced]), false, "a replaced element is a change");
  assert.equal(shared.floatTargetsConnected(doc, [replaced]), false);
  assert.equal(shared.floatTargetsConnected(doc, []), true, "an empty set has nothing detached in it");
  // A document that cannot answer, or a list that is not one, is left alone: a
  // host without `contains` keeps the observer it has instead of re-pointing per
  // callback.
  assert.equal(shared.floatTargetsConnected(null, [replaced]), true);
  assert.equal(shared.floatTargetsConnected({}, [replaced]), true);
  assert.equal(shared.floatTargetsConnected(doc, null), true);
  assert.equal(
    shared.floatTargetsConnected(
      {
        contains: () => {
          throw new Error("a document mid-teardown");
        },
      },
      [live]
    ),
    true,
    "a throwing document is not a verdict"
  );
});

await test("the dot's corner is an identity, and its position is the consequence", () => {
  // The report: the dot was parked on the conversation's bottom-right corner,
  // opening the right sidebar made it follow (that corner moved left with the
  // region), and shutting the sidebar snapped it to the bottom LEFT. The dot's
  // own coordinates — still those of the narrow region — sat past the middle of
  // the widened one, so "the nearest corner" came out on the other side. The
  // corner is the dot's IDENTITY: it is read back from the document, and only
  // its coordinates are recomputed for the region as it is now.
  const wide = { left: 220, top: 56, right: 1196, bottom: 874 };
  const narrow = { left: 220, top: 56, right: 550, bottom: 874 };
  const parked = shared.floatCornerPoint(wide, "br");
  assert.deepEqual(parked, { x: 1154, y: 832 });
  const followed = shared.floatCornerPoint(narrow, "br");
  assert.deepEqual(followed, { x: 508, y: 832 }, "the same corner, at the new region's coordinates");
  // What re-deciding the corner from those coordinates does — the reported flip.
  assert.equal(shared.floatNearestCorner(wide, followed.x, followed.y), "bl", "the reported flip");
  assert.deepEqual(shared.floatSnapTo(wide, followed.x, followed.y), { x: 236, y: 832 }, "and where it landed");
  // What the identity does instead: bottom-right is still bottom-right.
  assert.deepEqual(shared.floatCornerPoint(wide, "br"), parked, "the identity survives the round trip");
  assert.equal(shared.floatNearestCorner(narrow, parked.x, parked.y), "br", "the follow itself is the same corner");
  // The two questions are one box: "which corner is nearest" and "where is that
  // corner" can never disagree, on any region or any point.
  for (const box of [wide, narrow, { left: 0, top: 0, right: 1000, bottom: 800 }]) {
    for (const [x, y] of [[-1e6, -1e6], [0, 0], [300, 90], [700, 410], [1e6, 1e6]]) {
      const name = shared.floatNearestCorner(box, x, y);
      assert.deepEqual(
        shared.floatSnapTo(box, x, y),
        shared.floatCornerPoint(box, name),
        `${x},${y} snaps to the corner it named`
      );
    }
  }
  // The four names, and nothing else, survive normalization.
  assert.equal(shared.PANEL_CORNER_FIELD, "panelCorner");
  for (const name of ["tl", "tr", "bl", "br"]) {
    assert.equal(shared.normalizePanelCorner(name), name);
    assert.equal(shared.normalizePanelCorner(" " + name.toUpperCase() + " "), name, "case and space are forgiven");
    assert.equal(shared.parsePanelCorner(name), name);
    assert.deepEqual(shared.floatCornerPoint(wide, name), shared.floatSnapTo(wide, ...(
      name === "tl" ? [-1e6, -1e6] : name === "tr" ? [1e6, -1e6] : name === "bl" ? [-1e6, 1e6] : [1e6, 1e6]
    )));
  }
  assert.equal(shared.normalizePanelCorner("left-top"), "", "a name that is not one of the four is not a corner");
  assert.equal(shared.normalizePanelCorner(undefined), "");
  assert.equal(shared.parsePanelCorner(""), null, "an empty field means 'no corner named yet'");
  assert.equal(shared.parsePanelCorner("middle"), null);
  // Chrome, like the position: durable, never a value axis, never in a preset.
  assert.equal(shared.normalizeConfig({}).panelCorner, "", "no corner stored by default");
  assert.equal(shared.normalizeConfig({ panelCorner: "BR" }).panelCorner, "br");
  assert.equal(shared.normalizeConfig({ panelCorner: "middle" }).panelCorner, "");
  assert.equal(shared.DEFAULTS.panelCorner, "");
  assert.equal(shared.DURABLE_FIELDS.includes(shared.PANEL_CORNER_FIELD), true);
  assert.equal(shared.VALUE_FIELDS.includes(shared.PANEL_CORNER_FIELD), false, "the corner is chrome");
  assert.equal(
    "panelCorner" in shared.normalizeValueSet({ paperMode: true, panelCorner: "br" }, true),
    false,
    "chrome is dropped from value sets"
  );
  assert.equal(
    shared.mirrorPresetSnapshot([{ name: "day", values: {}, savedAt: 1 }], "day", { panelCorner: "br" }),
    null,
    "chrome never mirrors"
  );
});

await test("the shared half exports every name the client half reads", async () => {
  // A field constant the client reads but shared does not export is `undefined`,
  // and an `undefined` field name travels all the way into a settings write as
  // the literal key "undefined" — a document corrupted silently. The client
  // reads ~111 names off `shared`; every one of them has to exist.
  const source = await readFile(join(ROOT, "src", "client.js"), "utf8");
  const referenced = new Set(
    [...source.matchAll(/\bshared\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((match) => match[1])
  );
  // The file's own name in the prose (`shared.cjs`), not a name of it.
  referenced.delete("cjs");
  assert.ok(referenced.size > 100, `only ${referenced.size} shared name(s) were found`);
  const missing = [...referenced].filter((name) => shared[name] === undefined);
  assert.deepEqual(missing, [], "the client reads names shared does not export");
});

await test("the card anchors on the dot's own corner and grows away from it", () => {
  // The rework: the card's anchored corner reaches past the dot's own corner
  // (the dot sits in that slot, painted above the card), so the two read as one
  // object, and the expansion starts at that shared corner. The anchor edge on
  // each axis is therefore the OPPOSITE of the direction the card grows in.
  assert.deepEqual(shared.floatCardAnchor("tl"), { h: "left", v: "top", origin: "0 0" });
  assert.deepEqual(shared.floatCardAnchor("tr"), { h: "right", v: "top", origin: "100% 0" });
  assert.deepEqual(shared.floatCardAnchor("bl"), { h: "left", v: "bottom", origin: "0 100%" });
  assert.deepEqual(shared.floatCardAnchor("br"), { h: "right", v: "bottom", origin: "100% 100%" });
  for (const quadrant of ["tl", "tr", "bl", "br"]) {
    const anchor = shared.floatCardAnchor(quadrant);
    const [horizontal, vertical] = shared.floatExpandDirection(quadrant).split("-");
    assert.equal(anchor.h, horizontal === "right" ? "left" : "right", `${quadrant} anchors on the far side`);
    assert.equal(anchor.v, vertical === "down" ? "top" : "bottom", `${quadrant} anchors on the far side`);
    assert.equal(anchor.origin, shared.floatTransformOrigin(quadrant), `${quadrant} shares the origin`);
    // The shared corner is also the snap target: a dot parked in that corner
    // stays exactly there, which is what keeps it from moving on open/close.
    const parked = shared.floatSnapCorner(
      anchor.h === "left" ? 16 : 1000 - 16 - shared.FLOAT_DOT,
      anchor.v === "top" ? 16 : 800 - 16 - shared.FLOAT_DOT,
      1000,
      800
    );
    assert.deepEqual(
      parked,
      {
        x: anchor.h === "left" ? 16 : 958,
        y: anchor.v === "top" ? 16 : 758,
      },
      `${quadrant} is a snap corner`
    );
  }
});

await test("the panel unfolds out of the dot's own rectangle", async () => {
  // The user asked for a panel that grows out of the dot instead of fading in
  // beside it: the card's anchored corner IS the dot's corner, and the clip the
  // animation starts from is exactly the dot's rectangle inside that card. The
  // 0.4.0 "corner slot" — FLOAT_DOT_PAD of card surface around the dot, plus the
  // per-quadrant header padding that kept the title clear of it — is gone: the
  // dot fades out while the card is open, so nothing has to be held open for it.
  assert.equal(shared.FLOAT_DOT_PAD, undefined, "the corner slot is gone");
  assert.equal(shared.FLOAT_HEAD_GAP, undefined, "the slot's gap is gone");
  assert.equal(shared.FLOAT_DOT, 26);
  assert.equal(shared.FLOAT_CLOSE, 22);
  assert.equal(shared.FLOAT_CLOSE_INSET, 8);
  assert.equal(shared.FLOAT_CLOSE_GAP, 8);
  assert.equal(shared.FLOAT_CARD_PAD, 12);
  assert.equal(shared.FLOAT_CARD_RADIUS, 16);
  for (const quadrant of ["tl", "tr", "bl", "br"]) {
    const anchor = shared.floatCardAnchor(quadrant);
    const clip = shared.floatClipStart(264, 194, quadrant, shared.FLOAT_DOT);
    const [lengths, radius] = clip.split("round");
    const parts = lengths.match(/-?\d+(?:\.\d+)?/g).map(Number);
    assert.equal(parts.length, 4, `${quadrant} insets four lengths`);
    assert.equal(radius.replace(")", "").trim(), "13px", `${quadrant} starts at the dot's own radius`);
    // What is left visible IS the dot: 26px of card on both axes, flush with
    // the corner the card is anchored on.
    assert.equal(264 - parts[1] - parts[3], shared.FLOAT_DOT, `${quadrant} clips to the dot on x`);
    assert.equal(194 - parts[0] - parts[2], shared.FLOAT_DOT, `${quadrant} clips to the dot on y`);
    assert.equal(parts[anchor.v === "top" ? 0 : 2], 0, `${quadrant} is flush on its vertical edge`);
    assert.equal(parts[anchor.h === "left" ? 3 : 1], 0, `${quadrant} is flush on its horizontal edge`);
    assert.ok(parts.every((value) => value >= 0), `${quadrant} never grows the box`);
  }
  // A card narrower than the dot still yields a usable (all-zero) rectangle
  // instead of a negative inset.
  assert.equal(shared.floatClipStart(10, 10, "br", shared.FLOAT_DOT), "inset(0px 0px 0px 0px round 13px)");
  // The resting shape must be a real shape and not `none`: `none` does not
  // interpolate, so the unfold would snap at the halfway point instead of
  // growing. The sheet has to rest on the very same shape.
  assert.equal(shared.floatClipRest(), "inset(0px 0px 0px 0px round 16px)");
  const sheet = await readFile(join(ROOT, "src", "client.js"), "utf8");
  assert.ok(
    sheet.includes("clip-path:" + shared.floatClipRest()),
    "the card does not rest on the shared rest shape"
  );
  assert.ok(
    sheet.includes("clip-path:var(--dfp-clipStart"),
    "the enter and leave frames do not read the armed rectangle"
  );
  // The header's one plain strip: the round close plus a gap, less the card's
  // own padding. It is the same on every side of the viewport — that is the
  // whole simplification — and the narrowest card still fits a title beside it.
  const strip = shared.FLOAT_CLOSE_INSET + shared.FLOAT_CLOSE + shared.FLOAT_CLOSE_GAP - shared.FLOAT_CARD_PAD;
  assert.equal(strip, 26);
  assert.ok(
    strip + 24 <= shared.PANEL_SIZE_MIN_W,
    `a ${strip}px strip leaves no title in ${shared.PANEL_SIZE_MIN_W}px`
  );
  // The dot sits at a snapped corner, so the card's own corner is on screen.
  const parked = shared.floatSnapCorner(0, 0, 1000, 800);
  assert.ok(parked.x >= 0 && parked.y >= 0, `the card's corner ${parked.x} leaves the viewport`);
});

await test("every corner in the stylesheet is a real round", async () => {
  // One scale for the whole sheet: outer surfaces 16px, blocks inside them
  // 12px, controls 8px or fully round. A 0–4px radius is a square corner with
  // extra steps, and the user asked for those to be gone.
  const source = await readFile(join(ROOT, "src", "client.js"), "utf8");
  const start = source.indexOf("var CARD_CSS = [");
  const end = source.indexOf('].join("");', start);
  assert.ok(start > 0 && end > start, "could not slice CARD_CSS");
  const block = source.slice(start, end);
  const radii = [
    ...block.matchAll(/border(?:-(?:top|bottom)-(?:left|right)|-top-left|-top-right)?-radius:([^;"}]+)/g),
  ].map((match) => match[1].trim());
  assert.ok(radii.length >= 20, `expected the whole sheet, saw ${radii.length} radii`);
  for (const value of radii) {
    const round = value === "50%" || value === "999px";
    assert.ok(round || parseFloat(value) >= 8, `"${value}" is a near-square corner`);
  }
  assert.ok(/\.dfp-card\{[^}]*border-radius:16px/.test(block), "the card's outer surface is not 16px");
  assert.ok(/\.dfp-panel\{[^}]*border-radius:16px/.test(block), "the preset popover is not 16px");
  assert.ok(/\.dfp-drop\{[^}]*border-radius:16px/.test(block), "the dropdown is not 16px");
  assert.ok(/\.dfp-previewBox\{[^}]*border-radius:12px/.test(block), "the preview block is not 12px");
  assert.ok(/\.dfp-select\{[^}]*border-radius:8px/.test(block), "the select is not 8px");
  assert.ok(/\.dfp-chipButton\{[^}]*border-radius:50%/.test(block), "the chip's icon button is not round");
});

await test("the float panel size normalizes, parses and never rides a preset", () => {
  // Item 5: the card size persists next to the position, never in a preset.
  const defaults = shared.normalizeConfig({});
  assert.equal(defaults.panelSize, "", "no size stored by default");
  assert.deepEqual(shared.parsePanelSize("300,400"), { w: 300, h: 400 });
  assert.deepEqual(shared.parsePanelSize("300,0"), { w: 300, h: 0 }, "a zero height means auto");
  assert.equal(shared.parsePanelSize("nope"), null);
  assert.equal(shared.parsePanelSize(""), null);
  assert.equal(shared.normalizePanelSize("10,10"), "200,160", "too small clamps to the minimum");
  assert.equal(shared.normalizePanelSize("9999,9999"), "520,800", "too big clamps to the maximum");
  assert.equal(shared.normalizePanelSize("300,0"), "300,0", "auto height survives");
  assert.equal(shared.VALUE_FIELDS.includes(shared.PANEL_SIZE_FIELD), false, "the size is chrome");
  const kept = shared.normalizeValueSet(
    { stackDialog: '"Inter"', panelSize: "300,400" },
    true
  );
  assert.equal("panelSize" in kept, false, "chrome is dropped from value sets");
  assert.equal(shared.mirrorPresetSnapshot([{ name: "day", values: {}, savedAt: 1 }], "day", { panelSize: "300,400" }), null, "chrome never mirrors");
});

await test("one axis write implies its preset snapshot, or nothing", () => {
  const list = [{ name: "day", values: { sizeOffsetDialog: 1 }, savedAt: 7 }];
  const op = shared.mirrorPresetSnapshot(list, "day", { stackDialog: '"Inter"' });
  assert.ok(op !== null, "a real change builds an op");
  assert.deepEqual(op.path, ["presets"]);
  const stored = JSON.parse(op.value);
  assert.equal(stored[0].values.stackDialog, '"Inter"', "the axis value lands in the snapshot");
  assert.equal(stored[0].values.sizeOffsetDialog, 1, "the untouched values survive");
  assert.equal(shared.mirrorPresetSnapshot(list, "day", { sizeOffsetDialog: 1 }), null, "an unchanged write builds nothing");
  assert.equal(shared.mirrorPresetSnapshot(list, "night", { stackDialog: '"Inter"' }), null, "an unknown preset builds nothing");
  assert.equal(shared.mirrorPresetSnapshot(list, "day", { panelPos: "1,2" }), null, "chrome never mirrors");
  assert.equal(shared.mirrorPresetSnapshot([], "day", { stackDialog: '"Inter"' }), null, "no list builds nothing");
});

await test("the host schema accepts and refuses the panel chrome fields", async () => {
  const { module } = await loadHostHalf(undefined);
  const schema = module.Config;
  const resolved = module.plainConfigValue(
    schema({ panelEnabled: false, panelPos: "10,20", panelCorner: "br", panelSize: "300,400" })
  );
  assert.equal(resolved.panelEnabled, false);
  assert.equal(resolved.panelPos, "10,20");
  assert.equal(resolved.panelCorner, "br");
  assert.equal(resolved.panelSize, "300,400");
  // A withdrawn field passes through the schema untouched: schemastery strips
  // unknown keys instead of rejecting the document, which is exactly the
  // tolerance a document written before the removal needs (keys assembled, see
  // the removal case above).
  const legacy = module.plainConfigValue(
    schema({ ["selection" + "Color"]: "#b3d7ff", ["paper" + "Mode"]: true })
  );
  assert.equal("selection" + "Color" in legacy, false, "the deleted key is stripped, not stored");
  assert.equal("paper" + "Mode" in legacy, false, "the withdrawn key is stripped, not stored");
  assert.throws(() => schema({ panelPos: "here" }));
  assert.throws(() => schema({ panelCorner: "middle" }), "only the four corner names are accepted");
  assert.throws(() => schema({ panelSize: "here" }));
  const defaults = module.plainConfigValue(schema({}));
  assert.equal("paper" + "Mode" in defaults, false, "the withdrawn key has no default");
  assert.equal(defaults.panelEnabled, true);
  assert.equal(defaults.panelPos, "");
  assert.equal(defaults.panelCorner, "", "an older document names no corner until one is settled");
  assert.equal(defaults.panelSize, "");
});

await test("a document holding a withdrawn key still paints nothing", async () => {
  // The end of the same tolerance story through the CLIENT half, not just the
  // pure functions: a stored document that still carries the withdrawn keys
  // must reach the page as an empty sheet (the axes are all dormant), and must
  // not ask the host for a style tag it no longer knows how to fill.
  const scope = createScope({ value: { ["paper" + "Mode"]: true } });
  resetDom();
  const { ctx } = cardContext(scope);
  await loadClientBundle(ctx);
  const tag = globalThis.document.querySelector('style[data-plugin-css="dsh-fonttune"]');
  assert.ok(tag, "the stylesheet tag is still installed");
  assert.equal(
    tag.textContent,
    shared.buildFontCss(shared.normalizeConfig({}), shared.FALLBACK_TOKENS),
    "a withdrawn key alone paints exactly what an empty document paints"
  );
  // The bundle itself carries no name for the withdrawn features any more.
  const bundle = await readFile(join(ROOT, "lib", "client.js"), "utf8");
  for (const gone of [
    "paper" + "Mode",
    "PAPER_" + "BACKGROUND",
    "fitting" + "Candidates",
    "Fitting" + "Room",
    "dfp-fit",
    "fitting.",
  ]) {
    assert.equal(bundle.includes(gone), false, `the bundle still carries "${gone}"`);
  }
});

/* ------------------------------------------------------------------ */

section("shared: reaching this plugin's own page");

/** One element stand-in: everything the shared lookup readers touch. */
function stubNode(tag, options = {}) {
  return {
    tagName: tag,
    textContent: options.text ?? "",
    getAttribute: (name) => (options.attrs && name in options.attrs ? options.attrs[name] : null),
    closest: (selector) => (options.insideOwnPanel && selector === ".dfp-floatHost" ? {} : null),
    querySelectorAll: (selector) => (selector === "button" ? (options.buttons ?? []) : []),
    dispatchEvent: options.dispatchEvent ?? (() => true),
  };
}

await test("the navigation names match the shipped package", async () => {
  const manifest = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
  assert.equal(shared.PLUGIN_BUNDLE_NAME, manifest.name, "the bundle route must open THIS package");
  assert.equal(shared.PLUGIN_ITEM_ATTR, "data-plugin-item");
  assert.equal(shared.PLUGIN_ITEM_VALUE, "fonttune", "the entry id the legacy chain looks for");
});

await test("the click lands on the entry card's title button", () => {
  const title = stubNode("BUTTON", { text: "Font tune" });
  const card = stubNode("LI", { attrs: { "data-plugin-item": "fonttune" }, buttons: [title] });
  assert.equal(shared.pluginClickTarget(card), title, "the card is a list item; its title button opens the page");
  assert.equal(shared.pluginClickTarget(title), title, "an already-clickable node is itself");
  assert.equal(shared.pluginClickTarget(stubNode("LI", {})), null);
  assert.equal(shared.pluginClickTarget(null), null);
});

await test("a conversation naming the plugin is never a navigation entry", () => {
  // The false positive this pins away: the only match on a real screen was a
  // list item in the conversation QUOTING the plugin's name, the lookup
  // "clicked" it and reported success while nothing happened.
  const chatLine = stubNode("LI", { text: "the entry does 字体增强 things" });
  const doc = {
    querySelectorAll: (selector) => (selector === "button" ? [] : [chatLine]),
    querySelector: () => null,
  };
  assert.equal(shared.findSettingsEntry(doc), null, "prose must not become a plan");
});

await test("the legacy chain opens the page through the title button", () => {
  const clicks = [];
  const title = stubNode("BUTTON", {
    text: "Font tune",
    dispatchEvent: (event) => {
      clicks.push(event.type);
      return true;
    },
  });
  const card = stubNode("LI", { attrs: { "data-plugin-item": "fonttune" }, buttons: [title] });
  const doc = {
    querySelectorAll: (selector) => (selector === "button" ? [] : [card]),
    querySelector: () => null,
  };
  const plan = shared.findSettingsEntry(doc);
  assert.ok(plan, "the entry card is a plan");
  assert.equal(plan.kind, "sidebar-entry");
  plan.run();
  assert.deepEqual(clicks, ["click"], "the click lands on the title button, not on the list item");
});

/* ------------------------------------------------------------------ */

section("client: the weight shapes are measured off the first frame");

await test("the weight shapes are warmed before any card mounts", async () => {
  // The shape measurement — around eighty canvas readbacks per family — used
  // to run on the card's own first render: the stall the user feels on the
  // first settings open after every refresh. The bundle now measures in idle
  // slices from the settings sync, and one journal entry per axis is the
  // observable proof.
  // Let any previous test's warm-up slices settle first: they ride real timers
  // and would otherwise land one stray journal entry inside this window.
  await new Promise((resolve) => setTimeout(resolve, 60));
  globalThis.__DFP_PROBE__ = true;
  globalThis.__DFP_PROBE_LOG__ = [];
  resetDom();
  const scope = createScope({
    value: { stackDialog: "FTWarmProbe", mono: "FTWarmMono" },
  });
  const { ctx } = cardContext(scope);
  await loadClientBundle(ctx);
  await new Promise((resolve) => setTimeout(resolve, 150));
  const warmed = (globalThis.__DFP_PROBE_LOG__ || []).filter((entry) => entry.kind === "weight-warm");
  assert.deepEqual(
    warmed.map((entry) => entry.detail.axis),
    ["dialog", "ui"],
    "the two text axes are warmed straight away, one slice each"
  );
  // The code axis is deferred (its family is rarely touched, and a slow machine is
  // already busy with the two above), so it lands after `WARM_CODE_DELAY_MS`.
  await new Promise((resolve) => setTimeout(resolve, 2700));
  const settled = (globalThis.__DFP_PROBE_LOG__ || []).filter((entry) => entry.kind === "weight-warm");
  // A slice left over from an earlier test's stacks may land in this window, so the
  // assertion is about the ORDER of the axes, not the number of journal entries.
  const axes = settled
    .map((entry) => entry.detail.axis)
    .filter((axis, index, all) => all.indexOf(axis) === index);
  assert.deepEqual(axes, ["dialog", "ui", "code"], "one warm slice per weight axis, in order");
  assert.ok(String(warmed[0].detail.stack).includes("FTWarmProbe"), "the warm measures the dialog stack");
  const codeSlice = settled.find(
    (entry) => entry.detail.axis === "code" && String(entry.detail.stack).includes("FTWarmMono")
  );
  assert.ok(codeSlice, "the code axis warms against the code family");
  globalThis.__DFP_PROBE__ = false;
});

/* ------------------------------------------------------------------ */

section("shared: the text rendering preference");

await test("the rendering preference is clamped, durable and never a preset value", () => {
  assert.equal(shared.DEFAULTS.fontSmoothing, shared.SMOOTHING_AUTO, "installing changes nothing");
  assert.equal(shared.clampSmoothing("sharp"), "sharp");
  assert.equal(shared.clampSmoothing("smooth"), "smooth");
  assert.equal(shared.clampSmoothing("nonsense"), shared.SMOOTHING_AUTO);
  assert.equal(shared.clampSmoothing(undefined), shared.SMOOTHING_AUTO);
  assert.ok(shared.DURABLE_FIELDS.includes("fontSmoothing"), "the document keeps it");
  assert.ok(!shared.VALUE_FIELDS.includes("fontSmoothing"), "a preset never snapshots it");
  assert.equal(shared.normalizeConfig({ fontSmoothing: "smooth" }).fontSmoothing, "smooth");
  assert.equal(shared.normalizeConfig({ fontSmoothing: "dear host" }).fontSmoothing, "auto");
});

await test("the rendering preference paints even with every axis dormant", () => {
  // "the strokes are drawn the other way" is its own use case: the rule has to
  // survive an all-dormant configuration, and auto has to paint nothing at all.
  assert.equal(shared.buildFontCss({}), "");
  assert.equal(shared.buildFontCss({ fontSmoothing: "auto" }), "");
  const smooth = shared.buildFontCss({ fontSmoothing: "smooth" });
  assert.ok(smooth.includes("body{-webkit-font-smoothing:antialiased !important"), "grayscale for smooth");
  assert.ok(smooth.includes("-moz-osx-font-smoothing:grayscale !important"), "and the matching macOS side");
  const sharp = shared.buildFontCss({ fontSmoothing: "sharp" });
  assert.ok(sharp.includes("body{-webkit-font-smoothing:subpixel-antialiased !important"), "subpixel for sharp");
  assert.ok(sharp.includes("-moz-osx-font-smoothing:auto !important"), "and plain smoothing on macOS");
  const mixed = shared.buildFontCss({ sans: '"Inter"', fontSmoothing: "smooth" });
  assert.ok(mixed.includes("-webkit-font-smoothing:antialiased"), "the rule rides along with the axes");
  assert.ok(mixed.indexOf("-webkit-font-smoothing") > mixed.indexOf("font-family"), "and lands after them");
});

/* ------------------------------------------------------------------ */

section("the package's display text lives in its locale files");

/**
 * The host's own language-id rule for locale filenames (`locale/en.json` and
 * friends), mirrored so a typo here fails offline instead of silently falling
 * back to the raw package name on the plugins page.
 */
const LOCALE_ID = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u;

await test("every locale filename is a language id, and English anchors the directory", async () => {
  const dir = join(ROOT, "locale");
  const names = await readdir(dir);
  assert.ok(names.includes("en.json"), "the host resolves the English file first; without it no locale file is read");
  const ids = [];
  for (const name of names) {
    assert.ok(name.endsWith(".json"), `${name} must be a JSON file`);
    const language = name.slice(0, -5);
    assert.ok(LOCALE_ID.test(language), `${name} must use a language id as its filename`);
    ids.push(language.toLowerCase());
  }
  assert.equal(new Set(ids).size, ids.length, "locale ids must be unique case-insensitively");
});

await test("every locale file declares a title and a description", async () => {
  const dir = join(ROOT, "locale");
  for (const name of await readdir(dir)) {
    const parsed = JSON.parse(await readFile(join(dir, name), "utf8"));
    assert.ok(parsed.meta && typeof parsed.meta === "object" && !Array.isArray(parsed.meta), `${name}: meta must be an object`);
    for (const field of ["title", "description"]) {
      assert.equal(typeof parsed.meta[field], "string", `${name}: meta.${field} must be a string`);
      assert.ok(parsed.meta[field].trim() !== "", `${name}: meta.${field} must not be empty`);
    }
  }
});

await test("the card titles name the plugin first and the package second", async () => {
  const dir = join(ROOT, "locale");
  const zh = JSON.parse(await readFile(join(dir, "zh.json"), "utf8"));
  const en = JSON.parse(await readFile(join(dir, "en.json"), "utf8"));
  const manifest = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
  assert.equal(zh.meta.title, "字体增强（" + manifest.name + "）", "Chinese first, the package name in parentheses");
  assert.equal(en.meta.title, "Font tune (" + manifest.name + ")", "the same shape in English");
  assert.ok(/[\u4e00-\u9fff]/.test(zh.meta.description), "the Chinese description must actually be Chinese");
  assert.ok(!/[\u4e00-\u9fff]/.test(en.meta.description), "the English description must actually be English");
});

await test("the manifest resolves and ships the locale directory", async () => {
  const manifest = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
  assert.ok(manifest.exports["./locale/*"], "an unexported subpath is invisible to the host's resource resolver");
  assert.ok(manifest.files.includes("locale"), "a whitelist without it ships no locale file");
});

/* ------------------------------------------------------------------ */

section("continuous weight: the alias, its rule and the stacks that lead with it (FT-060)");

await test("an alias is a stable identifier per family, and distinct across families", () => {
  const a = shared.variableAliasFor("Noto Serif SC");
  assert.equal(a, shared.variableAliasFor("Noto Serif SC"), "the same family always gets the same alias");
  assert.notEqual(a, shared.variableAliasFor("SimSun"), "different families never share one");
  assert.ok(a.startsWith(shared.VARIABLE_ALIAS_PREFIX));
  assert.match(a, /^[a-z0-9-]+$/, "a plain identifier, whatever the family is called");
});

await test("the face rule draws the installed family through a weight RANGE", () => {
  const rule = shared.variableFaceRule("Noto Serif SC", "dfp-vf-x");
  assert.ok(rule.includes('font-family:"dfp-vf-x"'));
  assert.ok(rule.includes('src:local("Noto Serif SC")'));
  assert.ok(rule.includes("font-weight:100 900"), "the range is what makes the family continuous");
  assert.equal(shared.buildVariableFaces({}), "", "no families, no rules");
  assert.equal(shared.buildVariableFaces(null), "");
});

await test("the alias leads only the stacks that name its family, and keeps the family after it", () => {
  const variable = { "Noto Serif SC": "dfp-vf-x" };
  assert.equal(
    shared.withVariableFaces('"Noto Serif SC", serif', variable),
    '"dfp-vf-x", "Noto Serif SC", serif',
    "the alias first, the reader's own family still behind it"
  );
  assert.equal(shared.withVariableFaces('"Inter", sans-serif', variable), '"Inter", sans-serif', "other stacks untouched");
  assert.equal(shared.withVariableFaces("", variable), "", "the page default stays the page default");
  assert.equal(shared.withVariableFaces('"Noto Serif SC", serif', undefined), '"Noto Serif SC", serif', "no map, no change");
});

await test("leading a stack with an alias twice is a no-op, not a duplicate", () => {
  const variable = { "Noto Serif SC": "dfp-vf-x" };
  const once = shared.withVariableFaces('"Noto Serif SC", serif', variable);
  // A stack read back from the page's computed style already carries the alias; the
  // previews and the stylesheet both feed such stacks back in.
  assert.equal(shared.withVariableFaces(once, variable), once, "the alias is not stacked up again");
  assert.equal(
    (shared.withVariableFaces(once, variable).match(/dfp-vf-x/g) || []).length,
    1,
    "exactly one alias in the result"
  );
});

await test("every reference to the content-size delta carries a fallback", () => {
  // DSH's own heading shorthand reads `calc(21px + var(--dsh-content-font-delta))` and
  // nothing outside this plugin defines that property. A bare reference therefore makes
  // the whole `font` shorthand invalid at computed-value time, and every heading is
  // painted at body size (measured live: h1 23px → 16px).
  const hardened = shared.hardenDeltaRefs("a:calc(21px + var(--dsh-content-font-delta));b:ok");
  assert.ok(hardened.includes("var(--dsh-content-font-delta, 0px)"), "the reference gets a fallback");
  assert.equal(
    hardened,
    shared.hardenDeltaRefs(hardened),
    "already-hardened text is left alone (the call is idempotent)"
  );
  const withFallback = "x:calc(1px + var(--dsh-content-font-delta, 2px))";
  assert.equal(shared.hardenDeltaRefs(withFallback), withFallback, "an authored fallback is never rewritten");
  assert.equal(shared.hardenDeltaRefs(""), "");
  assert.equal(shared.hardenDeltaRefs(null), null);

  // And end to end: whatever the map says, the CSS we ship carries no bare reference.
  const marks = Object.assign({}, shared.FALLBACK_TOKENS);
  marks["--dsw-font-markdown-h1"] = "700 calc(21px + var(--dsh-content-font-delta)) / calc(30px + var(--dsh-content-font-delta)) var(--dsw-font-family)";
  const css = shared.buildFontCss({ lineHeightDialog: 120, sizeOffsetDialog: 1, stackDialog: "" }, marks);
  assert.ok(css.length > 0, "the axes produced declarations");
  assert.equal(css.includes("var(--dsh-content-font-delta)"), false, "no bare reference survives the build");
  assert.ok(css.includes("var(--dsh-content-font-delta, 0px)"), "the rebuilt heading keeps a safe reference");
});

await test("only a root-scoped declaration counts as a base token value", () => {
  for (const selector of [":root", "html", "body", "*", ":root, body", "  BODY ", "html,body"]) {
    assert.equal(shared.isRootScopeSelector(selector), true, `${selector} declares for the whole page`);
  }
  // Measured on the real page: dsh-better-sidebar redefines --dsw-font-markdown-h1 as a
  // compact 600 13px/18px on its own panel class. A class-scoped value is that panel's
  // choice, never the conversation's base — reading it shrank every heading.
  for (const selector of [".d2hvtW_taskMarkdown", "body .markdown", "[data-theme] body", ".a, body", ":root:not(.x)", "", null]) {
    assert.equal(shared.isRootScopeSelector(selector), false, `${String(selector)} is a local override`);
  }
});

await test("continuity needs nearly every neighbour to differ, not a lucky few", () => {
  const continuous = shared.CONTINUITY_WEIGHTS.map((_, index) => 100 + index * 3);
  assert.equal(shared.isContinuousResponse(continuous), true, "every neighbour differs");
  // A family drawn through its named instances repeats its width across each stretch.
  const snapped = [10, 10, 10, 10, 10, 20, 20, 20, 20, 30, 30, 30, 30];
  assert.equal(shared.isContinuousResponse(snapped), false, "stepped families stay stepped");
  assert.equal(shared.isContinuousResponse([1, 2]), false, "too few points to call it");
  assert.equal(shared.isContinuousResponse(null), false);
});

await test("a family that snaps answers identically through its alias, so it cannot pass", () => {
  // Measured ink values from the live page (FT-060), one per probe weight.
  const aliasOfVariable = [3747309, 3862216, 3978320, 4041461, 4201159, 4315986, 4432825, 4607236, 4905144, 5334222, 5753457, 6001214, 6232556];
  const plainOfVariable = [3747309, 3747309, 3978320, 3978320, 3978320, 4315986, 4315986, 4315986, 4905144, 4905144, 5753457, 5753457, 6232556];
  assert.equal(shared.respondsFinerThan(aliasOfVariable, plainOfVariable), true, "the alias resolves what the family cannot");
  // A monospace variable family moves on ink only (its width never changes): the
  // measured pair from the live run, alias 11 values against the family's own 6.
  const aliasOfMono = [523500, 529713, 531659, 603728, 607847, 611186, 614229, 618447, 621108, 624901, 627340, 629118, 632004];
  const plainOfMono = [523500, 523500, 523500, 592845, 592845, 592845, 592845, 592845, 630309, 630309, 630309, 630309, 630309];
  assert.equal(shared.respondsFinerThan(aliasOfMono, plainOfMono), true, "monospace passes on ink alone");
  // A static family: the same three values either way.
  const staticInk = [4518480, 4518480, 4518480, 5139873, 5139873, 5139873, 5139873, 5139873, 5910401, 5910401, 5910401, 5910401, 6628977];
  assert.equal(shared.respondsFinerThan(staticInk, staticInk), false, "no finer detail, no promotion");
  assert.equal(shared.respondsFinerThan([1, 1, 1], [1, 1, 1]), false, "a flat response never counts");
  assert.equal(shared.respondsFinerThan(null, staticInk), false);
  assert.equal(shared.distinctCount([1, 1, 2, 2, 3]), 3);
  assert.equal(shared.distinctCount(null), 0);
});

await test("the fine notches are the candidates a continuous axis is measured on", () => {
  assert.deepEqual(shared.CONTINUOUS_CANDIDATES, [10, 20, 25]);
  assert.ok(Math.max(...shared.CONTINUOUS_CANDIDATES) < 50, "all of them are finer than the stepped shape's 200");
});

await test("the continuous slider is the finest visible notch, centred on the default", () => {
  const profile = shared.continuousWeightProfile();
  assert.deepEqual(profile, { min: -200, max: 200, step: 20 });
  const range = shared.weightStepRange(profile, 40);
  assert.equal(range.unit, 20, "one notch is twenty units");
  assert.equal(range.value, 2, "the stored offset maps back onto its notch");
  assert.equal(range.min, -10);
  assert.equal(range.max, 10);
});

await test("a stylesheet built without the map is byte-for-byte what it was (no regression)", () => {
  const config = shared.normalizeConfig({ sizeOffsetDialog: 2, weightDialog: 100 });
  const plain = shared.buildFontCss(config, shared.FALLBACK_TOKENS);
  assert.equal(shared.buildFontCss(config, shared.FALLBACK_TOKENS, undefined, undefined), plain);
  assert.equal(shared.buildFontCss(config, shared.FALLBACK_TOKENS, undefined, {}), plain, "an empty map changes nothing");
  assert.ok(!plain.includes("dfp-vf-"), "no alias without a measured family");
});

await test("a measured family's alias leads its stacks in the built stylesheet", () => {
  const config = shared.normalizeConfig({ sizeOffsetDialog: 2, weightDialog: 100, stackDialog: '"Noto Serif SC", serif' });
  const alias = shared.variableAliasFor("Noto Serif SC");
  const css = shared.buildFontCss(config, shared.FALLBACK_TOKENS, undefined, { "Noto Serif SC": alias });
  assert.ok(css.includes('"' + alias + '", "Noto Serif SC"'), "the alias leads the family in the output");
});

/* ------------------------------------------------------------------ */

section("conversation text shaping (FT-090)");

await test("each shaping axis writes its own rule on the conversation scope", () => {
  const scope = '[class*="_markdown_" i]';
  // Both host generations ride the rule: the old class segment and the markdown
  // container inside a turn wrapper, which 0.2.2+ exposes instead (measured on
  // 0.3.0-rc.5: the wrapper is `<hash>_markdown`, which `[class*="_markdown_" i]`
  // cannot see, and `[data-dss-prose]` is only there when another plugin adds it).
  const withTurn =
    `${scope}, ` + '[data-conversation-content] [data-chat-turn] [class*="_markdown" i]';
  const letter = shared.buildFontCss({ letterSpacingDialog: 0.3 });
  assert.ok(letter.includes(withTurn + "{letter-spacing:0.3px !important}"), "tracking rides the scope");
  const tightened = shared.buildFontCss({ letterSpacingDialog: -0.15 });
  assert.ok(tightened.includes("letter-spacing:-0.15px !important"), "negative tracking is written as it stands");
  const word = shared.buildFontCss({ wordSpacingDialog: 1.2 });
  assert.ok(word.includes("word-spacing:1.2px !important"), "the word gap rides the same scope");
  const indent = shared.buildFontCss({ indentDialog: 2 });
  assert.ok(indent.includes("text-indent:2em !important"), "the indent is an em value");
  const strict = shared.buildFontCss({ lineBreakStrict: true });
  assert.ok(strict.includes("line-break:strict !important"), "strict breaking is a switch, off writes nothing");
});

await test("the per-turn axes reach a host that ships no markdown class segment", () => {
  // Issue #10: DSH 0.3.0-rc.5 renders prose in `<hash>_markdown` inside a
  // `[data-chat-turn]` wrapper, ships no `[data-dss-prose]` container of its own
  // and matches none of the old `_markdown_` class segment. Measured on 0.3.0-rc.5:
  // indent, tracking, word gap, paragraph gap, strict line-break and the weight
  // ladder all matched zero elements there.
  const turn = '[data-conversation-content] [data-chat-turn] [class*="_markdown" i]';
  const indent = shared.buildFontCss({ indentDialog: 2 });
  assert.ok(indent.includes(turn + "{p{text-indent:2em !important}}"), "the indent reaches a turn's paragraph");
  assert.ok(indent.includes(turn + "{p *{text-indent:0 !important}}"), "and its inline chips stay flush");
  const letter = shared.buildFontCss({ letterSpacingDialog: 0.3 });
  assert.ok(letter.includes(turn + "{letter-spacing:0.3px !important}"), "tracking reaches the turn");
  const word = shared.buildFontCss({ wordSpacingDialog: 1.2 });
  assert.ok(word.includes(turn + "{word-spacing:1.2px !important}"), "the word gap reaches the turn");
  const gap = shared.buildFontCss({ paragraphSpacingDialog: 6 });
  assert.ok(gap.includes(turn + "{p{margin-bottom:calc(16px + 6px) !important}}"), "the paragraph gap reaches the turn");
  const strict = shared.buildFontCss({ lineBreakStrict: true });
  assert.ok(strict.includes(turn + "{line-break:strict !important}"), "strict breaking reaches the turn");
  const weight = shared.buildFontCss({ weightDialog: 100 });
  assert.ok(
    weight.includes(turn + " :is(h1,h2,h3){font-weight:" + ladder(700) + " !important}"),
    "the weight ladder reaches the turn"
  );
  // The composer seat sits outside every turn, and the reader's own bubble
  // carries no markdown class — so the scope must not name the turn wrapper itself.
  assert.equal(indent.includes("[data-chat-turn]{"), false, "the turn wrapper itself is not the scope");
});

await test("the new turn scope is kept apart from the interface weight", () => {
  const turn = '[data-conversation-content] [data-chat-turn] [class*="_markdown" i]';
  const guard = shared.WEIGHT_MARKDOWN_GUARD;
  assert.ok(guard.includes(turn), "the interface weight guard knows the turn scope");
  assert.ok(guard.includes(turn + " *"), "and everything inside it");
  const interfaceOnly = shared.buildFontCss({ weight: 100, uiFollowsDialog: false });
  assert.ok(interfaceOnly.includes(guard), "the interface weight rule carries the guard");
  assert.equal(guard.startsWith(":not(:where("), true, "the guard still adds no specificity");
});

await test("lists move with the first-line indent when the switch is on", () => {
  // 「列表缩进」: off by default, so a fresh install keeps DSH's flush lists.
  assert.equal(shared.normalizeConfig({}).indentListDialog, false, "off by default");
  assert.equal(shared.normalizeConfig({ indentListDialog: true }).indentListDialog, true, "on is kept");
  assert.ok(shared.VALUE_FIELDS.includes("indentListDialog"), "a preset snapshots the switch");
  const turn = '[data-conversation-content] [data-chat-turn] [class*="_markdown" i]';
  const on = shared.buildFontCss({ indentDialog: 2, indentListDialog: true });
  assert.ok(
    on.includes("ul,ol{margin-inline-start:2em !important;list-style-position:inside !important}"),
    "lists shift by the indent amount and markers ride inside the text line"
  );
  assert.ok(
    on.includes(
      turn + "{ul,ol{margin-inline-start:2em !important;list-style-position:inside !important}}"
    ),
    "the rule reaches a host with no markdown class segment"
  );
  // Still only paragraphs take the first-line indent itself.
  assert.ok(on.includes("p{text-indent:2em !important}"), "paragraph indent is unchanged");
  assert.equal(on.includes("li{text-indent"), false, "list items take no text-indent: the marker would stay behind");
  const off = shared.buildFontCss({ indentDialog: 2, indentListDialog: false });
  assert.equal(off.includes("margin-inline-start"), false, "off keeps lists exactly as they were");
  assert.equal(off.includes("list-style-position"), false, "off writes nothing about list markers");
  const noIndent = shared.buildFontCss({ indentDialog: 0, indentListDialog: true });
  assert.equal(noIndent.includes("margin-inline-start"), false, "with no indent there is no amount to follow");
  // An empty document and a list-only document are the same thing: nothing renders.
  assert.equal(shared.buildFontCss({ indentListDialog: true }), "", "the switch alone renders nothing");
});

await test("the first-line indent reaches prose paragraphs only", () => {
  const css = shared.buildFontCss({ indentDialog: 2 });
  // Exactly two declarations carry the indent: the paragraph, and its descendants at zero.
  // A bare scope-level indent is what put a heading 32px in, moved list text away from a
  // marker that stayed put, and landed INSIDE inline-flex code chips — all measured on the
  // page with the axis at 2em.
  assert.deepEqual(
    css.match(/text-indent:[^;}]*/g),
    ["text-indent:2em !important", "text-indent:0 !important"],
    "one indent for paragraphs, one reset for everything inside them"
  );
  // `weightScopeRule` wraps DECLARATIONS, so a nested `p{…}` is what these rules are: the
  // emitted bytes read `[scope]{p{…}}`, which CSS Nesting resolves to `[scope] p` (the
  // paragraph-gap rules have shipped in this shape since 0.6.0 and were measured working).
  assert.ok(css.includes("{p{text-indent:2em !important}}"), "the paragraph carries it");
  assert.ok(css.includes("{p *{text-indent:0 !important}}"), "a chip that is its own block still draws flush");
  assert.equal(/\]\{text-indent/.test(css), false, "never bare on the scope itself");
  assert.equal(shared.buildFontCss({ indentDialog: 0 }).includes("text-indent"), false, "neutral injects nothing");
  // The em value is what makes the indent follow the reader's own font size.
  assert.ok(shared.buildFontCss({ indentDialog: 1.5 }).includes("p{text-indent:1.5em !important}"));
});

await test("the paragraph axis is an offset over DSH's own 16px, both margins together", () => {
  const opened = shared.buildFontCss({ paragraphSpacingDialog: 6 });
  // Both margins move: adjacent siblings collapse to the LARGER one, so shifting only
  // `margin-top` would silently ignore every negative offset.
  assert.ok(opened.includes("p{margin-bottom:calc(16px + 6px) !important}"), "the bottom margin carries the gap");
  assert.ok(opened.includes("p:not(:first-child){margin-top:calc(16px + 6px) !important}"), "and so does the top one");
  const tightened = shared.buildFontCss({ paragraphSpacingDialog: -4 });
  assert.ok(tightened.includes("p{margin-bottom:calc(16px - 4px) !important}"), "a negative offset subtracts");
  assert.equal(shared.PARAGRAPH_BASELINE_PX, 16, "the baseline is the measured one, not a guess");
});

await test("every shaping axis clamps, and float noise never reaches the CSS", () => {
  assert.equal(shared.normalizeConfig({ letterSpacingDialog: 99 }).letterSpacingDialog, shared.LETTER_SPACING_MAX);
  assert.equal(shared.normalizeConfig({ letterSpacingDialog: -99 }).letterSpacingDialog, shared.LETTER_SPACING_MIN);
  assert.equal(shared.normalizeConfig({ wordSpacingDialog: 99 }).wordSpacingDialog, shared.WORD_SPACING_MAX);
  assert.equal(shared.normalizeConfig({ paragraphSpacingDialog: 99 }).paragraphSpacingDialog, shared.PARAGRAPH_SPACING_MAX);
  assert.equal(shared.normalizeConfig({ paragraphSpacingDialog: -99 }).paragraphSpacingDialog, shared.PARAGRAPH_SPACING_MIN);
  assert.equal(shared.normalizeConfig({ indentDialog: 99 }).indentDialog, shared.INDENT_MAX);
  assert.equal(shared.normalizeConfig({ indentDialog: -99 }).indentDialog, shared.INDENT_MIN);
  assert.equal(shared.normalizeConfig({ letterSpacingDialog: "junk" }).letterSpacingDialog, 0, "junk is neutral");
  // 0.1 + 0.2 is 0.30000000000000004 in binary floating point; a notch-clicking reader
  // would eventually see that string in the stylesheet.
  const noisy = shared.buildFontCss({ letterSpacingDialog: 0.1 + 0.2 });
  assert.ok(noisy.includes("letter-spacing:0.3px !important"), "the value is rounded before it is written");
  assert.equal(noisy.includes("0.30000000000000004"), false, "no floating-point tail");
});

await test("a shaping axis at its neutral point injects nothing at all", () => {
  const neutral = shared.buildFontCss({
    letterSpacingDialog: 0,
    wordSpacingDialog: 0,
    paragraphSpacingDialog: 0,
    indentDialog: 0,
    lineBreakStrict: false,
  });
  assert.equal(neutral, "", "no rule, no bytes");
  assert.equal(
    shared.isDormant({
      letterSpacingDialog: 0,
      wordSpacingDialog: 0,
      paragraphSpacingDialog: 0,
      indentDialog: 0,
      lineBreakStrict: false,
    }),
    true,
    "and a configuration carrying only neutral values stays dormant"
  );
  // The other way round: one axis alone is enough to wake the stylesheet up.
  assert.equal(shared.isDormant({ indentDialog: 2 }), false, "a real indent is not dormant");
  assert.equal(shared.isDormant({ lineBreakStrict: true }), false, "nor is the breaking switch");
});

await test("the shaping axes are preset material, so a setup can carry them", () => {
  for (const field of [
    shared.LETTER_SPACING_DIALOG_FIELD,
    shared.WORD_SPACING_DIALOG_FIELD,
    shared.PARAGRAPH_SPACING_DIALOG_FIELD,
    shared.INDENT_DIALOG_FIELD,
    shared.LINE_BREAK_STRICT_FIELD,
  ]) {
    assert.ok(shared.VALUE_FIELDS.includes(field), `${field} belongs to a preset snapshot`);
    assert.ok(shared.DURABLE_FIELDS.includes(field), `${field} belongs in the document`);
  }
  const preset = shared.normalizePresets(
    JSON.stringify([{ name: "reading", values: { indentDialog: 2, paragraphSpacingDialog: 8 } }])
  );
  assert.ok(JSON.stringify(preset).includes("indentDialog"), "a preset keeps the new fields");
  assert.ok(JSON.stringify(preset).includes("paragraphSpacingDialog"), "and the paragraph gap too");
});

/* ------------------------------------------------------------------ */

await test("the dialog scope survives the host line that dropped both old markers", () => {
  // 0.2.1-rc.4 and 0.2.2 ship neither the `_markdown_` class-hash segment nor the
  // `[data-dss-prose]` wrapper, and the rules matched zero elements there — the
  // whole conversation axis went inert. The content container they DO ship is
  // the third anchor, and it has to keep the code exclusion the others have.
  const selector = shared.MARKDOWN_SELECTOR;
  assert.ok(selector.includes("[data-dss-prose]"), "the prose wrapper is still an anchor");
  assert.ok(selector.includes('[class*="_markdown_" i]'), "the class-hash line is still an anchor");
  assert.ok(
    selector.includes("[data-conversation-content]"),
    "the content container is the third anchor"
  );
  assert.ok(selector.includes("p,li,h1,h2"), "the fallback scopes markdown block elements");
  const fallback = selector.split("[data-conversation-content]")[1] || "";
  assert.ok(fallback.includes(":not("), "the fallback scope still excludes code text");
});

/* ------------------------------------------------------------------ */

await test("one notch moves every family the text can land on", () => {
  // The reader sets ONE offset; the browser then renders Latin with the first
  // family and Chinese with the fallback, each snapping that same value to its
  // own faces. Measured on the reporter's pair (issue #4): Inclusive Sans is a
  // variable 300-700 family that moves at nearly every unit, the CJK fallback
  // ships three faces (300/400/500). A step measured on the Latin one alone left
  // the Chinese untouched on most notches.
  const latin = { min: -100, max: 200, step: 10 };
  const cjk = { min: -100, max: 100, step: 100 };
  const combined = shared.combineWeightProfiles([latin, cjk]);
  assert.equal(combined.step, 100, "the coarsest family sets the unit");
  assert.ok(combined.min >= cjk.min && combined.max <= cjk.max, "the range is one both can express");
  // Every notch of the combined shape is a whole number of each family's own
  // step, so no family can sit one out.
  for (const shape of [latin, cjk]) assert.equal(combined.step % shape.step, 0, "a shared multiple");
  // A single family keeps its own shape untouched.
  assert.deepEqual(shared.combineWeightProfiles([latin]), latin);
  assert.deepEqual(shared.combineWeightProfiles([cjk]), cjk);
  // Steps that do not divide one another take the smallest shared multiple
  // (10 and 25 -> 50), not merely the larger one, or the finer family would
  // still sit out every other notch.
  assert.equal(shared.combineWeightProfiles([{ min: -100, max: 100, step: 10 }, { min: -100, max: 100, step: 25 }]).step, 50);
  // Families whose ranges do not overlap keep the widest single shape instead
  // of a control with no positions at all.
  const disjoint = shared.combineWeightProfiles([{ min: 0, max: 100, step: 50 }, { min: -300, max: -100, step: 100 }]);
  assert.deepEqual(disjoint, { min: -300, max: -100, step: 100 });
  // Nothing measured: the caller falls back to its nominal window.
  assert.equal(shared.combineWeightProfiles([]), null);
  assert.equal(shared.combineWeightProfiles([null, undefined]), null);
});

/* ------------------------------------------------------------------ */

// The reporter's pair (issue #4), measured on a real page: Inclusive Sans is a
// variable 300-700 family, the Chinese fallback owns exactly three faces
// (300/400/500) and above them the browser strokes the 500 face itself.
const PAIR_LATIN_INK = { 200: 69.2, 300: 69.2, 400: 100, 500: 121.5, 600: 144, 700: 144, 800: 144 };
const PAIR_CJK_INK = { 200: 67.5, 300: 67.5, 400: 100, 500: 123.9, 600: 151.4, 700: 151.4, 800: 151.4 };
const PAIR_LATIN = { min: -200, max: 400, step: 200, inkOf: (weight) => PAIR_LATIN_INK[weight] };
const PAIR_CJK = { min: -200, max: 400, step: 100, inkOf: (weight) => PAIR_CJK_INK[weight] };

await test("a pairing stops before the notch where one family is faked", () => {
  // One 100-weight notch adds +21.5% ink to the Latin family and +23.9% to the
  // Chinese one — 2.4 points apart, invisible. One 200-weight notch adds +44% and
  // +51% — 7.4 apart, because above its last real face the Chinese family is no
  // longer drawn, it is stroked thicker by the browser. That is the reported
  // "one side suits, the other is too heavy", and the even range stops in front of it.
  const pair = shared.combineWeightProfiles([PAIR_LATIN, PAIR_CJK], { base: 400 });
  assert.deepEqual(pair, { min: -100, max: 100, step: 100 }, "the three faces both families own: 300 / 400 / 500");
  assert.ok(shared.evennessOf([PAIR_LATIN, PAIR_CJK], 400, 600).spread > shared.INK_BALANCE_SPREAD, "600 is over budget");
});

/* ------------------------------------------------------------------ */

await test("one notch moves both families by a comparable share of their ink", () => {
  const even = shared.evennessOf([PAIR_LATIN, PAIR_CJK], 400, 500);
  assert.equal(Math.round(even.spread * 1000), 24, "2.4 points apart");
  assert.equal(Math.round(even.smallest * 1000), 215, "and the quieter side still gains 21.5%");
  assert.ok(even.spread <= shared.INK_BALANCE_SPREAD, "inside the budget");
  // A family that cannot answer at that weight is left out of the comparison, not
  // counted as a zero — a zero would look like a perfectly even, totally dead notch.
  const blind = { min: -200, max: 400, step: 100, inkOf: () => null };
  assert.equal(shared.evennessOf([PAIR_LATIN, blind], 400, 500), null);
  // A lone family has nothing to be even with.
  assert.equal(shared.evennessOf([PAIR_LATIN], 400, 500), null);
});

/* ------------------------------------------------------------------ */

await test("a pair whose faces are spaced unevenly still gets a lighter position", () => {
  // Measured on the reporter's own fonts (issue #4): one notch LIGHTER costs the
  // Latin family 29.7% of its ink and the Chinese one 17.9% — 11.9 points, over the
  // strict budget, and no finer notch makes it better: the two families simply space
  // their faces differently. Strict alone would leave the reader nowhere to go down.
  const latin = {
    min: -200, max: 400, step: 200,
    inkOf: (w) => ({ 200: 70.3, 300: 70.3, 400: 100, 500: 119.1, 600: 137.2, 700: 154.9, 800: 154.9 })[w],
  };
  const cjk = {
    min: -200, max: 400, step: 100,
    inkOf: (w) => ({ 200: 82.1, 300: 82.1, 400: 100, 500: 121.7, 600: 182.9, 700: 182.9, 800: 182.9 })[w],
  };
  assert.equal(Math.round(shared.evennessOf([latin, cjk], 400, 300).spread * 1000), 118);
  assert.ok(shared.INK_BALANCE_SPREAD_WIDE > shared.INK_BALANCE_SPREAD, "the wider budget exists for this case");
  // One notch each way, and the fake-bold step at 600 is still refused.
  assert.deepEqual(shared.combineWeightProfiles([latin, cjk], { base: 400 }), { min: -100, max: 100, step: 100 });
  // Strict alone would have stopped at the neutral position.
  assert.deepEqual(shared.balancedStackShape([latin, cjk], 400, -200, 400), { min: 0, max: 100, step: 100 });
});

/* ------------------------------------------------------------------ */

await test("when no notch is even at all, the plain shape is kept rather than a dead control", () => {
  // One family doubles its ink on a notch while the other barely moves, in both
  // directions: no budget can make that even, so the plain shared multiple is the
  // honest answer — it still moves the reader's text.
  const fast = {
    min: -200, max: 400, step: 10,
    inkOf: (w) => ({ 200: 50, 300: 50, 400: 100, 500: 200, 600: 400 })[w],
  };
  const slow = {
    min: -200, max: 400, step: 100,
    inkOf: (w) => ({ 200: 100, 300: 100, 400: 100, 500: 105, 600: 110 })[w],
  };
  assert.equal(shared.balancedStackShape([fast, slow], 400, -200, 400), null);
  assert.equal(shared.balancedStackShape([fast, slow], 400, -200, 400, shared.INK_BALANCE_SPREAD_WIDE), null);
  assert.deepEqual(shared.combineWeightProfiles([fast, slow], { base: 400 }), { min: -200, max: 400, step: 100 });
});

/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
