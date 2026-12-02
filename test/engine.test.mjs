// Offline tests: scoring rules, the Robinhood adapter and the narrative number guard. No network.
import assert from "node:assert/strict";
import { fromDexGoplus, fromRobinhood, flowFromTrades, synthesize, dropPriceOutliers } from "../engine/analyze.mjs";
import { guard } from "../engine/narrate.mjs";
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok", name); };
const pair = { chainId: "base", baseToken: { address: "0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", symbol: "TST", name: "Test" }, priceUsd: "1", marketCap: 1_000_000, liquidity: { usd: 30_000 }, volume: { h24: 50_000, h1: 2_000 }, txns: { h1: { buys: 10, sells: 30 }, h24: { buys: 100, sells: 120 } }, priceChange: { h24: -10 }, pairCreatedAt: Date.now() - 5 * 864e5, pairAddress: "0xpool", dexId: "uniswap" };
const sec = { is_mintable: "1", is_honeypot: "0", buy_tax: "0", sell_tax: "0.12", is_proxy: "0", owner_address: "0x1111111111111111111111111111111111111111", transfer_pausable: "0", holder_count: "500", lp_holders: [], holders: [{ address: "0xbbbb", percent: "0.30" }, { address: "0xcccc", percent: "0.05" }] };
t("template scoring rules (low liquidity, mintable, high tax, concentration)", () => {
  const base = fromDexGoplus("0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "base", [pair], sec);
  const r = synthesize(base.q.symbol, "base", base, null, []);
  assert.equal(r.q.liqPct, 3); assert.equal(r.f.top10.toFixed(0), "35");
  // 74 -18 (liq<5) -16 (top10>20) -20 (mintable) -18 (tax>10) -6 (owner) -4 (LP unknown) -6 (Δ1h -50%) = -14 -> clamped 1
  assert.equal(r.score, 1); assert.equal(r.tier, "CRITICAL"); assert.equal(r.status, "VERIFIED");
  assert.ok(r.flags.some((f) => f.includes("mintable")));
});
t("missing data stays null, never guessed", () => {
  const base = fromDexGoplus("0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "base", [], null);
  const r = synthesize("x", "base", base, null, []);
  assert.equal(r.q.mcap, null); assert.equal(r.f.top10, null); assert.equal(r.status, "UNAVAILABLE"); assert.equal(r.invalidation, "[DATA_UNAVAILABLE]");
});
t("Robinhood Pons adapter: curve liquidity, creator fee, holder exclusion", () => {
  const g = { overview: { symbol: "PONS", price: 1e-6, marketCap: 3000, liquidity: 90, v24hUSD: 0, v1hUSD: 0, holder: 4, buy24h: 0, sell24h: 0, priceChange24hPercent: 0, graduated: false, progress: 1.2 },
    security: { checks: [{ id: "template", level: "ok", label: "Pons launchpad template" }, { id: "creator_tax", level: "ok", label: "Creator tax 2.0%" }, { id: "bundlers", level: "medium", label: "Bundlers hold 12.0%" }] },
    holders: { items: [{ wallet: "0xcurve", pct: 97, special: "bonding curve", since: Date.now() - 2 * 864e5 }, { wallet: "0xa", pct: 2, since: Date.now() - 864e5 }] }, trades: [] };
  const b = fromRobinhood("0xPONS", g);
  assert.equal(b.f.mint, true); assert.equal(b.f.lpLockedPct, 100); assert.equal(b.f.top10, 2); assert.equal(b.f.sellTax, 2);
  const r = synthesize("0xPONS", "robinhood", b, null, []);
  assert.ok(r.flags.some((f) => f.startsWith("Bundlers and snipers hold")));
});
t("wallet flow from trades: large wallets decide the flow", () => {
  const now = Date.now(); const trades = [{ side: "sell", usd: 20000, wallet: "w1", ts: now }, { side: "buy", usd: 300, wallet: "w2", ts: now - 6e5 }, { side: "buy", usd: 200, wallet: "w3", ts: now - 9e5 }];
  const wf = flowFromTrades(trades, 100000);
  assert.equal(wf.largeNetUsd, -20000); assert.equal(wf.sellers, 1);
  const base = fromDexGoplus("0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "base", [pair], { ...sec, is_mintable: "0", sell_tax: "0" });
  const r = synthesize("x", "base", base, wf, []);
  assert.equal(r.sentinel.flow, "DISTRIBUTING"); assert.ok(r.sentinel.basis.includes("verified"));
});
t("narrative guard rejects invented numbers", () => {
  const payload = { conviction: 41, liquidity: "$3.2M", top10: "27.4%" };
  assert.deepEqual(guard("Conviction 41% with top-10 at 27.4% and $3.2M liquidity.", payload), []);
  assert.deepEqual(guard("Price targets 0.85 within 48 hours.", payload), ["0.85", "48"]);
});
t("a spoofed pool with a price far from the others is ignored", () => {
  const mk = (q, price, liq) => ({ chainId: "solana", dexId: "meteora", baseToken: { address: "TOK", symbol: "TOK" }, quoteToken: { symbol: q }, priceUsd: String(price), liquidity: { usd: liq }, marketCap: price * 1e9, fdv: price * 1e9, pairAddress: q + price });
  const pairs = [mk("SOL", 0.0167, 634000), mk("SOL", 0.0164, 440000), mk("USDC", 0.0165, 54000), mk("MM", 333.25, 24000000)];
  assert.equal(dropPriceOutliers(pairs).length, 3);
  const q = fromDexGoplus("TOK", "solana", pairs, null).q;
  assert.ok(q.price < 0.02 && q.mcap < 2e7, "price and mcap come from the real pools");
});
console.log(`\n${n} passed`);
