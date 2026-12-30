import assert from "node:assert/strict";
import test from "node:test";

import { onRequest, htmlToMarkdown } from "../functions/[[path]].js";

const makeHtmlNext = (body = "<!doctype html><html><head><style>.x{color:red}</style><script>alert(1)</script></head><body><h1>Kinocut</h1><p>Local-first &amp;lt;safe&amp;gt; editing.</p></body></html>") =>
  async () => new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8" } });

test("homepage adds all 7 discovery Link headers and Vary: Accept", async () => {
  const response = await onRequest({ request: new Request("https://kinocut.dev/"), next: makeHtmlNext() });
  const link = response.headers.get("Link") || "";
  assert.equal(link.split(", </").length, 7);
  assert.match(link, /agent-card\.json/);
  assert.match(link, /rel="api-catalog"/);
  assert.match(response.headers.get("Vary") || "", /Accept/i);
});

test("homepage negotiates Markdown, strips script/style, decodes &amp; last, and omits HEAD body", async () => {
  const response = await onRequest({
    request: new Request("https://kinocut.dev/", { headers: { Accept: "text/markdown" } }),
    next: makeHtmlNext(),
  });
  assert.equal(response.headers.get("Content-Type"), "text/markdown; charset=utf-8");
  assert.match(response.headers.get("Vary") || "", /Accept/i);
  const text = await response.text();
  assert.match(text, /---\nagent:\n[\s\S]*endpoint: "https:\/\/kinocut\.dev\/\.well-known\/search\?q=\{query\}"/);
  assert.match(text, /# Kinocut/);
  assert.doesNotMatch(text, /alert\(1\)|color:red/);
  assert.match(text, /&lt;safe&gt;/);
  assert.equal(htmlToMarkdown("<h2>Guide</h2>"), "## Guide\n");

  const head = await onRequest({
    request: new Request("https://kinocut.dev/", { method: "HEAD", headers: { Accept: "text/markdown" } }),
    next: makeHtmlNext(),
  });
  assert.equal(await head.text(), "");
});

test("search endpoint serves Markdown results and explicit zero-match response", async () => {
  const response = await onRequest({ request: new Request("https://kinocut.dev/.well-known/search?q=cinema") });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "text/markdown; charset=utf-8");
  assert.equal(response.headers.get("Accept-Query"), "q");
  assert.match(await response.text(), /^# Search results for "cinema"[\s\S]*Cinema-Glass/);

  const miss = await onRequest({ request: new Request("https://kinocut.dev/.well-known/search?q=zzzznotfound") });
  assert.match(await miss.text(), /No matching documentation\. Try: install, integrations, bench, receipt, visual tour\./);
});

test("MCP completes initialize, list, valid call, and rejects empty goal with -32602", async () => {
  for (const [id, method, params] of [
    [1, "initialize", undefined],
    [2, "tools/list", undefined],
    [3, "tools/call", { name: "find_workflow", arguments: { goal: "caption a clip" } }],
  ]) {
    const response = await onRequest({
      request: new Request("https://kinocut.dev/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) }),
    });
    const body = await response.json();
    assert.equal(body.id, id);
    assert.ok(body.result);
  }
  const bad = await onRequest({
    request: new Request("https://kinocut.dev/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "find_workflow", arguments: { goal: "   " } } }) }),
  });
  assert.equal((await bad.json()).error.code, -32602);
});

test("A2A routes a question without claiming media access", async () => {
  const response = await onRequest({
    request: new Request("https://kinocut.dev/a2a/v1", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 4, method: "SendMessage", params: { message: { messageId: "m1", role: "ROLE_USER", parts: [{ text: "How do I install it?" }] } } }),
    }),
  });
  const body = await response.json();
  assert.match(body.result.message.parts[0].text, /cannot read local files/);
  assert.match(body.result.message.parts[0].text, /install\.html/);
});

test("server-card, oauth 404, and health endpoints return expected contracts", async () => {
  const card = await onRequest({ request: new Request("https://kinocut.dev/mcp/server-card") });
  assert.equal(card.status, 200);
  assert.match(card.headers.get("Content-Type") || "", /application\/mcp-server-card\+json/);
  assert.equal((await card.json()).name, "dev.kinocut/guide");

  const oauth = await onRequest({ request: new Request("https://kinocut.dev/.well-known/oauth-protected-resource") });
  assert.equal(oauth.status, 404);
  assert.equal((await oauth.json()).error, "not_found");

  const health = await onRequest({ request: new Request("https://kinocut.dev/api/health") });
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);
});
