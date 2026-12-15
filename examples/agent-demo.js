// A minimal trading agent that consults QuoteGuard over MCP before every swap.
// It never signs anything: it shows what it would do with each verdict, using live Jupiter,
// CoinGecko and Solana data.
//   node examples/agent-demo.js
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";

const PYUSD = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
const WAGMI = "DHoLTtC6dYryFKSnaLu81c2yUAdVmtdSUUYMRYFpump";  // a long-tail memecoin, launched 14 Dec 2026, not listed on CoinGecko as a coin

// What the agent has decided it wants to do. In a real agent these come from its strategy or an LLM.
const intents = [
  { why: "rebalance: move 1 SOL into USDC", input: "SOL", output: "USDC", amount: "1" },
  { why: "momentum: buy BONK with 5,000 SOL in one order", input: "SOL", output: "BONK", amount: "5000" },
  { why: "park 25 USDC in PYUSD", input: "USDC", output: PYUSD, amount: "25" },
  { why: "trend-follow: put 5 SOL into WAGMI, a memecoin launched yesterday", input: "SOL", output: WAGMI, amount: "5" },
];

const action = {
  allow: "execute the swap",
  warn: "pause and ask the human, with QuoteGuard's reasons",
  block: "refuse; tell the human why",
};

const server = fileURLToPath(new URL("../bin/quoteguard.js", import.meta.url));
const client = new Client({ name: "demo-trading-agent", version: "0.1.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [server, "mcp"], env: process.env }));

const { tools } = await client.listTools();
console.log(`Connected to QuoteGuard over MCP. Tools: ${tools.map((t) => t.name).join(", ")}\n`);

for (const [i, intent] of intents.entries()) {
  console.log(`${i + 1}. Agent intent: ${intent.why}`);
  const result = await client.callTool({
    name: "check_swap",
    arguments: { input: intent.input, output: intent.output, amount: intent.amount, slippageBps: intent.slippageBps },
  });
  if (result.isError) {
    console.log(`   QuoteGuard error: ${result.content[0].text}\n`);
    continue;
  }
  const r = result.structuredContent;
  console.log(`   QuoteGuard: ${r.verdict.toUpperCase()}`);
  for (const reason of r.reasons.filter((x) => x.severity !== "info").slice(0, 4)) {
    console.log(`     - ${reason.message}`);
  }
  const gap = r.reasons.find((x) => x.code === "value_gap" && x.severity === "info");
  if (gap) console.log(`     - ${gap.message}`);
  console.log(`   Agent action: ${action[r.verdict]}\n`);
  await new Promise((resolve) => setTimeout(resolve, 10000)); // stay inside the keyless CoinGecko rate limits
}
console.log("Price data provided by CoinGecko (https://www.coingecko.com). Routes by Jupiter. On-chain data from Solana.");
await client.close();
