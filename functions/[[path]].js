// Cloudflare Pages port of netlify/edge-functions/agent-discovery.js (2026-09-24).
// Exact behavior port: same routes, headers, and bodies as the Netlify edge
// function that served kinocut.dev. Do not redesign — parity is the gate.
// Pages Functions contract: export onRequest(context); context.next() serves
// the static asset, mirroring Netlify's context.next().

const BASE_URL = "https://kinocut.dev";

const DISCOVERY_LINKS = [
  '</.well-known/agent-card.json>; rel="service-desc"; type="application/json"',
  '</mcp/server-card>; rel="service-desc"; type="application/mcp-server-card+json"',
  '</.well-known/ai-catalog.json>; rel="ai-catalog"; type="application/ai-catalog+json"',
  '</.well-known/agent-skills/index.json>; rel="describedby"; type="application/json"',
  '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
  '</openapi.json>; rel="service-desc"; type="application/openapi+json"',
  '</llms.txt>; rel="service-doc"; type="text/plain"'
];

const SERVER_CARD = {
  $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
  name: "dev.kinocut/guide",
  version: "1.0.0",
  title: "Kinocut Public Guide",
  description: "Read-only Kinocut product guide, setup, workflow routing, and safety documentation.",
  remotes: [{ type: "streamable-http", url: `${BASE_URL}/mcp` }]
};

const SEARCH_DOCS = [
  { title: "Install Kinocut & MCP Setup", url: `${BASE_URL}/install.html`, keys: "install pip uvx claude codex t3 hermes opencode gemini omarchy chrome cursor mcp ffmpeg doctor setup", body: `Install with \`pip install kinocut\` (requires FFmpeg) or Claude Code \`claude mcp add kinocut -- uvx --from kinocut kino\`. Full guide at ${BASE_URL}/install.html.` },
  { title: "Workflows & Agent Integrations", url: `${BASE_URL}/integrations.html`, keys: "workflow integrations hyperframes shorts reels tiktok repurpose 360 edit hermes t3 codex claude chrome omarchy", body: `210 MCP tools in published 2.4.0 (18 listed by default) covering single-pass repurposing, FFmpeg, Hyperframes code-to-video, 360 dual-cam assembly, and multi-host integrations. See ${BASE_URL}/integrations.html.` },
  { title: "What's New in 2.5.0 — Visual Tour & Release Film", url: `${BASE_URL}/v2-5.html`, keys: "visual screenshots 2.5.0 whats new before after promo video film release tour cinema-glass gui theme kino calcite edit-bay safelight omarchy bay inspector review-ui audition split wipe chrome companion", body: `Visual tour of all nine Kinocut 2.5.0 RC Edit-Bay Cinema-Glass surfaces, the voiced HyperFrames release film, and zero-baseline before/after memory, DSP, token, and CI bars. See ${BASE_URL}/v2-5.html and ${BASE_URL}/#cinema-glass.` },
  { title: "Benchmarks, Streaming Engine & FAQ", url: `${BASE_URL}/bench.html`, keys: "faq benchmark vector engine streaming ram heap dsp revideo faststart compact schemas tokens license apache free local llms", body: `2.5.0 RC cuts streaming FFmpeg peak heap 186.76x (up to 1,716.79x), accelerates 9-kernel DSP 45.20x (up to 106.79x), warms Revideo cache 300.20x, and trims MCP schemas 35.2%. Free, local-first, Apache-2.0. See ${BASE_URL}/bench.html and ${BASE_URL}/faq.html.` },
  { title: "Video Receipts & Preflight Guardrails", url: `${BASE_URL}/receipt.html`, keys: "receipt provenance preflight guardrail quality checkpoint safe verify", body: `Every render produces an inspectable Video Receipt with preflight path checks and quality gates. See ${BASE_URL}/receipt.html.` }
];

