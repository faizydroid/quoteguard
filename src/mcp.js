// MCP server: lets an AI agent ask QuoteGuard before it signs a Solana swap.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";

import { checkSwap, DEFAULT_POLICY, tokenReport } from "./check.js";
import { makeSources } from "./sources.js";

const policySchema = z.object({
  valueGapWarnPct: z.number().min(0).max(100).optional(),
  valueGapBlockPct: z.number().min(0).max(100).optional(),
  priceImpactWarnPct: z.number().min(0).max(100).optional(),
  priceImpactBlockPct: z.number().min(0).max(100).optional(),
  maxSlippageBps: z.number().int().min(0).max(10000).optional(),
  maxReferenceAgeSec: z.number().int().min(0).optional(),
  minLiquidityUsd: z.number().min(0).optional(),
  requireReferencePrice: z.boolean().optional(),
  liquidityShareWarnPct: z.number().min(0).max(100).optional(),
  liquidityShareBlockPct: z.number().min(0).max(100).optional(),
  maxTop10HolderPct: z.number().min(0).max(100).optional(),
  maxDeveloperHoldingPct: z.number().min(0).max(100).optional(),
  tokenInfoForEstablished: z.boolean().optional(),
}).optional().describe(`Overrides for the default policy: ${JSON.stringify(DEFAULT_POLICY)}`);

function textResult(result) {
  return {
    content: [{ type: "text", text: `${result.summary ?? result.verdict}\n\n${JSON.stringify(result, null, 2)}` }],
    structuredContent: result,
  };
}

function errorResult(error) {
  return { isError: true, content: [{ type: "text", text: `QuoteGuard could not check this: ${error?.message ?? error}` }] };
}

export function createServer(env = process.env, sourcesOverride = undefined) {
  const sources = sourcesOverride ?? makeSources({
    coingeckoApiKey: env.COINGECKO_API_KEY || undefined,
    coingeckoPlan: env.COINGECKO_PLAN === "pro" ? "pro" : "demo",
    solanaRpc: env.SOLANA_RPC_URL || undefined,
  });
  const server = new McpServer({ name: "quoteguard", version: "0.1.0" });

  server.registerTool("check_swap", {
    title: "Check a Solana swap before signing",
    description: "Gets a Jupiter quote for the swap, values both sides at CoinGecko's market price (or CoinGecko's onchain DEX " +
      "price for long-tail tokens), sizes the order against the token's total DEX liquidity and checks holder concentration " +
      "and honeypot flags from CoinGecko's onchain data, reads the output token's mint on Solana (freeze and mint authority, " +
      "Token-2022 transfer fees, permanent delegate, hooks) and returns allow, warn or block with the evidence for every reason. " +
      "Call it before executing any swap; do not execute on block.",
    inputSchema: {
      input: z.string().describe("Token you sell: mint address, or SOL, USDC, USDT, or a verified symbol"),
      output: z.string().describe("Token you buy: mint address or symbol"),
      amount: z.string().describe("Amount of the input token in whole units, e.g. \"1.5\""),
      slippageBps: z.number().int().min(0).max(10000).optional().describe("Slippage tolerance in basis points, default 50"),
      policy: policySchema,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, async ({ input, output, amount, slippageBps, policy }) => {
    try {
      return textResult(await checkSwap({ input, output, amount, slippageBps, policy }, sources));
    } catch (error) {
      return errorResult(error);
    }
  });

  server.registerTool("token_report", {
    title: "Token safety and market report",
    description: "CoinGecko price, market cap and 24h volume, CoinGecko onchain DEX liquidity, holder count and concentration, " +
      "honeypot flag and GeckoTerminal score, plus the token's on-chain mint settings on Solana and its Jupiter listing, " +
      "with allow, warn or block.",
    inputSchema: { token: z.string().describe("Mint address or symbol"), policy: policySchema },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, async ({ token, policy }) => {
    try {
      return textResult(await tokenReport(token, sources, policy ?? {}));
    } catch (error) {
      return errorResult(error);
    }
  });

  return server;
}

export async function runStdio() {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}
