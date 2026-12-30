// Cloudflare Pages Function serving kinocut.dev discovery, Markdown
// negotiation, search, public-guide MCP, and A2A routes.
// Single canonical edge runtime (legacy Netlify twin removed after 78318c5).
import RELEASE from "../release.json" with { type: "json" };

const BASE_URL = "https://kinocut.dev";
const SERVICE = { name: "Kinocut Public Guide", id: "kinocut-public-guide", version: "1.0.0" };
const PROTOCOL = "2025-06-18";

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
  version: SERVICE.version,
  title: SERVICE.name,
  description: "Read-only Kinocut product guide, setup, workflow routing, and safety documentation.",
  remotes: [{ type: "streamable-http", url: `${BASE_URL}/mcp` }]
};

const SEARCH_DOCS = [
  { title: "Install Kinocut & MCP Setup", url: `${BASE_URL}/install.html`, keys: "install pip uvx claude codex t3 hermes opencode gemini omarchy chrome cursor mcp ffmpeg doctor setup", body: `Install with \`pip install kinocut\` (requires FFmpeg) or Claude Code \`claude mcp add kinocut -- uvx --from kinocut kino --mcp\`. Full guide at ${BASE_URL}/install.html.` },
  { title: "Workflows & Agent Integrations", url: `${BASE_URL}/integrations.html`, keys: "workflow integrations hyperframes shorts reels tiktok repurpose 360 edit hermes t3 codex claude chrome omarchy", body: `${RELEASE.mcp} MCP tools in published ${RELEASE.version} (${RELEASE.defaultMcp} listed by default) covering single-pass repurposing, FFmpeg, Hyperframes code-to-video, 360 dual-cam assembly, and multi-host integrations. See ${BASE_URL}/integrations.html.` },
  { title: "What's New in 2.5.0 — Visual Tour & Release Film", url: `${BASE_URL}/v2-5.html`, keys: "visual screenshots 2.5.0 whats new before after promo video film release tour cinema-glass gui theme kino calcite edit-bay safelight omarchy bay inspector review-ui audition split wipe chrome companion", body: `10-capture visual tour of Kinocut 2.5.0 Edit-Bay Cinema-Glass, the voiced HyperFrames release film, and before/after benchmark bars. See ${BASE_URL}/v2-5.html and ${BASE_URL}/#cinema-glass.` },
  { title: "Benchmarks, Streaming Engine & FAQ", url: `${BASE_URL}/bench.html`, keys: "faq benchmark vector engine streaming ram heap dsp revideo faststart compact schemas tokens license apache free local llms", body: `Measured benchmarks for streaming FFmpeg sinks, vectorized DSP, warm Revideo cache, and compact MCP schemas. Free, local-first, Apache-2.0. See ${BASE_URL}/bench.html and ${BASE_URL}/faq.html.` },
  { title: "Video Receipts & Preflight Guardrails", url: `${BASE_URL}/receipt.html`, keys: "receipt provenance preflight guardrail quality checkpoint safe verify", body: `Every render produces an inspectable Video Receipt with preflight path checks and quality gates. See ${BASE_URL}/receipt.html.` }
];

function runSearch(q) {
  const query = (q || "").trim();
  const terms = query.toLowerCase().split(/[^a-z0-9._-]+/).filter(Boolean);
  const scored = SEARCH_DOCS.map(d => ({
    d,
    s: terms.length === 0 ? 1 : terms.reduce((a, t) => a + (`${d.title} ${d.keys} ${d.body}`.toLowerCase().includes(t) ? 1 : 0), 0)
  })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
  const header = `# Search results${query ? ` for "${query}"` : ""}`;
  if (!scored.length) {
    return `${header}\n\nNo matching documentation. Try: install, integrations, bench, receipt, visual tour.\n`;
  }
  return [header, "", ...scored.flatMap(x => [`## [${x.d.title}](${x.d.url})`, x.d.body, ""])].join("\n").trim() + "\n";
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
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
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
  if (request.method === "GET") return json({ name: SERVICE.name, transport: "streamable-http", protocolVersion: PROTOCOL });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, { Allow: "GET, POST" });
  const { payload, error } = await parseRpc(request);
  if (error) return error;
  if (payload.method === "initialize") return rpcResult(payload.id, { protocolVersion: PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: { name: SERVICE.name, version: SERVICE.version }, instructions: "Public documentation routing only. No files, commands, media edits, uploads, or publication." });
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
  if (pathname === "/api/health") return json({ ok: true, service: SERVICE.id, version: SERVICE.version });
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