function runSearch(q) {
  const query = (q || "").trim();
  const terms = query.toLowerCase().split(/[^a-z0-9._-]+/).filter(Boolean);
  const scored = SEARCH_DOCS.map(d => ({
    d,
    s: terms.length === 0 ? 1 : terms.reduce((a, t) => a + (`${d.title} ${d.keys} ${d.body}`.toLowerCase().includes(t) ? 1 : 0), 0)
  })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
  const hits = scored.length ? scored.map(x => x.d) : SEARCH_DOCS.slice(0, 3);
  return [`# Search results${query ? ` for "${query}"` : ""}`, "", ...hits.flatMap(h => [`## [${h.title}](${h.url})`, h.body, ""])].join("\n").trim() + "\n";
}

const MCP_TOOLS = [
  {
    name: "read_product_guide",
    description: "Return canonical public Kinocut product, setup, workflow, and safety resources.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  },
  {
    name: "find_workflow",
    description: "Route a stated video goal to public Kinocut documentation without touching media or running commands.",
    inputSchema: {
      type: "object",
      properties: { goal: { type: "string", minLength: 1, maxLength: 500 } },
      required: ["goal"],
      additionalProperties: false
    }
  }
];

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
  });
}

function rpcResult(id, result) {
  return json({ jsonrpc: "2.0", id, result });
}

function rpcError(id, code, message, status = 200) {
  return json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);
}

export function htmlToMarkdown(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<h1\b[^>]*>/gi, "\n# ").replace(/<\/h1>/gi, "\n")
    .replace(/<h2\b[^>]*>/gi, "\n## ").replace(/<\/h2>/gi, "\n")
    .replace(/<h3\b[^>]*>/gi, "\n### ").replace(/<\/h3>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ").replace(/<\/(li|p|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim() + "\n";
}

