import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const publishedVersion = "2.6.1";
const publishedDate = "2026-12-29";
const publishedMcp = "210";
const publishedCli = "180";
const publishedDefaultMcp = "18";
const shimVersion = "1.6.32";
// Published counts follow the verified Kinocut 2.6.1 release (KINOCUT_TOOLS=all).
const versionPattern = publishedVersion.replaceAll(".", "\\.");
const AGENT_DISCOVERY_FILES = ["functions/[[path]].js", "netlify/edge-functions/agent-discovery.js"];

test("current public surfaces agree on published and development claims", () => {
  const index = readFileSync(join(root, "index.html"), "utf8");
  const llms = readFileSync(join(root, "llms.txt"), "utf8");
  const changelog = readFileSync(join(root, "changelog.html"), "utf8");
  const faq = readFileSync(join(root, "faq.html"), "utf8");
  const spanish = readFileSync(join(root, "es-content.html"), "utf8");
  const rename = readFileSync(join(root, "rename.html"), "utf8");

  assert.match(index, new RegExp(`softwareVersion": "${versionPattern}"`));
  assert.match(index, new RegExp(`"dateModified": "${publishedDate}"`));
  assert.match(index, new RegExp(`<strong>${publishedMcp}</strong>.*MCP tools published`, "s"));
  assert.match(index, new RegExp(`${publishedMcp} MCP tools / ${publishedCli} CLI`));
  assert.match(index, new RegExp(`${publishedMcp} MCP tools / ${publishedCli} CLI commands`));

  assert.match(llms, new RegExp(`Latest published release:\\*\\* ${versionPattern} \\(${publishedDate}\\)`));
  assert.doesNotMatch(llms, /1\.15\.2 \(2026-09-24\)/);
  assert.match(llms, new RegExp(`Published surface:\\*\\* ${publishedMcp} MCP tools / ${publishedCli} CLI commands \\(${publishedDefaultMcp} MCP tools listed by default\\)`));
  assert.match(llms, new RegExp(`Development-tip:\\*\\* equals the published release \\(${versionPattern}; no further release candidate yet\\): ${publishedMcp} MCP tools \\/ ${publishedCli} CLI commands`));
  assert.match(llms, new RegExp(`${shimVersion.replaceAll(".", "\\.")} shim installs kinocut ${versionPattern}`));
  assert.doesNotMatch(llms, /1\.6\.11 shim/);
  assert.match(llms, /kinocut\.dev\/bench\.html/);
  assert.match(changelog, new RegExp(`${publishedMcp} MCP / ${publishedCli} CLI`));
  assert.match(changelog, new RegExp(`Latest published package: <strong>${versionPattern}</strong> \\(${publishedDate}; ${publishedMcp} MCP / ${publishedCli} CLI\\)`));
  assert.match(changelog, /operator routes/);
  assert.match(changelog, /bounded input validation/);
  assert.match(changelog, /verified stereo mastering, guarded Revideo operations/);
  assert.match(spanish, new RegExp(`${publishedMcp} herramientas MCP y ${publishedCli} comandos CLI`));
  assert.match(spanish, new RegExp(`registro por defecto es ${publishedDefaultMcp} herramientas`));
  assert.match(index, new RegExp(`${publishedMcp} structured tools in published`));
  assert.match(faq, new RegExp(`Kinocut ${versionPattern} is active on the official MCP Registry`));
  assert.match(rename, new RegExp(`current release is <code>${versionPattern}</code>`));
  assert.match(index, new RegExp(`edit bay · ${versionPattern}</span>`));

  for (const [name, body] of [["index.html", index], ["llms.txt", llms], ["changelog.html", changelog], ["es-content.html", spanish]]) {
    assert.doesNotMatch(body, /1\.8\.0|142 MCP|142 herramientas|121 CLI/, `${name} contains a stale current claim`);
  }

  // Previous cuts (2.5.0, 2.4.0, 2.2.0, 1.16.5) are history only (changelog.html keeps dated "Previous" rows).
  for (const [name, body] of [["index.html", index], ["llms.txt", llms], ["es-content.html", spanish]]) {
    assert.doesNotMatch(body, /1\.16\.5|205 MCP|205 structured|205 herramientas|\+ 205 tools|177 CLI|177 comandos|2\.2\.0|208 MCP|208 structured|208 herramientas|\+ 208 tools|178 CLI|178 comandos|1\.6\.24|179 CLI|179 comandos|1\.6\.27|1\.6\.28/, `${name} still carries a claim from a superseded cut`);
  }

  for (const name of readdirSync(root).filter((candidate) => candidate.endsWith(".html"))) {
    const body = readFileSync(join(root, name), "utf8");
    if (body.includes("chip--trust")) {
      assert.match(body, new RegExp(`chip--trust">${versionPattern} published`), `${name} has a stale release chip`);
    }
    assert.doesNotMatch(body, /1\.8\.0|142 MCP|142 herramientas|121 CLI/, `${name} contains a stale release claim`);
    assert.doesNotMatch(body, /--platform shorts|--count 3|161 herramientas MCP/, `${name} contains an obsolete public claim`);
  }

  assert.match(index, /kino<\/span> repurpose ep-42\.mp4 --platforms youtube-shorts tiktok instagram-reel/);
});

