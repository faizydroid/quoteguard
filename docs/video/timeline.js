window.TL = {
 "duration": 173.635,
 "fps": 30,
 "scenes": [
  {
   "id": "hook",
   "start": 0.0,
   "end": 18.481,
   "lines": [
    {
     "start": 0.8,
     "end": 5.813,
     "text": "An AI agent is about to swap 5,000 SOL for BONK in a single order.",
     "say": "An AI agent is about to swap five thousand sol for Bonk, in a single order."
    },
    {
     "start": 6.263,
     "end": 14.007,
     "text": "At market prices it would hand over $285,100 and get back about $166,000.",
     "say": "At market prices, it would hand over two hundred eighty-five thousand dollars, and get back about one hundred sixty-six thousand."
    },
    {
     "start": 14.457,
     "end": 17.081,
     "text": "QuoteGuard blocked it before the agent signed.",
     "say": "Quote Guard blocked it, before the agent signed."
    }
   ]
  },
  {
   "id": "title",
   "start": 18.481,
   "end": 25.296,
   "lines": [
    {
     "start": 18.981,
     "end": 23.696,
     "text": "QuoteGuard is the check an AI agent runs before it signs a Solana swap.",
     "say": "Quote Guard is the check an AI agent runs before it signs a Solana swap."
    }
   ]
  },
  {
   "id": "problem",
   "start": 25.296,
   "end": 48.073,
   "lines": [
    {
     "start": 25.796,
     "end": 28.463,
     "text": "Agents execute whatever the first quote says.",
     "say": "Agents execute whatever the first quote says."
    },
    {
     "start": 28.863,
     "end": 33.364,
     "text": "A big order on a thin pool can lose 40% of its value in one fill.",
     "say": "A big order on a thin pool can lose forty percent of its value in one fill."
    },
    {
     "start": 33.764,
     "end": 37.028,
     "text": "A loose slippage setting quietly accepts a much worse price.",
     "say": "A loose slippage setting quietly accepts a much worse price."
    },
    {
     "start": 37.428,
     "end": 42.655,
     "text": "And some tokens let their issuer freeze, mint, tax, or even take what you receive.",
     "say": "And some tokens let their issuer freeze, mint, tax, or even take what you receive."
    },
    {
     "start": 43.055,
     "end": 46.873,
     "text": "None of that is in the quote, and a language model can't guess the numbers.",
     "say": "None of that is in the quote, and a language model can't guess the numbers."
    }
   ]
  },
  {
   "id": "how",
   "start": 48.073,
   "end": 69.1,
   "lines": [
    {
     "start": 48.573,
     "end": 52.264,
     "text": "Before every swap, the agent makes one MCP tool call.",
     "say": "Before every swap, the agent makes one MCP tool call."
    },
    {
     "start": 52.714,
     "end": 61.098,
     "text": "QuoteGuard gets the route from Jupiter, values both sides at CoinGecko's market price, and reads the output token's mint on Solana.",
     "say": "Quote Guard gets the route from Jupiter, values both sides at CoinGecko's market price, and reads the output token's mint on Solana."
    },
    {
     "start": 61.548,
     "end": 67.5,
     "text": "Then it answers allow, warn, or block, and every reason carries the number and the source behind it.",
     "say": "Then it answers allow, warn, or block. And every reason carries the number, and the source behind it."
    }
   ]
  },
  {
   "id": "demoIntro",
   "start": 69.1,
   "end": 80.877,
   "lines": [
    {
     "start": 69.6,
     "end": 75.296,
     "text": "Here's a small trading agent connected to QuoteGuard over MCP, on live mainnet data.",
     "say": "Here's a small trading agent, connected to Quote Guard over MCP, on live mainnet data."
    },
    {
     "start": 75.696,
     "end": 79.877,
     "text": "It executes on allow, asks its human on warn, and refuses on block.",
     "say": "It executes on allow, asks its human on warn, and refuses on block."
    }
   ]
  },
  {
   "id": "demo",
   "start": 80.877,
   "end": 126.311,
   "lines": [
    {
     "start": 81.677,
     "end": 90.445,
     "text": "First, move 1 SOL into USDC. The quote is within a tenth of a percent of market value: allow, so the agent executes.",
     "say": "First: move one sol into U S D C. The quote is within a tenth of a percent of market value. Allow, so the agent executes."
    },
    {
     "start": 91.345,
     "end": 101.457,
     "text": "Next, buy BONK with 5,000 SOL in one order. The trade would move the pool price 42%: block. The agent refuses and tells its human why.",
     "say": "Next: buy Bonk with five thousand sol, in one order. The trade would move the pool price forty-two percent. Block. The agent refuses, and tells its human why."
    },
    {
     "start": 102.357,
     "end": 116.288,
     "text": "Then, park 25 USDC in PYUSD. The price is fine, but PYUSD has a permanent delegate that can move or burn tokens from any wallet: warn, so the agent asks first.",
     "say": "Then: park twenty-five U S D C in P Y U S D. The price is fine, but P Y U S D has a permanent delegate, that can move or burn tokens from any wallet. Warn, so the agent asks first."
    },
    {
     "start": 117.188,
     "end": 124.911,
     "text": "Last, a small BONK buy with 10% slippage. The worst case is almost 10% below market value: warn again.",
     "say": "Last: a small Bonk buy, with ten percent slippage. The worst case is almost ten percent below market value. Warn, again."
    }
   ]
  },
  {
   "id": "coingecko",
   "start": 126.311,
   "end": 141.889,
   "lines": [
    {
     "start": 126.811,
     "end": 129.605,
     "text": "CoinGecko is the independent reference price.",
     "say": "CoinGecko is the independent reference price."
    },
    {
     "start": 130.055,
     "end": 134.514,
     "text": "QuoteGuard prices both sides by mint, and checks how fresh each price is.",
     "say": "Quote Guard prices both sides by mint, and checks how fresh each price is."
    },
    {
     "start": 134.964,
     "end": 140.489,
     "text": "A stale, missing, or unreachable price becomes a named warning, never a silent allow.",
     "say": "A stale, missing, or unreachable price becomes a named warning. Never a silent allow."
    }
   ]
  },
  {
   "id": "solana",
   "start": 141.889,
   "end": 157.807,
   "lines": [
    {
     "start": 142.389,
     "end": 152.779,
     "text": "On Solana, it reads the mint account itself: freeze and mint authority, and Token-2022 extensions like permanent delegates, transfer fees and hooks.",
     "say": "On Solana, it reads the mint account itself: freeze and mint authority, and Token twenty twenty-two extensions, like permanent delegates, transfer fees, and hooks."
    },
    {
     "start": 153.229,
     "end": 156.407,
     "text": "It's read-only. It holds no keys and never signs.",
     "say": "It's read-only. It holds no keys, and never signs."
    }
   ]
  },
  {
   "id": "close",
   "start": 157.807,
   "end": 173.635,
   "lines": [
    {
     "start": 158.307,
     "end": 165.39,
     "text": "Add it to any MCP agent with one line of config, or use the CLI or the JavaScript library.",
     "say": "Add it to any MCP agent with one line of config, or use the C L I, or the JavaScript library."
    },
    {
     "start": 165.89,
     "end": 170.135,
     "text": "No API key needed. QuoteGuard: check the quote before you sign.",
     "say": "No API key needed. Quote Guard. Check the quote, before you sign."
    }
   ]
  }
 ]
};