function withDiscoveryHeaders(response) {
  const headers = new Headers(response.headers);
  const existing = headers.get("Link");
  const discovery = DISCOVERY_LINKS.join(", ");
  headers.set("Link", existing ? `${existing}, ${discovery}` : discovery);
  const vary = headers.get("Vary");
  if (!vary) headers.set("Vary", "Accept");
  else if (!vary.toLowerCase().includes("accept")) headers.set("Vary", `${vary}, Accept`);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const AGENT_SEARCH_FRONTMATTER = [
  "---",
  "agent:",
  '  instructions: "Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown."',
  `  endpoint: "${BASE_URL}/.well-known/search?q={query}"`,
  '  method: "GET"',
  '  documentation: "https://developers.cloudflare.com/ai-search/how-to/search-for-agents/"',
  "---",
  ""
].join("\n");

async function homepage(request, context) {
  const response = await context.next();
  if (!(response.headers.get("Content-Type") || "").includes("text/html")) return response;
  if (!(request.headers.get("Accept") || "").toLowerCase().includes("text/markdown")) {
    return withDiscoveryHeaders(response);
  }
  const markdown = `${AGENT_SEARCH_FRONTMATTER}\n${htmlToMarkdown(await response.text())}`;
  const headers = new Headers(response.headers);
  headers.set("Content-Type", "text/markdown; charset=utf-8");
  headers.set("Vary", "Accept");
  headers.set("x-markdown-tokens", String(Math.max(1, Math.round(markdown.split(/\s+/).length * 1.3))));
  return withDiscoveryHeaders(new Response(request.method === "HEAD" ? null : markdown, { status: response.status, headers }));
}

async function parseRpc(request) {
  try {
    const payload = await request.json();
    if (!payload || payload.jsonrpc !== "2.0" || !("id" in payload) || !payload.method) {
      return { error: rpcError(payload?.id, -32600, "Invalid Request", 400) };
    }
    return { payload };
  } catch {
    return { error: rpcError(null, -32700, "Parse error", 400) };
  }
}

async function handleMcp(request) {
  if (request.method === "GET") return json({ name: "Kinocut Public Guide", transport: "streamable-http", protocolVersion: "2025-06-18" });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, { Allow: "GET, POST" });
  const { payload, error } = await parseRpc(request);
  if (error) return error;
  if (payload.method === "initialize") return rpcResult(payload.id, { protocolVersion: "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "Kinocut Public Guide", version: "1.0.0" }, instructions: "Public documentation routing only. No files, commands, media edits, uploads, or publication." });
  if (payload.method === "ping") return rpcResult(payload.id, {});
  if (payload.method === "tools/list") return rpcResult(payload.id, { tools: MCP_TOOLS });
  if (payload.method === "tools/call") {
    const args = payload.params?.arguments || {};
    if (payload.params?.name === "read_product_guide") return rpcResult(payload.id, { content: [{ type: "text", text: `Product guide: ${BASE_URL}/llms.txt\nInstall: ${BASE_URL}/install.html\nWorkflows: ${BASE_URL}/integrations.html\nReceipts: ${BASE_URL}/receipt.html` }], isError: false });
    if (payload.params?.name === "find_workflow" && typeof args.goal === "string" && args.goal.trim()) return rpcResult(payload.id, { content: [{ type: "text", text: `Goal: ${args.goal.slice(0, 500)}\nReview ${BASE_URL}/integrations.html and ${BASE_URL}/tutorial.html. No file was read, command run, or media changed.` }], isError: false });
    return rpcError(payload.id, -32602, "Invalid tool name or arguments", 400);
  }
  return rpcError(payload.id, -32601, "Method not found");
}

function routeQuestion(text) {
  const boundary = "This public guide cannot read local files, edit or upload media, run commands, publish, or purchase. Human review remains required before publication.";
  if (/install|setup|claude|cursor|mcp/i.test(text)) return `${boundary} Start at ${BASE_URL}/install.html and ${BASE_URL}/integrations.html.`;
  if (/receipt|provenance|review|safe|guard/i.test(text)) return `${boundary} Read ${BASE_URL}/receipt.html and ${BASE_URL}/llms.txt.`;
  return `${boundary} Review ${BASE_URL}/tutorial.html, ${BASE_URL}/integrations.html, and ${BASE_URL}/faq.html.`;
}

async function handleA2A(request) {
  if (request.method !== "POST") return json({ error: "Method not allowed. Use JSON-RPC POST." }, 405, { Allow: "POST" });
  const { payload, error } = await parseRpc(request);
  if (error) return error;
  if (payload.method !== "SendMessage" && payload.method !== "message/send") return rpcError(payload.id, -32601, "Method not found");
  const message = payload.params?.message;
  const text = message?.parts?.map((part) => part?.text || "").filter(Boolean).join(" ");
  if (!text) return rpcError(payload.id, -32602, "Invalid params: message.parts text is required");
  return rpcResult(payload.id, {
    message: {
      messageId: crypto.randomUUID(),
      contextId: message.contextId || crypto.randomUUID(),
      role: "ROLE_AGENT",
      parts: [{ text: routeQuestion(text), mediaType: "text/plain" }]
    }
  });
}

export async function onRequest(context) {
  const request = context.request;
  const url = new URL(request.url);
  const { pathname } = url;
  if (pathname === "/" || pathname === "/index.html") return homepage(request, context);
  if (pathname === "/api/health") return json({ ok: true, service: "kinocut-public-guide", version: "1.0.0" });
  if (pathname === "/.well-known/oauth-protected-resource") {
    return json({ error: "not_found", message: "No OAuth-protected resources on this public read-only site." }, 404);
  }
  if (pathname === "/.well-known/search") {
    const md = runSearch(url.searchParams.get("q") || "");
    return new Response(request.method === "HEAD" ? null : md, {
      status: 200,
      headers: { "Content-Type": "text/markdown; charset=utf-8", "Accept-Query": "q", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" }
    });
  }
  if (pathname === "/mcp") return handleMcp(request);
  if (pathname === "/mcp/server-card" || pathname === "/.well-known/mcp/server-card.json") {
    return json(SERVER_CARD, 200, { "Content-Type": "application/mcp-server-card+json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" });
  }
  if (pathname === "/a2a/v1") return handleA2A(request);
  const response = await context.next();
  if (pathname === "/.well-known/api-catalog") {
    const headers = new Headers(response.headers);
    headers.set("Content-Type", "application/linkset+json; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    return new Response(response.body, { status: response.status, headers });
  }
  if (pathname === "/.well-known/ai-catalog.json" || pathname === "/.well-known/ard.json") {
    const headers = new Headers(response.headers);
    headers.set("Content-Type", "application/ai-catalog+json; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    return new Response(response.body, { status: response.status, headers });
  }
  if (pathname === "/.well-known/poppy.json") {
    const headers = new Headers(response.headers);
    headers.set("Content-Type", "application/json; charset=utf-8");
    headers.set("Access-Control-Allow-Origin", "*");
    return new Response(response.body, { status: response.status, headers });
  }
  return response;
}
