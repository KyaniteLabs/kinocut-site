#!/usr/bin/env node
// Reflow lock (WCAG 2.2 SC 1.4.10): every shipped HTML page must fit a 320 CSS px wide viewport
// without horizontal page scroll (320 px = a 1280 px window at 400 % zoom).
//
// usage: node scripts/check-reflow-320.mjs [--root <dir>] [--pages a.html,b.html] [--diag a.html] [--chrome <path>]
//   --root   directory to serve and sweep (default: the repository root, this script's ..)
//   --pages  sweep only these pages (default: every *.html under --root, excluding .git and node_modules)
//   --diag   list what overflows on one page: every box past the right edge, pseudo-elements,
//            boxes that scroll inside themselves, and the subtree that owns the overflow
//   --chrome browser binary (default: $CHROME, else chromium, chromium-browser, google-chrome, google-chrome-stable on PATH)
//
// exit 0: every page reads document width 320 with no element past the right edge
// exit 1: at least one page overflows (the table names the page and the cause)
// exit 2: the check could not run (no browser, a page did not load); never read this as a pass
//
// Needs Node >= 22 (built-in fetch and WebSocket) and a Chrome/Chromium binary. No packages.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- arguments ---------------------------------------------------------------------------------------------
const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(name); return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback; };
const ROOT = resolve(opt("--root", REPO_ROOT));
const VIEWPORTS = ["320x900", "320x256"];

function listPages(root) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      if (name === ".git" || name === "node_modules") continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (extname(name).toLowerCase() === ".html") out.push(p.slice(root.length + 1).split("\\").join("/"));
    }
  };
  walk(root);
  return out;
}

function findChrome(explicit) {
  const candidates = explicit ? [explicit] : [process.env.CHROME, process.env.CHROME_BIN, "chromium", "chromium-browser", "google-chrome", "google-chrome-stable"].filter(Boolean);
  for (const c of candidates) {
    if (c.includes("/")) { if (existsSync(c)) return c; continue; }
    const r = spawnSync(c, ["--version"], { stdio: "ignore" });
    if (r.status === 0) return c;
  }
  return null;
}

// ---- static server ------------------------------------------------------------------------------------------
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".md": "text/markdown; charset=utf-8", ".mp4": "video/mp4", ".webm": "video/webm" };
function serve(root) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = normalize(join(root, rel));
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, port: server.address().port })));
}

// ---- browser (CDP) ------------------------------------------------------------------------------------------
async function launch(chrome) {
  const dir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "reflow320-"));
  const proc = spawn(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--disable-extensions",
    "--no-first-run", "--no-default-browser-check", "--force-device-scale-factor=1", "--remote-debugging-port=0",
    "--password-store=basic", "--use-mock-keychain", `--user-data-dir=${dir}`, "--window-size=1440,900", "about:blank"], { stdio: "ignore" });
  const portFile = join(dir, "DevToolsActivePort");
  let port = null;
  for (let i = 0; i < 150 && port === null; i++) {
    if (existsSync(portFile)) port = readFileSync(portFile, "utf8").split("\n")[0].trim();
    else await sleep(100);
  }
  if (!port) throw new Error("chrome did not open a debugging port");
  const ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let next = 0; const pending = new Map(); const listeners = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
    else if (m.method) for (const f of [...listeners]) f(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++next; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const once = (method, sessionId) => new Promise((res) => { const f = (m) => { if (m.method === method && m.sessionId === sessionId) { listeners.splice(listeners.indexOf(f), 1); res(m.params); } }; listeners.push(f); });
  const close = () => { try { proc.kill("SIGKILL"); } catch {} try { ws.close(); } catch {} try { rmSync(dir, { recursive: true, force: true }); } catch {} };
  return { send, once, close, version: ver.Browser };
}

