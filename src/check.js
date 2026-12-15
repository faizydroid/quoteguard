// QuoteGuard core: compare a Solana swap quote with CoinGecko's market price and check the output
// token on-chain, then return allow / warn / block with the evidence behind every reason.
// Browser-safe: no Node APIs.

export const KNOWN_MINTS = {
  SOL: "So11111111111111111111111111111111111111112",
  WSOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
};

export const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export const DEFAULT_POLICY = Object.freeze({
  valueGapWarnPct: 1,        // receive this much less than market value: warn
  valueGapBlockPct: 3,       // ... block
  priceImpactWarnPct: 1,
  priceImpactBlockPct: 5,
  maxSlippageBps: 300,
  maxReferenceAgeSec: 900,   // a CoinGecko price older than this can't vouch for the quote
  minLiquidityUsd: 25000,
  requireReferencePrice: false,
  liquidityShareWarnPct: 2,  // the order is this share of all the token's DEX liquidity (CoinGecko onchain): warn
  liquidityShareBlockPct: 10, // ... block
  maxTop10HolderPct: 50,     // the 10 largest wallets hold more than this of a token that isn't established: warn
  maxDeveloperHoldingPct: 10, // the wallet that created the token still holds more than this: warn
  // Fetch CoinGecko's onchain token info (holders, honeypot flag) even for tokens verified on Jupiter and listed on
  // CoinGecko. The live web checker turns this off to stay within the keyless rate limit of about 5 calls a minute.
  tokenInfoForEstablished: true,
});

const SEVERITY = { info: 0, warn: 1, block: 2 };
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isMint(value) {
  return BASE58.test(String(value));
}

/** "1.5" with 9 decimals -> "1500000000". Exact for any decimal string. */
export function toRawAmount(amount, decimals) {
  const text = String(amount).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error(`amount must be a positive decimal number, got "${amount}"`);
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > decimals) throw new Error(`amount has more than ${decimals} decimal places`);
  const raw = BigInt(whole + fraction.padEnd(decimals, "0"));
  if (raw <= 0n) throw new Error("amount must be greater than zero");
  return raw.toString();
}

/** Raw integer string -> number of whole tokens (float; precise enough for price comparisons). */
export function fromRawAmount(raw, decimals) {
  const digits = BigInt(raw).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals);
  return Number(`${whole}.${fraction || "0"}`);
}

