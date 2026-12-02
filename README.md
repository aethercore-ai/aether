<p align="center"><img src=".github/assets/banner.jpg" alt="AETHER" width="100%"></p>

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

## Run the engine yourself

```bash
git clone https://github.com/aethercore-ai/aether && cd aether
npm install
node web/assemble.mjs && node web/build.mjs
node server.mjs                 # http://127.0.0.1:5480
npm test                        # engine tests, offline
```

Optional environment: `ANTHROPIC_API_KEY` (Claude narrative), `GODSEYE_URL` / `GODSEYE_API_KEY` (Robinhood index), `RPC_*` (wallet balance reads), `AETHER_DATA` (data folder).

| Path | What |
|---|---|
| `engine/` | sources, the four agents and the scoring rules, the Claude narrative with its number guard |
| `server.mjs` | API, server-side quota, wallet sign-in tiers, owner panel, live usage counters |
| `web/` | the landing page, the terminal and the docs |
| `cli/` | the `aethercore-cli` package: CLI and MCP server |

## $AETHER

$AETHER is a utility token for access to AETHER-CORE: holding it raises the daily scan quota and opens /forensics, /flow and /watch. It is not an investment and carries no promise of profit. AETHER output is research, not financial advice.

MIT License.
