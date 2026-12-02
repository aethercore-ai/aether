// AETHER server: serves the site, runs AETHER-CORE scans, keeps scan quota on the server, signs wallets in to read the
// $AETHER balance for the access tier, and hosts the private owner panel (/owner-<key>) that posts the CA and tiers.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";
import * as core from "./engine/index.mjs";
import { narrate, aiEnabled, aiPaused } from "./engine/narrate.mjs";
import { createToken } from "./engine/token.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5480), HOST = process.env.HOST || "127.0.0.1";
const DATA = process.env.AETHER_DATA || path.join(ROOT, "data");
fs.mkdirSync(DATA, { recursive: true });
const token = createToken({ dataDir: DATA });
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8")); } catch { return d; } };
const wr = (f, v) => { const p = path.join(DATA, f); fs.writeFileSync(p + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(p + ".tmp", p); };

// ---------- config (the owner panel edits it; the page receives the public part) ----------
const DEFAULT_CFG = {
  token: { symbol: "$AETHER", chain: "robinhood", address: "", decimals: null, buyUrl: "" },
  tiers: [
    { name: "OBSERVER", hold: "", scans: "", commands: ["/scan", "/macro"] },
    { name: "ANALYST", hold: "", scans: "", commands: ["/scan", "/macro", "/forensics", "/flow"] },
    { name: "DESK", hold: "", scans: "", commands: ["/scan", "/macro", "/forensics", "/flow", "/watch"] }
  ],
  previewScans: 10,
  links: { x: "https://x.com/useaether_ai", telegram: "", docs: "#/docs", github: "https://github.com/aethercore-ai/aether" },
  liveData: true
};
let CFG = { ...DEFAULT_CFG, ...rd("config.json", {}) };
const RPC = { solana: process.env.RPC_SOLANA || "https://api.mainnet-beta.solana.com", base: process.env.RPC_BASE || "https://mainnet.base.org", ethereum: process.env.RPC_ETHEREUM || "https://ethereum-rpc.publicnode.com", robinhood: process.env.RPC_ROBINHOOD || "https://rpc.mainnet.chain.robinhood.com" };
const publicCfg = () => ({ token: CFG.token, tiers: CFG.tiers, previewScans: CFG.previewScans, links: CFG.links, liveData: true, api: "/api", ai: aiEnabled(), rpc: {} });
let panel = rd("panel.json", null);
if (!panel) { panel = { key: crypto.randomBytes(9).toString("hex") }; wr("panel.json", panel); }

// ---------- quota (server side, per wallet session or per IP, per UTC day) ----------
const today = () => new Date().toISOString().slice(0, 10);
let quota = rd("quota.json", { day: today(), n: {} }), quotaDirty = false;
setInterval(() => { if (quotaDirty) { wr("quota.json", quota); quotaDirty = false; } }, 5000).unref();
const used = (id) => { if (quota.day !== today()) quota = { day: today(), n: {} }; return quota.n[id] || 0; };
const bump = (id) => { used(id); quota.n[id] = (quota.n[id] || 0) + 1; quotaDirty = true; };
const launched = () => !!CFG.token.address;

// ---------- live usage stats: real scans only (not the landing preview, not alert re-checks); users stored as hashes ----------
let stats = rd("stats.json", { total: 0, since: new Date().toISOString(), days: {}, chains: {} }), statsDirty = false;
setInterval(() => { if (statsDirty) { const keep = Object.keys(stats.days).sort().slice(-30); stats.days = Object.fromEntries(keep.map((d) => [d, stats.days[d]])); wr("stats.json", stats); statsDirty = false; } }, 10000).unref();
function record(userId, r) {
  const d = today(), day = (stats.days[d] ||= { scans: 0, tokens: {}, users: {} });
  day.scans++; day.tokens[(r.addr || "").toLowerCase()] = r.chain; day.users[crypto.createHash("sha256").update(userId).digest("hex").slice(0, 12)] = 1;
  stats.total++; stats.chains[r.chain] = (stats.chains[r.chain] || 0) + 1; statsDirty = true;
}
function statsView() {
  const d = stats.days[today()] || { scans: 0, tokens: {}, users: {} };
  const allTokens = new Set(Object.values(stats.days).flatMap((x) => Object.keys(x.tokens)));
  return { today: { scans: d.scans, tokens: Object.keys(d.tokens).length, users: Object.keys(d.users).length }, total: stats.total, tokens30d: allTokens.size, chains: stats.chains, since: stats.since };
}
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };

