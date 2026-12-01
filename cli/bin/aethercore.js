#!/usr/bin/env node
// AETHER-CORE from your terminal and from AI agents (MCP). No dependencies; Node 18+.
//   npx aethercore-cli scan <contract>        full four-agent TELEMETRY LOG
//   npx aethercore-cli forensics <contract>   contract security and holders
//   npx aethercore-cli flow <contract|sector> wallet flow, or a sector's capital flow
//   npx aethercore-cli macro                  market regime, sector rotation, trending pools
//   npx aethercore-cli watch <contract> <rule> re-check a rule (liq<250k, top10>30, score<40...)
//   npx aethercore-cli mcp                    MCP server over stdio (Claude, Cursor, any MCP client)
//   npx aethercore-cli mcp setup              how to add it to your agent
// Every number comes from the AETHER engine's live sources. Missing data prints as [DATA_UNAVAILABLE].
"use strict";
const API = (process.env.AETHER_API || "https://aether.203-194-113-116.sslip.io").replace(/\/$/, "");
const VERSION = "1.0.0";
const NA = "[DATA_UNAVAILABLE]";
const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = c(1), dim = c(2), red = c(31), green = c(32), yellow = c(33), white = c(97);
const pct = (v) => (v == null ? NA : (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)) + "%");
const usd = (v) => (v == null ? NA : "$" + (v >= 1e12 ? (v / 1e12).toFixed(2) + "T" : v >= 1e9 ? (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? (v / 1e3).toFixed(1) + "K" : v >= 1 ? v.toFixed(2) : v.toPrecision(3)));
const tierCol = (t) => (t === "LOW" ? green : t === "MODERATE" ? white : t === "HIGH" ? yellow : red);
const sigCol = (s) => (/BULL|VERIFIED|ACCUM/.test(s) ? green : /BEAR|CRITICAL|DISTRIB/.test(s) ? red : /WARN/.test(s) ? yellow : dim);

async function call(path) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 45000);
  try {
    const r = await fetch(API + path, { headers: { "user-agent": "aethercore-cli/" + VERSION, accept: "application/json" }, signal: ctl.signal });
    let j = {}; try { j = await r.json(); } catch {}
    if (!r.ok) { const e = new Error(j.error || `AETHER answered HTTP ${r.status}`); e.status = r.status; throw e; }
    return j;
  } catch (e) { if (e.name === "AbortError") throw new Error("AETHER did not answer within 45 s."); throw e; }
  finally { clearTimeout(t); }
}
const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
const scan = (addr, mode = "scan", chain = "") => call(`/api/scan?addr=${encodeURIComponent(addr)}&mode=${mode}&chain=${encodeURIComponent(chain)}`);