const usd = (n) => (n >= 1 ? `$${n.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  : `$${n.toPrecision(4)}`);
const pct = (n) => `${n.toFixed(n !== 0 && Math.abs(n) < 0.1 ? 3 : 2)}%`;
const amt = (n) => n.toLocaleString("en-US", { maximumSignificantDigits: 8 });

/** Resolve a mint address or symbol to a token record from Jupiter's token API. */
export async function resolveToken(query, sources) {
  const text = String(query).trim().replace(/^\$/, "");
  const mint = isMint(text) ? text : KNOWN_MINTS[text.toUpperCase()];
  const { data, source } = await sources.searchTokens(mint ?? text.toUpperCase());
  let token;
  let note = null;
  if (mint) {
    token = data.find((t) => t.id === mint);
    if (!token) throw new Error(`Jupiter has no token record for mint ${mint}`);
  } else {
    const matches = data.filter((t) => String(t.symbol).replace(/^\$/, "").toUpperCase() === text.toUpperCase());
    if (!matches.length) throw new Error(`no token with symbol "${text}"; pass the mint address`);
    matches.sort((a, b) => (b.isVerified === true) - (a.isVerified === true) || (b.liquidity ?? 0) - (a.liquidity ?? 0));
    token = matches[0];
    if (matches.length > 1) {
      note = `"${text}" matches ${matches.length} tokens; using ${token.id}, the ${token.isVerified ? "verified " : ""}one with the most liquidity. Pass the mint to be exact.`;
    }
  }
  return {
    mint: token.id, symbol: token.symbol, name: token.name, decimals: token.decimals,
    verified: token.isVerified === true, liquidityUsd: token.liquidity ?? null,
    organicScoreLabel: token.organicScoreLabel ?? null, tokenProgram: token.tokenProgram ?? null,
    source, note,
  };
}

function extension(mintData, name) {
  return (mintData?.extensions ?? []).find((e) => e.extension === name)?.state ?? null;
}

/**
 * On-chain and listing checks for one token. Returns reasons plus the facts they rest on.
 * extra.onchain: { data: {usd, totalReserveUsd, ...} | null, source } from CoinGecko's onchain token_price.
 * extra.info: { data: token info attributes | null, source } from CoinGecko's onchain token info.
 */
export function tokenReasons(token, mint, reference, policy, extra = {}) {
  const reasons = [];
  const add = (severity, code, message, evidence) => reasons.push({ severity, code, message, evidence });
  const dex = extra.onchain?.data ?? null;
  const info = extra.info?.data ?? null;
  const infoSrc = extra.info?.source?.name ?? "CoinGecko onchain token info";
  const hasCoinPrice = reference?.data != null;
  const listed = hasCoinPrice || Boolean(info?.coingecko_coin_id);  // CoinGecko lists it as a coin
  const established = token.verified && listed;  // two independent sources know this token

  if (mint?.data) {
    const m = mint.data;
    const src = mint.source.name;
    if (m.freezeAuthority) {
      add(established ? "info" : "warn", "freeze_authority",
        `${token.symbol}'s freeze authority can freeze any holder's tokens.` +
        (established ? " Common for regulated stablecoins." : ""), { source: src, field: "freezeAuthority", value: m.freezeAuthority });
    }
    if (m.mintAuthority) {
      add(established ? "info" : "warn", "mint_authority", `${token.symbol}'s supply can still be increased by its mint authority.`,
        { source: src, field: "mintAuthority", value: m.mintAuthority });
    }
    const delegate = extension(m, "permanentDelegate")?.delegate;
    if (delegate) {
      add(established ? "warn" : "block", "permanent_delegate",
        `${token.symbol} has a permanent delegate that can move or burn tokens from any wallet.`,
        { source: src, field: "extensions.permanentDelegate.delegate", value: delegate });
    }
    const fee = extension(m, "transferFeeConfig");
    if (fee) {
      const bps = Math.max(fee.newerTransferFee?.transferFeeBasisPoints ?? 0, fee.olderTransferFee?.transferFeeBasisPoints ?? 0);
      if (bps > 0) {
        add(bps >= policy.valueGapBlockPct * 100 ? "block" : "warn", "transfer_fee",
          `${token.symbol} charges a ${pct(bps / 100)} fee on every transfer, on top of the quote.`,
          { source: src, field: "extensions.transferFeeConfig.transferFeeBasisPoints", value: bps });
      }
    }
    const hook = extension(m, "transferHook");
    if (hook?.programId) {
      add("warn", "transfer_hook", `Every ${token.symbol} transfer runs a custom program that can change or stop it.`,
        { source: src, field: "extensions.transferHook.programId", value: hook.programId });
    }
    if ((m.extensions ?? []).some((e) => e.extension === "nonTransferable")) {
      add("block", "non_transferable", `${token.symbol} can't be transferred after you receive it.`,
        { source: src, field: "extensions", value: "nonTransferable" });
    }
    const state = extension(m, "defaultAccountState")?.accountState;
    if (state && state !== "initialized") {
      add("block", "default_frozen", `New ${token.symbol} accounts start ${state}, so you couldn't move what you receive.`,
        { source: src, field: "extensions.defaultAccountState.accountState", value: state });
    }
  }
  if (info) {
    if (String(info.is_honeypot).toLowerCase() === "yes") {
      add("block", "honeypot", `CoinGecko's onchain data flags ${token.symbol} as a honeypot: you may not be able to sell it.`,
        { source: infoSrc, field: "is_honeypot", value: info.is_honeypot });
    }
    const top10 = Number(info.holders?.distribution_percentage?.top_10);
    const holders = Number(info.holders?.count);
    if (Number.isFinite(top10) && top10 > policy.maxTop10HolderPct) {
      add(established ? "info" : "warn", "holder_concentration",
        `The 10 largest wallets hold ${pct(top10)} of ${token.symbol}` + (Number.isFinite(holders) ? ` (${holders.toLocaleString("en-US")} holders)` : "") +
        (established ? "." : ", so a few wallets can move its price."),
        { source: infoSrc, field: "holders.distribution_percentage.top_10", value: top10 });
    }
    const dev = Number(info.developer_holding_percentage);
    if (info.developer_holding_percentage != null && Number.isFinite(dev) && dev > policy.maxDeveloperHoldingPct) {
      add(established ? "info" : "warn", "developer_holding", `The wallet that created ${token.symbol} still holds ${pct(dev)} of it.`,
        { source: infoSrc, field: "developer_holding_percentage", value: dev });
    }
    if (!mint?.data) {  // the chain couldn't be read: CoinGecko's view of the authorities fills in
      if (info.mint_authority === "yes") {
        add(established ? "info" : "warn", "mint_authority", `${token.symbol}'s supply can still be increased, per CoinGecko's onchain data.`,
          { source: infoSrc, field: "mint_authority", value: "yes" });
      }
      if (info.freeze_authority === "yes") {
        add(established ? "info" : "warn", "freeze_authority", `${token.symbol}'s tokens can be frozen, per CoinGecko's onchain data.`,
          { source: infoSrc, field: "freeze_authority", value: "yes" });
      }
    }
  }
  if (!token.verified) {
    add("warn", "unverified", `${token.symbol} is not verified on Jupiter.`, { source: token.source.name, field: "isVerified", value: false });
  }
  // Liquidity: CoinGecko's onchain total across the token's pools when known, else Jupiter's figure.
  if (dex?.totalReserveUsd != null && dex.totalReserveUsd < policy.minLiquidityUsd) {
    add("warn", "thin_liquidity", `The ${token.symbol} pools CoinGecko tracks hold ${usd(dex.totalReserveUsd)} in total, below the ${usd(policy.minLiquidityUsd)} minimum.`,
      { source: extra.onchain.source.name, field: "total_reserve_in_usd", value: dex.totalReserveUsd });
  } else if (dex?.totalReserveUsd == null && token.liquidityUsd != null && token.liquidityUsd < policy.minLiquidityUsd) {
    add("warn", "thin_liquidity", `${token.symbol} has ${usd(token.liquidityUsd)} of liquidity, below the ${usd(policy.minLiquidityUsd)} minimum.`,
      { source: token.source.name, field: "liquidity", value: token.liquidityUsd });
  }
  if (!hasCoinPrice && dex) {
    const why = reference?.error ? `Couldn't get CoinGecko's coin price for ${token.symbol} (${reference.error}), so its price comes from`
      : `${token.symbol} isn't listed as a coin on CoinGecko, so its price comes from`;
    add("info", "onchain_reference", `${why} CoinGecko's onchain DEX data: ` +
      `${usd(dex.usd)}` + (dex.totalReserveUsd != null ? `, from pools holding ${usd(dex.totalReserveUsd)}` : "") + ".",
      { source: extra.onchain.source.name, field: "token_prices", value: dex.usd });
  } else if (!hasCoinPrice) {
    const unreachable = reference?.error;
    const dexNote = extra.onchainError ? ` CoinGecko's onchain DEX price couldn't be fetched either (${extra.onchainError}).` : "";
    add(policy.requireReferencePrice ? "block" : "warn", unreachable ? "reference_unavailable" : "no_reference_price",
      (unreachable
        ? `Couldn't get CoinGecko's price for ${token.symbol} (${unreachable}), so nothing independent can vouch for its value right now.`
        : `CoinGecko has no price for ${token.symbol}, so nothing independent can vouch for its value.`) + dexNote,
      { source: reference?.source?.name ?? "CoinGecko", field: "usd", value: null });
  }
  return reasons;
}