// ---------- wallet sessions ----------
let sessions = rd("sessions.json", {});
const nonces = new Map();
const cookie = (req, k) => (req.headers.cookie || "").split(/;\s*/).map((c) => c.split("=")).find(([a]) => a === k)?.[1];
// the client address: proxy headers are trusted only when the request came from the local nginx (it overwrites them with the real
// address from the PROXY protocol); a direct caller cannot pick its own address to dodge the quota or the rate limit
const LOOP = /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/;
const ipOf = (req) => { const ra = req.socket.remoteAddress || ""; if (!LOOP.test(ra)) return ra; return String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || ra).split(",")[0].trim(); };
const checking = new Set(); // sessions whose balance is being re-read (kept out of sessions.json)
function who(req) {
  const s = sessions[cookie(req, "aeth") || ""];
  if (s && s.exp > Date.now()) {
    // the tier follows the wallet: re-read the balance every 10 minutes, so selling after sign-in drops the tier
    const sid = cookie(req, "aeth");
    if (!checking.has(sid) && Date.now() - (s.checked || 0) > 10 * 60e3) {
      checking.add(sid);
      balanceOf(s.wallet).then((b) => { let t = null; CFG.tiers.forEach((x, i) => { const h = num(x.hold); if (h != null && b >= h) t = i; }); s.balance = b; s.tier = t; s.checked = Date.now(); })
        .catch(() => {}).finally(() => checking.delete(sid));
    }
    return { id: "w:" + s.wallet.toLowerCase(), wallet: s.wallet, tier: s.tier, balance: s.balance };
  }
  return { id: "ip:" + crypto.createHash("sha256").update(ipOf(req)).digest("hex").slice(0, 20), wallet: null, tier: null };
}
const tierOf = (u) => (u.tier != null ? CFG.tiers[u.tier] : null);
const limitOf = (u) => { const t = tierOf(u); const n = t && num(t.scans); return n != null ? n : CFG.previewScans; };
function gate(u, cmd) {
  if (["/scan", "/forensics", "/flow"].includes(cmd) && used(u.id) >= limitOf(u)) return `Daily scan quota reached (${limitOf(u)}). ${launched() ? `Connect a wallet holding ${CFG.token.symbol} for a higher tier.` : "It resets at 00:00 UTC."}`;
  if (!launched()) return true;
  const cmds = tierOf(u) ? tierOf(u).commands : (CFG.tiers[0] ? CFG.tiers[0].commands : null);
  if (cmds && ["/forensics", "/flow", "/watch"].includes(cmd) && !cmds.includes(cmd)) { const need = CFG.tiers.find((t) => t.commands.includes(cmd)); return `${cmd} needs the ${need ? need.name : "next"} tier. Hold ${CFG.token.symbol} and connect your wallet.`; }
  return true;
}
const meOf = (u) => ({ wallet: u.wallet, tier: tierOf(u) ? tierOf(u).name : null, balance: u.balance ?? null, used: used(u.id), limit: limitOf(u), launched: launched(), commands: tierOf(u) ? tierOf(u).commands : (launched() ? CFG.tiers[0]?.commands : null) });