// In-page measurement. Shared by the sweep and --diag.
const MEASURE = `(() => {
  const de = document.documentElement, vw = de.clientWidth, sw = de.scrollWidth;
  const cs = (el) => getComputedStyle(el);
  const visible = (el) => { const s = cs(el); if (s.display === "none" || s.visibility === "hidden" || s.visibility === "collapse") return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const clippedInside = (el) => { for (let p = el.parentElement; p && p !== document.body && p !== de; p = p.parentElement) { if (cs(p).overflowX !== "visible" && p.getBoundingClientRect().right <= vw + 1) return true; } return false; };
  const sel = (el) => { let s = el.tagName.toLowerCase() + (el.id ? "#" + el.id : ""); const c = el.getAttribute("class"); if (c) s += "." + c.trim().split(/\\s+/).slice(0, 2).join("."); if (!c && el.parentElement && el.parentElement.getAttribute("class")) s = el.parentElement.tagName.toLowerCase() + "." + el.parentElement.getAttribute("class").trim().split(/\\s+/)[0] + " > " + s; return s; };
  const text = (el) => (el.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 24);
  const offenders = [];
  for (const el of document.querySelectorAll("*")) {
    if (el === document.body || el === de) continue;
    const s = cs(el);
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (s.position === "fixed") {
      if (r.right > vw + 1) offenders.push(sel(el) + " fixed right=" + Math.round(r.right));
      continue;
    }
    if (r.right > vw + 1 && !clippedInside(el)) offenders.push(sel(el) + " right=" + Math.round(r.right) + (el.children.length === 0 ? " «" + text(el) + "»" : ""));
  }
  const pseudo = [];
  for (const el of document.querySelectorAll("*")) {
    if (!visible(el)) continue;
    for (const ps of ["::before", "::after"]) {
      const s = cs(el, ps);
      if (s.content === "none" || s.content === "normal" || s.display === "none") continue;
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1) pseudo.push(sel(el) + ps + " host right=" + Math.round(r.right) + " position=" + s.position);
    }
  }
  return { vw, sw, bodySw: document.body.scrollWidth, nOff: offenders.length, offenders: offenders.slice(0, 6), pseudo: pseudo.slice(0, 6) };
})()`;

const DIAG = `(() => {
  const de = document.documentElement, vw = de.clientWidth;
  const cs = (el) => getComputedStyle(el);
  const name = (el) => { let s = el.tagName.toLowerCase() + (el.id ? "#" + el.id : ""); const c = el.getAttribute("class"); if (c) s += "." + c.trim().split(/\\s+/).slice(0, 2).join("."); return s; };
  const boxes = [];
  for (const el of document.querySelectorAll("*")) {
    if (el === document.body || el === de) continue;
    const s = cs(el);
    if (s.display === "none") continue;
    const r = el.getBoundingClientRect();
    const rects = el.getClientRects();
    let right = r.right; for (const cr of rects) right = Math.max(right, cr.right);
    if (right > vw + 0.5 || el.scrollWidth > el.clientWidth + 1) {
      const clip = []; for (let p = el.parentElement; p && p !== de; p = p.parentElement) if (cs(p).overflowX !== "visible") clip.push(name(p));
      boxes.push({ sel: name(el), right: Math.round(right * 10) / 10, left: Math.round(r.left), width: Math.round(r.width), sw: el.scrollWidth, cw: el.clientWidth, overflowX: s.overflowX, position: s.position, display: s.display, whiteSpace: s.whiteSpace, text: (el.children.length === 0 ? (el.textContent || "").trim().slice(0, 40) : ""), clipAncestors: clip.slice(0, 3) });
    }
  }
  // Text runs past the right edge: a long token inside a text node is not an element, so walk text with Range.
  const runs = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const p = n.parentElement; if (!p || cs(p).display === "none") continue;
    const range = document.createRange(); range.selectNodeContents(n);
    let right = 0, left = Infinity; for (const r of range.getClientRects()) { right = Math.max(right, r.right); left = Math.min(left, r.left); }
    if (right > vw + 0.5) runs.push({ parent: name(p), left: Math.round(left), right: Math.round(right * 10) / 10, text: n.nodeValue.trim().slice(0, 50) });
  }
  // Line layout of each container that scrolls inside itself: every child node's rects.
  const layout = [];
  for (const el of document.querySelectorAll("*")) {
    if (el === de || el === document.body || cs(el).display === "none") continue;
    if (!(el.scrollWidth > el.clientWidth + 1 && cs(el).overflowX === "visible")) continue;
    const kids = [];
    for (const n of el.childNodes) {
      let right = 0, left = Infinity, top = Infinity, lines = 0; const rects = [];
      if (n.nodeType === 3) { const range = document.createRange(); range.selectNodeContents(n); for (const r of range.getClientRects()) rects.push(r); }
      else if (n.nodeType === 1) { for (const r of n.getClientRects()) rects.push(r); }
      for (const r of rects) { right = Math.max(right, r.right); left = Math.min(left, r.left); top = Math.min(top, r.top); lines++; }
      if (rects.length) kids.push({ node: n.nodeType === 3 ? "#text" : name(n), left: Math.round(left), right: Math.round(right * 10) / 10, top: Math.round(top), rects: lines, text: (n.nodeValue || n.textContent || "").trim().slice(0, 40), whiteSpace: n.nodeType === 1 ? cs(n).whiteSpace : "" });
    }
    layout.push({ sel: name(el), left: Math.round(el.getBoundingClientRect().left), right: Math.round(el.getBoundingClientRect().right), sw: el.scrollWidth, kids });
  }
  // Which top-level subtree owns the overflow? Hide each body child in turn and read the width.
  const owner = [];
  const full = de.scrollWidth;
  const walk = (node, depth) => {
    if (depth > 9) return;
    const kids = [...node.children];
    for (const k of kids) {
      const prev = k.style.display; k.style.display = "none";
      const w = de.scrollWidth; k.style.display = prev;
      if (w < full) { owner.push({ depth, sel: name(k), hiddenWidth: w, cls: (k.getAttribute("class") || "").slice(0, 40) }); if (w > vw) walk(k, depth + 1); }
    }
  };
  walk(document.body, 0);
  return { vw, sw: full, htmlOverflowX: cs(de).overflowX, bodyOverflowX: cs(document.body).overflowX, boxes: boxes.slice(0, 40), runs: runs.slice(0, 20), layout: layout.slice(0, 12), ownerChain: owner.slice(0, 12) };
})()`;