/**
 * Check a swap before an agent signs it.
 * @param {{input: string, output: string, amount: string|number, slippageBps?: number, policy?: object}} request
 * @param {ReturnType<import("./sources.js").makeSources>} sources
 */
export async function checkSwap(request, sources, now = () => Date.now()) {
  const policy = { ...DEFAULT_POLICY, ...(request.policy ?? {}) };
  const slippageBps = Number(request.slippageBps ?? 50);
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 10000) throw new Error("slippageBps must be 0-10000");

  const [input, output] = await Promise.all([resolveToken(request.input, sources), resolveToken(request.output, sources)]);
  if (input.mint === output.mint) throw new Error("input and output are the same token");
  const amountRaw = toRawAmount(request.amount, input.decimals);

  const settle = (p) => p.then((v) => ({ ok: v }), (error) => ({ error: String(error?.message ?? error) }));
  const optional = (name, ...args) => (typeof sources[name] === "function" ? settle(sources[name](...args)) : Promise.resolve({ skipped: true }));
  const refOutP = settle(sources.coingeckoPrice(output.mint));
  // Token info is skipped for the well-known mints, and, when the policy says so, for an established output token
  // (verified on Jupiter and priced as a coin by CoinGecko), whose holder findings would only be informational.
  const infoP = Object.values(KNOWN_MINTS).includes(output.mint) ? Promise.resolve({ skipped: true })
    : !policy.tokenInfoForEstablished && output.verified
      ? refOutP.then((r) => (r.ok?.data ? { skipped: true } : optional("tokenInfo", output.mint)))
      : optional("tokenInfo", output.mint);
  const [quoteR, refInR, refOutR, mintOutR, dexR, infoR] = await Promise.all([
    settle(sources.quote(input.mint, output.mint, amountRaw, slippageBps)),
    settle(sources.coingeckoPrice(input.mint)),
    refOutP,
    settle(sources.mintAccount(output.mint)),
    optional("onchainPrices", [input.mint, output.mint]),
    infoP,
  ]);
  if (quoteR.error) throw new Error(`no route: ${quoteR.error}`);

  const quote = quoteR.ok.data;
  const inUi = fromRawAmount(quote.inAmount, input.decimals);
  const outUi = fromRawAmount(quote.outAmount, output.decimals);
  const minOutUi = fromRawAmount(quote.otherAmountThreshold ?? quote.outAmount, output.decimals);
  const reasons = [];
  const add = (severity, code, message, evidence) => reasons.push({ severity, code, message, evidence });
  const sourcesUsed = [quoteR.ok.source, input.source, output.source];

  const refIn = refInR.ok ?? { data: null, source: { name: "CoinGecko simple/token_price" }, error: refInR.error };
  const refOut = refOutR.ok ?? { data: null, source: { name: "CoinGecko simple/token_price" }, error: refOutR.error };
  if (refInR.ok) sourcesUsed.push(refInR.ok.source);
  if (refOutR.ok) sourcesUsed.push(refOutR.ok.source);
  if (mintOutR.ok) sourcesUsed.push(mintOutR.ok.source);
  if (dexR.ok) sourcesUsed.push(dexR.ok.source);
  if (infoR.ok) sourcesUsed.push(infoR.ok.source);
  const dexSide = (mint) => (dexR.ok ? { data: dexR.ok.data?.[mint] ?? null, source: dexR.ok.source } : null);
  const dexIn = dexSide(input.mint), dexOut = dexSide(output.mint);

  const metrics = {
    inAmount: inUi, outAmount: outUi, minOutAmount: minOutUi,
    quotePrice: outUi / inUi, slippageBps,
    priceImpactPct: Number(quote.priceImpactPct ?? 0) * 100,
    route: (quote.routePlan ?? []).map((r) => r.swapInfo?.label).filter(Boolean),
  };

  // The reference price for each side: CoinGecko's coin price (with its update time) when CoinGecko lists the token,
  // otherwise CoinGecko's onchain DEX price, which also covers the long tail of tokens that aren't listed as coins.
  const pick = (ref, dex) => (ref.data ? { kind: "coingecko", usd: ref.data.usd, updatedAt: ref.data.last_updated_at, source: ref.source.name }
    : dex?.data ? { kind: "onchain", usd: dex.data.usd, updatedAt: null, source: dex.source.name } : null);
  const rIn = pick(refIn, dexIn), rOut = pick(refOut, dexOut);
  metrics.referenceKind = { [input.symbol]: rIn?.kind ?? null, [output.symbol]: rOut?.kind ?? null };

  const nowSec = Math.floor(now() / 1000);
  const ages = [rIn?.updatedAt, rOut?.updatedAt].filter(Number.isFinite).map((t) => nowSec - t);
  const referenceAgeSec = ages.length ? Math.max(...ages) : null;
  const stale = referenceAgeSec != null && referenceAgeSec > policy.maxReferenceAgeSec;

  if (rIn && rOut) {
    const valueIn = inUi * rIn.usd;
    const valueOut = outUi * rOut.usd;
    const worstOut = minOutUi * rOut.usd;
    metrics.referencePrice = rIn.usd / rOut.usd;
    metrics.valueInUsd = valueIn;
    metrics.valueOutUsd = valueOut;
    metrics.valueGapPct = ((valueIn - valueOut) / valueIn) * 100;
    metrics.worstCaseGapPct = ((valueIn - worstOut) / valueIn) * 100;
    metrics.referenceAgeSec = referenceAgeSec;
    const evidence = {
      source: `${[...new Set([rIn.source, rOut.source])].join(" + ")} + Jupiter quote`,
      field: "valueGapPct",
      value: Number(metrics.valueGapPct.toFixed(4)),
      inputs: { [`${input.symbol}_usd`]: rIn.usd, [`${output.symbol}_usd`]: rOut.usd, inAmount: inUi, outAmount: outUi },
    };
    const dexNames = [rIn, rOut].map((r, i) => (r.kind === "onchain" ? [input, output][i].symbol : null)).filter(Boolean);
    const gapText = `You'd receive ${usd(valueOut)} of ${output.symbol} for ${usd(valueIn)} of ${input.symbol} at CoinGecko prices` +
      (dexNames.length ? ` (DEX price for ${dexNames.join(" and ")})` : "");
    if (stale) {
      add("warn", "stale_reference", `CoinGecko's price is ${Math.round(referenceAgeSec / 60)} minutes old, too old to vouch for this quote.`,
        { source: refOut.source.name, field: "last_updated_at", value: referenceAgeSec });
    } else if (metrics.valueGapPct > policy.valueGapBlockPct) {
      add("block", "value_gap", `${gapText}: ${pct(metrics.valueGapPct)} less than market value.`, evidence);
    } else if (metrics.valueGapPct > policy.valueGapWarnPct) {
      add("warn", "value_gap", `${gapText}: ${pct(metrics.valueGapPct)} less than market value.`, evidence);
    } else {
      add("info", "value_gap", `${gapText}: within ${pct(policy.valueGapWarnPct)} of market value (gap ${pct(metrics.valueGapPct)}).`, evidence);
    }
    if (!stale && metrics.worstCaseGapPct > policy.valueGapBlockPct && metrics.valueGapPct <= policy.valueGapBlockPct) {
      add("warn", "slippage_exposure",
        `With ${slippageBps} bps slippage you could receive as little as ${amt(minOutUi)} ${output.symbol}, ${pct(metrics.worstCaseGapPct)} below market value.`,
        { source: "Jupiter quote otherAmountThreshold", field: "otherAmountThreshold", value: quote.otherAmountThreshold });
    }
    // Order size against market depth: the thinner token's total liquidity across the DEX pools CoinGecko tracks.
    const depth = [[input, dexIn?.data], [output, dexOut?.data]].filter(([, d]) => d?.totalReserveUsd > 0)
      .sort((a, b) => a[1].totalReserveUsd - b[1].totalReserveUsd)[0];
    if (depth) {
      const [token, d] = depth;
      const share = (valueIn / d.totalReserveUsd) * 100;
      metrics.liquidityUsd = d.totalReserveUsd;
      metrics.liquiditySharePct = share;
      const text = `This ${usd(valueIn)} order is ${pct(share)} of all the liquidity in the ${token.symbol} pools CoinGecko tracks (${usd(d.totalReserveUsd)}).`;
      const ev = { source: dexIn?.source?.name ?? dexOut.source.name, field: "total_reserve_in_usd", value: d.totalReserveUsd, inputs: { orderUsd: valueIn } };
      if (share > policy.liquidityShareBlockPct) add("block", "liquidity_share", text, ev);
      else if (share > policy.liquidityShareWarnPct) add("warn", "liquidity_share", text, ev);
    }
  }

  if (metrics.priceImpactPct > policy.priceImpactBlockPct) {
    add("block", "price_impact", `This trade moves the pool price ${pct(metrics.priceImpactPct)}.`,
      { source: "Jupiter quote", field: "priceImpactPct", value: quote.priceImpactPct });
  } else if (metrics.priceImpactPct > policy.priceImpactWarnPct) {
    add("warn", "price_impact", `This trade moves the pool price ${pct(metrics.priceImpactPct)}.`,
      { source: "Jupiter quote", field: "priceImpactPct", value: quote.priceImpactPct });
  }
  if (slippageBps > policy.maxSlippageBps) {
    add("warn", "high_slippage", `Slippage tolerance of ${slippageBps} bps is above the ${policy.maxSlippageBps} bps limit.`,
      { source: "request", field: "slippageBps", value: slippageBps });
  }
  if (mintOutR.error) {
    add("warn", "mint_unreadable", `Couldn't read ${output.symbol}'s mint account on Solana (${mintOutR.error}).`,
      { source: "Solana RPC getAccountInfo", field: "error", value: mintOutR.error });
  }
  if (!refIn.data && dexIn?.data) {
    const why = refIn.error ? `Couldn't get CoinGecko's coin price for ${input.symbol} (${refIn.error}), so its price comes from`
      : `${input.symbol} isn't listed as a coin on CoinGecko, so its price comes from`;
    add("info", "onchain_reference", `${why} CoinGecko's onchain DEX data: ${usd(dexIn.data.usd)}.`,
      { source: dexIn.source.name, field: "token_prices", value: dexIn.data.usd });
  } else if (!refIn.data) {
    const dexNote = dexR.error ? ` CoinGecko's onchain DEX price couldn't be fetched either (${dexR.error}).` : "";
    add(policy.requireReferencePrice ? "block" : "warn", refIn.error ? "reference_unavailable" : "no_reference_price",
      (refIn.error
        ? `Couldn't get CoinGecko's price for ${input.symbol} (${refIn.error}), so the quote can't be checked against the market right now.`
        : `CoinGecko has no price for ${input.symbol}, so the quote can't be checked against the market.`) + dexNote,
      { source: refIn.source.name, field: "usd", value: null });
  }
  reasons.push(...tokenReasons(output, mintOutR.ok, refOut, policy, { onchain: dexOut, info: infoR.ok ?? null, onchainError: dexR.error ?? null }));
  if (input.note) add("info", "ambiguous_symbol", input.note, { source: input.source.name, field: "symbol", value: request.input });
  if (output.note) add("info", "ambiguous_symbol", output.note, { source: output.source.name, field: "symbol", value: request.output });

  reasons.sort((a, b) => SEVERITY[b.severity] - SEVERITY[a.severity]);
  const top = reasons[0]?.severity ?? "info";
  const verdict = top === "block" ? "block" : top === "warn" ? "warn" : "allow";
  const lead = reasons.find((r) => r.severity === top) ?? reasons[0];
  return {
    verdict,
    summary: `${verdict.toUpperCase()}: ${amt(inUi)} ${input.symbol} -> ${amt(outUi)} ${output.symbol}. ${lead ? lead.message : ""}`.trim(),
    input: { mint: input.mint, symbol: input.symbol, decimals: input.decimals, verified: input.verified },
    output: { mint: output.mint, symbol: output.symbol, decimals: output.decimals, verified: output.verified,
      tokenProgram: mintOutR.ok?.data?.program ?? output.tokenProgram },
    metrics,
    reasons,
    sources: sourcesUsed,
    attribution: "Price data provided by CoinGecko (https://www.coingecko.com). Routes by Jupiter. On-chain data from Solana.",
    checkedAt: new Date(now()).toISOString(),
  };
}

