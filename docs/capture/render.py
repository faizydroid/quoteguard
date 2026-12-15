"""Render the captured terminal runs and the video slides as 1280x720 HTML pages for screenshots."""
import html
import json
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "html"
OUT.mkdir(exist_ok=True)

BASE_CSS = """
* { box-sizing: border-box; margin: 0; }
html, body { width: 1280px; height: 720px; overflow: hidden; }
body { background: #0d1117; color: #e6edf3; font: 22px/1.45 'Segoe UI', system-ui, sans-serif; padding: 56px 72px; }
h1 { font-size: 54px; line-height: 1.15; margin-bottom: 18px; letter-spacing: -0.5px; }
h2 { font-size: 40px; margin-bottom: 26px; letter-spacing: -0.3px; }
p, li { font-size: 25px; color: #c9d1d9; }
li { margin: 10px 0 10px 28px; }
.kicker { color: #f0883e; font-size: 20px; font-weight: 600; letter-spacing: 1.5px; text-transform: uppercase; margin-bottom: 18px; }
.foot { position: absolute; bottom: 34px; left: 72px; right: 72px; color: #8b949e; font-size: 17px; }
.allow { color: #3fb950; } .warn { color: #d29922; } .block { color: #f85149; } .info { color: #8b949e; }
code { font-family: Consolas, 'Cascadia Mono', monospace; background: #161b22; padding: 2px 8px; border-radius: 6px; font-size: 22px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; }
.card { background: #161b22; border: 1px solid #30363d; border-radius: 12px; padding: 22px 26px; }
.card b { display: block; font-size: 24px; margin-bottom: 6px; }
.card span { font-size: 20px; color: #8b949e; }
"""

TERM_CSS = """
* { box-sizing: border-box; margin: 0; }
html, body { width: 1280px; height: 720px; overflow: hidden; }
body { background: #0d1117; padding: 34px; font-family: Consolas, 'Cascadia Mono', monospace; }
.win { background: #010409; border: 1px solid #30363d; border-radius: 12px; height: 100%; overflow: hidden; }
.bar { background: #161b22; padding: 10px 16px; color: #8b949e; font: 15px 'Segoe UI', sans-serif; border-bottom: 1px solid #30363d; }
.bar i { display: inline-block; width: 12px; height: 12px; border-radius: 50%; margin-right: 7px; background: #484f58; }
pre { padding: 18px 22px; color: #e6edf3; font-size: SIZEpx; line-height: 1.42; white-space: pre-wrap; word-break: break-word; }
.allow { color: #3fb950; font-weight: bold; } .warn { color: #d29922; font-weight: bold; } .block { color: #f85149; font-weight: bold; }
.info { color: #8b949e; } .cmd { color: #79c0ff; } .note { color: #8b949e; }
"""


def colorize(text: str) -> str:
    out = []
    for line in text.splitlines():
        esc = html.escape(line)
        if esc.startswith("$ "):
            esc = f'<span class="cmd">{esc}</span>'
        esc = re.sub(r"^(ALLOW|WARN|BLOCK)(:)", lambda m: f'<span class="{m.group(1).lower()}">{m.group(1)}</span>{m.group(2)}', esc)
        esc = re.sub(r"QuoteGuard: (ALLOW|WARN|BLOCK)", lambda m: f'QuoteGuard: <span class="{m.group(1).lower()}">{m.group(1)}</span>', esc)
        esc = re.sub(r"^(\s+)(BLOCK|WARN |info )(\s)", lambda m: f'{m.group(1)}<span class="{m.group(2).strip().lower()}">{m.group(2)}</span>{m.group(3)}', esc)
        if "Price data provided by CoinGecko" in esc or esc.strip().startswith("route:"):
            esc = f'<span class="note">{esc}</span>'
        out.append(esc)
    return "\n".join(out)


def terminal(name: str, text: str, title: str, size: int = 17) -> None:
    page = (f"<!doctype html><meta charset='utf-8'><style>{TERM_CSS.replace('SIZE', str(size))}</style>"
            f"<div class='win'><div class='bar'><i></i><i></i><i></i>&nbsp; {html.escape(title)}</div>"
            f"<pre>{colorize(text)}</pre></div>")
    (OUT / f"{name}.html").write_text(page, encoding="utf-8")


def slide(name: str, body: str, foot: str = "QuoteGuard · github.com/faizydroid/quoteguard · Price data provided by CoinGecko") -> None:
    page = f"<!doctype html><meta charset='utf-8'><style>{BASE_CSS}</style>{body}<div class='foot'>{foot}</div>"
    (OUT / f"{name}.html").write_text(page, encoding="utf-8")


for name, title in (("allow", "quoteguard check SOL USDC 1"), ("block", "quoteguard check SOL BONK 5000"),
                    ("token", "quoteguard token PYUSD"), ("longtail", "quoteguard check SOL WAGMI 5 (long-tail token)")):
    terminal(name, (HERE / f"{name}.txt").read_text(encoding="utf-8"), title, size=17)