// ---- main ---------------------------------------------------------------------------------------------------
const pages = opt("--pages") ? opt("--pages").split(",").map((s) => s.trim()).filter(Boolean) : listPages(ROOT);
const diagPage = opt("--diag");
const chrome = findChrome(opt("--chrome"));
if (!existsSync(join(ROOT, "index.html"))) { console.error(`check-reflow-320: missing index.html under ${ROOT}; the check did not run`); process.exit(2); }
if (!chrome) { console.error("check-reflow-320: no Chrome/Chromium found (pass --chrome <path> or set CHROME); the check did not run"); process.exit(2); }
if (!pages.length) { console.error(`check-reflow-320: no *.html pages under ${ROOT}; the check did not run`); process.exit(2); }
const { server, port } = await serve(ROOT);
const browser = await launch(chrome);
const rows = [];
let loadErrors = 0;
try {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  await browser.send("Page.enable", {}, sessionId);
  const evaluate = async (expression) => {
    const r = await browser.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
    return r.result.value;
  };
  const load = async (url, w, h) => {
    await browser.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }, sessionId);
    const loaded = browser.once("Page.loadEventFired", sessionId);
    const nav = await browser.send("Page.navigate", { url }, sessionId);
    if (nav.errorText) throw new Error("navigate: " + nav.errorText);
    const timedOut = await Promise.race([loaded.then(() => false), sleep(15000).then(() => true)]);
    if (timedOut) throw new Error("page load timed out after 15s");
    await Promise.race([evaluate(`(async () => { await document.fonts.ready; await new Promise(r => setTimeout(r, 500)); return 1; })()`), sleep(15000)]);
  };
  const setDetails = (open) => evaluate(`document.querySelectorAll("details").forEach(d => { d.open = ${open}; }); 1`);
  const hasDetails = () => evaluate(`document.querySelectorAll("details").length`);

  if (diagPage) {
    const url = `http://127.0.0.1:${port}/${diagPage}`;
    for (const vp of VIEWPORTS) {
      const [w, h] = vp.split("x").map(Number);
      for (const open of [false, true]) {
        await load(url, w, h);
        if (!(await hasDetails()) && open) continue;
        await setDetails(open);
        await sleep(200);
        const d = await evaluate(DIAG);
        console.log(`\n## ${diagPage} at ${vp} details ${open ? "open" : "closed"} — document width ${d.sw} in a ${d.vw} px viewport (html overflow-x ${d.htmlOverflowX}, body ${d.bodyOverflowX})`);
        console.log("boxes past the right edge or scrolling inside themselves:");
        for (const b of d.boxes) console.log(`  ${b.sel}  left=${b.left} right=${b.right} width=${b.width} sw=${b.sw} cw=${b.cw} overflow-x=${b.overflowX} position=${b.position} display=${b.display} white-space=${b.whiteSpace}${b.clipAncestors.length ? " clipped-by=" + b.clipAncestors.join(">") : ""}${b.text ? " «" + b.text + "»" : ""}`);
        console.log("text runs past the right edge (token, parent, left→right):");
        for (const r of d.runs) console.log(`  ${r.parent}  ${r.left}→${r.right}  «${r.text}»`);
        console.log("line layout of containers that scroll inside themselves (child node, left→right, top, rect count, white-space):");
        for (const l of d.layout) { console.log(`  ${l.sel} ${l.left}→${l.right} scrollWidth=${l.sw}`); for (const k of l.kids) console.log(`      ${k.node}  ${k.left}→${k.right}  top=${k.top} rects=${k.rects} ${k.whiteSpace}${k.text ? " «" + k.text + "»" : ""}`); }
        console.log("subtrees whose hiding shrinks the document (owner chain):");
        for (const o of d.ownerChain) console.log(`  ${"  ".repeat(o.depth)}${o.sel} ${o.cls ? "." + o.cls.split(" ").join(".") : ""} -> width ${o.hiddenWidth}`);
      }
    }
    process.exit(0);
  }

  for (const page of pages) {
    const url = `http://127.0.0.1:${port}/${page}`;
    const states = [];
    try {
      for (const vp of VIEWPORTS) {
        const [w, h] = vp.split("x").map(Number);
        await load(url, w, h);
        const details = await hasDetails();
        for (const open of details ? [false, true] : [false]) {
          await setDetails(open);
          await sleep(200);
          const m = await evaluate(MEASURE);
          states.push({ vp, open, vw: m.vw, sw: m.sw, nOff: m.nOff, offenders: m.offenders, pseudo: m.pseudo });
        }
      }
    } catch (e) { loadErrors++; rows.push({ page, error: String(e.message || e) }); continue; }
    rows.push({ page, states });
  }
} finally {
  browser.close();
  server.close();
}

