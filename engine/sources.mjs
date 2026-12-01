// AETHER-CORE data sources. Every function returns raw facts or null; nothing here guesses a number.
//   Solana / Base / Ethereum: DexScreener (market), GoPlus (contract + holders), GeckoTerminal (trades, trending).
//   Robinhood Chain: GOD'S EYE (own Robinhood indexer: market, holders, contract checks over RPC, wallet-group flow).
//   Macro: CoinGecko (global market, trending categories and coins).
const UA = { "user-agent": "aether-core/1.0", accept: "application/json" };
const GODSEYE = (process.env.GODSEYE_URL || "https://usegodseye.com").replace(/\/$/, "");
const GODSEYE_KEY = process.env.GODSEYE_API_KEY || "";

export const CHAINS = {
  solana: { label: "SOLANA", dex: "solana", goplus: "solana", gecko: "solana", evm: false },
  base: { label: "BASE", dex: "base", goplus: "8453", gecko: "base", evm: true },
  ethereum: { label: "ETHEREUM", dex: "ethereum", goplus: "1", gecko: "eth", evm: true },
  robinhood: { label: "ROBINHOOD CHAIN", dex: "robinhood", goplus: null, gecko: null, evm: true }
};

export async function getJSON(url, { ms = 9000, headers = {} } = {}) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { ...UA, ...headers }, signal: ctl.signal });
    if (!r.ok) { const e = new Error("HTTP " + r.status + " from " + new URL(url).host); e.status = r.status; throw e; }
    return await r.json();
  } finally { clearTimeout(t); }
}
const settle = async (p) => { try { return await p; } catch { return null; } };

// ---------- DexScreener ----------
export async function dexPairs(addr) {
  const d = await getJSON(`https://api.dexscreener.com/latest/dex/tokens/${addr}`);
  return Array.isArray(d.pairs) ? d.pairs : [];
}

// ---------- GoPlus ----------
export async function goplus(addr, chainKey) {
  const C = CHAINS[chainKey]; if (!C.goplus) return null;
  const url = C.evm ? `https://api.gopluslabs.io/api/v1/token_security/${C.goplus}?contract_addresses=${addr}` : `https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${addr}`;
  const d = await getJSON(url, { ms: 12000 });
  const vals = d && d.result ? Object.values(d.result) : [];
  return vals.length ? vals[0] : null;
}

// ---------- GeckoTerminal: the last trades of a pool (up to 300, last 24 h) ----------
// GeckoTerminal allows about 30 calls a minute: trades are cached for 2 minutes and a 429 is retried once
const tradeCache = new Map();
export async function poolTrades(chainKey, pool) {
  const C = CHAINS[chainKey]; if (!C.gecko || !pool) return null;
  const key = C.gecko + ":" + pool, hit = tradeCache.get(key); if (hit && Date.now() - hit.at < 120e3) return hit.v;
  const url = `https://api.geckoterminal.com/api/v2/networks/${C.gecko}/pools/${pool}/trades`;
  let d; try { d = await getJSON(url, { ms: 10000 }); } catch (e) {
    if (e.status === 429) { try { await new Promise((r) => setTimeout(r, 2200)); d = await getJSON(url, { ms: 10000 }); } catch (e2) { e = e2; } }
    if (!d) { if (hit && Date.now() - hit.at < 15 * 60e3) return hit.v; throw e; } // rate limited: the last trades (up to 15 min old) beat none
  }
  const v = (d.data || []).map((x) => x.attributes).map((a) => ({
    side: a.kind, usd: Number(a.volume_in_usd) || 0, wallet: String(a.tx_from_address || "").toLowerCase(), ts: Date.parse(a.block_timestamp) || 0, tx: a.tx_hash
  }));
  tradeCache.set(key, { at: Date.now(), v }); if (tradeCache.size > 500) tradeCache.delete(tradeCache.keys().next().value);
  return v;
}
const trendCache = new Map();
export async function trendingPools(chainKey, n = 6) {
  const C = CHAINS[chainKey]; if (!C.gecko) return null;
  let d; try { d = await getJSON(`https://api.geckoterminal.com/api/v2/networks/${C.gecko}/trending_pools`, { ms: 10000 }); trendCache.set(C.gecko, d); } catch (e) { d = trendCache.get(C.gecko); if (!d) throw e; }
  return (d.data || []).slice(0, n).map((p) => ({ name: p.attributes.name, ch24: Number(p.attributes.price_change_percentage?.h24), vol24: Number(p.attributes.volume_usd?.h24), liq: Number(p.attributes.reserve_in_usd) }));
}