agent = (HERE / "agent-demo.txt").read_text(encoding="utf-8").strip().splitlines()
terminal("agent-demo", "$ node examples/agent-demo.js\n" + "\n".join(agent), "demo agent ↔ QuoteGuard over MCP (live data)", size=14)
split = next(i for i, l in enumerate(agent) if l.startswith("3."))
terminal("agent-1", "$ node examples/agent-demo.js\n" + "\n".join(agent[:split]), "demo agent ↔ QuoteGuard over MCP (live data)", size=19)
terminal("agent-2", "\n".join(agent[split:]), "demo agent ↔ QuoteGuard over MCP (live data)", size=19)

slide("s01-title", """
<div class='kicker'>Long Tail · AI Agents track</div>
<h1>QuoteGuard</h1>
<p style='font-size:32px;color:#e6edf3;margin-bottom:28px'>The check an AI agent runs before it signs a Solana swap.</p>
<p>Jupiter quote + CoinGecko market price + the token's mint on Solana<br>→ <span class='allow'>allow</span>, <span class='warn'>warn</span> or <span class='block'>block</span>, with the evidence for every reason.</p>
""")
slide("s02-problem", """
<div class='kicker'>The problem</div>
<h2>Agents execute whatever the first quote says</h2>
<ul>
<li>A big order on a thin pool can lose 40% of its value in one fill.</li>
<li>A loose slippage setting quietly accepts a much worse price.</li>
<li>Some tokens let the issuer freeze, mint, tax or take what you receive.</li>
<li>An LLM can't tell any of this from the quote alone, and it can't make the numbers up.</li>
</ul>
""")
slide("s03-how", """
<div class='kicker'>How it works</div>
<h2>One MCP tool call before every swap</h2>
<div class='grid'>
<div class='card'><b>1 · Route</b><span>Jupiter quote: output, minimum output after slippage, price impact, route</span></div>
<div class='card'><b>2 · Market value</b><span>CoinGecko USD price of both sides: how far below market value the quote pays, and how fresh that price is</span></div>
<div class='card'><b>3 · Token on Solana</b><span>Mint account: freeze and mint authority, Token-2022 permanent delegate, transfer fee, hook, frozen accounts</span></div>
<div class='card'><b>4 · Verdict</b><span>allow · warn · block, each reason with its source, field and value; the agent never signs on block</span></div>
</div>
""")
slide("s04-demo-intro", """
<div class='kicker'>Live demo</div>
<h2>A trading agent that asks first</h2>
<p>A small agent connects to QuoteGuard over MCP and plans four trades.<br>It executes on <span class='allow'>allow</span>, asks its human on <span class='warn'>warn</span>, and refuses on <span class='block'>block</span>.</p>
<p style='margin-top:26px'>Everything that follows is live data from Jupiter, CoinGecko and Solana mainnet, recorded on 14 Dec 2026.<br>Nothing is signed.</p>
""")
slide("s07-coingecko", """
<div class='kicker'>How CoinGecko data is used</div>
<h2>The independent reference price</h2>
<ul>
<li><code>/simple/token_price/solana</code> by mint: USD price, 24h volume, market cap, <code>last_updated_at</code></li>
<li>Both sides of the quote valued at CoinGecko prices → the value gap, and the worst case after slippage</li>
<li>A price older than 15 minutes, missing or unreachable turns into a named warning, never a silent allow</li>
<li>Listed on CoinGecko and verified on Jupiter = established, so USDC's freeze authority is info, not a scare</li>
</ul>
""")
slide("s08-solana", """
<div class='kicker'>How Solana is used</div>
<h2>Reading what you'd actually receive</h2>
<ul>
<li><code>getAccountInfo</code> on the output mint, SPL Token and Token-2022</li>
<li>Freeze and mint authority, permanent delegate, transfer fee, transfer hook, non-transferable, frozen-by-default</li>
<li>Routes and minimum output from Jupiter, Solana's swap aggregator</li>
<li>Read-only: no keys, no signing. The agent keeps its own signer.</li>
</ul>
""")
slide("s09-close", """
<div class='kicker'>Try it</div>
<h2>Add it to any MCP agent</h2>
<p style='font-family:Consolas,monospace;font-size:21px;background:#161b22;border:1px solid #30363d;border-radius:12px;padding:20px 24px;color:#e6edf3;line-height:1.6'>
git clone https://github.com/faizydroid/quoteguard<br>
npm install<br>
node bin/quoteguard.js check SOL USDC 1<br>
{"mcpServers": {"quoteguard": {"command": "node", "args": ["bin/quoteguard.js", "mcp"]}}}
</p>
<p style='margin-top:24px'>18 offline tests · MIT licence · no API key needed · tunable policy per call</p>
""")
print(json.dumps(sorted(p.name for p in OUT.glob("*.html"))))
