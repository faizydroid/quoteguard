import { test } from "node:test";
import assert from "node:assert/strict";

import { makeSources } from "../src/sources.js";

function fakeFetch(replies) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    const reply = typeof replies === "function" ? replies(url, calls.length) : replies;
    return {
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      headers: { get: (name) => reply.headers?.[name.toLowerCase()] ?? null },
      text: async () => JSON.stringify(reply.body),
    };
  };
  return { calls, fetchImpl };
}

const MINT = "So11111111111111111111111111111111111111112";

test("a CoinGecko key goes in a header, never in the URL", async () => {
  const { calls, fetchImpl } = fakeFetch({ status: 200, body: { [MINT]: { usd: 57 } } });
  const sources = makeSources({ fetchImpl, coingeckoApiKey: "secret-key" });
  const { data, source } = await sources.coingeckoPrice(MINT);
  assert.equal(data.usd, 57);
  assert.equal(calls[0].init.headers["x-cg-demo-api-key"], "secret-key");
  assert.ok(!calls[0].url.includes("secret-key") && !source.url.includes("secret-key"));
  const pro = fakeFetch({ status: 200, body: {} });
  await makeSources({ fetchImpl: pro.fetchImpl, coingeckoApiKey: "k", coingeckoPlan: "pro" }).coingeckoPrice(MINT);
  assert.match(pro.calls[0].url, /^https:\/\/pro-api\.coingecko\.com/);
  assert.equal(pro.calls[0].init.headers["x-cg-pro-api-key"], "k");
});

test("rate limits are retried, other errors are reported with their source", async () => {
  const { calls, fetchImpl } = fakeFetch((url, n) => (n === 1 ? { status: 429, headers: { "retry-after": "1" }, body: {} }
    : { status: 200, body: { [MINT]: { usd: 57 } } }));
  const slept = [];
  const sources = makeSources({ fetchImpl, sleep: async (ms) => slept.push(ms) });
  assert.equal((await sources.coingeckoPrice(MINT)).data.usd, 57);
  assert.equal(calls.length, 2);
  assert.deepEqual(slept, [1000]);
  const down = makeSources({ fetchImpl: fakeFetch({ status: 400, body: { error: "no route" } }).fetchImpl });
  await assert.rejects(down.quote(MINT, MINT, "1", 50), /Jupiter quote: HTTP 400 no route/);
});

test("repeat lookups within a minute are served from the cache", async () => {
  let clock = 0;
  const { calls, fetchImpl } = fakeFetch({ status: 200, body: { [MINT]: { usd: 57 } } });
  const sources = makeSources({ fetchImpl, now: () => clock });
  await sources.coingeckoPrice(MINT);
  await sources.coingeckoPrice(MINT);
  assert.equal(calls.length, 1);
  clock = 61_000;
  await sources.coingeckoPrice(MINT);
  assert.equal(calls.length, 2);
});

test("onchain data comes from CoinGecko's /onchain API with a key, and from GeckoTerminal without one, in one request", async () => {
  const B = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  const body = { data: { attributes: { token_prices: { [MINT]: "57.1", [B]: "0.0000018" }, total_reserve_in_usd: { [MINT]: "9e8", [B]: "1252307.87" },
    h24_volume_usd: { [B]: "316378.0" }, market_cap_usd: { [B]: null } } } };
  const keyless = fakeFetch({ status: 200, body });
  const { data, source } = await makeSources({ fetchImpl: keyless.fetchImpl }).onchainPrices([MINT, B]);
  assert.equal(keyless.calls.length, 1);
  assert.match(keyless.calls[0].url, new RegExp(`^https://api\\.geckoterminal\\.com/api/v2/simple/networks/solana/token_price/${MINT},${B}\\?`));
  assert.match(keyless.calls[0].url, /include_total_reserve_in_usd=true/);
  assert.deepEqual(data[B], { usd: 0.0000018, totalReserveUsd: 1252307.87, volume24hUsd: 316378, marketCapUsd: null });
  assert.match(source.name, /CoinGecko onchain/);
  const keyed = fakeFetch({ status: 200, body });
  await makeSources({ fetchImpl: keyed.fetchImpl, coingeckoApiKey: "secret-key" }).onchainPrices([B]);
  assert.match(keyed.calls[0].url, /^https:\/\/api\.coingecko\.com\/api\/v3\/onchain\/simple\/networks\/solana\/token_price\//);
  assert.equal(keyed.calls[0].init.headers["x-cg-demo-api-key"], "secret-key");
  assert.ok(!keyed.calls[0].url.includes("secret-key"));
  const missing = makeSources({ fetchImpl: fakeFetch({ status: 404, body: { errors: [{ status: "404", title: "Not Found" }] } }).fetchImpl });
  assert.equal((await missing.tokenInfo(B)).data, null);
});

test("a mint account must parse as a token mint", async () => {
  const notMint = makeSources({ fetchImpl: fakeFetch({ status: 200, body: { result: { value: { owner: "x", data: { parsed: { type: "account" } } } } } }).fetchImpl });
  await assert.rejects(notMint.mintAccount(MINT), /not a token mint/);
  const ok = makeSources({ fetchImpl: fakeFetch({ status: 200, body: { result: { context: { slot: 5 }, value: { owner: "Tokenkeg",
    data: { parsed: { type: "mint", info: { decimals: 9, freezeAuthority: null } } } } } } }).fetchImpl });
  const { data, source } = await ok.mintAccount(MINT);
  assert.equal(data.program, "Tokenkeg");
  assert.equal(source.slot, 5);
});
