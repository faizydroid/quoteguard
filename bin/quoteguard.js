#!/usr/bin/env node
// quoteguard check <input> <output> <amount> [--slippage <bps>] [--json]
// quoteguard token <mint|symbol> [--json]
// quoteguard mcp            run the MCP server on stdio
import { checkSwap, tokenReport } from "../src/check.js";
import { makeSources } from "../src/sources.js";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const json = args.includes("--json");
if (json) args.splice(args.indexOf("--json"), 1);
const slippage = flag("--slippage");

const sources = makeSources({
  coingeckoApiKey: process.env.COINGECKO_API_KEY || undefined,
  coingeckoPlan: process.env.COINGECKO_PLAN === "pro" ? "pro" : "demo",
  solanaRpc: process.env.SOLANA_RPC_URL || undefined,
});

const mark = { allow: "ALLOW", warn: "WARN ", block: "BLOCK", info: "info " };

function print(result) {
  if (json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log(result.summary ?? `${result.verdict.toUpperCase()}: ${result.token.symbol}`);
  for (const reason of result.reasons) console.log(`  ${mark[reason.severity]}  ${reason.message}`);
  if (result.metrics) {
    const m = result.metrics;
    console.log(`  route: ${m.route.join(" -> ") || "?"}; price impact ${m.priceImpactPct.toFixed(3)}%` +
      (m.valueGapPct != null ? `; value gap ${m.valueGapPct.toFixed(3)}%` : ""));
  }
  console.log(`  ${result.attribution}`);
}

try {
  const [command, ...rest] = args;
  if (command === "check" && rest.length === 3) {
    const result = await checkSwap({ input: rest[0], output: rest[1], amount: rest[2], slippageBps: slippage ? Number(slippage) : 50 }, sources);
    print(result);
    process.exitCode = result.verdict === "block" ? 2 : 0;
  } else if (command === "token" && rest.length === 1) {
    print(await tokenReport(rest[0], sources));
  } else if (command === "mcp") {
    const { runStdio } = await import("../src/mcp.js");
    await runStdio();
  } else {
    console.log("usage:\n  quoteguard check <input> <output> <amount> [--slippage <bps>] [--json]\n" +
      "  quoteguard token <mint|symbol> [--json]\n  quoteguard mcp");
    process.exitCode = 64;
  }
} catch (error) {
  console.error(`quoteguard: ${error.message}`);
  process.exitCode = 1;
}