/** Safety and market summary for one token, without a trade. */
export async function tokenReport(query, sources, policyOverrides = {}) {
  const policy = { ...DEFAULT_POLICY, ...policyOverrides };
  const token = await resolveToken(query, sources);
  const settle = (p) => p.then((v) => ({ ok: v }), (error) => ({ error: String(error?.message ?? error) }));
  const optional = (name, ...args) => (typeof sources[name] === "function" ? settle(sources[name](...args)) : Promise.resolve({ skipped: true }));
  const [refR, mintR, dexR, infoR] = await Promise.all([settle(sources.coingeckoPrice(token.mint)), settle(sources.mintAccount(token.mint)),
    optional("onchainPrices", [token.mint]), optional("tokenInfo", token.mint)]);
  const reference = refR.ok ?? { data: null, source: { name: "CoinGecko simple/token_price" }, error: refR.error };
  const dex = dexR.ok ? { data: dexR.ok.data?.[token.mint] ?? null, source: dexR.ok.source } : null;
  const info = infoR.ok ?? null;
  const reasons = tokenReasons(token, mintR.ok, reference, policy, { onchain: dex, info });
  if (mintR.error) {
    reasons.push({ severity: "warn", code: "mint_unreadable", message: `Couldn't read the mint account (${mintR.error}).`,
      evidence: { source: "Solana RPC getAccountInfo", field: "error", value: mintR.error } });
  }
  reasons.sort((a, b) => SEVERITY[b.severity] - SEVERITY[a.severity]);
  const top = reasons[0]?.severity ?? "info";
  return {
    verdict: top === "block" ? "block" : top === "warn" ? "warn" : "allow",
    token: { mint: token.mint, symbol: token.symbol, name: token.name, decimals: token.decimals, verified: token.verified,
      liquidityUsd: token.liquidityUsd, tokenProgram: mintR.ok?.data?.program ?? token.tokenProgram },
    market: reference.data ? { usd: reference.data.usd, marketCapUsd: reference.data.usd_market_cap ?? null,
      volume24hUsd: reference.data.usd_24h_vol ?? null, updatedAt: reference.data.last_updated_at ?? null } : null,
    dex: dex?.data ? { usd: dex.data.usd, totalReserveUsd: dex.data.totalReserveUsd, volume24hUsd: dex.data.volume24hUsd,
      marketCapUsd: dex.data.marketCapUsd } : null,
    holders: info?.data?.holders ? { count: info.data.holders.count ?? null,
      top10Pct: Number(info.data.holders.distribution_percentage?.top_10) || null, updatedAt: info.data.holders.last_updated ?? null } : null,
    security: info?.data ? { honeypot: info.data.is_honeypot ?? null, gtScore: info.data.gt_score ?? null, gtVerified: info.data.gt_verified ?? null,
      developerHoldingPct: info.data.developer_holding_percentage == null ? null : Number(info.data.developer_holding_percentage),
      coingeckoCoinId: info.data.coingecko_coin_id ?? null } : null,
    onchain: mintR.ok ? { mintAuthority: mintR.ok.data.mintAuthority ?? null, freezeAuthority: mintR.ok.data.freezeAuthority ?? null,
      supply: mintR.ok.data.supply ?? null, extensions: (mintR.ok.data.extensions ?? []).map((e) => e.extension) } : null,
    reasons,
    sources: [token.source, reference.source, mintR.ok?.source, dex?.source, info?.source].filter(Boolean),
    attribution: "Price data provided by CoinGecko (https://www.coingecko.com). Token records by Jupiter. On-chain data from Solana.",
  };
}
