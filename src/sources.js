// Data sources for QuoteGuard. Browser-safe: global fetch only, no Node APIs.
// Every result carries the public URL it came from, never an API key, so each number can be traced.

export const DEFAULTS = {
  jupiterBase: "https://lite-api.jup.ag",
  coingeckoBase: "https://api.coingecko.com/api/v3",
  coingeckoProBase: "https://pro-api.coingecko.com/api/v3",
  solanaRpc: "https://api.mainnet-beta.solana.com",
  timeoutMs: 15000,
  cacheMs: 60000,
};

export class SourceError extends Error {
  constructor(source, message) {
    super(`${source}: ${message}`);
    this.source = source;
  }
}

/**
 * @param {object} [options]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {string} [options.coingeckoApiKey]  optional; sent as a header, never in a URL
 * @param {"demo"|"pro"} [options.coingeckoPlan]
 * @param {string} [options.solanaRpc]
 * @param {string} [options.jupiterBase]
 * @param {() => number} [options.now]
 */
export function makeSources(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const now = options.now ?? (() => Date.now());
  const plan = options.coingeckoPlan === "pro" ? "pro" : "demo";
  const cgBase = options.coingeckoApiKey && plan === "pro" ? DEFAULTS.coingeckoProBase : (options.coingeckoBase ?? DEFAULTS.coingeckoBase);
  const cgHeaders = options.coingeckoApiKey
    ? { [plan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: options.coingeckoApiKey }
    : {};
  const jupBase = options.jupiterBase ?? DEFAULTS.jupiterBase;
  const rpcUrl = options.solanaRpc ?? DEFAULTS.solanaRpc;
  const cache = new Map();

  async function request(source, url, init = {}, { attempts = 2 } = {}) {
    let last;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULTS.timeoutMs);
      try {
        const response = await fetchImpl(url, { ...init, signal: controller.signal });
        if (response.status === 429 && attempt + 1 < attempts) {
          const wait = Math.min(Number(response.headers?.get?.("retry-after")) || 3 * (attempt + 1), 15) * 1000;
          await (options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))))(wait);
          continue;
        }
        const text = await response.text();
        let body;
        try { body = text ? JSON.parse(text) : null; } catch { body = null; }
        if (!response.ok) {
          const detail = body?.status?.error_message ?? body?.error?.message ?? body?.error ?? text.slice(0, 160);
          throw new SourceError(source, `HTTP ${response.status} ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
        }
        return body;
      } catch (error) {
        last = error instanceof SourceError ? error
          : new SourceError(source, error?.name === "AbortError" ? "timed out" : String(error?.message ?? error));
        if (!(error?.name === "AbortError") || attempt + 1 >= attempts) break;
      } finally {
        clearTimeout(timer);
      }
    }
    throw last;
  }

  async function cached(key, load) {
    const hit = cache.get(key);
    if (hit && now() - hit.at < (options.cacheMs ?? DEFAULTS.cacheMs)) return hit.value;
    const value = await load();
    cache.set(key, { at: now(), value });
    return value;
  }

  return {
    /** Jupiter route quote. amountRaw is an integer string in the input token's smallest unit. */
    async quote(inputMint, outputMint, amountRaw, slippageBps) {
      const url = `${jupBase}/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}` +
        `&amount=${amountRaw}&slippageBps=${slippageBps}`;
      const data = await request("Jupiter quote", url);
      return { data, source: { name: "Jupiter quote API", url } };
    },

    /** Jupiter token record (decimals, verification, liquidity, audit flags), looked up by mint or symbol. */
    async searchTokens(query) {
      const url = `${jupBase}/tokens/v2/search?query=${encodeURIComponent(query)}`;
      return cached(`tok:${query}`, async () => {
        const data = await request("Jupiter tokens", url);
        return { data: Array.isArray(data) ? data : [], source: { name: "Jupiter token API", url } };
      });
    },

    /** CoinGecko USD price for one Solana mint, with 24h volume, market cap and update time. */
    async coingeckoPrice(mint) {
      const url = `${cgBase}/simple/token_price/solana?contract_addresses=${mint}&vs_currencies=usd` +
        "&include_market_cap=true&include_24hr_vol=true&include_last_updated_at=true";
      return cached(`cg:${mint}`, async () => {
        const data = await request("CoinGecko", url, { headers: { accept: "application/json", ...cgHeaders } }, { attempts: 3 });
        const entry = data?.[mint] ?? data?.[mint.toLowerCase()] ?? null;
        return { data: entry && typeof entry.usd === "number" ? entry : null, source: { name: "CoinGecko simple/token_price", url } };
      });
    },

    /** The mint account read from Solana, parsed: authorities, supply and Token-2022 extensions. */
    async mintAccount(mint) {
      const body = { jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "jsonParsed" }] };
      return cached(`mint:${mint}`, async () => {
        const reply = await request("Solana RPC", rpcUrl, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
        });
        if (reply?.error) throw new SourceError("Solana RPC", reply.error.message ?? "error");
        const value = reply?.result?.value;
        const parsed = value?.data?.parsed;
        if (!value || parsed?.type !== "mint") throw new SourceError("Solana RPC", `${mint} is not a token mint`);
        return {
          data: { program: value.owner, ...parsed.info },
          source: { name: "Solana RPC getAccountInfo", url: new URL(rpcUrl).origin, slot: reply?.result?.context?.slot },
        };
      });
    },
  };
}
