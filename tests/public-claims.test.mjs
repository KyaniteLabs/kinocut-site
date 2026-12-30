import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const RELEASE = JSON.parse(readFileSync(join(root, "release.json"), "utf8"));

function expectedSlot(kind) {
  switch (kind) {
    case "version": return RELEASE.version;
    case "date": return RELEASE.date;
    case "shim": return RELEASE.shim;
    case "mcp": return String(RELEASE.mcp);
    case "cli": return String(RELEASE.cli);
    case "default-mcp": return String(RELEASE.defaultMcp);
    case "version-chip": return `${RELEASE.version} published`;
    case "bay-label": return `edit bay · ${RELEASE.version}`;
    case "shim-pin": return `mcp-video==${RELEASE.shim}`;
    case "kinocut-pin": return `kinocut==${RELEASE.version}`;
    default: throw new Error(`unexpected data-release slot: ${kind}`);
  }
}

function collectNodes(value, out = []) {
  if (Array.isArray(value)) value.forEach((v) => collectNodes(v, out));
  else if (value && typeof value === "object") {
    out.push(value);
    Object.values(value).forEach((v) => collectNodes(v, out));
  }
  return out;
}

const htmlFiles = () => readdirSync(root).filter((n) => n.endsWith(".html")).sort();

test("current public surfaces agree structurally with release.json", () => {
  const index = readFileSync(join(root, "index.html"), "utf8");
  const llms = readFileSync(join(root, "llms.txt"), "utf8");

  // Every data-release slot across root HTML matches release.json.
  let slotCount = 0;
  for (const name of htmlFiles()) {
    const body = readFileSync(join(root, name), "utf8");
    if (body.includes("chip--trust")) {
      assert.match(
        body,
        new RegExp(`chip--trust"[^>]*data-release="version-chip">${RELEASE.version.replaceAll(".", "\\.")} published`),
        `${name} has an untagged or stale chip--trust badge`,
      );
    }
    for (const match of body.matchAll(/<[a-zA-Z0-9-]+\b[^>]*\bdata-release="([^"]+)"[^>]*>([^<]*)<\/[a-zA-Z0-9-]+>/g)) {
      const [, kind, text] = match;
      if (kind === "history") continue;
      slotCount++;
      assert.equal(text.trim(), expectedSlot(kind), `${name} data-release="${kind}" drifted`);
    }
    // No untagged kinocut==X.Y.Z install pins outside historical records.
    if (name !== "changelog.html" && name !== "v2-5.html") {
      const stripped = body
        .replace(/<[^>]*\bdata-release="(?:kinocut-pin|shim-pin|history)"[^>]*>[\s\S]*?<\/[a-zA-Z0-9-]+>/g, "")
        .replace(/<script\b[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi, "");
      assert.doesNotMatch(stripped, /kinocut(?:\[[a-z0-9,-]+\])?==\d+\.\d+\.\d+/, `${name} carries an untagged kinocut== pin`);
    }
  }
  assert.ok(slotCount >= 20, `expected >= 20 data-release slots across HTML, found ${slotCount}`);

  // Parse JSON-LD structurally (no regex version checks).
  const ldBlocks = [...index.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)].map((m) => JSON.parse(m[1]));
  const nodes = ldBlocks.flatMap((b) => collectNodes(b));
  const sw = nodes.find((n) => (Array.isArray(n["@type"]) ? n["@type"] : [n["@type"]]).includes("SoftwareApplication"));
  assert.ok(sw, "index.html missing SoftwareApplication JSON-LD");
  assert.equal(sw.softwareVersion, RELEASE.version);
  assert.equal(sw.dateModified, RELEASE.date);
  assert.ok(
    sw.featureList.some((item) => item === `${RELEASE.mcp} MCP tools in published ${RELEASE.version} (${RELEASE.defaultMcp} listed by default)`),
    "SoftwareApplication.featureList missing current published tool counts",
  );

  // llms.txt headers match release.json.
  assert.match(llms, new RegExp(`^Last-updated: ${RELEASE.date}$`, "m"));
  assert.match(llms, new RegExp(`^- \\*\\*Latest published release:\\*\\* ${RELEASE.version.replaceAll(".", "\\.")} \\(${RELEASE.date}\\)$`, "m"));
  assert.match(llms, new RegExp(`${RELEASE.shim.replaceAll(".", "\\.")} shim installs kinocut ${RELEASE.version.replaceAll(".", "\\.")}`));
  assert.match(llms, /kinocut\.dev\/bench\.html/);
  assert.match(llms, /kinocut\.dev\/v2-5\.html/);

  assert.match(index, /kino<\/span> repurpose ep-42\.mp4 --platforms youtube-shorts tiktok instagram-reel/);
});

