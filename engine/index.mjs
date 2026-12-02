// AETHER-CORE orchestrator: routes a command to the right sources in parallel, then runs the four agents.
import * as S from "./sources.mjs";
import { fromDexGoplus, fromRobinhood, flowFromTrades, flowFromGroups, synthesize, NA, usd, pct } from "./analyze.mjs";
export { NA, usd, pct };
export const CHAINS = S.CHAINS;

const cache = new Map();
// fresh within ttl; between ttl and stale the old value is served at once while one refresh runs in the background,
// so a visitor never waits on a cold scan of a token that was read a minute ago. Identical in-flight reads share one call.
const inflight = new Map();
const refresh = (key, fn) => {
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => { try { const v = await fn(); cache.set(key, { at: Date.now(), v }); return v; } finally { inflight.delete(key); } })();
  inflight.set(key, p);
  return p;
};
const cached = async (key, ttl, fn, stale = 0) => {
  const hit = cache.get(key), age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < ttl) return hit.v;
  if (hit && age < ttl + stale) { refresh(key, fn).catch(() => {}); return hit.v; }
  const v = await refresh(key, fn);
  if (cache.size > 2000) for (const [k, x] of cache) if (Date.now() - x.at > 600e3) cache.delete(k);
  return v;
};
const settle = async (p) => { try { return await p; } catch { return null; } };
// last good value per key, served (marked stale) when a rate-limited source fails a refresh
const lastGood = new Map();
const staleOk = async (key, maxAge, fn) => { try { const v = await fn(); lastGood.set(key, { at: Date.now(), v }); return v; } catch (e) { const g = lastGood.get(key); if (g && Date.now() - g.at < maxAge) return { ...g.v, stale: true, staleAt: g.at }; throw e; } };

export function validAddress(a) { return /^0x[0-9a-fA-F]{40}$/.test(a) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a); }

const notFound = new Map(); // addresses with no data anywhere, remembered for 5 minutes
export async function scan(addr, hint) {
  addr = String(addr || "").trim();
  if (!validAddress(addr)) { const e = new Error("That does not look like a Solana (base58) or EVM (0x…) contract address."); e.status = 400; throw e; }
  const nf = notFound.get(addr.toLowerCase()); if (nf && Date.now() - nf < 300e3) { const e = new Error("No market or contract data was found for this address on Solana, Base, Ethereum or Robinhood Chain. Check the address; no scan was counted."); e.status = 404; throw e; }
  return cached("scan:" + addr.toLowerCase() + ":" + (hint || ""), 60e3, async () => {
    // QUANT-01 + FORENSICS-02 sources run at the same time; chain is resolved from where the token actually trades
    const evm = /^0x[0-9a-fA-F]{40}$/.test(addr);
    const ovP = evm ? S.rhOverview(addr) : null; // in parallel with DexScreener
    const pairs = await settle(S.dexPairs(addr));
    const chain = await S.detectChain(addr, hint, pairs || [], ovP);
    const sources = [];
    let base, wf = null;
    if (chain === "robinhood") {
      const g = await S.robinhood(addr);
      base = fromRobinhood(addr, g);
      if (g.overview) sources.push("GOD'S EYE market");
      if (g.security) sources.push("GOD'S EYE contract checks (RPC)");
      if (g.holders) sources.push("GOD'S EYE holders");
      wf = flowFromGroups(g.flow, g.large);
      if (wf) sources.push("GOD'S EYE wallet groups");
      // tokens that also trade on a DEX DexScreener tracks: take its pool depth when GOD'S EYE has none
      if (!base.q.liqUsd && pairs) { const d = fromDexGoplus(addr, "robinhood", pairs, null); if (d.hasMarket) { base.q = { ...d.q, curve: base.q.curve }; base.hasMarket = true; sources.push("DexScreener"); } }
    } else {
      const sec = await settle(S.goplus(addr, chain));
      base = fromDexGoplus(addr, chain, pairs || [], sec);
      if (base.hasMarket) sources.push("DexScreener");
      if (sec) sources.push("GoPlus Security");
      // SENTINEL-03: wallet-level flow from the deepest pool's recent trades
      if (base.q.pool) { const tr = await settle(S.poolTrades(chain, base.q.pool, addr)); wf = flowFromTrades(tr, base.q.liqUsd); if (wf) sources.push("GeckoTerminal trades"); }
    }
    if (!base.hasMarket && !base.hasSecurity && pairs == null) { const e = new Error("The data sources did not answer. Try again in a moment."); e.status = 503; throw e; }
    // nothing anywhere: an honest "not found", never a score built on empty data
    // remember "not found" only when every source answered; a timeout must never block a real token
    const certain = pairs != null && (!evm || (await ovP) && !(await ovP).failed);
    if (!base.hasMarket && !base.hasSecurity && !certain) { const err = new Error("Some data sources did not answer in time, so AETHER cannot say yet whether this token exists. Try again in a moment; no scan was counted."); err.status = 503; throw err; }
    if (!base.hasMarket && !base.hasSecurity) { notFound.set(addr.toLowerCase(), Date.now()); if (notFound.size > 5000) notFound.delete(notFound.keys().next().value); const err = new Error("No market or contract data was found for this address on Solana, Base, Ethereum or Robinhood Chain. Check the address; no scan was counted."); err.status = 404; throw err; }
    return synthesize(addr, chain, base, wf, sources);
  }, 180e3);
}

