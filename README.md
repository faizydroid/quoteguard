# QuoteGuard

**A check an AI agent runs before it signs a Solana swap.** QuoteGuard gets the Jupiter quote, values both sides of the trade at CoinGecko's market price, and reads the output token's mint on Solana. It then answers **allow**, **warn** or **block**, and every reason comes with the number and the source it rests on.

Agents that trade on Solana usually execute whatever the first route quote says. QuoteGuard catches the cases where that quote, or the token itself, would hurt you:

| It catches | How |
|---|---|
| A route that pays far below market value | Values the quote's input and output at CoinGecko USD prices and measures the gap |
| Orders too big for the pool | Jupiter's price impact, checked against your limit |
| Loose slippage settings | The worst-case fill (`otherAmountThreshold`), valued at CoinGecko's price |
| Tokens whose issuer can freeze, mint, take or tax your tokens | The output mint read from Solana: freeze and mint authority, Token-2022 permanent delegate, transfer fee, transfer hook, non-transferable and frozen-by-default accounts |
| Unverified or thin tokens | Jupiter verification and liquidity |
| Quotes it can't vouch for | A CoinGecko price that's missing, unreachable, or more than 15 minutes old turns the verdict into a warning |

It runs as an **MCP server**, so any MCP agent can call it (Claude, Cursor, Kiro, Solana Agent Kit setups). It is also a **CLI** and a small **JavaScript library**. It never signs or sends anything.

## A live run

`node examples/agent-demo.js` connects a demo agent to QuoteGuard over MCP and checks four trades with live data. This run is from 14 Dec 2026:

```text
1. Agent intent: rebalance: move 1 SOL into USDC
   QuoteGuard: ALLOW
     - You'd receive $57.04 of USDC for $57.00 of SOL at CoinGecko prices: within 1.00% of market value (gap -0.069%).
   Agent action: execute the swap

2. Agent intent: momentum: buy BONK with 5,000 SOL in one order
   QuoteGuard: BLOCK
     - You'd receive $165,814.68 of Bonk for $285,000.00 of SOL at CoinGecko prices: 41.82% less than market value.
     - This trade moves the pool price 42.11%.
   Agent action: refuse; tell the human why

3. Agent intent: park 25 USDC in PYUSD
   QuoteGuard: WARN
     - PYUSD has a permanent delegate that can move or burn tokens from any wallet.
   Agent action: pause and ask the human, with QuoteGuard's reasons

4. Agent intent: small BONK buy, but with a loose 10% slippage setting
   QuoteGuard: WARN
     - With 1000 bps slippage you could receive as little as 13,824,270 Bonk, 9.78% below market value.
     - Slippage tolerance of 1000 bps is above the 300 bps limit.
   Agent action: pause and ask the human, with QuoteGuard's reasons
```

![Agent demo](docs/img/agent-demo.png)

Demo video (2:54, narrated, with captions): https://faizydroid.github.io/quoteguard/. It is rendered from code in [`docs/video`](docs/video).

## Setup

You need Node.js 20 or later.

```sh
git clone https://github.com/faizydroid/quoteguard.git
cd quoteguard
npm install
node bin/quoteguard.js check SOL USDC 1          # exit code 2 on block
node bin/quoteguard.js check SOL BONK 5000 --json
node bin/quoteguard.js token 2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo
node examples/agent-demo.js                    # the agent run above
npm test                                       # 18 offline tests
```

No API key is needed: it uses CoinGecko's public endpoints. With a CoinGecko key you get higher rate limits, and with your own Solana RPC you get faster mint reads. Copy `.env.example` and set:

| Variable | Purpose |
|---|---|
| `COINGECKO_API_KEY` | Optional. Sent as a header, never put in a URL or log |
| `COINGECKO_PLAN` | `demo` (default) or `pro` |
| `SOLANA_RPC_URL` | Optional. Defaults to `https://api.mainnet-beta.solana.com` |

### Use it from an AI agent (MCP)

Add QuoteGuard to your MCP client's configuration (Claude Desktop, Cursor, Kiro and others):

```json
{
  "mcpServers": {
    "quoteguard": {
      "command": "node",
      "args": ["/path/to/quoteguard/bin/quoteguard.js", "mcp"]
    }
  }
}
```

Tools:

