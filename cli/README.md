<p align="center"><img src="https://raw.githubusercontent.com/aethercore-ai/aether/main/.github/assets/banner.jpg" alt="AETHER" width="100%"></p>

<h1 align="center">AETHER-CORE</h1>
<p align="center"><b>Read any token before you trade it.</b><br>Four agents read live market, contract, holder and wallet data on Solana, Base, Ethereum and Robinhood Chain, and return one verdict: a conviction score, a risk tier and the level that breaks the thesis.</p>

<p align="center">
<a href="https://aethercoreai.xyz">Website</a> ·
<a href="https://aethercoreai.xyz/#/terminal">Terminal</a> ·
<a href="https://aethercoreai.xyz/#/docs">Docs</a> ·
<a href="https://www.npmjs.com/package/aethercore-cli">npm</a> ·
<a href="https://github.com/aethercore-ai/aether">GitHub</a> ·
<a href="https://x.com/useaether_ai">X @useaether_ai</a>
</p>

---

## What it does

| Agent | Reads | Red flags |
|---|---|---|
| **QUANT-01** · microstructure | liquidity vs market cap, volume velocity, 1 h order-flow imbalance, pool age | liquidity under 5 % of mcap, volume over 300 % of mcap |
| **FORENSICS-02** · on-chain integrity | mint / freeze / pause, proxy, blacklist, honeypot, sell tax, LP lock, top-10 non-LP holders | top-10 over 20 %, mintable, sell tax |
| **SENTINEL-03** · capital flow | wallet-level flow from real trades; smart money, whales, dev, snipers and bundlers on Robinhood Chain | large wallets net selling, dev selling |
| **RISK-04** · synthesis | the three reports | conviction 1–99, risk tier, regime, observation and hard invalidation |

**No invented numbers.** Every figure is computed by the engine from live sources. A value a source did not return prints as `[DATA_UNAVAILABLE]`. Claude writes only the prose of a log, and a guard drops any sentence containing a number that is not in the data.

**Sources:** DexScreener, GoPlus Security and GeckoTerminal trades (Solana, Base, Ethereum), the GOD'S EYE index (Robinhood Chain), CoinGecko (macro and sectors).

## Use it from your terminal

```bash
npx aethercore-cli scan <contract>          # four-agent TELEMETRY LOG
npx aethercore-cli forensics <contract>     # contract security and holders
npx aethercore-cli flow <contract | sector> # wallet flow, or a sector (ai agents, meme, rwa)
npx aethercore-cli macro                    # regime, sector rotation, trending pools
npx aethercore-cli watch <contract> liq<250k
```

## Give it to your AI agent (MCP)

```bash
claude mcp add aether -- npx -y aethercore-cli mcp
```

Claude Desktop, Cursor and other MCP clients:

```json
{ "mcpServers": { "aether": { "command": "npx", "args": ["-y", "aethercore-cli", "mcp"] } } }
```

Tools: `aether_scan`, `aether_forensics`, `aether_flow`, `aether_macro`, `aether_watch_check`.


## $AETHER

Research output only. Not financial advice. MIT License.
