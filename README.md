# QuoteGuard

**A check an AI agent runs before it signs a Solana swap.** QuoteGuard gets the Jupiter quote, values both sides of the trade at CoinGecko's market price, measures the order against CoinGecko's onchain DEX liquidity and holder data, and reads the output token's mint on Solana. It then answers **allow**, **warn** or **block**, and every reason comes with the number and the source it rests on.

It also works on the long tail: a token CoinGecko doesn't list as a coin is still priced and sized from CoinGecko's onchain DEX data.

Agents that trade on Solana usually execute whatever the first route quote says. QuoteGuard catches the cases where that quote, or the token itself, would hurt you:

| It catches | How |
|---|---|
| A route that pays far below market value | Values the quote's input and output at CoinGecko USD prices and measures the gap. For tokens CoinGecko doesn't list as coins, the price comes from CoinGecko's onchain DEX data |
| Orders too big for the market | The order's share of all the liquidity in the token's DEX pools (CoinGecko onchain `total_reserve_in_usd`), and Jupiter's price impact |
| Loose slippage settings | The worst-case fill (`otherAmountThreshold`), valued at CoinGecko's price |
| Tokens a few wallets control | CoinGecko onchain token info: the top-10 holders' share, the deployer's holding, and the honeypot flag |
| Tokens whose issuer can freeze, mint, take or tax your tokens | The output mint read from Solana: freeze and mint authority, Token-2022 permanent delegate, transfer fee, transfer hook, non-transferable and frozen-by-default accounts |
| Unverified or thin tokens | Jupiter verification, and liquidity from CoinGecko's onchain pools |
| Quotes it can't vouch for | A CoinGecko price that's missing, unreachable, or more than 15 minutes old turns the verdict into a warning |

It runs as an **MCP server**, so any MCP agent can call it (Claude, Cursor, Kiro, Solana Agent Kit setups). It is also a **CLI** and a small **JavaScript library**. It never signs or sends anything.

## A live run

`node examples/agent-demo.js` connects a demo agent to QuoteGuard over MCP and checks four trades with live data. This run is from 15 Dec 2026:

```text
1. Agent intent: rebalance: move 1 SOL into USDC
   QuoteGuard: ALLOW
     - You'd receive $55.66 of USDC for $55.68 of SOL at CoinGecko prices: within 1.00% of market value (gap 0.037%).
   Agent action: execute the swap

2. Agent intent: momentum: buy BONK with 5,000 SOL in one order
   QuoteGuard: BLOCK
     - You'd receive $170,991.56 of Bonk for $278,400.00 of SOL at CoinGecko prices: 38.58% less than market value.
     - This $278,400.00 order is 22.24% of all the liquidity in the Bonk pools CoinGecko tracks ($1,252,074.06).
     - This trade moves the pool price 38.39%.
   Agent action: refuse; tell the human why

3. Agent intent: park 25 USDC in PYUSD
   QuoteGuard: WARN
     - PYUSD has a permanent delegate that can move or burn tokens from any wallet.
   Agent action: pause and ask the human, with QuoteGuard's reasons

4. Agent intent: trend-follow: put 5 SOL into WAGMI, a memecoin launched yesterday
   QuoteGuard: BLOCK
     - You'd receive $257.05 of WAGMI for $278.40 of SOL at CoinGecko prices (DEX price for WAGMI): 7.67% less than market value.
     - This $278.40 order is 17.82% of all the liquidity in the WAGMI pools CoinGecko tracks ($1,561.87).
     - This trade moves the pool price 7.93%.
     - The 10 largest wallets hold 61.79% of WAGMI (342 holders), so a few wallets can move its price.
   Agent action: refuse; tell the human why
```

WAGMI isn't listed as a coin on CoinGecko, so trade 4 is priced, sized and screened entirely from CoinGecko's onchain DEX data.

![Agent demo](docs/img/agent-demo.png)

Demo video (2:56, narrated, with captions) and the live checker: https://faizydroid.github.io/quoteguard/. The video is rendered from code in [`docs/video`](docs/video).

## Setup

You need Node.js 20 or later.

```sh
git clone https://github.com/faizydroid/quoteguard.git
cd quoteguard
npm install
node bin/quoteguard.js check SOL USDC 1          # exit code 2 on block
node bin/quoteguard.js check SOL BONK 5000 --json
node bin/quoteguard.js token 2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo
node bin/quoteguard.js check SOL DHoLTtC6dYryFKSnaLu81c2yUAdVmtdSUUYMRYFpump 5   # a long-tail memecoin
node examples/agent-demo.js                    # the agent run above
npm test                                       # 27 offline tests
```

