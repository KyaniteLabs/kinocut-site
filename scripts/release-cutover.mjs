#!/usr/bin/env node
// Deterministic release cutover for kinocut-site.
// Updates ONLY declared current-claim contexts (release.json, data-release="*"
// HTML slots, non-VideoObject JSON-LD fields, and llms.txt header lines).
// Historical release callouts and dated prose are never touched.
//
// Usage:
//   node scripts/release-cutover.mjs <path-to-public_claims.json> [--check] [--root <dir>]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function fail(msg) {
  console.error(`release-cutover: ${msg}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { check: false, root: process.cwd(), claimsPath: null, date: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--check") args.check = true;
    else if (a === "--root") args.root = resolve(argv[++i] || "");
    else if (a === "--date") args.date = argv[++i] || "";
    else if (!args.claimsPath && !a.startsWith("-")) args.claimsPath = resolve(a);
    else fail(`unknown argument: ${a}`);
  }
  if (!args.claimsPath) fail("usage: node scripts/release-cutover.mjs <public_claims.json> [--check] [--root <dir>]");
  return args;
}

function loadTargetRelease(claimsPath, prev, dateOverride) {
  let claims;
  try {
    claims = JSON.parse(readFileSync(claimsPath, "utf8"));
  } catch (err) {
    fail(`could not read ${claimsPath}: ${err.message}`);
  }
  const version = claims.published_version;
  const shim = claims.published_mcp_video_version ?? prev.shim;
  const date = dateOverride || claims.published_date || prev.date;
  const mcp = claims.published_mcp_tools;
  const cli = claims.published_cli_commands;
  const defaultMcp = claims.development_default_mcp_tools ?? claims.published_default_mcp_tools ?? prev.defaultMcp;

  if (typeof version !== "string" || !SEMVER_RE.test(version)) fail(`invalid published_version: ${version}`);
  if (typeof shim !== "string" || !SEMVER_RE.test(shim)) fail(`invalid published_mcp_video_version: ${shim}`);
  if (typeof date !== "string" || !DATE_RE.test(date)) fail(`invalid published_date: ${date}`);
  for (const [k, v] of [["published_mcp_tools", mcp], ["published_cli_commands", cli], ["defaultMcp", defaultMcp]]) {
    if (!Number.isInteger(v) || v <= 0) fail(`${k} must be a positive integer, got ${JSON.stringify(v)}`);
  }
  return { version, date, shim, mcp, cli, defaultMcp };
}

function slotValue(kind, next) {
  switch (kind) {
    case "version": return next.version;
    case "date": return next.date;
    case "shim": return next.shim;
    case "mcp": return String(next.mcp);
    case "cli": return String(next.cli);
    case "default-mcp": return String(next.defaultMcp);
    case "version-chip": return `${next.version} published`;
    case "bay-label": return `edit bay · ${next.version}`;
    case "shim-pin": return `mcp-video==${next.shim}`;
    case "kinocut-pin": return `kinocut==${next.version}`;
    default: fail(`unknown data-release slot: ${kind}`);
  }
}

function updateDataReleaseSlots(html, next) {
  return html.replace(
    /(<[a-zA-Z0-9-]+\b[^>]*\bdata-release="([^"]+)"[^>]*>)([^<]*)(<\/[a-zA-Z0-9-]+>)/g,
    (match, open, kind, _inner, close) => {
      if (kind === "history") return match;
      return `${open}${slotValue(kind, next)}${close}`;
    },
  );
}

function updateJsonLdNode(node, next) {
  if (Array.isArray(node)) {
    for (const item of node) updateJsonLdNode(item, next);
    return;
  }
  if (!node || typeof node !== "object") return;
  const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
  // VideoObject describes historical release films — never rewrite them.
  if (types.includes("VideoObject")) return;
  if ("softwareVersion" in node && typeof node.softwareVersion === "string") {
    node.softwareVersion = next.version;
  }
  if ("dateModified" in node && typeof node.dateModified === "string") {
    node.dateModified = next.date;
  }
  if (Array.isArray(node.featureList)) {
    node.featureList = node.featureList.map((entry) =>
      typeof entry === "string" && /^\d+ MCP tools in published \d+\.\d+\.\d+/.test(entry)
        ? `${next.mcp} MCP tools in published ${next.version} (${next.defaultMcp} listed by default)`
        : entry,
    );
  }
  for (const val of Object.values(node)) updateJsonLdNode(val, next);
}

function updateJsonLd(html, next) {
  return html.replace(
    /(<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>\s*)([\s\S]*?)(\s*<\/script\s*>)/gi,
    (match, open, body, close) => {
      let data;
      try {
        data = JSON.parse(body);
      } catch {
        return match;
      }
      const before = JSON.stringify(data);
      updateJsonLdNode(data, next);
      if (JSON.stringify(data) === before) return match;
      const indent = (body.match(/\n([ \t]+)"/) || [, "  "])[1].length || 2;
      const lead = (open.match(/\n([ \t]+)$/) || [, ""])[1];
      const formatted = JSON.stringify(data, null, indent)
        .split("\n")
        .map((line, idx) => (idx === 0 ? line : lead + line))
        .join("\n");
      return `${open}${formatted}${close}`;
    },
  );
}

function updateLlms(text, next) {
  return text
    .split("\n")
    .map((line) => {
      if (line.startsWith("Last-updated:")) {
        return `Last-updated: ${next.date}`;
      }
      if (line.startsWith("- **Latest published release:**")) {
        return `- **Latest published release:** ${next.version} (${next.date})`;
      }
      if (line.startsWith("- **Published surface:**")) {
        return `- **Published surface:** ${next.mcp} MCP tools / ${next.cli} CLI commands (${next.defaultMcp} MCP tools listed by default)`;
      }
      if (line.startsWith("- **Development-tip:**")) {
        return `- **Development-tip:** equals the published release (${next.version}; no further release candidate yet): ${next.mcp} MCP tools / ${next.cli} CLI commands`;
      }
      if (line.includes("shim installs kinocut") && line.includes("pip install --upgrade mcp-video")) {
        return `pip install --upgrade mcp-video   # ${next.shim} shim installs kinocut ${next.version}`;
      }
      return line;
    })
    .join("\n");
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const releasePath = join(args.root, "release.json");
  if (!existsSync(releasePath)) fail(`missing ${releasePath}`);
  const prev = JSON.parse(readFileSync(releasePath, "utf8"));
  const next = loadTargetRelease(args.claimsPath, prev, args.date);

  const changes = [];
  const record = (rel, before, after) => {
    if (before === after) return;
    changes.push(rel);
    if (!args.check) writeFileSync(join(args.root, rel), after, "utf8");
  };

  record("release.json", readFileSync(releasePath, "utf8"), JSON.stringify(next, null, 2) + "\n");

  for (const name of readdirSync(args.root).filter((n) => n.endsWith(".html")).sort()) {
    const before = readFileSync(join(args.root, name), "utf8");
    const after = updateJsonLd(updateDataReleaseSlots(before, next), next);
    record(name, before, after);
  }

  const llmsPath = join(args.root, "llms.txt");
  if (existsSync(llmsPath)) {
    const before = readFileSync(llmsPath, "utf8");
    record("llms.txt", before, updateLlms(before, next));
  }

  if (args.check) {
    if (changes.length) {
      console.error(`release-cutover --check: drift in ${changes.join(", ")}`);
      process.exit(1);
    }
    console.log(`release-cutover --check: clean (${next.version}, ${next.mcp} MCP / ${next.cli} CLI)`);
    return;
  }
  console.log(`release-cutover: updated ${changes.length} file(s) for ${next.version}${changes.length ? ` (${changes.join(", ")})` : ""}`);
}

main();
