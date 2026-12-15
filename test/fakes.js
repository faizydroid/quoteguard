// Fake data sources shaped like the real API responses (recorded 14 Dec 2026), so tests run offline.
export const SOL = "So11111111111111111111111111111111111111112";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const RISKY = "RiskyMint1111111111111111111111111111111111";
export const NOW_MS = Date.UTC(2026, 11, 14, 19, 0, 0);
const NOW_SEC = NOW_MS / 1000;

export const TOKENS = {
  [SOL]: { id: SOL, symbol: "SOL", name: "Wrapped SOL", decimals: 9, isVerified: true, liquidity: 6e8, organicScoreLabel: "high" },
  [USDC]: { id: USDC, symbol: "USDC", name: "USD Coin", decimals: 6, isVerified: true, liquidity: 3.2e8, organicScoreLabel: "high" },
  [RISKY]: { id: RISKY, symbol: "RISK", name: "Risky", decimals: 6, isVerified: true, liquidity: 5e6, organicScoreLabel: "medium" },
};

export const PRICES = {
  [SOL]: { usd: 57, usd_market_cap: 3.39e10, usd_24h_vol: 2.1e9, last_updated_at: NOW_SEC - 60 },
  [USDC]: { usd: 1, usd_market_cap: 6.97e10, usd_24h_vol: 8e9, last_updated_at: NOW_SEC - 60 },
  [RISKY]: { usd: 2, usd_market_cap: 1e7, usd_24h_vol: 1e6, last_updated_at: NOW_SEC - 60 },
};

export const MINTS = {
  [SOL]: { program: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", decimals: 9, mintAuthority: null, freezeAuthority: null, supply: "0" },
  [USDC]: { program: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", decimals: 6, mintAuthority: "BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG",
    freezeAuthority: "7dGbd2QZcCKcTndnHcTL8q7SMVXAkp688NTQYwrRCrar", supply: "9000000000000000" },
  [RISKY]: { program: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", decimals: 6, mintAuthority: null, freezeAuthority: null, supply: "1", extensions: [] },
};

/**
 * @param {object} o
 * @param {(inMint: string, outMint: string, raw: string) => string} [o.outAmount]  raw output amount
 * @param {string} [o.priceImpact]  Jupiter's fraction, e.g. "0.02" for 2%
 */
export function fakeSources(o = {}) {
  const tokens = { ...TOKENS, ...(o.tokens ?? {}) };
  const prices = { ...PRICES, ...(o.prices ?? {}) };
  const mints = { ...MINTS, ...(o.mints ?? {}) };
  const onchain = o.onchain ?? {};   // mint -> { usd, totalReserveUsd, volume24hUsd, marketCapUsd }
  const info = o.info ?? {};         // mint -> CoinGecko onchain token info attributes
  const calls = [];
  const src = (name) => ({ name, url: `https://example.test/${name}` });
  return {
    calls,
    async searchTokens(query) {
      calls.push(["searchTokens", query]);
      const data = (o.search?.[query]) ?? Object.values(tokens).filter((t) => t.id === query || t.symbol === query);
      return { data, source: src("Jupiter token API") };
    },
    async quote(inMint, outMint, raw, slippageBps) {
      calls.push(["quote", inMint, outMint, raw, slippageBps]);
      if (o.noRoute) throw new Error("Jupiter quote: HTTP 400 no route");
      const out = o.outAmount ? o.outAmount(inMint, outMint, raw) : defaultOut(inMint, outMint, raw, tokens, prices);
      const min = (BigInt(out) * BigInt(10000 - slippageBps)) / 10000n;
      return { data: { inAmount: raw, outAmount: out, otherAmountThreshold: min.toString(), priceImpactPct: o.priceImpact ?? "0.0001",
        routePlan: [{ swapInfo: { label: "Whirlpool" } }] }, source: src("Jupiter quote API") };
    },
    async coingeckoPrice(mint) {
      calls.push(["coingeckoPrice", mint]);
      if (o.coingeckoDown) throw new Error("CoinGecko: HTTP 429 rate limited");
      return { data: prices[mint] ?? null, source: src("CoinGecko simple/token_price") };
    },
    async mintAccount(mint) {
      calls.push(["mintAccount", mint]);
      if (o.rpcDown) throw new Error("Solana RPC: timed out");
      return { data: mints[mint], source: src("Solana RPC getAccountInfo") };
    },
    async onchainPrices(list) {
      calls.push(["onchainPrices", list]);
      return { data: Object.fromEntries(list.map((m) => [m, onchain[m] ?? null])), source: src("CoinGecko onchain simple/token_price") };
    },
    async tokenInfo(mint) {
      calls.push(["tokenInfo", mint]);
      return { data: info[mint] ?? null, source: src("CoinGecko onchain token info") };
    },
  };
}

/** Output at exactly the CoinGecko rate: raw_in -> raw_out. */
function defaultOut(inMint, outMint, raw, tokens, prices) {
  const inUi = Number(raw) / 10 ** tokens[inMint].decimals;
  const outUi = (inUi * prices[inMint].usd) / prices[outMint].usd;
  return BigInt(Math.round(outUi * 10 ** tokens[outMint].decimals)).toString();
}

/** The same prices, stamped one minute before the real clock, for code paths that use Date.now(). */
export function freshPrices() {
  const at = Math.floor(Date.now() / 1000) - 60;
  return Object.fromEntries(Object.entries(PRICES).map(([mint, p]) => [mint, { ...p, last_updated_at: at }]));
}

/** Output worth `gapPct` percent less than market value. */
export function withGap(gapPct) {
  return (inMint, outMint, raw) => {
    const fair = defaultOut(inMint, outMint, raw, TOKENS, PRICES);
    return ((BigInt(fair) * BigInt(Math.round((100 - gapPct) * 1000))) / 100000n).toString();
  };
}