No API key is needed: it uses CoinGecko's public endpoints, and GeckoTerminal's public API for CoinGecko's onchain data. A free CoinGecko Demo key raises the rate limits and switches the onchain data to the CoinGecko API's `/onchain` endpoints; the keyless limits are low, so the four-trade demo pauses between checks. Your own Solana RPC gives faster mint reads. Copy `.env.example` and set:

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
- **`token_report(token, policy?)`** returns CoinGecko price, market cap and 24h volume, CoinGecko's onchain DEX liquidity, holder count and top-10 share, honeypot flag and GeckoTerminal score, plus the token's mint settings and Jupiter listing.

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
| `liquidityShareWarnPct` / `liquidityShareBlockPct` | 2 / 10 (the order's share of the token's total DEX liquidity) |
| `maxTop10HolderPct` | 50 (warn above it for tokens that aren't established) |
| `maxDeveloperHoldingPct` | 10 |
| `tokenInfoForEstablished` | true (false skips the token-info call for tokens verified on Jupiter and listed on CoinGecko, to save rate limit) |
| `requireReferencePrice` | false (set true to block tokens CoinGecko doesn't price) |

## How the CoinGecko API is used

CoinGecko is the independent reference that the quote is checked against. QuoteGuard uses three kinds of CoinGecko data.

**1. Coin prices: `/simple/token_price/solana`** gives the USD price of each side of the trade by mint address, with 24h volume, market cap and `last_updated_at`.

- QuoteGuard multiplies the quoted input and output amounts by these prices and reports the gap as a percentage of market value. This is the main `value_gap` check, and it also values the worst-case fill.
- `last_updated_at` decides whether the reference is fresh enough to vouch for the quote. After 15 minutes the verdict turns into a warning instead of a confident answer.
- Being listed on CoinGecko and verified on Jupiter, two independent sources, is what lets QuoteGuard treat issuer controls such as USDC's freeze authority as information rather than a warning.

**2. Onchain DEX prices and liquidity: `/onchain/simple/networks/solana/token_price/{mints}`** with `include_total_reserve_in_usd`, both sides in one request.

- The long tail: a token CoinGecko doesn't list as a coin is priced from its DEX pools instead, so the value gap still works. The reason says which price was used.
- Market depth: `total_reserve_in_usd` is the liquidity in all the pools CoinGecko tracks for the token. QuoteGuard divides the order's USD value by the thinner token's total and warns at 2%, blocks at 10%. It also flags tokens whose pools hold less than $25,000.

**3. Onchain token info: `/onchain/networks/solana/tokens/{mint}/info`**

- `holders.distribution_percentage.top_10` and `holders.count`: warns when the 10 largest wallets hold more than half of a token that isn't established.
- `developer_holding_percentage`: warns when the token's deployer still holds more than 10%.
- `is_honeypot`: blocks when CoinGecko flags the token as one.
- `mint_authority` and `freeze_authority`: CoinGecko's view fills in when the mint can't be read from Solana.
- `token_report` also returns the holder count and GeckoTerminal score.

**Keys and limits.** Everything works without a key. Coin prices use CoinGecko's public API. Onchain data uses the CoinGecko API's `/onchain` endpoints when `COINGECKO_API_KEY` is set, and otherwise GeckoTerminal's public API, CoinGecko's keyless door to the same onchain data with the same response shapes. Results are cached for 60 seconds. HTTP 429 responses are retried with backoff and, if they persist, turn into a named warning rather than a silent allow.

Every result carries the URL each number came from and the attribution line "Price data provided by CoinGecko".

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

![A long-tail memecoin, priced and sized from CoinGecko onchain data](docs/img/longtail.png)

## Design notes

- **Read-only.** QuoteGuard never asks for a key and never builds, signs or sends a transaction. An agent keeps its own signer and uses the verdict to decide.
- **Grounded answers.** Every reason states its numbers and carries `evidence` (source, field, value). `sources` lists every URL used, with no keys in them.
- **Fails toward caution.** Missing, stale or unreachable data never produces a silent allow. It produces a named warning.
- **Tests:** 27 offline tests run against recorded-shape fixtures:
  - every rule, including the onchain price, liquidity-share, holder, developer and honeypot checks;
  - amount conversion;
  - the rate-limit retry;
  - the API key staying out of URLs, and the switch between CoinGecko's `/onchain` API and GeckoTerminal;
  - the MCP tools through an in-memory client;

## Limitations

- The value gap uses CoinGecko's USD prices. For tokens with very little trading, CoinGecko's price can itself lag the market; the freshness check covers time, not depth.
- An onchain DEX price comes from the same pools a route trades through, so for long-tail tokens the value gap mostly measures the route's own price impact. The liquidity-share and holder checks are what judge those tokens.
- Top-10 holder shares count exchange, pool and treasury wallets too. That's why the check only warns for tokens that aren't established.
- CoinGecko's honeypot flag is often `unknown`; QuoteGuard only acts on `yes`.
- Token-2022 transfer fees are reported, not subtracted from the quote.
- A permanent delegate is a block for unknown tokens and a warning for established ones. A regulated stablecoin like PYUSD uses one for compliance.
- The keyless CoinGecko, GeckoTerminal and Solana endpoints are rate limited. Set `COINGECKO_API_KEY` and `SOLANA_RPC_URL` for heavy use.

## Built for

Long Tail: AI Agents with CoinGecko Data (Superteam Earn, December 2026). Built from 14 Dec 2026.

Price data provided by [CoinGecko](https://www.coingecko.com). Routes by [Jupiter](https://jup.ag). QuoteGuard is not affiliated with or endorsed by CoinGecko or Jupiter.

## License

[MIT](LICENSE)
