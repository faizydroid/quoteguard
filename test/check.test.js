import { test } from "node:test";
import assert from "node:assert/strict";

import { checkSwap, fromRawAmount, resolveToken, toRawAmount, tokenReport } from "../src/check.js";
import { NOW_MS, RISKY, SOL, USDC, fakeSources, withGap } from "./fakes.js";

const now = () => NOW_MS;
const codes = (result) => result.reasons.map((r) => `${r.severity}:${r.code}`);

test("amounts convert exactly between whole units and raw integers", () => {
  assert.equal(toRawAmount("1.5", 9), "1500000000");
  assert.equal(toRawAmount("0.000001", 6), "1");
  assert.equal(toRawAmount(250, 6), "250000000");
  assert.equal(fromRawAmount("1500000000", 9), 1.5);
  assert.equal(fromRawAmount("1", 6), 0.000001);
  for (const bad of ["0", "-1", "1e3", "abc", "1.1234567"]) assert.throws(() => toRawAmount(bad, 6), Error, bad);
});

test("a fair SOL -> USDC quote is allowed; USDC's issuer controls show as info, not warnings", async () => {
  const result = await checkSwap({ input: "SOL", output: "USDC", amount: "2" }, fakeSources(), now);
  assert.equal(result.verdict, "allow");
  assert.deepEqual(codes(result).sort(), ["info:freeze_authority", "info:mint_authority", "info:value_gap"]);
  assert.ok(Math.abs(result.metrics.valueGapPct) < 0.01);
  assert.equal(result.metrics.valueInUsd, 114);
  assert.match(result.attribution, /CoinGecko/);
  const gap = result.reasons.find((r) => r.code === "value_gap");
  assert.deepEqual(Object.keys(gap.evidence.inputs).sort(), ["SOL_usd", "USDC_usd", "inAmount", "outAmount"]);
});

test("the value gap warns above 1% and blocks above 3%", async () => {
  const warn = await checkSwap({ input: "SOL", output: "USDC", amount: "1" }, fakeSources({ outAmount: withGap(2) }), now);
  assert.equal(warn.verdict, "warn");
  assert.ok(codes(warn).includes("warn:value_gap"));
  const block = await checkSwap({ input: "SOL", output: "USDC", amount: "1" }, fakeSources({ outAmount: withGap(8) }), now);
  assert.equal(block.verdict, "block");
  assert.match(block.summary, /8\.00% less than market value/);
  const custom = await checkSwap({ input: "SOL", output: "USDC", amount: "1", policy: { valueGapBlockPct: 10, valueGapWarnPct: 9 } },
    fakeSources({ outAmount: withGap(8) }), now);
  assert.equal(custom.verdict, "allow");
});

test("high slippage exposure and price impact are flagged", async () => {
  const slip = await checkSwap({ input: "SOL", output: "USDC", amount: "1", slippageBps: 800 }, fakeSources(), now);
  assert.ok(codes(slip).includes("warn:slippage_exposure"));
  assert.ok(codes(slip).includes("warn:high_slippage"));
  const impact = await checkSwap({ input: "SOL", output: "USDC", amount: "1" }, fakeSources({ priceImpact: "0.08" }), now);
  assert.equal(impact.verdict, "block");
  assert.equal(impact.metrics.priceImpactPct, 8);
});

test("a stale CoinGecko price can't vouch for the quote", async () => {
  const old = Math.floor(NOW_MS / 1000) - 3600;
  const result = await checkSwap({ input: "SOL", output: "USDC", amount: "1" },
    fakeSources({ outAmount: withGap(20), prices: { [USDC]: { usd: 1, last_updated_at: old } } }), now);
  assert.equal(result.verdict, "warn");
  assert.ok(codes(result).includes("warn:stale_reference"));
  assert.ok(!codes(result).some((c) => c.endsWith(":value_gap")));
});

test("missing or unreachable reference prices warn, or block when the policy requires them", async () => {
  const unlisted = await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, fakeSources({ prices: { [RISKY]: undefined },
    outAmount: () => "28000000" }), now);
  assert.ok(codes(unlisted).includes("warn:no_reference_price"));
  const strict = await checkSwap({ input: "SOL", output: "RISK", amount: "1", policy: { requireReferencePrice: true } },
    fakeSources({ prices: { [RISKY]: undefined }, outAmount: () => "28000000" }), now);
  assert.equal(strict.verdict, "block");
  const down = await checkSwap({ input: "SOL", output: "USDC", amount: "1" }, fakeSources({ coingeckoDown: true }), now);
  assert.equal(down.verdict, "warn");
  assert.ok(codes(down).includes("warn:reference_unavailable"));
  assert.match(down.reasons.find((r) => r.code === "reference_unavailable").message, /429/);
});

