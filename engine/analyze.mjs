// AETHER-CORE analysis: QUANT-01, FORENSICS-02, SENTINEL-03 and RISK-04.
// The scoring rules are the template's rules 1:1 (documented in /docs#score), plus wallet-flow rules that use real trades.
// Every metric a source did not return stays null and prints as [DATA_UNAVAILABLE].
import { CHAINS } from "./sources.mjs";

export const NA = "[DATA_UNAVAILABLE]";
const num = (v) => { const n = typeof v === "string" ? parseFloat(v) : v; return Number.isFinite(n) ? n : null; };
export const pct = (v) => v == null ? NA : (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)) + "%";
export const usd = (v) => v == null ? NA : "$" + (v >= 1e12 ? (v / 1e12).toFixed(2) + "T" : v >= 1e9 ? (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? (v / 1e3).toFixed(1) + "K" : v >= 1 ? v.toFixed(2) : v.toPrecision(3));
const DEAD = ["0x000000000000000000000000000000000000dead", "0x0000000000000000000000000000000000000000", "1nc1nerator11111111111111111111111111111111"];
const SOL_POOL_OWNERS = ["5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1", "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL", "WLHv2UAZm6z4KyaaELi5pjdbJh6RESMva1Rnn8pJVVh", "HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC"];
const imb = (b, s) => (b + s) ? (b - s) / (b + s) * 100 : null;

// ---------- Solana / Base / Ethereum: DexScreener + GoPlus ----------
// A token can have a broken or spoofed pool (a fake quote token with made-up liquidity) whose USD price is far off every
// other pool. Picking pools by liquidity would then report a nonsense price and market cap. When at least three pools
// quote a price, any pool more than 3x away from the median price is dropped before anything is computed.
export function dropPriceOutliers(pairs) {
  const priced = pairs.filter((p) => num(p.priceUsd) > 0);
  if (priced.length < 3) return pairs;
  const ps = priced.map((p) => num(p.priceUsd)).sort((a, b) => a - b);
  const mid = ps.length % 2 ? ps[(ps.length - 1) / 2] : (ps[ps.length / 2 - 1] + ps[ps.length / 2]) / 2;
  const keep = pairs.filter((p) => { const v = num(p.priceUsd); return !(v > 0) || (v / mid < 3 && mid / v < 3); });
  return keep.length ? keep : pairs;
}
export function fromDexGoplus(addr, chainKey, pairsAll, s, now = Date.now()) {
  const C = CHAINS[chainKey], low = addr.toLowerCase();
  let pairs = (pairsAll || []).filter((p) => p.baseToken && (C.evm ? p.baseToken.address.toLowerCase() === low : p.baseToken.address === addr));
  const onChain = pairs.filter((p) => p.chainId === C.dex); if (onChain.length) pairs = onChain; else pairs = [];
  pairs = dropPriceOutliers(pairs);
  pairs.sort((a, b) => (num(b.liquidity?.usd) || 0) - (num(a.liquidity?.usd) || 0));
  const top = pairs[0] || null;
  const sum = (fn) => pairs.reduce((a, p) => a + (fn(p) || 0), 0) || null;
  const liqUsd = sum((p) => num(p.liquidity?.usd)), vol24 = sum((p) => num(p.volume?.h24)), vol1 = sum((p) => num(p.volume?.h1));
  const mcap = top ? (num(top.marketCap) || num(top.fdv)) : null;
  const tx = (k) => pairs.reduce((a, p) => { const t = p.txns?.[k]; return t ? { b: a.b + (t.buys || 0), s: a.s + (t.sells || 0) } : a; }, { b: 0, s: 0 });
  const t1 = tx("h1"), t24 = tx("h24");
  const q = {
    symbol: top ? top.baseToken.symbol : null, name: top ? top.baseToken.name : null, price: top ? num(top.priceUsd) : null, mcap, liqUsd, vol24, vol1,
    liqPct: liqUsd && mcap ? liqUsd / mcap * 100 : null, volPct: vol24 && mcap ? vol24 / mcap * 100 : null,
    delta1: top ? imb(t1.b, t1.s) : null, delta24: top ? imb(t24.b, t24.s) : null, buys24: top ? t24.b : null, sells24: top ? t24.s : null,
    ch: top?.priceChange ? { m5: num(top.priceChange.m5), h1: num(top.priceChange.h1), h6: num(top.priceChange.h6), h24: num(top.priceChange.h24) } : null,
    ageDays: top?.pairCreatedAt ? (now - top.pairCreatedAt) / 864e5 : null, dexId: top ? top.dexId : null, pairCount: pairs.length,
    accel: vol1 != null && vol24 ? (vol1 * 24) / vol24 : null, pool: top ? top.pairAddress : null, pairAddrs: pairs.map((p) => p.pairAddress),
    url: top ? top.url : null, curve: null
  };
  const f = { mint: null, freeze: null, honeypot: null, buyTax: null, sellTax: null, proxy: null, ownerRenounced: null, lpLockedPct: null, lpNote: null, top10: null, holderCount: null, holders: [], top: [], transferFee: null, creatorPct: null, blacklist: null, extra: [] };
  if (s) {
    f.holderCount = num(s.holder_count);
    if (C.evm) {
      f.mint = s.is_mintable == null ? null : s.is_mintable !== "1";
      f.honeypot = s.is_honeypot == null ? null : s.is_honeypot === "1" || s.cannot_sell_all === "1";
      f.buyTax = num(s.buy_tax) != null ? num(s.buy_tax) * 100 : null; f.sellTax = num(s.sell_tax) != null ? num(s.sell_tax) * 100 : null;
      f.proxy = s.is_proxy == null ? null : s.is_proxy === "1";
      const own = (s.owner_address || "").toLowerCase(); f.ownerRenounced = s.owner_address == null ? null : (!own || DEAD.includes(own));
      f.freeze = s.transfer_pausable == null ? null : s.transfer_pausable !== "1";
      f.blacklist = s.is_blacklisted == null ? null : s.is_blacklisted === "1";
      f.creatorPct = num(s.creator_percent) != null ? num(s.creator_percent) * 100 : null;
      const lps = Array.isArray(s.lp_holders) ? s.lp_holders : [];
      if (lps.length) f.lpLockedPct = lps.reduce((a, h) => a + ((h.is_locked === 1 || DEAD.includes((h.address || "").toLowerCase())) ? (num(h.percent) || 0) : 0), 0) * 100;
      const exclude = new Set([...(s.dex || []).map((d) => (d.pair || "").toLowerCase()), ...lps.map((h) => (h.address || "").toLowerCase()), ...q.pairAddrs.map((a) => (a || "").toLowerCase()), ...DEAD]);
      f.holders = (s.holders || []).map((h) => ({ a: h.address, p: (num(h.percent) || 0) * 100, tag: h.tag || (h.is_locked ? "LOCKED" : h.is_contract ? "CONTRACT" : ""), skip: exclude.has((h.address || "").toLowerCase()) || h.is_locked === 1 }));
    } else {
      f.mint = s.mintable ? s.mintable.status !== "1" : null;
      f.freeze = s.freezable ? s.freezable.status !== "1" : null;
      const fee = s.transfer_fee && num(s.transfer_fee.current_fee_rate && s.transfer_fee.current_fee_rate.fee_rate);
      f.transferFee = fee != null ? fee : 0; f.sellTax = f.transferFee; f.buyTax = f.transferFee;
      f.honeypot = s.non_transferable === "1" ? true : (s.balance_mutable_authority && s.balance_mutable_authority.status === "1") ? true : false;
      const burn = (s.dex || []).map((d) => num(d.burn_percent)).filter((v) => v != null);
      if (burn.length) f.lpLockedPct = Math.max(...burn);
      const exclude = new Set([...(s.dex || []).map((d) => d.id), ...q.pairAddrs, ...SOL_POOL_OWNERS, ...DEAD]);
      f.holders = (s.holders || []).map((h) => ({ a: h.account, p: (num(h.percent) || 0) * 100, tag: h.tag || (h.is_locked ? "LOCKED" : ""), skip: exclude.has(h.account) || h.is_locked === 1 }));
    }
    const real = f.holders.filter((h) => !h.skip).slice(0, 10);
    if (f.holders.length) f.top10 = real.reduce((a, h) => a + h.p, 0);
    f.top = real;
  }
  return { q, f, hasMarket: !!top, hasSecurity: !!s };
}

// ---------- Robinhood Chain: GOD'S EYE ----------
export function fromRobinhood(addr, g, now = Date.now()) {
  const o = g.overview, sec = g.security, hol = g.holders;
  const q = {
    symbol: o?.symbol || null, name: o?.name || null, price: num(o?.price), mcap: num(o?.marketCap) || num(o?.fdv), liqUsd: num(o?.liquidity), vol24: num(o?.v24hUSD), vol1: num(o?.v1hUSD),
    liqPct: null, volPct: null, delta1: null, delta24: o ? imb(num(o.buy24h) || 0, num(o.sell24h) || 0) : null, buys24: num(o?.buy24h), sells24: num(o?.sell24h),
    ch: o ? { m5: null, h1: num(o.priceChange1hPercent), h6: null, h24: num(o.priceChange24hPercent) } : null,
    ageDays: null, dexId: o ? (o.graduated === false ? "pons curve" : (o.sources || [])[0] || null) : null, pairCount: null,
    accel: num(o?.v1hUSD) != null && num(o?.v24hUSD) ? (num(o.v1hUSD) * 24) / num(o.v24hUSD) : null, pool: null, pairAddrs: [],
    url: `https://usegodseye.com/token/robinhood/${addr}`,
    curve: o && o.graduated != null ? { graduated: !!o.graduated, progress: num(o.progress) } : null
  };
  if (q.liqUsd && q.mcap) q.liqPct = q.liqUsd / q.mcap * 100;
  if (q.vol24 != null && q.mcap) q.volPct = q.vol24 / q.mcap * 100;
  // 1 h buy/sell imbalance and pool age from the indexed trades and holders
  if (Array.isArray(g.trades)) {
    const hr = g.trades.filter((t) => (t.block_unix_time || 0) * 1000 > now - 3600e3);
    if (hr.length || g.trades.length < 100) q.delta1 = imb(hr.filter((t) => t.side === "buy").length, hr.filter((t) => t.side === "sell").length);
  }
  const items = hol?.items || [];
  const since = items.map((h) => num(h.since)).filter(Boolean);
  if (since.length) q.ageDays = (now - Math.min(...since)) / 864e5;
  const f = { mint: null, freeze: null, honeypot: null, buyTax: null, sellTax: null, proxy: null, ownerRenounced: null, lpLockedPct: null, lpNote: null, top10: null, holderCount: num(o?.holder), holders: [], top: [], transferFee: null, creatorPct: null, blacklist: null, extra: [] };
  const checks = sec?.checks || [], by = (id) => checks.find((c) => c.id === id);
  const pons = !!by("template");
  if (pons) { // Pons V2 launches all use one audited token template: no mint, no pause, no proxy, no owner switch
    f.mint = true; f.freeze = true; f.proxy = false; f.ownerRenounced = true; f.honeypot = false; f.blacklist = false;
    const ct = by("creator_tax"); const m = ct && /([\d.]+)%/.exec(ct.label); if (m) { f.sellTax = +m[1]; f.buyTax = +m[1]; f.extra.push(`Pons creator fee ${m[1]}% on curve trades`); }
    if (q.curve && !q.curve.graduated) { f.lpLockedPct = 100; f.lpNote = `bonding curve ${q.curve.progress != null ? q.curve.progress.toFixed(1) + "% filled" : ""}, no LP that can be pulled`.trim(); }
  } else {
    const ok = (id) => { const c = by(id); return c ? c.level === "ok" : null; };
    f.mint = ok("rpc_mint"); f.freeze = ok("rpc_pause"); const px = ok("rpc_proxy"); f.proxy = px == null ? null : !px;
    const bl = ok("rpc_blacklist"); f.blacklist = bl == null ? null : !bl;
    const fee = ok("rpc_fee"); if (fee === true) { f.sellTax = 0; f.buyTax = 0; } else if (fee === false) f.extra.push("Owner can change trading fees");
  }
  for (const id of ["dev", "bundlers", "snipers"]) { const c = by(id); if (c) { const m = /([\d.]+)%/.exec(c.label); f.extra.push(c.label); if (m && c.level !== "ok") f[id + "Pct"] = +m[1]; if (m) f[id + "Hold"] = +m[1]; } }
  if (items.length) {
    f.holders = items.map((h) => ({ a: h.wallet, p: num(h.pct) || 0, tag: h.special ? String(h.special).toUpperCase() : (h.tags || [])[0] || "", skip: !!h.special || DEAD.includes(String(h.wallet).toLowerCase()) }));
    const real = f.holders.filter((h) => !h.skip).slice(0, 10);
    f.top10 = real.reduce((a, h) => a + h.p, 0); f.top = real;
  } else if (o && num(o.top10) != null) f.top10 = num(o.top10);
  return { q, f, hasMarket: !!(o && o.symbol), hasSecurity: checks.length > 0 };
}

// ---------- SENTINEL-03: wallet-level flow ----------
// Solana/Base/Ethereum: the last trades of the deepest pool (GeckoTerminal). Robinhood: GOD'S EYE wallet groups.
export function flowFromTrades(trades, liqUsd) {
  if (!Array.isArray(trades) || !trades.length) return null;
  const big = Math.max(500, (liqUsd || 0) * 0.005);
  const w = new Map(); let buy = 0, sell = 0, bigBuy = 0, bigSell = 0;
  for (const t of trades) {
    if (t.side === "buy") buy += t.usd; else sell += t.usd;
    if (t.usd >= big) { if (t.side === "buy") bigBuy += t.usd; else bigSell += t.usd; }
    const r = w.get(t.wallet) || { b: 0, s: 0, n: 0 }; if (t.side === "buy") r.b += t.usd; else r.s += t.usd; r.n++; w.set(t.wallet, r);
  }
  const ws = [...w.entries()].map(([a, r]) => ({ a, net: r.b - r.s, n: r.n }));
  const span = trades.length ? (Math.max(...trades.map((t) => t.ts)) - Math.min(...trades.map((t) => t.ts))) / 3600e3 : null;
  return {
    source: "trades", trades: trades.length, hours: span, threshold: big, buyUsd: buy, sellUsd: sell, netUsd: buy - sell,
    largeBuyUsd: bigBuy, largeSellUsd: bigSell, largeNetUsd: bigBuy - bigSell, wallets: w.size,
    buyers: ws.filter((x) => x.net > 0).length, sellers: ws.filter((x) => x.net < 0).length,
    topIn: ws.filter((x) => x.net > 0).sort((a, b) => b.net - a.net).slice(0, 3), topOut: ws.filter((x) => x.net < 0).sort((a, b) => a.net - b.net).slice(0, 3)
  };
}
export function flowFromGroups(mf, large) {
  if (!mf || !mf.groups) return null;
  const G = mf.groups, g = (k) => G[k] || { buyUsd: 0, sellUsd: 0, netUsd: 0, wallets: 0 };
  const all = Object.values(G).reduce((a, x) => ({ b: a.b + (x.buyUsd || 0), s: a.s + (x.sellUsd || 0) }), { b: 0, s: 0 });
  return {
    source: "groups", window: mf.window || "h24", buyUsd: all.b, sellUsd: all.s, netUsd: all.b - all.s,
    smart: g("smart"), whale: g("whale"), kol: g("kol"), dev: g("dev"), insider: g("insider"), sniper: g("sniper"), bundler: g("bundler"),
    largeBuyUsd: g("whale").buyUsd + g("smart").buyUsd, largeSellUsd: g("whale").sellUsd + g("smart").sellUsd,
    largeNetUsd: g("whale").netUsd + g("smart").netUsd, largeTrades: Array.isArray(large) ? large.length : null
  };
}

// ---------- RISK-04: synthesis (template rules 1:1, then the wallet-flow rules) ----------
export function synthesize(addr, chainKey, { q, f, hasMarket, hasSecurity }, wf, sources) {
  const C = CHAINS[chainKey];
  let flow = "NEUTRAL";
  if (q.delta1 != null) { if (q.delta1 > 8 && (q.accel == null || q.accel > .9)) flow = "ACCUMULATING"; else if (q.delta1 < -8) flow = "DISTRIBUTING"; }
  // wallet-level flow decides when it is decisive: large wallets net more than 10% of the window's volume
  let flowBasis = "1h buy/sell imbalance (inference)";
  if (wf) {
    const vol = (wf.buyUsd || 0) + (wf.sellUsd || 0);
    if (vol > 0 && Math.abs(wf.largeNetUsd) > vol * .10) { flow = wf.largeNetUsd > 0 ? "ACCUMULATING" : "DISTRIBUTING"; flowBasis = wf.source === "groups" ? "smart-money and whale wallets, 24h (verified trades)" : `large wallets ≥ ${usd(wf.threshold)}, last ${wf.trades} trades (verified)`; }
  }
  const flags = [], cats = [];
  let score = 74;
  const pen = (cond, pts, msg) => { if (cond) { score -= pts; if (msg) flags.push(msg); } };
  if (f.honeypot) flags.push("Honeypot or non-transferable behaviour detected");
  pen(q.liqPct != null && q.liqPct < 5, 18, q.liqPct != null && q.liqPct < 5 ? `Liquidity ${pct(q.liqPct)} of mcap, below the 5% threshold` : null);
  pen(q.liqPct != null && q.liqPct >= 5 && q.liqPct < 10, 5);
  pen(f.top10 != null && f.top10 > 20, 16, f.top10 > 20 ? `Top-10 non-LP holders control ${pct(f.top10)}, above the 20% threshold` : null);
  pen(f.top10 != null && f.top10 > 40, 10);
  pen(f.mint === false, 20, C.evm ? "Token is mintable" : "Mint authority still active");
  pen(f.freeze === false, 14, C.evm ? "Transfers can be paused by the owner" : "Freeze authority still active");
  pen(f.sellTax != null && f.sellTax > 10, 18, f.sellTax > 10 ? `Sell tax ${pct(f.sellTax)}` : null);
  pen(f.sellTax != null && f.sellTax > 0 && f.sellTax <= 10, 5, f.sellTax > 0 && f.sellTax <= 10 ? `Sell tax ${pct(f.sellTax)}` : null);
  pen(f.proxy === true, 8, "Upgradeable proxy contract");
  pen(f.ownerRenounced === false, 6, "Ownership not renounced");
  pen(f.lpLockedPct != null && f.lpLockedPct < 80, 12, f.lpLockedPct != null && f.lpLockedPct < 80 ? `Only ${pct(f.lpLockedPct)} of LP locked or burned` : null);
  pen(f.lpLockedPct == null && hasSecurity, 4);
  pen(q.ageDays != null && q.ageDays < 1, 8, q.ageDays != null && q.ageDays < 1 ? "Pool younger than 24 hours" : null);
  pen(q.volPct != null && q.volPct > 300, 6, q.volPct > 300 ? `24h volume ${pct(q.volPct)} of mcap, possible wash trading` : null);
  pen(q.delta1 != null && q.delta1 < -15, 6);
  pen(q.ch && q.ch.h24 != null && q.ch.h24 < -30, 6);
  if (q.delta1 != null && q.delta1 > 15) score += 4;
  if (flow === "ACCUMULATING") score += 4;
  // wallet-flow rules (SENTINEL-03, real trades)
  pen(flow === "DISTRIBUTING" && !!wf && flowBasis.includes("verified"), 6, flow === "DISTRIBUTING" && wf && flowBasis.includes("verified") ? `Large wallets net sold ${usd(Math.abs(wf.largeNetUsd))} (${flowBasis})` : null);
  pen(!!wf && wf.dev && wf.dev.sellUsd > 0 && wf.dev.netUsd < 0, 10, wf && wf.dev && wf.dev.netUsd < 0 && wf.dev.sellUsd > 0 ? `Dev wallet sold ${usd(wf.dev.sellUsd)} in 24h` : null);
  const clustered = (f.bundlersHold || 0) + (f.snipersHold || 0);
  pen(clustered > 10, 8, clustered > 10 ? `Bundlers and snipers hold ${pct(clustered)} of supply` : null);
  if (f.blacklist === true) flags.push("Contract has blacklist functions");
  if (f.lpLockedPct != null && f.lpLockedPct >= 95) cats.push(f.lpNote ? `Liquidity sits in the ${f.lpNote}` : `LP ${pct(f.lpLockedPct)} locked or burned`);
  if (f.mint === true && f.freeze === true) cats.push(C.evm ? "Not mintable and not pausable" : "Mint and freeze authority revoked");
  if (q.accel != null && q.accel > 1.5) cats.push(`Volume accelerating: last hour runs ${q.accel.toFixed(1)}× the 24h pace`);
  if (q.liqPct != null && q.liqPct >= 15) cats.push(`Deep liquidity at ${pct(q.liqPct)} of mcap`);
  if (wf && flow === "ACCUMULATING" && flowBasis.includes("verified")) cats.push(`Large wallets net bought ${usd(wf.largeNetUsd)} (${flowBasis})`);
  if (q.curve && !q.curve.graduated && q.curve.progress != null) cats.push(`Pons curve ${q.curve.progress.toFixed(1)}% to graduation`);
  if (!hasSecurity) score -= 10;
  score = Math.max(1, Math.min(99, Math.round(score)));
  if (f.honeypot) score = Math.min(score, 5);
  let tier = score >= 70 ? "LOW" : score >= 50 ? "MODERATE" : score >= 30 ? "HIGH" : "CRITICAL";
  if ((f.mint === false || (f.sellTax || 0) > 10) && (tier === "LOW" || tier === "MODERATE")) tier = "HIGH";
  if (f.honeypot) tier = "CRITICAL";
  const h24 = q.ch ? q.ch.h24 : null, d24 = q.delta24;
  let regime = NA;
  if (h24 != null) regime = h24 < -25 ? "CAPITULATION" : h24 > 5 && (d24 == null || d24 >= 0) ? "MARKUP" : h24 < -3 && (d24 == null || d24 < 0) ? "DISTRIBUTION" : (d24 != null && d24 > 2) ? "ACCUMULATION" : "DISTRIBUTION";
  const quantSig = q.liqPct == null ? "NEUTRAL" : (q.liqPct < 5 || (q.delta1 != null && q.delta1 < -5)) ? "BEARISH" : (q.delta1 != null && q.delta1 > 5) ? "BULLISH" : "NEUTRAL";
  const foreSig = !hasSecurity ? "UNAVAILABLE" : (f.honeypot || f.mint === false || (f.sellTax || 0) > 10) ? "CRITICAL" : (f.top10 > 20 || (f.lpLockedPct != null && f.lpLockedPct < 80) || f.freeze === false || f.proxy || clustered > 10) ? "WARNING" : "VERIFIED";
  let invalidation, observation;
  if (q.mcap && q.liqUsd) {
    const floor = q.mcap * .05;
    invalidation = q.liqPct < 5 ? `Liquidity stays under 5% of mcap (${usd(floor)}) or falls below ${usd(q.liqUsd * .75)}` : `Liquidity drops below ${usd(Math.max(floor, q.liqUsd * .6))} or top-10 non-LP rises above ${f.top10 != null ? Math.max(20, Math.ceil(f.top10 + 5)) : 25}%`;
    observation = flow === "ACCUMULATING" ? `Hold the thesis while 1h buy/sell imbalance stays positive and liquidity holds above ${usd(q.liqUsd * .85)}` : `Re-score when 1h order flow turns net positive with liquidity at or above ${usd(Math.max(floor, q.liqUsd))}`;
  } else { invalidation = NA; observation = NA; }
  const status = hasMarket && hasSecurity ? "VERIFIED" : (hasMarket || hasSecurity) ? "PARTIAL" : "UNAVAILABLE";
  const brief = !hasMarket && !hasSecurity ? "No market or contract data was found for this address on the selected chain."
    : `${q.symbol ? q.symbol + " " : ""}${flags.length ? `carries ${flags.length} red flag${flags.length > 1 ? "s" : ""}` : "passes every contract and holder threshold"}; order flow reads ${flow.toLowerCase()}${q.ch && q.ch.h24 != null ? ` with price ${q.ch.h24 >= 0 ? "+" : ""}${q.ch.h24.toFixed(1)}% over 24h` : ""}.`;
  const { holders, ...fOut } = f;
  return { addr, chain: chainKey, chainLabel: C.label, status, q, f: fOut, sentinel: { flow, basis: flowBasis, wallets: wf, smartMoney: wf && wf.source === "groups" ? "verified" : NA, narrative: NA }, flags, cats, score, tier, regime, quantSig, foreSig, invalidation, observation, brief, sources, at: Date.now() };
}
