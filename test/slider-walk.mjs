/**
 * Drive the card's number sliders inside the REAL settings sheet and prove
 * they do not write the settings document per drag step, but do write once on
 * release.
 *
 *   node test/slider-walk.mjs <url-with-token>
 *
 * The card is three collapsed accordion sections (conversation, interface,
 * code) and at most one is open, so each step expands the section it needs and
 * then drags the sliders that section owns — in order: size, line height,
 * weight. The interface section has no sliders (its size and line-height axes
 * are retired), so the four live sliders are the conversation's size and
 * weight and the code section's size and weight.
 *
 * Steps:
 *   1. open Settings -> Plugins -> configurable and expand the card
 *   2. expand the conversation section: exactly three sliders
 *   3. fire several `input` events on a slider (a drag) — the host settings
 *      must stay untouched and the readout must show the pending value
 *   4. dispatch `pointerup` on window — the value must land in the settings
 *   5. the same for the code section's size and weight
 *   6. the namespace's original user layer is restored, so a walk never leaves
 *      the machine's own preferences changed
 *   7. no console errors
 *
 * Every expectation is a CHECK: a walk that cannot find a control fails
 * instead of printing "not found" and exiting zero.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url = process.argv[2];
if (!url) {
  console.error("usage: node test/slider-walk.mjs <url-with-token>");
  process.exit(2);
}
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9337;
const profile = mkdtempSync(join(tmpdir(), "dfp-slider-"));
const child = execFile(EDGE, [
  "--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, "--no-first-run", "--window-size=1400,1000", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const main = async () => {
  let target = null;
  for (let i = 0; i < 20; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === "page" && t.url?.startsWith("about:blank"));
      if (page) { target = page; break; }
    } catch {}
    await sleep(300);
  }
  if (!target) throw new Error("no CDP target");

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  const consoleLines = [];
  let seq = 0;
  const pendingCalls = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id !== undefined && pendingCalls.has(msg.id)) {
      const { resolve, reject } = pendingCalls.get(msg.id);
      pendingCalls.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
      return;
    }
    if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails;
      consoleLines.push(`[exception] ${d.text} ${d.exception?.description ?? ""}`);
    } else if (msg.method === "Log.entryAdded" && msg.params.entry.level !== "info") {
      consoleLines.push(`[${msg.params.entry.level}] ${msg.params.entry.text}`);
    }
  });
  const send = (method, params = {}) => {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pendingCalls.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  };
  const evalJs = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      return `THREW: ${result.exceptionDetails.text} ${result.exceptionDetails.exception?.description ?? ""}`;
    }
    return result.result.value;
  };
  /**
   * Click the first element whose text matches, wherever the host put it.
   *
   * Not every control on this host line is a `<button>`: the plugin entry in the
   * settings list is an anchor/`[role="button"]`, so a button-only search never
   * opened the card and the walk then failed at its first section with a message
   * that read like a plugin bug (reported as "section: not found").
   */
  const click = async (predicateJs) =>
    evalJs(`(() => {
      const match = ${predicateJs};
      const el = [...document.querySelectorAll('button,[role="button"],a')]
        .filter((node) => node.getClientRects().length > 0)
        .find(match);
      if (!el) return "not found";      el.click();
      return "clicked: " + (el.textContent || "").trim().slice(0, 40);
    })()`);

  let failures = 0;
  const check = (label, ok, detail) => {
    console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok ? "" : "  — " + detail}`);
    if (!ok) failures += 1;
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url });
  await sleep(9000);

  await click(`(el) => /设置|Settings/.test(el.getAttribute("aria-label") || el.textContent || "")`);
  await sleep(1800);
  await click(`(el) => (el.textContent || "").trim() === "插件" || (el.textContent || "").trim() === "Plugins"`);
  await sleep(1800);
  await click(`(el) => /插件配置|Plugin configuration/.test(el.textContent || "")`);
  await sleep(1600);
  // The card can be one click away behind a list that is still painting, so the
  // entry is retried until the card is really in the DOM — and the count is
  // logged, because "the section was not found" is otherwise indistinguishable
  // from "the card never opened".
  let opened = Number(await evalJs(`document.querySelectorAll(".dfp-card").length`));
  for (let attempt = 0; attempt < 6 && !opened; attempt += 1) {
    console.log(
      "entry:",
      await click(`(el) => /字体增强|FontTune|Font tune/.test(el.textContent || "")`)
    );
    await sleep(1300);
    opened = Number(await evalJs(`document.querySelectorAll(".dfp-card").length`));
  }
  console.log("card elements:", opened);
  // The card opens on its SIMPLE face on this host line, and the sliders only
  // exist on the advanced one: without this the walk counts zero sliders and
  // reports the card as broken.
  if ((await evalJs(`document.querySelectorAll(".dfp-slider").length`)) === 0) {
    console.log(
      "advanced:",
      await click(`(el) => ["高级", "Advanced"].includes((el.textContent || "").trim())`)
    );
    await sleep(1000);
  }

  const readHost = () => evalJs(`(() => {
    const tags = [...document.querySelectorAll("style")].filter((s) => s.dataset.plugin === "dsh-fonttune");
    const css = tags.map((t) => t.textContent || "").join("\\n");
    const size = (css.match(/--dsh-content-font-size:[^;]+/) || [null])[0];
    const code = (css.match(/--dsw-font-markdown-code-block:[^;]+/) || [null])[0];
    const weight = (css.match(/font-weight:[^;]+/) || [null])[0];
    return JSON.stringify({ length: css.length, size: size, code: code, weight: weight });
  })()`);

  const readUser = () => evalJs(`(async () => {
    const res = await fetch("/api/settings/describe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "client-request", rpcId: "d" + Math.random(), method: "settings/describe", payload: { args: {} } }),
    });
    const body = await res.json();
    const list = (body.result?.value?.namespaces) || [];
    const mine = list.find((s) => s.ns === "dsh-fonttune");
    return JSON.stringify(mine ? mine.user : "section not found");
  })()`);

  /** Put the namespace's user layer back exactly as it was found. */
  const restoreUser = (original) => evalJs(`(async () => {
    const ops = [];
    const original = ${JSON.stringify(original)};
    for (const key of Object.keys(original)) ops.push({ op: "set", path: [key], value: original[key] });
    for (const key of ["sans", "stackDialog", "mono", "sizeOffset", "sizeOffsetDialog", "sizeOffsetCode", "weight", "weightDialog", "weightCode", "weightOffsets", "lineHeight", "lineHeightDialog", "lineHeightCode"]) {
      if (!Object.prototype.hasOwnProperty.call(original, key)) ops.push({ op: "unset", path: [key] });
    }
    const res = await fetch("/api/settings/mutate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "client-request", rpcId: "r" + Math.random(), method: "settings/mutate", payload: { args: { ns: "dsh-fonttune", ops: ops } } }),
    });
    const body = await res.json();
    const value = body.result && body.result.value;
    return JSON.stringify(value ? value.user : body);
  })()`);

  const startUser = await readUser();
  console.log("start host:", startUser);
  const originalUser = JSON.parse(startUser);
  if (typeof originalUser !== "object" || originalUser === null) {
    throw new Error("the settings namespace did not answer: " + startUser);
  }
  const field = (json, name) => {
    try {
      return JSON.parse(json)[name];
    } catch {
      return undefined;
    }
  };
  /**
   * Wait for one field to actually land in the settings document.
   *
   * The release commits through the settings RPC, and the document write is
   * debounced on the host side — on a loaded machine (this sandbox runs the
   * whole browser-verify chain back to back) it can take longer than any fixed
   * sleep, which is what made this walk flap. The contract under test is "the
   * release commits", not "it commits within one second", so the wait polls.
   * @param {string} name - the settings field.
   * @param {unknown} value - the value it must reach.
   * @param {number} [timeoutMs] - how long to keep polling.
   * @returns {Promise<{landed: boolean, seen: unknown, waitedMs: number}>}
   */
  const waitForField = async (name, value, timeoutMs = 9000) => {
    const started = Date.now();
    let seen = field(await readUser(), name);
    while (seen !== value && Date.now() - started < timeoutMs) {
      await sleep(250);
      seen = field(await readUser(), name);
    }
    return { landed: seen === value, seen, waitedMs: Date.now() - started };
  };
  /**
   * Wait for one field to become a DIFFERENT value, and return it.
   *
   * The weight controls count font steps while the document stores weight offsets
   * (and a document written before the axes were relative stores an absolute
   * weight, migrated on read), so "one step landed" cannot be checked against a
   * fixed number — only against "the value moved, and it moved by one step".
   * @param {string} name - field name.
   * @param {unknown} previous - the value to move away from.
   * @param {number} [timeoutMs] - how long to poll for.
   * @returns {Promise<{landed: boolean, seen: unknown, waitedMs: number}>}
   */
  const waitForChange = async (name, previous, timeoutMs = 9000) => {
    const started = Date.now();
    let seen = field(await readUser(), name);
    while (seen === previous && Date.now() - started < timeoutMs) {
      await sleep(250);
      seen = field(await readUser(), name);
    }
    return { landed: seen !== previous, seen: seen, waitedMs: Date.now() - started };
  };

  /** Expand one accordion section by its title. */
  const expandSection = async (pattern) => {
    const result = await click(
      `(el) => String(el.className || "").includes("dfp-sectionHead") && ${pattern}.test(el.textContent || "")`
    );
    await sleep(900);
    return result;
  };
  const sliderCount = async () =>
    Number(await evalJs(`document.querySelectorAll(".dfp-slider").length`));
  /** Drag one slider: several input events, no release yet. */
  const drag = (index, values) => evalJs(`(() => {
    const input = [...document.querySelectorAll(".dfp-slider")][${index}];
    if (!input) return "slider ${index} not found";
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    for (const value of ${JSON.stringify(values)}) {
      setter.call(input, String(value));
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const row = input.closest(".dfp-sliderRow");
    return "dragged, readout=" + (row ? (row.querySelector(".dfp-value").textContent || "").trim() : "?");
  })()`);
  const release = () =>
    evalJs(`(() => { window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); return "released"; })()`);
  /** The value a slider shows while it is being dragged, sampled over time. */
  const readouts = (index) => evalJs(`(async () => {
    const row = document.querySelectorAll(".dfp-sliderRow")[${index}];
    const samples = [];
    for (let i = 0; i < 24; i += 1) {
      samples.push((row.querySelector(".dfp-value").textContent || "").trim());
      await new Promise((r) => setTimeout(r, 30));
    }
    return JSON.stringify([...new Set(samples)]);
  })()`);

  // --- the conversation section: size, line height, weight ---
  console.log("\nsection:", await expandSection("/对话|Conversation/"));
  // A freshly booted host can paint the section before its rows exist, which made the
  // first run after a version bump report "saw 0" and pass on a rerun. Wait for the
  // rows instead of sampling them once.
  let dialogSliders = await sliderCount();
  for (let attempt = 0; attempt < 20 && dialogSliders !== 7; attempt += 1) {
    await sleep(150);
    dialogSliders = await sliderCount();
  }
  // Size, line height and weight, plus the four typographic axes the card gained
  // later (letter/word/paragraph spacing and first-line indent).
  check("the conversation section shows seven sliders", dialogSliders === 7, `saw ${dialogSliders}`);

  console.log("size drag:", await drag(0, [1, 2, 3]));
  await sleep(1200);
  const duringSize = await readUser();
  console.log("host during drag:", duringSize);
  check(
    "a drag writes nothing to the settings document",
    field(duringSize, "sizeOffsetDialog") === originalUser.sizeOffsetDialog,
    `${field(duringSize, "sizeOffsetDialog")} vs ${originalUser.sizeOffsetDialog}`
  );
  await release();
  console.log("size readout samples:", await readouts(0));
  const sizeLanded = await waitForField("sizeOffsetDialog", 3);
  const afterSize = await readUser();
  console.log("host after release:", afterSize, `(landed in ${sizeLanded.waitedMs} ms)`);
  check("releasing the size drag commits it", sizeLanded.landed, `saw ${sizeLanded.seen}`);

  // --- the dialog line height: every notch has to make the text taller ---------
  // The axis is a ratio in percent (100 = DSH's own, up to 160) applied by scaling
  // the markdown line-height tokens, so "the control exists" proves nothing: the
  // rendered height has to grow with each notch, and by the chosen ratio. A real
  // message is the honest witness when the sandbox shows one; otherwise a probe
  // container carries the markdown scope the ratio is applied through.
  let lineBaseline = { mode: "none", selector: "#dfp-line-probe p", lineHeight: "null", fontSize: null };
  try {
    const parsedBaseline = JSON.parse(
      await evalJs(`(() => {
        try {
          // The markdown wrapper's class name is build-hashed and its shape differs
          // between host lines (an underscore-prefixed name on 0.2.2, a
          // hash-prefixed one on 0.2.3), so match the stable part only.
          const nodes = [...document.querySelectorAll('main [class*="markdown" i], main [data-dss-prose]')];
          let best = null;
          for (const node of nodes) {
            const text = (node.textContent || "").trim();
            if (text.length < 20) continue;
            if (best === null || text.length > best.text.length) best = { node: node, text: text };
          }
          if (best !== null) {
            best.node.setAttribute("data-dfp-linewitness", "");
            const real = getComputedStyle(best.node);
            return JSON.stringify({
              mode: "real",
              selector: "[data-dfp-linewitness]",
              lineHeight: real.lineHeight,
              fontSize: real.fontSize,
            });
          }
          // The class has to be the one whose rule consumes the markdown base
          // shorthand, which is what the ratio rebuilds; another module ships a markdown
          // class of its own, and measuring that one reports "normal" even when the
          // axis works.
          let className = "";
          for (const sheet of [...document.styleSheets]) {
            let rules = [];
            try { rules = [...sheet.cssRules]; } catch (error) { continue; }
            for (const rule of rules) {
              const selector = rule.selectorText || "";
              const body = rule.style ? rule.style.cssText : "";
              if (!/_markdown_/.test(selector) || !/--dsw-font-markdown-base/.test(body)) continue;
              const found = selector.match(/\.(_markdown_[A-Za-z0-9_-]+)/);
              if (found) className = found[1];
            }
          }
          if (className === "") {
            const markdown = document.querySelector('[class*="_markdown_" i]');
            className = markdown ? markdown.className : "_markdown_probe";
          }
          const host = document.createElement("div");
          host.id = "dfp-line-probe";
          host.setAttribute("data-dss-prose", "");
          host.className = className;
          const paragraph = document.createElement("p");
          paragraph.textContent = "line height probe";
          paragraph.style.margin = "0";
          host.appendChild(paragraph);
          document.body.appendChild(host);
          const style = getComputedStyle(paragraph);
          // A host that no longer consumes the base shorthand on the markdown class
          // (0.2.3 moved it to the body) leaves the synthetic paragraph at "normal".
          // The card's own preview is then the witness: it is a real element the
          // ratio styles, so it answers the same question the checks ask.
          if (!Number.isFinite(parseFloat(style.lineHeight))) {
            const preview = document.querySelector(".dfp-previewDialog");
            if (preview !== null) {
              const previewStyle = getComputedStyle(preview);
              if (Number.isFinite(parseFloat(previewStyle.lineHeight))) {
                return JSON.stringify({
                  mode: "preview",
                  selector: ".dfp-previewDialog",
                  lineHeight: previewStyle.lineHeight,
                  fontSize: previewStyle.fontSize,
                });
              }
            }
          }
          return JSON.stringify({
            mode: "synthetic",
            selector: "#dfp-line-probe p",
            lineHeight: style.lineHeight,
            fontSize: style.fontSize,
          });
        } catch (error) {
          return "null";
        }
      })()`)
    );
    if (parsedBaseline !== null && typeof parsedBaseline === "object") lineBaseline = parsedBaseline;
  } catch (error) {
    lineBaseline = { mode: "none", selector: "#dfp-line-probe p", lineHeight: "null", fontSize: null };
  }
  console.log("line-height baseline:", JSON.stringify(lineBaseline));
  const lineSelector = lineBaseline.selector;
  const basePx = parseFloat(lineBaseline.lineHeight);
  const measurePreview = async () => {
    const raw = await evalJs(`(() => {
      const node = document.querySelector(".dfp-previewDialog");
      if (!node) return "null";
      const style = getComputedStyle(node);
      return JSON.stringify({ lineHeight: style.lineHeight, fontSize: style.fontSize });
    })()`);
    try {
      return JSON.parse(raw);
    } catch (error) {
      return { lineHeight: raw, fontSize: null };
    }
  };
  const previewBase = parseFloat((await measurePreview()).lineHeight);
  console.log("preview baseline:", previewBase);
  const measureLine = async () => {
    const raw = await evalJs(`(() => {
      try {
        const node = document.querySelector(${JSON.stringify(lineSelector)});
        if (!node) return "null";
        const style = getComputedStyle(node);
        return JSON.stringify({ lineHeight: style.lineHeight, fontSize: style.fontSize });
      } catch (error) {
        return "null";
      }
    })()`);
    try {
      return JSON.parse(raw);
    } catch (error) {
      return { lineHeight: raw, fontSize: null };
    }
  };
  const lineShape = JSON.parse(
    await evalJs(`(() => {
      const input = [...document.querySelectorAll(".dfp-slider")][1];
      if (!input) return "null";
      return JSON.stringify({
        min: Number(input.min),
        max: Number(input.max),
        step: Number(input.step),
        value: Number(input.value),
      });
    })()`)
  );
  console.log("line-height slider:", lineShape);
  const walkedLine = [];
  let previousLine = field(await readUser(), "lineHeightDialog");
  let previousPreview = parseFloat((await measurePreview()).lineHeight);
  for (let notch = lineShape.min + lineShape.step; notch <= lineShape.max; notch += lineShape.step) {
    // A drag can be swallowed while the previous write is still settling (the slider
    // is busy with its own echo), so give a notch three passes before calling it lost.
    let landed = { landed: false, seen: previousLine };
    for (let attempt = 0; attempt < 3 && !landed.landed; attempt += 1) {
      await drag(1, [notch]);
      await sleep(260);
      await release();
      // A late confirmation for the PREVIOUS notch must not count as this one landing,
      // so wait for the exact value (falling back to "it moved" if it never arrives).
      landed = await waitForField("lineHeightDialog", notch, 4000);
    }
    if (!landed.landed) landed = await waitForChange("lineHeightDialog", previousLine);
    previousLine = landed.seen;
    // The host rewrites the stylesheet a moment after the document write, so keep
    // sampling until the rendered height matches the ratio this notch asks for.
    let measured = await measureLine();
    // The ratio is a ratio of DSH's OWN height, so the untouched baseline is the
    // reference; the host rewrites the stylesheet a moment after the document write
    // (under load that is seconds), so keep sampling until it arrives.
    const wanted = (basePx * notch) / 100;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const now = parseFloat(measured.lineHeight);
      if (Number.isFinite(now) && Math.abs(now - wanted) < wanted * 0.02) break;
      await sleep(400);
      measured = await measureLine();
    }
    // The preview is styled from the same stylesheet write, so it can still show the
    // PREVIOUS notch for a moment; sample until it moves (or give it two seconds).
    let preview = parseFloat((await measurePreview()).lineHeight);
    for (let attempt = 0; attempt < 8 && preview === previousPreview; attempt += 1) {
      await sleep(250);
      preview = parseFloat((await measurePreview()).lineHeight);
    }
    previousPreview = preview;
    walkedLine.push({ notch: notch, stored: landed.seen, preview: preview, ...measured });
  }
  console.log("line-height walk:", JSON.stringify(walkedLine));
  const heights = walkedLine.map((row) => parseFloat(row.lineHeight));
  check(
    "the dialog line-height control changes the rendered height",
    Number.isFinite(basePx) && Number.isFinite(heights[0]) && heights[0] !== basePx,
    `baseline ${lineBaseline.lineHeight} → ${heights[0]}`
  );
  check(
    "every line-height notch is taller than the one below it",
    heights.every(
      (height, index) => Number.isFinite(height) && (index === 0 || height > heights[index - 1])
    ),
    JSON.stringify(heights)
  );
  check(
    "each line-height notch follows the chosen ratio",
    Number.isFinite(basePx) &&
      basePx > 0 &&
      walkedLine.every((row) => {
        const height = parseFloat(row.lineHeight);
        const wanted = (basePx * row.notch) / 100;
        return Number.isFinite(height) && Math.abs(height - wanted) < wanted * 0.03;
      }),
    JSON.stringify(walkedLine.map((row) => `${row.notch}%→${row.lineHeight}`))
  );
  // The card's own conversation preview has to move with the same notches: it used
  // to treat the percentage as an ABSOLUTE ratio, so it showed DSH's default at 100%
  // and a SHORTER line at 105% — taller at the bottom notch than above it.
  const previews = walkedLine.map((row) => row.preview);
  check(
    "the card preview is taller at every notch",
    Number.isFinite(previewBase) &&
      previews.every(
        (height, index) =>
          Number.isFinite(height) &&
          // The first notch IS the untuned line height (100%), so it sits at the
          // baseline; every notch after it has to be strictly taller.
          (index === 0 ? height >= previewBase : height > previews[index - 1])
      ),
    `baseline ${previewBase} → ${JSON.stringify(previews)}`
  );
  const lineStored = walkedLine.filter((row) => row.stored !== row.notch);
  check(
    "each line-height notch lands in the settings document",
    lineStored.length === 0,
    JSON.stringify(lineStored)
  );

  // The weight sliders are counted in FONT STEPS now ("-2 -1 0 +1 +2 +3 +4"), not
  // in weight units: how many positions they have is a property of the family,
  // measured on the page. The document still stores a weight offset — and a
  // document written before the axes were relative stores an ABSOLUTE weight that
  // is migrated on read — so the walk never compares the raw document against a
  // step count: it moves by steps and checks that the offsets follow them.
  const shape = JSON.parse(
    await evalJs(`(() => {
      const input = [...document.querySelectorAll(".dfp-slider")][2];
      if (!input) return "null";
      return JSON.stringify({
        min: Number(input.min),
        max: Number(input.max),
        step: Number(input.step),
        value: Number(input.value),
      });
    })()`)
  );
  console.log("weight slider shape:", shape);
  check(
    "the weight slider counts font steps, not weight units",
    shape.step === 1 && shape.min < 0 && shape.max > 0 && Math.abs(shape.max) <= 40 && Math.abs(shape.min) <= 40,
    JSON.stringify(shape)
  );
  // The code axis is the last weight rule in the stylesheet, and the walk never
  // touches it here — so its offset is the tell for a legacy absolute weight that
  // adoption failed to convert (`+50` would become `+450`). Read from the RENDERED
  // stylesheet on purpose: the settings API hands back NORMALIZED values, so a
  // stored 450 that was wrongly re-labelled as an offset still reads as 50 through
  // it — an earlier version of this check compared those normalized values and
  // therefore passed while the bug was live.
  const codeOffset = async () =>
    evalJs(`(() => {
      const text = [...document.querySelectorAll('style[data-plugin-css="dsh-fonttune"]')].map((s) => s.textContent || "").join("");
      const all = text.match(/--dfp-wdelta:-?[0-9]+/g) || [];
      return all.length > 0 ? Number(all[all.length - 1].split(":")[1]) : null;
    })()`);
  const codeBefore = await codeOffset();
  const raw0 = field(await readUser(), "weightDialog");
  const up = shape.value + 1 <= shape.max;
  const c1 = up ? shape.value + 1 : shape.value - 1;
  console.log(`weight drag to step ${c1} (from ${shape.value}):`, await drag(2, [c1]));
  await sleep(400);
  await release();
  const first = await waitForChange("weightDialog", raw0);
  console.log("host after weight release:", await readUser(), `(changed in ${first.waitedMs} ms)`);
  check("releasing a one-step weight drag commits it", first.landed, `saw ${first.seen}, was ${raw0}`);
  const unit = typeof first.seen === "number" && c1 !== 0 ? first.seen / c1 : 0;
  check(
    "one slider step is one step of the family, written as a weight offset",
    Number.isFinite(unit) && unit > 0 && unit <= 300,
    `step ${c1} wrote ${first.seen} → ${unit} per step`
  );
  // Walk every position the control offers. Each one has to write exactly its own
  // step count as an offset. Positions MAY land inside `300…600` now: that window is
  // the one an absolute weight from a pre-relative document occupies, but the
  // document says which scale it is on (the card adopts it on the first weight
  // write), so a marked document's offsets are never rewritten. The check below is
  // therefore about the marker, not about avoiding the window — with the marker
  // missing, +2 (written as 400) would be read back as the neutral position.
  const seenValues = new Map();
  for (let count = shape.min; count <= shape.max; count += 1) {
    if (count === c1) {
      seenValues.set(count, first.seen);
      continue;
    }
    const before = field(await readUser(), "weightDialog");
    await drag(2, [count]);
    await sleep(320);
    await release();
    await waitForChange("weightDialog", before);
    // A write is not the end of the story: the host rewrites the whole document, and a
    // read that lands between two rewrites can catch the field absent. Take the value
    // only once two reads 250 ms apart agree.
    let settled = field(await readUser(), "weightDialog");
    for (let reads = 0; reads < 12; reads += 1) {
      await sleep(250);
      const again = field(await readUser(), "weightDialog");
      if (again === settled && again !== undefined) break;
      settled = again;
    }
    seenValues.set(count, settled);
  }
  const walked = [...seenValues.entries()].map(([count, stored]) => ({ count: count, stored: stored }));
  console.log("positions walked:", JSON.stringify(walked));
  const miswritten = walked.filter(
    (row) => row.stored !== (row.count === 0 ? undefined : row.count * unit)
  );
  check(
    "every position writes its own step count as an offset",
    miswritten.length === 0,
    `expected x${unit} per step, saw ${JSON.stringify(miswritten)}`
  );
  const document = await readUser();
  check(
    "the document says it is on the offset scale before a wide offset is written",
    field(document, "weightOffsets") === true,
    JSON.stringify(document)
  );
  // Adoption converts what is still on the absolute scale, exactly once and before
  // the marker goes in: a legacy `450` left next to the marker renders as +450
  // instead of +50.
  const codeAfter = await codeOffset();
  check(
    "adopting the offset scale does not re-label a legacy code weight",
    codeAfter === codeBefore,
    `the code axis moved from ${codeBefore} to ${codeAfter}`
  );
  // One step is worth the same everywhere: the counts on the control and the
  // offsets in the document are the same number, up to that unit. A family can
  // offer as few as two positions, so this is measured across the whole walk
  // rather than between two hand-picked notches.
  const weighted = walked.filter((row) => row.count !== 0 && typeof row.stored === "number");
  const ratios = weighted.map((row) => row.stored / row.count);
  check(
    "every position is the same number of weight units per step",
    ratios.length > 0 && ratios.every((ratio) => Math.abs(ratio - unit) < 0.001),
    `ratios ${JSON.stringify(ratios)} against unit ${unit}`
  );

  // The notch must be the granularity the family can actually render: one notch
  // has to change the rendering. Measured here with the same canvas probe the
  // card uses, so a broken measurement (which silently degrades to no steps)
  // shows up as a failure instead of a slider that feels dead.
  const notch = await evalJs(`(() => {
    const sample = document.querySelector('[class*="_markdown_" i]') || document.body;
    const family = getComputedStyle(sample).fontFamily;
    const unit = ${typeof unit === "number" ? unit : 0};
    const canvas = document.createElement("canvas");
    canvas.width = 260;
    canvas.height = 56;
    const context = canvas.getContext("2d");
    const ink = (weight) => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.font = weight + " 32px " + family;
      context.textBaseline = "top";
      context.fillStyle = "#000";
      context.fillText("\\u5bf9\\u8bdd Aa 0189", 2, 6);
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let index = 3; index < data.length; index += 4) count += data[index];
      return count;
    };
    return JSON.stringify({ unit: unit, family: family, normal: ink(400), bolder: ink(400 + unit) });
  })()`);
  console.log("one notch:", notch);
  let notchOk = false;
  try {
    const parsed = JSON.parse(notch);
    notchOk = parsed.unit !== 0 && parsed.normal !== parsed.bolder;
  } catch (error) {
    notchOk = false;
  }
  check("one notch of the weight slider changes the rendering", notchOk, String(notch).slice(0, 140));

  // Two drags in a row, with the first write still in flight: the second value
  // must reach the document. A confirmation for the first one used to drop the
  // value being dragged (the thumb snapped back), and the release guard used to
  // swallow the second release entirely — so on a slow host that adjustment was
  // silently lost. The document write is debounced, which is exactly the window
  // this exercises. The second drag goes to the far end, so the value it must land
  // is known exactly: the far step count times the measured unit.
  const far = up ? shape.max : shape.min;
  console.log("\nback-to-back drags:", await drag(2, [0]));
  await sleep(150);
  await release();
  console.log(`second drag to step ${far} before the first confirmed:`, await drag(2, [far]));
  await sleep(150);
  await release();
  const backToBack = await waitForField("weightDialog", far * unit);
  check(
    "a second drag lands even while the first write is unconfirmed",
    backToBack.landed,
    `saw ${backToBack.seen} after ${backToBack.waitedMs} ms (${far} steps × ${unit})`
  );

  // --- the code section: size, line height, weight ---
  console.log("\nsection:", await expandSection("/代码|Code/"));
  const codeSliders = await sliderCount();
  check("the code section shows three sliders", codeSliders === 3, `saw ${codeSliders}`);

  console.log("code size drag:", await drag(0, [2, 3, 4]));
  await sleep(400);
  await release();
  const codeSizeLanded = await waitForField("sizeOffsetCode", 4);
  const afterCodeSize = await readUser();
  console.log("host after code size release:", afterCodeSize, `(landed in ${codeSizeLanded.waitedMs} ms)`);
  check("the code size lands on its own axis", codeSizeLanded.landed, `saw ${codeSizeLanded.seen}`);
  console.log("code css:", await readHost());

  // The code weight is a step count as well ("bolder / lighter by n of the code
  // font's steps"), so the drag targets a count and the offset that lands is that
  // count times the code family's own unit.
  const codeRaw = field(await readUser(), "weightCode");
  console.log("\ncode weight drag to step -1:", await drag(2, [0, -1]));
  await sleep(400);
  await release();
  const codeWeight = await waitForChange("weightCode", codeRaw);
  const afterCodeWeight = await readUser();
  console.log("host after code weight release:", afterCodeWeight, `(changed in ${codeWeight.waitedMs} ms)`);
  check(
    "the code offset lands on its own axis",
    codeWeight.landed && typeof codeWeight.seen === "number" && codeWeight.seen < 0,
    `saw ${codeWeight.seen} (was ${codeRaw})`
  );
  console.log("weight css:", await readHost());

  // --- leave the machine as it was found ---
  console.log("\nrestore:", await restoreUser(originalUser));
  await sleep(900);
  const restored = await readUser();
  console.log("host after restore:", restored);
  // The panel's own placement is not a preference this walk can put back: the panel
  // re-homes onto the corner of whatever it is anchored to while the sections open
  // and close (that is its job), so its remembered position legitimately moves. The
  // typographic layer — everything the walk actually edited — must come back exactly.
  const PLACEMENT = ["panelPos", "panelCorner", "panelSize"];
  const typography = (text) => {
    const copy = { ...JSON.parse(text) };
    for (const key of PLACEMENT) delete copy[key];
    return JSON.stringify(copy);
  };
  check(
    "the user layer is back to its original shape",
    typography(restored) === typography(JSON.stringify(originalUser)),
    `${restored} vs ${JSON.stringify(originalUser)}`
  );

  console.log("\n== console ==");
  for (const line of consoleLines) console.log("  " + line);
  check("no console errors", consoleLines.length === 0, consoleLines.join(" | "));

  console.log(`\n${failures === 0 ? "SLIDER OK" : failures + " check(s) failed"}`);
  ws.close();
  child.kill();
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  process.exit(failures === 0 ? 0 : 1);
};

main().catch((error) => {
  console.error("walk failed:", error);
  child.kill();
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  process.exit(1);
});