test("Token-2022 transfer fees, permanent delegates, hooks and frozen defaults are caught", async () => {
  const ext = (extensions) => fakeSources({ mints: { [RISKY]: { program: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", extensions } } });
  const fee = (bps) => [{ extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: bps }, olderTransferFee: { transferFeeBasisPoints: 0 } } }];
  assert.equal((await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, ext(fee(100)), now)).verdict, "warn");
  assert.equal((await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, ext(fee(500)), now)).verdict, "block");
  const delegate = await checkSwap({ input: "SOL", output: "RISK", amount: "1" },
    ext([{ extension: "permanentDelegate", state: { delegate: "Delegate11111111111111111111111111111111111" } }]), now);
  assert.ok(codes(delegate).includes("warn:permanent_delegate"), "verified and listed: warn");
  const unknownDelegate = await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, fakeSources({
    tokens: { [RISKY]: { id: RISKY, symbol: "RISK", decimals: 6, isVerified: false, liquidity: 5e6 } },
    mints: { [RISKY]: { program: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", extensions: [{ extension: "permanentDelegate", state: { delegate: "D" } }] } } }), now);
  assert.equal(unknownDelegate.verdict, "block");
  assert.ok(codes(await checkSwap({ input: "SOL", output: "RISK", amount: "1" },
    ext([{ extension: "transferHook", state: { programId: "Hook111111111111111111111111111111111111111" } }]), now)).includes("warn:transfer_hook"));
  assert.equal((await checkSwap({ input: "SOL", output: "RISK", amount: "1" },
    ext([{ extension: "nonTransferable" }]), now)).verdict, "block");
  assert.equal((await checkSwap({ input: "SOL", output: "RISK", amount: "1" },
    ext([{ extension: "defaultAccountState", state: { accountState: "frozen" } }]), now)).verdict, "block");
});

test("unverified, thin and unreadable tokens warn", async () => {
  const result = await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, fakeSources({
    tokens: { [RISKY]: { id: RISKY, symbol: "RISK", decimals: 6, isVerified: false, liquidity: 900 } }, rpcDown: true }), now);
  assert.equal(result.verdict, "warn");
  for (const code of ["warn:unverified", "warn:thin_liquidity", "warn:mint_unreadable"]) assert.ok(codes(result).includes(code), code);
});

test("symbols resolve to the verified token with the most liquidity, with a note when ambiguous", async () => {
  const fake = { id: "Fake111111111111111111111111111111111111111", symbol: "RISK", decimals: 6, isVerified: false, liquidity: 9e9 };
  const sources = fakeSources({ search: { RISK: [fake, { id: RISKY, symbol: "RISK", decimals: 6, isVerified: true, liquidity: 5e6 }] } });
  const token = await resolveToken("$risk", sources);
  assert.equal(token.mint, RISKY);
  assert.match(token.note, /matches 2 tokens/);
  await assert.rejects(resolveToken("NOPE", fakeSources()), /no token with symbol/);
  assert.equal((await resolveToken("SOL", fakeSources())).mint, SOL);
});

test("requests are validated before any quote is fetched", async () => {
  await assert.rejects(checkSwap({ input: "SOL", output: "SOL", amount: "1" }, fakeSources(), now), /same token/);
  await assert.rejects(checkSwap({ input: "SOL", output: "USDC", amount: "1", slippageBps: 20000 }, fakeSources(), now), /slippageBps/);
  await assert.rejects(checkSwap({ input: "SOL", output: "USDC", amount: "1" }, fakeSources({ noRoute: true }), now), /no route/);
});

test("token reports combine market data, mint settings and the Jupiter listing", async () => {
  const report = await tokenReport("USDC", fakeSources());
  assert.equal(report.verdict, "allow");
  assert.equal(report.market.usd, 1);
  assert.equal(report.onchain.freezeAuthority, "7dGbd2QZcCKcTndnHcTL8q7SMVXAkp688NTQYwrRCrar");
  assert.deepEqual(report.onchain.extensions, []);
});

const UNVERIFIED = { [RISKY]: { id: RISKY, symbol: "RISK", decimals: 6, isVerified: false, liquidity: 5e6 } };

test("a token CoinGecko doesn't list as a coin is priced from CoinGecko's onchain DEX data", async () => {
  const result = await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, fakeSources({
    prices: { [RISKY]: undefined }, onchain: { [RISKY]: { usd: 2, totalReserveUsd: 5e6 } }, outAmount: () => "28000000" }), now);
  assert.equal(result.metrics.referenceKind.RISK, "onchain");
  assert.ok(Math.abs(result.metrics.valueGapPct - 1.7544) < 0.001, String(result.metrics.valueGapPct));  // $56 for $57
  assert.ok(codes(result).includes("warn:value_gap"));
  assert.ok(codes(result).includes("info:onchain_reference"));
  assert.ok(!codes(result).some((c) => c.endsWith(":no_reference_price")));
  assert.match(result.reasons.find((r) => r.code === "value_gap").evidence.source, /onchain/);
  assert.match(result.summary, /DEX price for RISK/);
});

test("an order that is a large share of the token's DEX liquidity warns, then blocks", async () => {
  const sources = () => fakeSources({ onchain: { [RISKY]: { usd: 2, totalReserveUsd: 50000 } } });
  const warn = await checkSwap({ input: "SOL", output: "RISK", amount: "20" }, sources(), now);   // $1,140 = 2.28%
  assert.ok(codes(warn).includes("warn:liquidity_share"), codes(warn).join());
  assert.ok(Math.abs(warn.metrics.liquiditySharePct - 2.28) < 0.001);
  const block = await checkSwap({ input: "SOL", output: "RISK", amount: "100" }, sources(), now);  // $5,700 = 11.4%
  assert.equal(block.verdict, "block");
  assert.match(block.reasons.find((r) => r.code === "liquidity_share").message, /11\.40% of all the liquidity in the RISK pools/);
  const small = await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, sources(), now);
  assert.ok(!codes(small).some((c) => c.endsWith(":liquidity_share")));
});

test("CoinGecko's holder, developer and honeypot data flag risky tokens", async () => {
  const honeypot = await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, fakeSources({ info: { [RISKY]: { is_honeypot: "yes" } } }), now);
  assert.equal(honeypot.verdict, "block");
  assert.ok(codes(honeypot).includes("block:honeypot"));
  const concentrated = { [RISKY]: { holders: { count: 812, distribution_percentage: { top_10: "82.5" } }, developer_holding_percentage: "25.0" } };
  const unknown = await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, fakeSources({ tokens: UNVERIFIED, info: concentrated }), now);
  assert.ok(codes(unknown).includes("warn:holder_concentration"));
  assert.ok(codes(unknown).includes("warn:developer_holding"));
  assert.match(unknown.reasons.find((r) => r.code === "holder_concentration").message, /82\.50% of RISK \(812 holders\)/);
  const known = await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, fakeSources({ info: concentrated }), now);
  assert.ok(codes(known).includes("info:holder_concentration"), "verified and listed: info only");
  assert.equal(known.verdict, "allow");
});