async function rpc(url, method, params) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(12000) });
  const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result;
}
async function balanceOf(owner) {
  const T = CFG.token, url = RPC[T.chain];
  if (T.chain === "solana") { const res = await rpc(url, "getTokenAccountsByOwner", [owner, { mint: T.address }, { encoding: "jsonParsed" }]); return res.value.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount || 0), 0); }
  const pad = owner.toLowerCase().replace("0x", "").padStart(64, "0");
  const bal = BigInt(await rpc(url, "eth_call", [{ to: T.address, data: "0x70a08231" + pad }, "latest"]));
  const dec = T.decimals != null ? T.decimals : parseInt(await rpc(url, "eth_call", [{ to: T.address, data: "0x313ce567" }, "latest"]), 16);
  return Number(ethers.formatUnits(bal, dec));
}
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58(s) { let n = 0n; for (const c of s) { const i = B58.indexOf(c); if (i < 0) throw new Error("bad base58"); n = n * 58n + BigInt(i); } const hex = n.toString(16).padStart(2, "0"); let bytes = Buffer.from(hex.length % 2 ? "0" + hex : hex, "hex"); const lead = s.match(/^1*/)[0].length; return Buffer.concat([Buffer.alloc(lead), bytes]); }
function verifySolana(address, message, sigB64) {
  const pub = b58(address); if (pub.length !== 32) return false;
  const key = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), pub]), format: "der", type: "spki" });
  return crypto.verify(null, Buffer.from(message), key, Buffer.from(sigB64, "base64"));
}

// ---------- http ----------
const MAX_BODY = 16 * 1024;
const readBody = (req) => new Promise((ok, no) => { let b = ""; req.on("data", (c) => { b += c; if (b.length > MAX_BODY) { no(Object.assign(new Error("Body too large"), { status: 413 })); req.destroy(); } }); req.on("end", () => { try { ok(b ? JSON.parse(b) : {}); } catch { no(Object.assign(new Error("Bad JSON"), { status: 400 })); } }); });
const SEC = { "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", "x-frame-options": "SAMEORIGIN", "permissions-policy": "camera=(), microphone=(), geolocation=()" };
// pages: scripts, styles and fonts from this origin; data from the two APIs the browser calls itself (GeckoTerminal fallback, Robinhood RPC)
const CSP = ["default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https:", "font-src 'self' data:",
  "connect-src 'self' https://api.geckoterminal.com https://rpc.mainnet.chain.robinhood.com", "frame-src 'self'", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"].join("; ");
// text responses over 1 KB are gzipped when the client accepts it (nginx does the same in production; this covers direct runs)
const gz = (res) => String((res.req && res.req.headers["accept-encoding"]) || "").includes("gzip");
const send = (res, code, body, extra = {}) => {
  const s = typeof body === "string" ? body : JSON.stringify(body);
  const html = typeof body === "string" && s.startsWith("<");
  const head = { "content-type": html ? "text/html; charset=utf-8" : "application/json; charset=utf-8", "cache-control": "no-store", vary: "Accept-Encoding", ...SEC, ...(html ? { "content-security-policy": CSP } : {}), ...extra };
  if (s.length > 1024 && gz(res)) { const z = zlib.gzipSync(s, { level: 6 }); res.writeHead(code, { ...head, "content-encoding": "gzip", "content-length": z.length }); return res.end(z); }
  res.writeHead(code, head); res.end(s);
};
const gzCache = new Map(); // compressed static text assets, keyed by path + mtime
const fail = (res, e) => send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong on the server." });

// per-IP burst limit on the API (sources are public and rate-limited)
const hits = new Map();
const burst = (ip, n = 30, sec = 60) => { const now = Date.now(); const a = (hits.get(ip) || []).filter((t) => now - t < sec * 1000); a.push(now); hits.set(ip, a); return a.length <= n; };
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.some((t) => now - t < 120e3)) hits.delete(k); }, 60e3).unref();

