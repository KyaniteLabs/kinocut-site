import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// ISO 8601 date-time that carries a timezone: `Z` or a `±HH:MM` offset.
// Google Search Console rejects a bare date for VideoObject `uploadDate`
// ("Invalid datetime value for 'uploadDate'", "Datetime property 'uploadDate' is missing a timezone").
const ISO_DATE_TIME_WITH_TIMEZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function jsonLdBlocks(document) {
  const pattern = /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi;
  return [...document.matchAll(pattern)].map((match) => match[1]);
}

// Every object in a parsed JSON-LD document, whether the top level is an object,
// an array, or carries its nodes under `@graph` (or nests them deeper).
function collectNodes(value, nodes = []) {
  if (Array.isArray(value)) value.forEach((item) => collectNodes(item, nodes));
  else if (value && typeof value === "object") {
    nodes.push(value);
    Object.values(value).forEach((item) => collectNodes(item, nodes));
  }
  return nodes;
}

const typesOf = (node) => (Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]]).filter((type) => typeof type === "string");
const nonEmptyText = (value) => typeof value === "string"
  ? value.trim().length > 0
  : Array.isArray(value) && value.length > 0 && value.every(nonEmptyText);

export function validateVideoObjects(data) {
  const videos = collectNodes(data).filter((node) => typesOf(node).includes("VideoObject"));
  assert.ok(videos.length > 0, "JSON-LD contains no VideoObject");
  for (const video of videos) {
    assert.ok(nonEmptyText(video.name), "VideoObject name is missing or empty");
    assert.ok(nonEmptyText(video.thumbnailUrl), "VideoObject thumbnailUrl is missing or empty");
    const { uploadDate } = video;
    assert.ok(
      typeof uploadDate === "string" && ISO_DATE_TIME_WITH_TIMEZONE.test(uploadDate),
      `VideoObject uploadDate must be an ISO 8601 date-time with a timezone, got ${JSON.stringify(uploadDate)}`,
    );
    assert.ok(Number.isFinite(Date.parse(uploadDate)), `VideoObject uploadDate is not a real instant: ${uploadDate}`);
  }
  return videos;
}

const parsedJsonLd = () => jsonLdBlocks(html).map((block) => JSON.parse(block));

test("every JSON-LD block in index.html parses as JSON", () => {
  const blocks = jsonLdBlocks(html);
  assert.ok(blocks.length > 0, "index.html has no application/ld+json script");
  for (const block of blocks) assert.doesNotThrow(() => JSON.parse(block));
});

test("every VideoObject in index.html has name, thumbnailUrl and a zoned uploadDate", () => {
  const videos = parsedJsonLd().flatMap((data) => validateVideoObjects(data));
  assert.ok(videos.length > 0);
  for (const video of videos) {
    assert.ok(typesOf(video).includes("VideoObject"));
  }
});

test("the validator rejects the Search Console uploadDate failures", () => {
  const valid = { "@context": "https://schema.org", "@graph": [{ "@type": "VideoObject", name: "Film", thumbnailUrl: "https://kinocut.dev/img/showcase/poster.jpg", uploadDate: "2026-07-28T06:25:03Z" }] };
  assert.equal(validateVideoObjects(valid).length, 1);
  assert.equal(validateVideoObjects([valid["@graph"][0]]).length, 1, "top-level array");
  assert.equal(validateVideoObjects({ ...valid["@graph"][0], "@type": ["VideoObject", "Thing"] }).length, 1, "@type array");
  assert.doesNotThrow(() => validateVideoObjects({ ...valid, "@graph": [{ ...valid["@graph"][0], uploadDate: "2026-07-28T06:25:03+02:00" }] }), "numeric offset");
  assert.throws(() => validateVideoObjects({ ...valid, "@graph": [{ ...valid["@graph"][0], uploadDate: "2026-07-28" }] }), /date-time with a timezone/, "bare date");
  assert.throws(() => validateVideoObjects({ ...valid, "@graph": [{ ...valid["@graph"][0], uploadDate: "2026-07-28T06:25:03" }] }), /date-time with a timezone/, "missing timezone");
  assert.throws(() => validateVideoObjects({ ...valid, "@graph": [{ ...valid["@graph"][0], uploadDate: "2026-13-45T06:25:03Z" }] }), /not a real instant/, "impossible date");
  assert.throws(() => validateVideoObjects({ ...valid, "@graph": [{ ...valid["@graph"][0], name: " " }] }), /name/);
  assert.throws(() => validateVideoObjects({ ...valid, "@graph": [{ ...valid["@graph"][0], thumbnailUrl: undefined }] }), /thumbnailUrl/);
  assert.throws(() => validateVideoObjects({ ...valid, "@graph": [{ "@type": "WebSite" }] }), /no VideoObject/);
});