// ---------- plain-text TELEMETRY LOG (also what MCP returns) ----------
function telemetry(j, mode = "scan") {
  const r = j.r, q = r.q, f = r.f, ai = j.ai || {}, w = r.sentinel.wallets, yn = (v, a, b) => (v == null ? NA : v ? a : b);
  const L = [];
  L.push("[AETHER-CORE // TELEMETRY LOG]");
  L.push(`> TARGET      : ${q.symbol || ""}${q.symbol ? " · " : ""}${r.addr}`);
  L.push(`> NETWORK     : ${r.chainLabel}${q.dexId ? " · " + String(q.dexId).toUpperCase() : ""}`);
  L.push("> AGENTS      : QUANT-01 [ACTIVE] | FORENSICS-02 [ACTIVE] | SENTINEL-03 [ACTIVE]");
  L.push(`> DATA STATUS : ${r.status}`, "");
  if (mode === "scan") {
    L.push("1 · EXECUTIVE INTELLIGENCE BRIEF", `  ${ai.thesis || r.brief}`, `  Conviction ${r.score}% · Risk tier ${r.tier} · Regime ${r.regime} · Price ${usd(q.price)} · Mcap ${usd(q.mcap)}`, "");
  }
  L.push("2 · MULTI-AGENT DIAGNOSTIC MATRIX");
  if (mode === "scan") L.push(`  QUANT-01      [${r.quantSig}] Liquidity ${usd(q.liqUsd)} (${pct(q.liqPct)} of mcap) · 24h volume ${usd(q.vol24)} (${pct(q.volPct)}) · 1h buy/sell Δ ${q.delta1 == null ? NA : (q.delta1 > 0 ? "+" : "") + q.delta1.toFixed(1) + "%"}`);
  if (mode !== "flow") L.push(`  FORENSICS-02  [${r.foreSig}] Mint ${yn(f.mint, "revoked", "ACTIVE")} · ${r.chain === "solana" ? "freeze " + yn(f.freeze, "revoked", "ACTIVE") : "pausable " + yn(f.freeze, "no", "YES")} · proxy ${yn(f.proxy, "YES", "no")} · honeypot ${yn(f.honeypot, "YES", "no")} · sell tax ${pct(f.sellTax)} · LP locked/burned ${pct(f.lpLockedPct)} · top-10 non-LP ${pct(f.top10)} · holders ${f.holderCount ?? NA}`);
  if (mode !== "forensics") {
    let flow = `flow ${r.sentinel.flow.toLowerCase()} (${r.sentinel.basis})`;
    if (w && w.source === "trades") flow = `last ${w.trades} trades: buys ${usd(w.buyUsd)} vs sells ${usd(w.sellUsd)} · ` + (w.largeBuyUsd + w.largeSellUsd ? `large wallets (≥ ${usd(w.threshold)}) net ${w.largeNetUsd >= 0 ? "+" : "-"}${usd(Math.abs(w.largeNetUsd))}` : `no single trade ≥ ${usd(w.threshold)}`) + ` · ${w.buyers} net buyers vs ${w.sellers} net sellers · ` + flow;
    if (w && w.source === "groups") flow = `24h wallet groups net: smart money ${usd(w.smart.netUsd)} · whales ${usd(w.whale.netUsd)} · dev ${usd(w.dev.netUsd)} · snipers ${usd(w.sniper.netUsd)} · bundlers ${usd(w.bundler.netUsd)} · ` + flow;
    L.push(`  SENTINEL-03   [${r.sentinel.flow}] ${flow}`);
  }
  L.push("", "3 · ANOMALY & RISK DETECTION", `  Red flags: ${r.flags.length ? r.flags.join("; ") : "None detected."}`, `  Catalysts: ${r.cats.length ? r.cats.join("; ") : "None detected in public data."}`, "");
  L.push("4 · EXECUTION PARAMETERS", `  Observation: ${r.observation}`, `  Hard invalidation: ${r.invalidation}`);
  if (ai.next) L.push(`  Next: ${ai.next}`);
  L.push("", `Sources: ${r.sources.join(", ") || NA}`, "Research output only. Not financial advice.");
  return L.join("\n");
}
function paint(text) {
  if (!tty) return text;
  return text.split("\n").map((l) => {
    if (/^\[AETHER-CORE/.test(l) || /^\d · /.test(l)) return bold(white(l));
    if (/^> /.test(l)) return dim(l);
    return l.replace(/\[(BULLISH|BEARISH|NEUTRAL|VERIFIED|WARNING|CRITICAL|UNAVAILABLE|ACCUMULATING|DISTRIBUTING)\]/g, (m, s) => sigCol(s)(m))
      .replace(/Risk tier (LOW|MODERATE|HIGH|CRITICAL)/, (m, t) => "Risk tier " + tierCol(t)(bold(t)))
      .replace(/\[DATA_UNAVAILABLE\]/g, dim(NA));
  }).join("\n");
}
function macroText(m) {
  const pc = (v) => (v == null ? NA : (v >= 0 ? "+" : "") + v.toFixed(2) + "%");
  const L = ["[AETHER-CORE // MACRO]", `> REGIME : ${m.regime}`, "", `Total crypto market cap ${usd(m.mcap)} (${pc(m.change)} 24h) on ${usd(m.vol)} volume. BTC dominance ${m.btc.toFixed(1)}%, ETH ${m.eth.toFixed(1)}%, stablecoins ${m.stable.toFixed(1)}%.`];
  L.push("Prices: " + Object.entries(m.prices).filter(([, v]) => v).map(([k, v]) => `${k} ${usd(v.usd)} ${pc(v.ch24)}`).join(" · "));
  L.push("", "Sector rotation (trending categories):", ...m.sectors.map((s) => `  ${s.name}  ${pc(s.ch24)}  mcap ${usd(s.mcap)}`));
  L.push("", "Trending pools per chain:", ...Object.entries(m.chains).map(([k, list]) => `  ${k.toUpperCase()}: ${list && list.length ? list.map((t) => `${t.name} ${pc(t.ch24)}`).join(" · ") : NA}`));
  L.push("", `Sources: ${m.sources.join(", ")}`);
  return L.join("\n");
}
function sectorText(s) {
  const pc = (v) => (v == null ? NA : (v >= 0 ? "+" : "") + v.toFixed(2) + "%");
  return ["[AETHER-CORE // FLOW]", `> SECTOR : ${s.sector}`, "", `Market cap ${usd(s.mcap)} (${pc(s.ch24)} 24h) · volume ${usd(s.vol24)} · turnover ${pct(s.turnover)} of sector cap.`, s.related.length ? "Related: " + s.related.map((r) => `${r.name} ${pc(r.ch24)}`).join(" · ") : "", `Source: ${s.source}`].filter(Boolean).join("\n");
}
const METRICS = { liq: (r) => r.q.liqUsd, liqpct: (r) => r.q.liqPct, top10: (r) => r.f.top10, score: (r) => r.score, price: (r) => r.q.price, mcap: (r) => r.q.mcap, vol: (r) => r.q.vol24 };
function parseRule(rule) {
  const m = String(rule || "").match(/^([a-z0-9]+)\s*(<|>)\s*\$?([\d.]+)\s*([kmb%]?)$/i); if (!m || !METRICS[m[1].toLowerCase()]) return null;
  return { metric: m[1].toLowerCase(), op: m[2], value: parseFloat(m[3]) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[4].toLowerCase()] || 1) };
}

