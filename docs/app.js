// Live checker for the project page. It runs QuoteGuard's own core in the browser (docs/lib is a copy of src,
// kept identical by test/web.test.js) against live Jupiter, CoinGecko and Solana mainnet data.
// Read-only: there is no wallet to connect and nothing is signed.
import { checkSwap } from "./lib/check.js";
import { makeSources } from "./lib/sources.js";

// Without a key, CoinGecko (api.coingecko.com) and its onchain data (api.geckoterminal.com) each allow about 5 calls
// a minute per visitor, and their HTTP 429 replies carry no CORS header, so a browser sees a rate limit as a network
// error. Hand QuoteGuard's core a real 429 instead, so it waits and retries the way it does in Node.
const RATE_LIMITED = ["https://api.coingecko.com/", "https://api.geckoterminal.com/"];
const RETRY_AFTER_S = 20;
async function browserFetch(url, init) {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (error?.name === "AbortError" || !RATE_LIMITED.some((base) => String(url).startsWith(base))) throw error;
    if (running) $("qg-status").textContent = `CoinGecko's free API allows about 5 calls a minute per visitor. Waiting ${RETRY_AFTER_S} s, then retrying…`;
    return new Response("", { status: 429, headers: { "retry-after": String(RETRY_AFTER_S) } });
  }
}

// Solana's public RPC (api.mainnet-beta.solana.com) answers browser requests with HTTP 403, so the page reads
// mint accounts through PublicNode's free RPC, which allows them. Lookups are cached for 10 minutes; quotes never are.
const sources = makeSources({ solanaRpc: "https://solana-rpc.publicnode.com", fetchImpl: browserFetch, cacheMs: 600000 });
// Skip CoinGecko's token-info call for tokens verified on Jupiter and priced by CoinGecko: for them its findings are
// informational, and the saved call keeps all four cases within the keyless budget.
const POLICY = { tokenInfoForEstablished: false };

const PRESETS = [
  { label: "5 SOL → WAGMI", hint: "long-tail meme coin, not a CoinGecko coin", input: "SOL",
    output: "DHoLTtC6dYryFKSnaLu81c2yUAdVmtdSUUYMRYFpump", amount: "5" },
  { label: "5,000 SOL → BONK", hint: "too big for the pools", input: "SOL", output: "BONK", amount: "5000" },
  { label: "25 USDC → PYUSD", hint: "Token-2022 permanent delegate", input: "USDC",
    output: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", amount: "25" },
  { label: "1 SOL → USDC", hint: "an ordinary trade", input: "SOL", output: "USDC", amount: "1" },
];

const ACTION = {
  allow: "An agent would execute the swap.",
  warn: "An agent would pause and ask its human first, with these reasons.",
  block: "An agent would refuse and tell its human why.",
};

const $ = (id) => document.getElementById(id);

// Every value from an API is inserted as text, never as HTML.
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) if (c != null && c !== false && c !== "") el.append(c instanceof Node ? c : String(c));
  return el;
}

const fin = (n) => typeof n === "number" && Number.isFinite(n);
const fmtUsd = (n) => (!fin(n) ? "n/a" : n >= 1 ? n.toLocaleString("en-US", { style: "currency", currency: "USD" }) : `$${n.toPrecision(4)}`);
const fmtPct = (n) => (!fin(n) ? "n/a" : `${n.toFixed(n !== 0 && Math.abs(n) < 0.1 ? 3 : 2)}%`);
const fmtAmt = (n) => (!fin(n) ? "?" : n.toLocaleString("en-US", { maximumSignificantDigits: 8 }));
const short = (s) => (s.length > 16 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s);