test("when the mint can't be read, CoinGecko's onchain authority data fills in", async () => {
  const result = await checkSwap({ input: "SOL", output: "RISK", amount: "1" }, fakeSources({ tokens: UNVERIFIED, rpcDown: true,
    info: { [RISKY]: { mint_authority: "yes", freeze_authority: "yes" } } }), now);
  for (const code of ["warn:mint_unreadable", "warn:mint_authority", "warn:freeze_authority"]) assert.ok(codes(result).includes(code), code);
  assert.match(result.reasons.find((r) => r.code === "mint_authority").evidence.source, /CoinGecko onchain token info/);
});

test("tokenInfoForEstablished: false skips CoinGecko's token info only for established tokens", async () => {
  const lean = { input: "SOL", output: "RISK", amount: "1", policy: { tokenInfoForEstablished: false } };
  const infoCalls = (s) => s.calls.filter(([name]) => name === "tokenInfo").length;
  const established = fakeSources({ info: { [RISKY]: { is_honeypot: "yes" } } });
  const skipped = await checkSwap(lean, established, now);
  assert.equal(infoCalls(established), 0, "verified on Jupiter and priced by CoinGecko: no token-info call");
  assert.ok(!codes(skipped).includes("block:honeypot"));
  const unverified = fakeSources({ tokens: UNVERIFIED, info: { [RISKY]: { is_honeypot: "yes" } } });
  assert.ok(codes(await checkSwap(lean, unverified, now)).includes("block:honeypot"));
  assert.equal(infoCalls(unverified), 1);
  const unlisted = fakeSources({ prices: { [RISKY]: undefined }, outAmount: () => "28000000", info: { [RISKY]: { is_honeypot: "yes" } } });
  assert.ok(codes(await checkSwap(lean, unlisted, now)).includes("block:honeypot"), "no CoinGecko coin price: still fetched");
  assert.equal(infoCalls(unlisted), 1);
});
test("token reports add CoinGecko's DEX liquidity, holders and security flags", async () => {
  const report = await tokenReport("RISK", fakeSources({ onchain: { [RISKY]: { usd: 2, totalReserveUsd: 18000, volume24hUsd: 9000 } },
    info: { [RISKY]: { holders: { count: 40, distribution_percentage: { top_10: "91" } }, is_honeypot: "no", gt_score: 31.2 } } }));
  assert.equal(report.dex.totalReserveUsd, 18000);
  assert.equal(report.holders.top10Pct, 91);
  assert.equal(report.security.honeypot, "no");
  assert.ok(report.reasons.some((r) => r.code === "thin_liquidity" && /pools CoinGecko tracks/.test(r.message)));
});