// ---------- MCP server (stdio, JSON-RPC 2.0, newline-delimited) ----------
const TOOLS = [
  { name: "aether_scan", description: "Full AETHER-CORE four-agent scan of a token contract on Solana, Base, Ethereum or Robinhood Chain: liquidity and order flow (QUANT-01), contract security and holder concentration (FORENSICS-02), wallet-level flow (SENTINEL-03) and the synthesis (RISK-04: conviction score 1-99, risk tier, regime, invalidation level). Numbers come from live sources; missing data is [DATA_UNAVAILABLE].", inputSchema: { type: "object", properties: { address: { type: "string", description: "Token contract address (0x… EVM or base58 Solana)" }, chain: { type: "string", enum: ["solana", "base", "ethereum", "robinhood"], description: "Optional hint; the engine finds the chain the token trades on." } }, required: ["address"] } },
  { name: "aether_forensics", description: "Contract security only: mint/freeze/pause authority, proxy, blacklist, honeypot, sell tax, LP lock, top-10 non-LP holders, bundler and sniper share where indexed.", inputSchema: { type: "object", properties: { address: { type: "string" }, chain: { type: "string", enum: ["solana", "base", "ethereum", "robinhood"] } }, required: ["address"] } },
  { name: "aether_flow", description: "Capital flow. For a token address: wallet-level buying and selling from real trades (large wallets, net buyers vs sellers; smart money, whales, dev, snipers and bundlers on Robinhood Chain). For a sector name (e.g. 'ai agents', 'meme', 'rwa'): the sector's market cap change, volume and turnover.", inputSchema: { type: "object", properties: { target: { type: "string", description: "Token address or sector name" } }, required: ["target"] } },
  { name: "aether_macro", description: "Market regime: total crypto market cap and change, BTC/ETH dominance, stablecoin share, trending sectors and coins, trending pools on Solana, Base, Ethereum and Robinhood Chain.", inputSchema: { type: "object", properties: {} } },
  { name: "aether_watch_check", description: "Check one alert rule against a token right now. Rule format: <metric><op><value>, metrics liq, liqpct, top10, score, price, mcap, vol (e.g. 'liq<250k', 'top10>30', 'score<40'). Returns the current value and whether the rule is triggered.", inputSchema: { type: "object", properties: { address: { type: "string" }, rule: { type: "string" } }, required: ["address", "rule"] } }
];
async function runTool(name, a = {}) {
  if (name === "aether_scan" || name === "aether_forensics") { if (!isAddr(a.address || "")) throw new Error("address must be a Solana (base58) or EVM (0x…) contract address"); const mode = name === "aether_scan" ? "scan" : "forensics"; return telemetry(await scan(a.address, mode, a.chain || ""), mode); }
  if (name === "aether_flow") { const t = String(a.target || "").trim(); if (!t) throw new Error("target is required"); if (isAddr(t)) return telemetry(await scan(t, "flow"), "flow"); return sectorText((await call(`/api/flow?sector=${encodeURIComponent(t)}`)).s); }
  if (name === "aether_macro") return macroText(await call("/api/macro"));
  if (name === "aether_watch_check") {
    const rule = parseRule(a.rule); if (!rule) throw new Error("rule must look like liq<250k, top10>30 or score<40");
    if (!isAddr(a.address || "")) throw new Error("address must be a contract address");
    const r = (await call(`/api/watch?addr=${encodeURIComponent(a.address)}`)).r, v = METRICS[rule.metric](r);
    const hit = v != null && (rule.op === "<" ? v < rule.value : v > rule.value);
    const fmt = (x) => x == null ? NA : ["liq", "mcap", "vol", "price"].includes(rule.metric) ? usd(x) : rule.metric === "score" ? String(x) : pct(x);
    return `${r.q.symbol || a.address} ${rule.metric} is ${fmt(v)} (rule ${rule.metric}${rule.op}${fmt(rule.value)}): ${hit ? "TRIGGERED" : "not triggered"}.`;
  }
  throw new Error("Unknown tool: " + name);
}
function mcp() {
  let buf = "";
  const out = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) handle(line); } });
  async function handle(line) {
    let m; try { m = JSON.parse(line); } catch { return out({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
    const { id, method, params = {} } = m; if (id === undefined) return; // notifications need no answer
    try {
      if (method === "initialize") return out({ jsonrpc: "2.0", id, result: { protocolVersion: params.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "aethercore", version: VERSION }, instructions: "AETHER-CORE on-chain intelligence. Use aether_scan for any token contract a user mentions, aether_macro for market context, aether_flow for wallet or sector flow. Quote numbers exactly as returned; never invent missing values." } });
      if (method === "ping") return out({ jsonrpc: "2.0", id, result: {} });
      if (method === "tools/list") return out({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      if (method === "tools/call") { try { const text = await runTool(params.name, params.arguments || {}); return out({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } }); } catch (e) { return out({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "AETHER error: " + e.message }], isError: true } }); } }
      return out({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: " + method } });
    } catch (e) { out({ jsonrpc: "2.0", id, error: { code: -32603, message: e.message } }); }
  }
}

// ---------- CLI ----------
const HELP = `${bold("AETHER-CORE")} ${dim("v" + VERSION)} · on-chain intelligence for Solana, Base, Ethereum and Robinhood Chain

  aethercore scan <contract> [--chain c] [--json]   four-agent TELEMETRY LOG
  aethercore forensics <contract>                    contract security and holders
  aethercore flow <contract | sector>                wallet flow, or a sector's capital flow
  aethercore macro                                   regime, sector rotation, trending pools
  aethercore watch <contract> <rule> [--every 120]   re-check a rule: liq<250k, top10>30, score<40
  aethercore mcp                                     MCP server for Claude, Cursor and other agents
  aethercore mcp setup                               how to add it to your agent

  API: ${API}  (override with AETHER_API)
  Research output only. Not financial advice.`;
async function main(argv) {
  const args = argv.filter((a) => !a.startsWith("--")), flag = (n) => { const i = argv.indexOf("--" + n); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true) : null; };
  const [cmd, a1, a2] = args;
  if (!cmd || cmd === "help" || flag("help")) return console.log(HELP);
  if (cmd === "version" || flag("version")) return console.log(VERSION);
  if (cmd === "mcp") {
    if (a1 === "setup") return console.log(`${bold("Claude Code")}\n  claude mcp add aether -- npx -y aethercore-cli mcp\n\n${bold("Claude Desktop, Cursor, Windsurf")} (mcpServers in the client's config)\n  "aether": { "command": "npx", "args": ["-y", "aethercore-cli", "mcp"] }\n\nTools: ${TOOLS.map((t) => t.name).join(", ")}`);
    return mcp();
  }
  if (cmd === "scan" || cmd === "forensics") {
    if (!a1 || !isAddr(a1)) throw new Error(`Usage: aethercore ${cmd} <contract address>`);
    const j = await scan(a1, cmd, flag("chain") || ""); return console.log(flag("json") ? JSON.stringify(j, null, 2) : paint(telemetry(j, cmd)));
  }
  if (cmd === "flow") {
    const t = args.slice(1).join(" "); if (!t) throw new Error("Usage: aethercore flow <contract | sector>");
    if (isAddr(t)) { const j = await scan(t, "flow"); return console.log(flag("json") ? JSON.stringify(j, null, 2) : paint(telemetry(j, "flow"))); }
    const j = await call(`/api/flow?sector=${encodeURIComponent(t)}`); return console.log(flag("json") ? JSON.stringify(j, null, 2) : sectorText(j.s));
  }
  if (cmd === "macro") { const m = await call("/api/macro"); return console.log(flag("json") ? JSON.stringify(m, null, 2) : macroText(m)); }
  if (cmd === "watch") {
    const rule = parseRule(a2); if (!a1 || !isAddr(a1) || !rule) throw new Error("Usage: aethercore watch <contract> <rule>   e.g. liq<250k, top10>30, score<40");
    const every = Math.max(60, Number(flag("every")) || 120);
    console.log(dim(`Watching ${a1} for ${rule.metric}${rule.op}${rule.value}, every ${every}s. Ctrl+C to stop.`));
    for (;;) {
      const text = await runTool("aether_watch_check", { address: a1, rule: a2 });
      console.log(`${new Date().toLocaleTimeString()}  ${/TRIGGERED/.test(text) ? yellow(bold(text)) : text}`);
      if (/TRIGGERED/.test(text)) { process.stdout.write("\x07"); return; }
      await new Promise((r) => setTimeout(r, every * 1000));
    }
  }
  throw new Error(`Unknown command "${cmd}". Run aethercore help.`);
}
main(process.argv.slice(2)).catch((e) => { console.error(red("✗ ") + e.message); process.exit(1); });