// /macro: global liquidity and regime, the sectors money is rotating into, and what trends on each chain
export async function macro() {
  return cached("macro", 180e3, () => staleOk("macro", 6 * 3600e3, async () => {
    const [g, tr, px, sol, base, eth, rh] = await Promise.all([settle(S.cgGlobal()), settle(S.cgTrending()), settle(S.cgPrices()), settle(S.trendingPools("solana", 4)), settle(S.trendingPools("base", 4)), settle(S.trendingPools("ethereum", 4)), settle(S.robinhoodTrending(4))]);
    if (!g) { const e = new Error("The macro feed (CoinGecko) did not answer. Try again in a moment."); e.status = 503; throw e; }
    const change = g.market_cap_change_percentage_24h_usd;
    const regime = change > 3 ? "RISK-ON · MARKUP" : change < -3 ? "RISK-OFF · DISTRIBUTION" : "RANGE · NEUTRAL";
    const sectors = (tr?.categories || []).slice(0, 6).map((c) => ({ name: c.name, ch24: c.data?.market_cap_change_percentage_24h?.usd ?? null, mcap: c.data?.market_cap ?? null }));
    const coins = (tr?.coins || []).slice(0, 7).map((c) => ({ symbol: c.item.symbol, name: c.item.name, rank: c.item.market_cap_rank, ch24: c.item.data?.price_change_percentage_24h?.usd ?? null }));
    const p = (k) => px && px[k] ? { usd: px[k].usd, ch24: px[k].usd_24h_change } : null;
    return {
      mcap: g.total_market_cap.usd, change, vol: g.total_volume.usd, btc: g.market_cap_percentage.btc, eth: g.market_cap_percentage.eth,
      stable: ((g.market_cap_percentage.usdt || 0) + (g.market_cap_percentage.usdc || 0)), regime, sectors, coins,
      prices: { BTC: p("bitcoin"), ETH: p("ethereum"), SOL: p("solana") },
      // a chain whose trending feed is rate-limited right now keeps its last good list rather than going blank
      chains: Object.fromEntries(Object.entries({ solana: sol, base, ethereum: eth, robinhood: rh }).map(([k, v]) => { if (v && v.length) { lastGood.set("trend:" + k, v); return [k, v]; } const g = lastGood.get("trend:" + k); return [k, g ? g.v || g : v]; })),
      sources: ["CoinGecko global", "CoinGecko trending", "GeckoTerminal trending pools", "GOD'S EYE trending (Robinhood)"].filter((s, i) => [g, tr, sol || base || eth, rh][i]),
      at: Date.now()
    };
  }));
}

// /flow <SECTOR>: a CoinGecko category's capital flow
export async function sectorFlow(q) {
  const cats = await cached("cg:cats", 600e3, async () => { try { const v = await S.cgCategories(); lastGood.set("cats", { at: Date.now(), v }); return v; } catch (e) { const g = lastGood.get("cats"); if (g && Date.now() - g.at < 24 * 3600e3) return g.v; throw e; } });
  const k = String(q || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  if (!k) { const e = new Error("Name a sector, for example /flow ai agents, /flow meme or /flow rwa."); e.status = 400; throw e; }
  const alias = { ai: "ai agents", meme: "meme", memes: "meme", rwa: "real world assets", depin: "depin", l2: "layer 2", l1: "layer 1", defi: "decentralized finance" };
  const want = alias[k] || k;
  const hits = (cats || []).filter((c) => c.name.toLowerCase().includes(want)).sort((a, b) => (b.market_cap || 0) - (a.market_cap || 0));
  if (!hits.length) { const e = new Error(`No sector matches "${q}". Try ai agents, meme, rwa, depin, gaming, layer 2.`); e.status = 404; throw e; }
  const c = hits[0];
  return { sector: c.name, mcap: c.market_cap, ch24: c.market_cap_change_24h, vol24: c.volume_24h, turnover: c.market_cap ? c.volume_24h / c.market_cap * 100 : null, related: hits.slice(1, 4).map((h) => ({ name: h.name, ch24: h.market_cap_change_24h })), source: "CoinGecko categories", at: Date.now() };
}