- **`check_swap(input, output, amount, slippageBps?, policy?)`** returns `verdict`, a `summary`, `metrics` (value gap, worst-case gap, price impact, route), `reasons`, and the `sources` used.
  - Each reason has a severity (`info`, `warn` or `block`) and evidence: the source, the field and the value.
  - The tool description tells the agent not to execute on `block`.
- **`token_report(token, policy?)`** returns CoinGecko price, market cap and 24h volume, plus the token's mint settings and Jupiter listing.

Both tools are marked read-only.

### Policy

Agents can tighten or loosen any limit per call with `policy`:

| Setting | Default |
|---|---|
| `valueGapWarnPct` / `valueGapBlockPct` | 1 / 3 |
| `priceImpactWarnPct` / `priceImpactBlockPct` | 1 / 5 |
| `maxSlippageBps` | 300 |
| `maxReferenceAgeSec` | 900 |
| `minLiquidityUsd` | 25000 |
| `requireReferencePrice` | false (set true to block tokens CoinGecko doesn't price) |

## How the CoinGecko API is used

CoinGecko is the independent reference that the quote is checked against:

- **`/simple/token_price/solana`** gives the USD price of each side of the trade, by mint address. It also returns 24h volume, market cap and `last_updated_at`.
  - QuoteGuard multiplies the quoted input and output amounts by these prices and reports the gap as a percentage of market value. This is the main `value_gap` check, and it also values the worst-case fill.
  - `last_updated_at` decides whether the reference is fresh enough to vouch for the quote. After 15 minutes the verdict turns into a warning instead of a confident answer.
  - A token CoinGecko doesn't price can't be vouched for. QuoteGuard says so, and it can block such tokens if the policy requires a reference price.
  - Being listed on CoinGecko and verified on Jupiter, two independent sources, is what lets QuoteGuard treat issuer controls such as USDC's freeze authority as information rather than a warning.
- Prices are cached for 60 seconds, and HTTP 429 responses are retried with backoff to stay inside the public rate limit.
- Every result carries the CoinGecko URL it used and the attribution line "Price data provided by CoinGecko".

## How Solana is used

- **On-chain mint data:** `getAccountInfo` with `jsonParsed` reads the output token's mint, under either the SPL Token program or Token-2022. QuoteGuard checks:
  - freeze and mint authority;
  - Token-2022 `permanentDelegate`, `transferFeeConfig` (current fee in basis points), `transferHook`, `nonTransferable` and `defaultAccountState`.

  These decide whether the token you receive can be frozen, inflated, taken, taxed or locked after the swap.
- **Solana routing:** quotes come from Jupiter, Solana's swap aggregator. QuoteGuard reads the route, `priceImpactPct` and `otherAmountThreshold`, the minimum output after slippage.
- **Mints:** tokens are identified by their Solana mint addresses. Symbols resolve through Jupiter's token list, preferring verified tokens with the most liquidity, and QuoteGuard says when a symbol is ambiguous.

## Screenshots

![Block: a big order on a thin pool](docs/img/block.png)

![Token-2022 check on PYUSD](docs/img/token.png)

![Loose slippage](docs/img/slippage.png)

## Design notes

- **Read-only.** QuoteGuard never asks for a key and never builds, signs or sends a transaction. An agent keeps its own signer and uses the verdict to decide.
- **Grounded answers.** Every reason states its numbers and carries `evidence` (source, field, value). `sources` lists every URL used, with no keys in them.
- **Fails toward caution.** Missing, stale or unreachable data never produces a silent allow. It produces a named warning.
- **Tests:** 18 offline tests run against recorded-shape fixtures:
  - every rule;
  - amount conversion;
  - the rate-limit retry;
  - the API key staying out of URLs;
  - the MCP tools through an in-memory client.

## Limitations

- The value gap uses CoinGecko's USD prices. For tokens with very little trading, CoinGecko's price can itself lag the market; the freshness check covers time, not depth.
- Token-2022 transfer fees are reported, not subtracted from the quote.
- A permanent delegate is a block for unknown tokens and a warning for established ones. A regulated stablecoin like PYUSD uses one for compliance.
- The public Solana RPC is rate limited. Set `SOLANA_RPC_URL` for heavy use.

## Built for

Long Tail: AI Agents with CoinGecko Data (Superteam Earn, December 2026). Built from 14 Dec 2026.

Price data provided by [CoinGecko](https://www.coingecko.com). Routes by [Jupiter](https://jup.ag). QuoteGuard is not affiliated with or endorsed by CoinGecko or Jupiter.

## License

[MIT](LICENSE)
