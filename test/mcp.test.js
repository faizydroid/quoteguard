import { test } from "node:test";
import assert from "node:assert/strict";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import { createServer } from "../src/mcp.js";
import { fakeSources, freshPrices, withGap } from "./fakes.js";

async function connect(sources) {
  const server = createServer({}, sources);
  const client = new Client({ name: "test-agent", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

test("an agent sees both tools, marked read-only", async () => {
  const client = await connect(fakeSources());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["check_swap", "token_report"]);
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true));
  assert.deepEqual(tools.find((t) => t.name === "check_swap").inputSchema.required.sort(), ["amount", "input", "output"]);
});

test("check_swap returns the verdict as text and structured content", async () => {
  const client = await connect(fakeSources({ outAmount: withGap(6), prices: freshPrices() }));
  const result = await client.callTool({ name: "check_swap", arguments: { input: "SOL", output: "USDC", amount: "1.5" } });
  assert.equal(result.isError, undefined);
  assert.equal(result.structuredContent.verdict, "block");
  assert.match(result.content[0].text, /^BLOCK: 1\.5 SOL/);
});

test("errors come back as tool errors, not crashes", async () => {
  const client = await connect(fakeSources());
  const result = await client.callTool({ name: "check_swap", arguments: { input: "SOL", output: "USDC", amount: "-1" } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /positive decimal/);
});