const PUB = path.join(ROOT, "public");
let PAGE = null; const page = () => (PAGE ??= fs.readFileSync(path.join(PUB, "index.html"), "utf8"));
// function replacers: a "$" sequence in the owner's config (e.g. a ticker) must never be read as a replace pattern
const html = () => page().replace("__CONFIG__", () => JSON.stringify(publicCfg()).replace(/</g, "\\u003c"));
const PANEL_HTML = fs.readFileSync(path.join(ROOT, "web", "panel.html"), "utf8");
const LAUNCH_HTML = fs.readFileSync(path.join(ROOT, "web", "launch.html"), "utf8");   // the simple launch desk: CA, buy back in dollars, dev burn

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"); const p = url.pathname;
  try {
    if (p.startsWith("/api/")) {
      // heavy calls (fresh scans, alerts, sectors, sign-in) get 30 a minute; cheap cached reads get a looser cap
      const light = ["/api/config", "/api/me", "/api/sample", "/api/macro", "/api/stats", "/api/token"].includes(p);
      if (!burst((light ? "l:" : "h:") + ipOf(req), light ? 120 : 30)) return send(res, 429, { error: "Too many requests. Slow down a little." });
      const u = who(req);
      if (p === "/api/config") return send(res, 200, publicCfg());
      if (p === "/api/stats") return send(res, 200, statsView(), { "cache-control": "public, max-age=15" });
      if (p === "/api/token") return send(res, 200, await token.publicView().catch(() => ({ live: false })), { "cache-control": "public, max-age=20" });
      if (p === "/api/me") return send(res, 200, meOf(u));
      if (p === "/api/scan") {
        const mode = ["scan", "forensics", "flow"].includes(url.searchParams.get("mode")) ? url.searchParams.get("mode") : "scan";
        const g = gate(u, "/" + mode); if (g !== true) return send(res, 403, { error: g, me: meOf(u) });
        const r = await core.scan(url.searchParams.get("addr"), url.searchParams.get("chain") || "");
        bump(u.id); record(u.id, r);
        const ai = mode === "scan" && r.status !== "UNAVAILABLE" ? await narrate(r) : null;
        return send(res, 200, { r, ai, me: meOf(u) });
      }
      if (p === "/api/watch") { // re-checks for armed alerts: no quota, but needs the /watch tier after launch and is cached
        const g = gate(u, "/watch"); if (g !== true) return send(res, 403, { error: g });
        if (!burst("w:" + u.id, 40, 3600)) return send(res, 429, { error: "Alert checks are limited to 40 an hour." });
        return send(res, 200, { r: await core.scan(url.searchParams.get("addr"), url.searchParams.get("chain") || "") });
      }
      if (p === "/api/sample") { // the landing preview: only these tokens, cached, no quota
        const SAMPLE = new Set(["EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", "0x4ed4e862860bed51a9570b96d89af5e1b0efefed", "0x6982508145454ce325ddbe47a25d4ec3d2311933", "0xbbb6c29bcc3a1028a2b54310df73f4f7a3bcb373"]);
        const a = String(url.searchParams.get("addr") || ""); if (!SAMPLE.has(a.startsWith("0x") ? a.toLowerCase() : a)) return send(res, 400, { error: "Not a preview token." });
        return send(res, 200, { r: await core.scan(a, "") }, { "cache-control": "public, max-age=60" });
      }
      if (p === "/api/macro") return send(res, 200, await core.macro());
      if (p === "/api/flow") { const g = gate(u, "/flow"); if (g !== true) return send(res, 403, { error: g, me: meOf(u) }); const s = await core.sectorFlow(url.searchParams.get("sector")); bump(u.id); return send(res, 200, { s, me: meOf(u) }); }
      if (p === "/api/auth/nonce" && req.method === "POST") {
        const { address } = await readBody(req);
        if (!launched()) return send(res, 400, { error: "Wallet access opens at launch." });
        const evm = CFG.token.chain !== "solana";
        if (evm ? !ethers.isAddress(address) : !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address || "")) return send(res, 400, { error: `Connect a ${evm ? "EVM" : "Solana"} wallet: ${CFG.token.symbol} lives on ${core.CHAINS[CFG.token.chain].label}.` });
        const n = crypto.randomBytes(12).toString("hex");
        const message = `AETHER-CORE sign-in\nWallet: ${address}\nNonce: ${n}\nIssued: ${new Date().toISOString()}\nThis signature only proves you own the wallet. It costs nothing and moves no funds.`;
        for (const [k, v] of nonces) if (Date.now() - v.at > 300e3) nonces.delete(k);   // expired requests go, and the map cannot grow without end
        if (nonces.size > 5000) return send(res, 429, { error: "Too many sign-ins right now. Try again in a minute." });
        nonces.set(String(address).toLowerCase(), { message, at: Date.now() });
        return send(res, 200, { message });
      }
      if (p === "/api/auth/verify" && req.method === "POST") {
        const { address, signature } = await readBody(req);
        const n = nonces.get(String(address || "").toLowerCase());
        if (!n || Date.now() - n.at > 300e3) return send(res, 400, { error: "The sign-in request expired. Try again." });
        nonces.delete(String(address).toLowerCase());
        const ok = CFG.token.chain === "solana" ? verifySolana(address, n.message, signature) : (() => { try { return ethers.verifyMessage(n.message, signature).toLowerCase() === address.toLowerCase(); } catch { return false; } })();
        if (!ok) return send(res, 401, { error: "The signature does not match this wallet." });
        const balance = await balanceOf(address);
        let tier = null; CFG.tiers.forEach((t, i) => { const h = num(t.hold); if (h != null && balance >= h) tier = i; });
        const sid = crypto.randomBytes(24).toString("hex");
        sessions[sid] = { wallet: address, tier, balance, checked: Date.now(), exp: Date.now() + 12 * 3600e3 };
        for (const [k, s] of Object.entries(sessions)) if (s.exp < Date.now()) delete sessions[k];
        wr("sessions.json", sessions);
        return send(res, 200, { ok: true, me: meOf({ id: "w:" + address.toLowerCase(), wallet: address, tier, balance }) }, { "set-cookie": `aeth=${sid}; Path=/; Max-Age=43200; HttpOnly; SameSite=Lax${req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}` });
      }
      if (p === "/api/auth/logout" && req.method === "POST") { delete sessions[cookie(req, "aeth") || ""]; wr("sessions.json", sessions); return send(res, 200, { ok: true }, { "set-cookie": "aeth=; Path=/; Max-Age=0" }); }
      // ---- owner panel API (the key travels in a header, never in a link that leaks through Referer) ----
      if (p.startsWith("/api/panel/")) {
        const k = String(req.headers["x-panel-key"] || "");
        if (!k || k.length !== panel.key.length || !crypto.timingSafeEqual(Buffer.from(k), Buffer.from(panel.key))) return send(res, 401, { error: "Wrong panel key." });
        if (p === "/api/panel/config" && req.method === "GET") return send(res, 200, { cfg: CFG, ai: aiEnabled(), aiPaused: aiPaused(), scansToday: Object.values(quota.n).reduce((a, b) => a + b, 0), users: Object.keys(quota.n).length });
        if (p === "/api/panel/config" && req.method === "POST") {
          const b = await readBody(req), t = b.token || {};
          const chain = ["solana", "base", "ethereum", "robinhood"].includes(t.chain) ? t.chain : CFG.token.chain;
          const address = String(t.address || "").trim();
          if (address && !(chain === "solana" ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) : ethers.isAddress(address))) return send(res, 400, { error: `That is not a valid ${chain} contract address.` });
          const clean = (s, n = 200) => String(s || "").trim().slice(0, n);
          const okUrl = (s) => !s || /^https:\/\/[^\s"'<>]+$/.test(s) || s.startsWith("#/");
          const links = { x: clean(b.links?.x), telegram: clean(b.links?.telegram), docs: clean(b.links?.docs) || "#/docs", github: clean(b.links?.github) };
          if (!Object.values(links).every(okUrl) || !okUrl(clean(t.buyUrl))) return send(res, 400, { error: "Links must start with https://" });
          const tiers = Array.isArray(b.tiers) && b.tiers.length === 3 ? b.tiers.map((x, i) => ({ name: CFG.tiers[i].name, hold: num(x.hold) != null ? String(num(x.hold)) : "", scans: num(x.scans) != null ? String(Math.round(num(x.scans))) : "", commands: CFG.tiers[i].commands })) : CFG.tiers;
          CFG = { ...CFG, token: { symbol: clean(t.symbol, 16) || "$AETHER", chain, address, decimals: num(t.decimals), buyUrl: clean(t.buyUrl) }, tiers, links, previewScans: Math.max(1, Math.min(100, Math.round(num(b.previewScans) ?? CFG.previewScans))) };
          wr("config.json", CFG);
          return send(res, 200, { ok: true, cfg: CFG });
        }
        // token operations: post the CA, buy & burn for a dollar amount, dev burn, burn log. The server only prepares and
        // checks transactions; the owner's wallet signs and sends them from the panel page.
        try {
          if (p === "/api/panel/token" && req.method === "GET") return send(res, 200, { ca: token.config().ca || null, symbol: token.config().symbol, chainId: token.chainId, view: await token.publicView().catch(() => ({ live: false })) });
          if (req.method === "POST" && p.startsWith("/api/panel/token/")) {
            const b = await readBody(req), w = String(b.wallet || "");
            if (p === "/api/panel/token/ca") {
              const r = await token.setCa(b.ca, "panel");
              CFG = { ...CFG, token: { ...CFG.token, chain: "robinhood", address: r.ca, symbol: "$" + r.symbol, buyUrl: CFG.token.buyUrl || `https://ponsfamily.com/launchpad/${r.ca}` } };
              wr("config.json", CFG);
              return send(res, 200, { ...r, cfg: CFG });
            }
            if (p === "/api/panel/token/quote") return send(res, 200, await token.quote(b.usd, w));
            if (p === "/api/panel/token/devburn") return send(res, 200, await token.devBurnTx(w));
            if (p === "/api/panel/token/record") return send(res, 200, await token.recordBurn(b.hash));
          }
        } catch (e) { return send(res, e.status || 500, { error: e.status ? e.message : "The chain did not answer. Try again in a moment." }); }
        return send(res, 404, { error: "Unknown panel endpoint." });
      }
      return send(res, 404, { error: "Unknown endpoint." });
    }
    if (p === "/" || p === "/index.html") return send(res, 200, html(), { "cache-control": "no-cache" });
    if (p === "/frame/terminal" || p === "/frame/docs") { // the terminal and the docs, loaded into the landing on demand
      const f = p === "/frame/terminal" ? "frame-terminal.html" : "frame-docs.html";
      return send(res, 200, fs.readFileSync(path.join(PUB, f), "utf8").replace("__CONFIG__", () => JSON.stringify(publicCfg()).replace(/</g, "\\u003c")), { "cache-control": "no-cache" });
    }
    if (p === "/terminal" || p === "/app") { res.writeHead(302, { location: "/#/terminal" }); return res.end(); }
    if (p === "/docs") { res.writeHead(302, { location: "/#/docs" }); return res.end(); }
    if (p === "/owner-" + panel.key) return send(res, 200, LAUNCH_HTML, { "x-robots-tag": "noindex", "referrer-policy": "no-referrer" });
    if (p === "/owner-" + panel.key + "/settings") return send(res, 200, PANEL_HTML, { "x-robots-tag": "noindex", "referrer-policy": "no-referrer" });
    if (p.startsWith("/assets/")) { // images, video, the chrome layer and vendored libraries; one sub-folder at most, no traversal
      const rel = p.slice(8); if (!/^([\w.-]+\/)?[\w.-]+$/.test(rel) || rel.includes("..")) return send(res, 404, { error: "Not found." });
      const f = rel; const fp = path.join(PUB, "assets", rel);
      const type = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".js": "text/javascript; charset=utf-8", ".woff2": "font/woff2", ".css": "text/css; charset=utf-8" }[path.extname(f)];
      if (!type || !fs.existsSync(fp)) return send(res, 404, { error: "Not found." });
      const st = fs.statSync(fp), size = st.size;
      const long = url.searchParams.has("v") || rel.startsWith("fonts/") || rel.startsWith("vendor/") || /^logo-|^og.|^chrome-bg/.test(rel);
      const head = { "content-type": type, "cache-control": long ? "public, max-age=31536000, immutable" : "public, max-age=604800", "accept-ranges": "bytes", vary: "Accept-Encoding", ...SEC };
      if ((type.startsWith("text/") || type.startsWith("image/svg")) && gz(res) && !req.headers.range) {
        const k = fp + ":" + st.mtimeMs; let z = gzCache.get(k); if (!z) { z = zlib.gzipSync(fs.readFileSync(fp), { level: 9 }); gzCache.set(k, z); }
        res.writeHead(200, { ...head, "content-encoding": "gzip", "content-length": z.length }); return res.end(z);
      }
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ""); // video needs range requests (Safari, iOS)
      if (m) { let st = m[1] === "" ? size - Number(m[2]) : Number(m[1]), en = m[1] !== "" && m[2] !== "" ? Number(m[2]) : size - 1; en = Math.min(en, size - 1);
        if (!(st >= 0 && st <= en)) { res.writeHead(416, { "content-range": `bytes */${size}` }); return res.end(); }
        res.writeHead(206, { ...head, "content-range": `bytes ${st}-${en}/${size}`, "content-length": en - st + 1 }); return fs.createReadStream(fp, { start: st, end: en }).pipe(res); }
      res.writeHead(200, { ...head, "content-length": size }); return fs.createReadStream(fp).pipe(res);
    }
    if (p === "/favicon.ico") { res.writeHead(301, { location: "/assets/favicon-64.png", "cache-control": "public, max-age=86400" }); return res.end(); }
    if (p === "/robots.txt" || p === "/sitemap.xml") {
      const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").replace(/[^\w.:-]/g, "");
      const origin = (req.headers["x-forwarded-proto"] === "https" || !/^(127\.|localhost)/.test(host) ? "https://" : "http://") + host;
      if (p === "/robots.txt") { res.writeHead(200, { "content-type": "text/plain" }); return res.end("User-agent: *\nDisallow: /owner-\nDisallow: /api/\nDisallow: /frame/\nSitemap: " + origin + "/sitemap.xml\n"); }
      res.writeHead(200, { "content-type": "application/xml; charset=utf-8" });
      return res.end('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' + origin + '/</loc><changefreq>daily</changefreq><priority>1.0</priority></url></urlset>\n');
    }
    if (p === "/healthz") return send(res, 200, { ok: true });
    return send(res, 404, `<!doctype html><meta charset="utf-8"><title>AETHER · not found</title><body style="background:#05060a;color:#cfd3dc;font:14px/1.6 ui-monospace,monospace;display:grid;place-items:center;height:100vh;margin:0"><div>[AETHER-CORE] 404 · no signal at this path. <a href="/" style="color:#fff">Return to the core →</a></div>`);
  } catch (e) { return fail(res, e); }
});
// keep the landing preview tokens warm so the live card answers instantly
const WARM = ["EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", "0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed", "0x6982508145454Ce325dDbE47a25d4ec3d2311933", "0xbbb6c29bcc3a1028a2b54310df73f4f7a3bcb373"];
const warm = async () => { for (const a of WARM) { try { await core.scan(a, ""); } catch {} } try { await core.macro(); } catch {} };
setTimeout(warm, 1500); setInterval(warm, 55e3).unref();
server.listen(PORT, HOST, () => console.log(`AETHER on http://${HOST}:${PORT}  panel /owner-${panel.key.slice(0, 4)}…  AI ${aiEnabled() ? "on" : "off (set ANTHROPIC_API_KEY)"}`));