// ---------- GOD'S EYE (Robinhood Chain) ----------
const ge = (path, opt = {}) => getJSON(GODSEYE + path, { ms: 15000, headers: { ...(GODSEYE_KEY ? { "x-api-key": GODSEYE_KEY } : {}), ...(opt.chain ? { "x-chain": opt.chain } : {}) } });
export async function robinhood(addr) {
  const [ov, sec, hol, flow, txs, large] = await Promise.all([
    settle(ge(`/defi/token_overview?address=${addr}`, { chain: "robinhood" })),
    settle(ge(`/api/v1/token/robinhood/${addr}/security`)),
    settle(ge(`/api/v1/token/robinhood/${addr}/holders`)),
    settle(ge(`/api/v1/token/robinhood/${addr}/money-flow`)),
    settle(ge(`/defi/v3/token/txs?address=${addr}&limit=100`, { chain: "robinhood" })),
    settle(ge(`/api/v1/token/robinhood/${addr}/large-trades`))
  ]);
  return {
    overview: ov && ov.success ? ov.data : null,
    security: sec && sec.success ? sec.data : null,
    holders: hol && hol.success ? hol.data : null,
    flow: flow && flow.success ? flow.data : null,
    trades: txs && txs.success ? (txs.data.items || []) : null,
    large: large && large.success ? (large.data.items || []) : null
  };
}
export async function robinhoodTrending(n = 6) {
  const d = await ge(`/defi/token_trending?limit=${n}`, { chain: "robinhood" });
  return (d.data?.tokens || []).slice(0, n).map((t) => ({ name: t.symbol, ch24: Number(t.price24hChangePercent), vol24: Number(t.volume24hUSD), liq: Number(t.liquidity) }));
}

// ---------- CoinGecko ----------
export async function cgGlobal() { return (await getJSON("https://api.coingecko.com/api/v3/global")).data; }
export async function cgTrending() { return getJSON("https://api.coingecko.com/api/v3/search/trending"); }
export async function cgCategories() { return getJSON("https://api.coingecko.com/api/v3/coins/categories", { ms: 15000 }); }
export async function cgPrices() { return getJSON("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd&include_24hr_change=true"); }

// ---------- chain detection: an EVM address is looked up on every EVM chain, not assumed ----------
// a quick Robinhood lookup, started in parallel with DexScreener so an unknown token never waits in line
// resolves to the overview, or { missing: true } on a definite 404, or { failed: true } on a timeout or error
export const rhOverview = (addr) => getJSON(GODSEYE + `/defi/token_overview?address=${addr}`, { ms: 8000, headers: { ...(GODSEYE_KEY ? { "x-api-key": GODSEYE_KEY } : {}), "x-chain": "robinhood" } }).catch((e) => (e.status === 404 ? { missing: true } : { failed: true }));
export async function detectChain(addr, hint, pairs, ovP) {
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) return "solana";
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return null;
  const liqOn = (c) => (pairs || []).filter((p) => p.chainId === c && p.baseToken?.address?.toLowerCase() === addr.toLowerCase()).reduce((s, p) => s + (Number(p.liquidity?.usd) || 0), 0);
  const scores = ["base", "ethereum", "robinhood"].map((c) => [c, liqOn(c)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (hint && CHAINS[hint]?.evm && scores.some(([c]) => c === hint)) return hint;
  if (scores.length) return scores[0][0];
  // not on DexScreener: a fresh Pons launch lives only in the Robinhood index
  const ov = await (ovP || rhOverview(addr));
  if (ov && ov.success && ov.data && ov.data.symbol) return "robinhood";
  return hint && CHAINS[hint]?.evm ? hint : "base";
}
