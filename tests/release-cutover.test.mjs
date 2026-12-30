import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts", "release-cutover.mjs");

function makeSandbox() {
  const dir = mkdtempSync(join(tmpdir(), "kinocut-cutover-"));
  writeFileSync(
    join(dir, "release.json"),
    JSON.stringify({ version: "2.6.0", date: "2026-12-28", shim: "1.6.31", mcp: 210, cli: 180, defaultMcp: 18 }, null, 2) + "\n",
  );
  writeFileSync(
    join(dir, "index.html"),
    [
      '<span class="chip chip--trust" data-release="version-chip">2.6.0 published</span>',
      '<span data-release="bay-label">edit bay · 2.6.0</span>',
      '<strong data-release="mcp">210</strong>',
      '<script type="application/ld+json">',
      JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": ["SoftwareApplication", "SoftwareSourceCode"],
            "softwareVersion": "2.6.0",
            "dateModified": "2026-12-28",
            "featureList": ["210 MCP tools in published 2.6.0 (18 listed by default)"],
          },
          {
            "@type": "VideoObject",
            "name": "Kinocut 2.6.0 film",
            "softwareVersion": "2.6.0",
            "dateModified": "2026-12-28",
            "uploadDate": "2026-12-28T00:00:00Z",
          },
        ],
      }, null, 2),
      "</script>",
    ].join("\n") + "\n",
  );
  writeFileSync(
    join(dir, "changelog.html"),
    [
      '<div class="doc-callout" data-release-history><strong>2.6.0 · 2026-12-28</strong> Historical text naming 2.6.0.</div>',
      '<tr><td>Hermes</td><td>PR open for <code>2.6.0</code></td></tr>',
    ].join("\n") + "\n",
  );
  writeFileSync(
    join(dir, "llms.txt"),
    [
      "Last-updated: 2026-12-28",
      "- **Latest published release:** 2.6.0 (2026-12-28)",
      "- **Published surface:** 210 MCP tools / 180 CLI commands (18 MCP tools listed by default)",
      "- **Development-tip:** equals the published release (2.6.0; no further release candidate yet): 210 MCP tools / 180 CLI commands",
      "pip install --upgrade mcp-video   # 1.6.31 shim installs kinocut 2.6.0",
    ].join("\n") + "\n",
  );
  writeFileSync(
    join(dir, "claims.json"),
    JSON.stringify({
      published_version: "2.6.1",
      published_date: "2026-12-29",
      published_mcp_video_version: "1.6.32",
      published_mcp_tools: 212,
      published_cli_commands: 181,
      development_default_mcp_tools: 19,
    }),
  );
  return dir;
}

test("release-cutover updates current slots and JSON-LD while leaving history untouched", () => {
  const dir = makeSandbox();
  try {
    const beforeChangelog = readFileSync(join(dir, "changelog.html"), "utf8");
    execFileSync(process.execPath, [SCRIPT, join(dir, "claims.json"), "--root", dir]);

    const release = JSON.parse(readFileSync(join(dir, "release.json"), "utf8"));
    assert.deepEqual(release, { version: "2.6.1", date: "2026-12-29", shim: "1.6.32", mcp: 212, cli: 181, defaultMcp: 19 });

    assert.equal(readFileSync(join(dir, "changelog.html"), "utf8"), beforeChangelog);

    const index = readFileSync(join(dir, "index.html"), "utf8");
    assert.match(index, /data-release="version-chip">2\.6\.1 published</);
    assert.match(index, /data-release="bay-label">edit bay · 2\.6\.1</);
    assert.match(index, /data-release="mcp">212</);
    const ld = JSON.parse(index.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(ld["@graph"][0].softwareVersion, "2.6.1");
    assert.equal(ld["@graph"][0].dateModified, "2026-12-29");
    assert.equal(ld["@graph"][0].featureList[0], "212 MCP tools in published 2.6.1 (19 listed by default)");
    assert.equal(ld["@graph"][1].softwareVersion, "2.6.0");
    assert.equal(ld["@graph"][1].dateModified, "2026-12-28");

    const llms = readFileSync(join(dir, "llms.txt"), "utf8");
    assert.match(llms, /^Last-updated: 2026-12-29$/m);
    assert.match(llms, /1\.6\.32 shim installs kinocut 2\.6\.1/);

    // Idempotent re-run and --check mode both succeed cleanly.
    const checkOut = spawnSync(process.execPath, [SCRIPT, join(dir, "claims.json"), "--root", dir, "--check"], { encoding: "utf8" });
    assert.equal(checkOut.status, 0, checkOut.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("release-cutover rejects non-integer counts", () => {
  const dir = makeSandbox();
  try {
    writeFileSync(
      join(dir, "bad.json"),
      JSON.stringify({ published_version: "2.6.1", published_date: "2026-12-29", published_mcp_tools: "210", published_cli_commands: 180 }),
    );
    const res = spawnSync(process.execPath, [SCRIPT, join(dir, "bad.json"), "--root", dir], { encoding: "utf8" });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /positive integer/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