test("v2.5.0 visual tour references all ten captures, promo media, and no placeholders", () => {
  const tour = readFileSync(join(root, "v2-5.html"), "utf8");
  const index = readFileSync(join(root, "index.html"), "utf8");
  const bench = readFileSync(join(root, "bench.html"), "utf8");
  const changelog = readFileSync(join(root, "changelog.html"), "utf8");
  const llms = readFileSync(join(root, "llms.txt"), "utf8");
  const sitemap = readFileSync(join(root, "sitemap.xml"), "utf8");
  for (const img of [
    "01-edit-bay-projection-gate.webp",
    "02-ab-split-wipe.webp",
    "03-audition-deck.webp",
    "04-desktop-studio.webp",
    "05-popup-trio.webp",
    "06-review-card.webp",
    "07-light-bay-inspector.webp",
    "08-safelight-projection.webp",
    "09-calcite-standby.webp",
    "10-omarchy-live-sync.webp",
    "kinocut-2.5.0-promo.mp4",
    "kinocut-2.5.0-promo-poster.webp",
  ]) {
    assert.match(tour, new RegExp(`/img/v25/${img.replaceAll(".", "\\.")}`), `v2-5.html missing ${img}`);
  }
  assert.match(index, /\/img\/v25\/10-omarchy-live-sync\.webp/);
  assert.match(index, /\/img\/v25\/kinocut-2\.5\.0-promo\.mp4/);
  assert.match(index, /\/img\/v25\/kinocut-2\.5\.0-promo-poster\.jpg/);
  for (const name of htmlFiles()) {
    const body = readFileSync(join(root, name), "utf8");
    assert.doesNotMatch(body, /__PROMO_/, `${name} still contains a __PROMO_ placeholder`);
    assert.doesNotMatch(body, /id=["']credits["']/i, `${name} must not carry a website credits section`);
  }
  for (const [name, body] of [["index.html", index], ["bench.html", bench], ["changelog.html", changelog], ["llms.txt", llms], ["sitemap.xml", sitemap]]) {
    assert.match(body, /v2-5\.html/, `${name} missing link to v2-5.html`);
  }
});

test("every visual tour pointer agrees with v2-5.html plate count", () => {
  const tour = readFileSync(join(root, "v2-5.html"), "utf8");
  const plates = (tour.match(/class="surface-plate(?=[ "])/g) || []).length;
  const wordToNum = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  assert.ok(plates >= 2, 'v2-5.html marks its captures with class="surface-plate"');

  const countRe = /(?:all\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)|(\d+))[- ](?:surfaces?|superficies|captures?|capturas?)/gi;
  let checked = 0;
  for (const name of htmlFiles()) {
    const body = readFileSync(join(root, name), "utf8");
    for (const m of body.matchAll(/<a\b[^>]*href=["'][^"']*v2-5\.html[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const inner = m[1].replace(/<[^>]+>/g, " ");
      for (const cm of inner.matchAll(countRe)) {
        checked++;
        const n = cm[1] ? wordToNum[cm[1].toLowerCase()] : Number(cm[2]);
        assert.equal(n, plates, `${name} tour link states ${n} instead of ${plates}: ${inner.trim()}`);
      }
    }
  }
  for (const name of ["llms.txt", "functions/[[path]].js"]) {
    const body = readFileSync(join(root, name), "utf8");
    const lines = body.split("\n").filter((l) => l.includes("v2-5.html")).join("\n");
    assert.ok(lines, `${name} missing v2-5.html pointer`);
    for (const cm of lines.matchAll(countRe)) {
      checked++;
      const n = cm[1] ? wordToNum[cm[1].toLowerCase()] : Number(cm[2]);
      assert.equal(n, plates, `${name} tour pointer states ${n} instead of ${plates}`);
    }
  }
  assert.ok(checked >= 4, `expected >= 4 tour count mentions checked, found ${checked}`);
});

test("agent discovery search documents name the published release from release.json", () => {
  const body = readFileSync(join(root, "functions/[[path]].js"), "utf8");
  assert.match(body, /RELEASE\.mcp.*RELEASE\.version.*RELEASE\.defaultMcp/);
  assert.doesNotMatch(body, /\b\d+\.\d+\.\d+ RC\b/);
});

test("deployment docs name Cloudflare Pages and no tracked markdown instructs Netlify deploy", () => {
  const readme = readFileSync(join(root, "README.md"), "utf8");
  const agentRules = readFileSync(join(root, "AGENTS.md"), "utf8");
  for (const body of [readme, agentRules]) {
    assert.match(body, /Cloudflare Pages/);
    assert.match(body, /npx wrangler pages deploy \. --project-name kinocut-dev --branch main/);
  }
  const trackedMd = execFileSync("git", ["ls-files", "*.md"], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  assert.ok(trackedMd.length > 0);
  for (const rel of trackedMd) {
    const text = readFileSync(join(root, rel), "utf8");
    assert.doesNotMatch(text, /netlify deploy|Netlify deployment/i, `${rel} references legacy Netlify deployment`);
  }
});

test("published project links use accessible public GitHub destinations", () => {
  const files = readdirSync(root).filter((name) => /\.(html|txt)$/.test(name));
  files.push("README.md", "SHOWCASE.md");
  for (const name of files) {
    const body = readFileSync(join(root, name), "utf8");
    for (const match of body.matchAll(/https?:\/\/[^\s"'<>),]+/g)) {
      const url = new URL(match[0]);
      if (/^\/KyaniteLabs(?:\/(?:kinocut|kinocut-site)(?:[/.]|$)|\/?$)/i.test(url.pathname) && url.hostname !== "ko-fi.com") {
        assert.equal(url.hostname, "github.com", `${name} exposes an inaccessible project destination`);
      }
    }
  }
});