if (!diagPage) {
  const bad = rows.filter((r) => r.error || r.states.some((s) => s.sw > s.vw || s.nOff > 0));
  console.log(`reflow 320 — ${pages.length} page(s) under ${ROOT} — browser ${browser.version} — ${new Date().toISOString()}`);
  const cols = VIEWPORTS.flatMap((vp) => [`${vp} closed`, `${vp} open`]).join(" | ");
  console.log(`page | ${cols}   (document width / elements past the right edge)`);
  for (const r of rows) {
    if (r.error) { console.log(`${r.page} | LOAD ERROR ${r.error}`); continue; }
    const cell = (vp, open) => { const s = r.states.find((x) => x.vp === vp && x.open === open); return s ? `${s.sw}/${s.nOff}` : "-"; };
    console.log(`${r.page} | ${VIEWPORTS.flatMap((vp) => [cell(vp, false), cell(vp, true)]).join(" | ")}`);
    for (const s of r.states) {
      for (const o of s.offenders) if (s.nOff > 0) console.log(`    ${s.vp} ${s.open ? "open" : "closed"}: ${o} past the right edge`);
      for (const o of s.pseudo) console.log(`    ${s.vp} ${s.open ? "open" : "closed"}: pseudo ${o}`);
    }
  }
  const good = rows.filter((r) => !r.error && !bad.includes(r)).length;
  console.log(`${good} of ${rows.length} page(s) fit 320 CSS px${bad.length ? `; FAILING: ${bad.map((r) => r.page).join(", ")}` : ""}`);
  process.exit(loadErrors ? 2 : bad.length ? 1 : 0);
}