function metricRows(r) {
  const m = r.metrics;
  const rows = [];
  const add = (k, v) => rows.push(h("div", {}, h("dt", {}, k), h("dd", {}, v)));
  if (fin(m.valueInUsd)) {
    add(`You pay (${r.input.symbol} at market value)`, fmtUsd(m.valueInUsd));
    add(`You receive (${r.output.symbol} at market value)`, fmtUsd(m.valueOutUsd));
    add("Value gap", fmtPct(m.valueGapPct));
  }
  add("Price impact", fmtPct(m.priceImpactPct));
  if (fin(m.liquiditySharePct)) add("Order vs all DEX liquidity", `${fmtPct(m.liquiditySharePct)} of ${fmtUsd(m.liquidityUsd)}`);
  if (m.route?.length) add("Route", m.route.join(" → "));
  return rows;
}

function evidenceText(ev) {
  if (!ev) return "";
  const value = ev.value === undefined ? "" : ` = ${typeof ev.value === "object" && ev.value !== null ? JSON.stringify(ev.value) : ev.value}`;
  return `${ev.source}${ev.field ? ` · ${ev.field}` : ""}${value}`;
}

function render(result, ms) {
  const m = result.metrics;
  $("qg-result").replaceChildren(
    h("div", { class: "qg-head" },
      h("span", { class: `qg-badge ${result.verdict}` }, result.verdict.toUpperCase()),
      h("span", { class: "qg-trade" }, `${fmtAmt(m.inAmount)} ${result.input.symbol} → ${fmtAmt(m.outAmount)} ${result.output.symbol}`)),
    h("p", { class: `qg-action ${result.verdict}` }, ACTION[result.verdict]),
    h("dl", { class: "qg-metrics" }, metricRows(result)),
    h("ul", { class: "qg-reasons" }, result.reasons.map((reason) => h("li", {},
      h("span", { class: `qg-sev ${reason.severity}` }, reason.severity.toUpperCase()),
      h("div", {}, h("div", {}, reason.message), h("div", { class: "qg-ev" }, evidenceText(reason.evidence)))))),
    h("details", {}, h("summary", {}, "Full result as JSON, as an agent receives it"), h("pre", {}, JSON.stringify(result, null, 2))),
    h("p", { class: "muted" }, `Checked at ${new Date(result.checkedAt).toLocaleTimeString()} in ${(ms / 1000).toFixed(1)} s. `,
      `Sources: ${[...new Set(result.sources.map((s) => s.name))].join(" · ")}.`),
  );
  $("qg-result").hidden = false;
}

let running = false;
function setBusy(busy) {
  running = busy;
  for (const b of document.querySelectorAll("#qg-presets button, #qg-go")) b.disabled = busy;
}

async function run(input, output, amount, slippageBps) {
  if (running) return;
  setBusy(true);
  $("qg-result").hidden = true;
  $("qg-status").className = "qg-status";
  $("qg-status").textContent = `Checking ${amount} ${short(input)} → ${short(output)} against live Jupiter, CoinGecko and Solana data…`;
  const t0 = performance.now();
  try {
    const result = await checkSwap({ input, output, amount, slippageBps, policy: POLICY }, sources);
    $("qg-status").textContent = "";
    render(result, performance.now() - t0);
  } catch (error) {
    $("qg-status").className = "qg-status error";
    $("qg-status").textContent = `Couldn't check this swap: ${error?.message ?? error}`;
  } finally {
    setBusy(false);
  }
}

const slippage = () => Number($("qg-slip").value.trim() || 50);

for (const p of PRESETS) {
  const button = h("button", { type: "button" }, h("b", {}, p.label), h("span", {}, p.hint));
  button.addEventListener("click", () => {
    $("qg-amount").value = p.amount;
    $("qg-in").value = p.input;
    $("qg-out").value = p.output;
    run(p.input, p.output, p.amount, slippage());
  });
  $("qg-presets").append(button);
}

$("qg-form").addEventListener("submit", (event) => {
  event.preventDefault();
  run($("qg-in").value.trim(), $("qg-out").value.trim(), $("qg-amount").value.trim().replace(/,/g, ""), slippage());
});
$("qg-live").hidden = false;