test("v2.5.0 visual tour references all ten optimized captures, promo media, and no placeholders", () => {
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
  assert.match(index, /\/img\/v25\/10-omarchy-live-sync\.webp/, "index.html missing 10-omarchy-live-sync.webp");
  assert.match(index, /\/img\/v25\/kinocut-2\.5\.0-promo\.mp4/, "index.html missing promo MP4");
  assert.match(index, /\/img\/v25\/kinocut-2\.5\.0-promo-poster\.jpg/, "index.html missing JPEG poster");
  for (const name of readdirSync(root).filter((candidate) => candidate.endsWith(".html"))) {
    const body = readFileSync(join(root, name), "utf8");
    assert.doesNotMatch(body, /__PROMO_/, `${name} still contains a __PROMO_ placeholder`);
    assert.doesNotMatch(body, /id=["']credits["']/i, `${name} must not carry a website credits section`);
  }
  for (const [name, body] of [["index.html", index], ["bench.html", bench], ["changelog.html", changelog], ["llms.txt", llms], ["sitemap.xml", sitemap]]) {
    assert.match(body, /v2-5\.html/, `${name} missing link to v2-5.html`);
  }
});

test("every pointer at the visual tour states the page's own surface count", () => {
  const tour = readFileSync(join(root, "v2-5.html"), "utf8");
  const plates = (tour.match(/class="surface-plate(?=[ "])/g) || []).length;
  const words = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten", 11: "eleven", 12: "twelve" };
  assert.ok(plates >= 2, 'v2-5.html marks its surfaces with class="surface-plate"');
  // changelog.html carries the page's own tour pointer: "Visual tour (N surfaces & release film)".
  for (const name of ["llms.txt", "changelog.html", "functions/[[path]].js", "netlify/edge-functions/agent-discovery.js"]) {
    const body = readFileSync(join(root, name), "utf8");
    const tourLines = body
      .split("\n")
      .filter((line) => /v2-5\.html|Visual tour/i.test(line))
      .join("\n");
    assert.ok(tourLines, `${name} is missing a visual tour pointer`);
    assert.match(tourLines, new RegExp(`(?:\\b${plates} surfaces\\b|\\ball ${words[plates]}\\b)`), `${name} does not state ${plates} tour surfaces`);
    for (const [count, word] of Object.entries(words)) {
      if (Number(count) === plates) continue;
      assert.doesNotMatch(tourLines, new RegExp(`(?:\\b${count} surfaces\\b|\\ball ${word}\\b)`), `${name} states ${count} tour surfaces`);
    }
  }
});

test("agent discovery search documents name the published release, never a candidate", () => {
  for (const name of AGENT_DISCOVERY_FILES) {
    const body = readFileSync(join(root, name), "utf8");
    assert.match(body, new RegExp(`MCP tools in published ${versionPattern} \\(${publishedDefaultMcp} listed by default\\)`), `${name} does not name the published release`);
    assert.doesNotMatch(body, /\b\d+\.\d+\.\d+ RC\b/, `${name} still presents a release candidate`);
  }
});

test("version bump helper preserves structured count markup", () => {
  const sandbox = mkdtempSync(join(tmpdir(), "kinocut-site-bump-"));
  try {
    mkdirSync(join(sandbox, "scripts"));
    cpSync(join(root, "scripts", "bump-published-version.sh"), join(sandbox, "scripts", "bump-published-version.sh"));
    writeFileSync(
      join(sandbox, "index.html"),
      "<strong>142</strong> 142 MCP tools 142 structured MCP tools 142 herramientas + 142 tools 1.8.0\n",
    );
    writeFileSync(join(sandbox, "llms.txt"), "142 MCP tools 1.8.0\n");
    execFileSync("bash", [join(sandbox, "scripts", "bump-published-version.sh"), "1.11.1", "161", "1.8.0", "142"]);

    const result = readFileSync(join(sandbox, "index.html"), "utf8");
    assert.match(result, /<strong>161<\/strong>/);
    assert.doesNotMatch(result, /<li><\/strong>/);
    assert.match(result, /161 MCP tools/);
    assert.match(result, /161 structured MCP tools/);
    assert.match(result, /161 herramientas/);
    assert.match(result, /\+ 161 tools/);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test("deployment documentation names the actual production host", () => {
  const readme = readFileSync(join(root, "README.md"), "utf8");
  const agentRules = readFileSync(join(root, "AGENTS.md"), "utf8");

  for (const body of [readme, agentRules]) {
    assert.match(body, /Cloudflare Pages/);
    assert.match(body, /npx wrangler pages deploy \. --project-name kinocut-dev --branch main/);
    assert.doesNotMatch(body, /npx netlify deploy --prod/);
    assert.doesNotMatch(body, /GitHub Pages serves|GitHub Pages → \*\*kinocut\.dev/);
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
