window.TL = {
 "duration": 176.577,
 "fps": 30,
 "scenes": [
  {
   "id": "hook",
   "start": 0.0,
   "end": 17.761,
   "lines": [
    {
     "start": 0.8,
     "end": 5.515,
     "text": "An AI agent is about to swap 5,000 SOL for BONK in one order.",
     "say": "An AI agent is about to swap five thousand sol for Bonk, in one order."
    },
    {
     "start": 5.965,
     "end": 13.687,
     "text": "At market prices it would hand over $278,750 and get back about $172,000.",
     "say": "At market prices, it would hand over two hundred seventy-nine thousand dollars, and get back about one hundred seventy-two thousand."
    },
    {
     "start": 14.137,
     "end": 16.761,
     "text": "QuoteGuard blocked it before the agent signed.",
     "say": "Quote Guard blocked it, before the agent signed."
    }
   ]
  },
  {
   "id": "title",
   "start": 17.761,
   "end": 24.376,
   "lines": [
    {
     "start": 18.261,
     "end": 22.976,
     "text": "QuoteGuard is the check an AI agent runs before it signs a Solana swap.",
     "say": "Quote Guard is the check an AI agent runs before it signs a Solana swap."
    }
   ]
  },
  {
   "id": "problem",
   "start": 24.376,
   "end": 45.545,
   "lines": [
    {
     "start": 24.876,
     "end": 27.543,
     "text": "Agents execute whatever the first quote says.",
     "say": "Agents execute whatever the first quote says."
    },
    {
     "start": 27.943,
     "end": 32.444,
     "text": "A big order on a thin pool can lose 40% of its value in one fill.",
     "say": "A big order on a thin pool can lose forty percent of its value in one fill."
    },
    {
     "start": 32.844,
     "end": 36.172,
     "text": "On the long tail, a few wallets can hold most of a token.",
     "say": "On the long tail, a few wallets can hold most of a token."
    },
    {
     "start": 36.572,
     "end": 40.86,
     "text": "And some issuers can freeze, mint, tax, or even take what you receive.",
     "say": "And some issuers can freeze, mint, tax, or even take what you receive."
    },
    {
     "start": 41.26,
     "end": 44.545,
     "text": "None of that is in the quote, and a model can't guess the numbers.",
     "say": "None of that is in the quote, and a model can't guess the numbers."
    }
   ]
  },
  {
   "id": "how",
   "start": 45.545,
   "end": 66.172,
   "lines": [
    {
     "start": 46.045,
     "end": 49.736,
     "text": "Before every swap, the agent makes one MCP tool call.",
     "say": "Before every swap, the agent makes one MCP tool call."
    },
    {
     "start": 50.186,
     "end": 58.57,
     "text": "QuoteGuard gets the route from Jupiter, values both sides at CoinGecko's market price, and reads the output token's mint on Solana.",
     "say": "Quote Guard gets the route from Jupiter, values both sides at CoinGecko's market price, and reads the output token's mint on Solana."
    },
    {
     "start": 59.02,
     "end": 64.972,
     "text": "Then it answers allow, warn, or block, and every reason carries the number and the source behind it.",
     "say": "Then it answers allow, warn, or block. And every reason carries the number, and the source behind it."
    }
   ]
  },
  {
   "id": "demoIntro",
   "start": 66.172,
   "end": 76.968,
   "lines": [
    {
     "start": 66.672,
     "end": 71.387,
     "text": "Here's a trading agent using QuoteGuard over MCP, on live mainnet data.",
     "say": "Here's a trading agent using Quote Guard over MCP, on live mainnet data."
    },
    {
     "start": 71.787,
     "end": 75.968,
     "text": "It executes on allow, asks its human on warn, and refuses on block.",
     "say": "It executes on allow, asks its human on warn, and refuses on block."
    }
   ]
  },
  {
   "id": "demo",
   "start": 76.968,
   "end": 126.793,
   "lines": [
    {
     "start": 77.768,
     "end": 86.536,
     "text": "First, move 1 SOL into USDC. The quote is within a tenth of a percent of market value: allow, so the agent executes.",
     "say": "First: move one sol into U S D C. The quote is within a tenth of a percent of market value. Allow, so the agent executes."
    },
    {
     "start": 87.236,
     "end": 97.604,
     "text": "Next, buy BONK with 5,000 SOL in one order. That's 22% of all BONK's DEX liquidity: block. The agent refuses and tells its human why.",
     "say": "Next: buy Bonk with five thousand sol, in one order. That's twenty-two percent of all of Bonk's dex liquidity. Block. The agent refuses, and tells its human why."
    },
    {
     "start": 98.304,
     "end": 112.235,
     "text": "Then, park 25 USDC in PYUSD. The price is fine, but PYUSD has a permanent delegate that can move or burn tokens from any wallet: warn, so the agent asks first.",
     "say": "Then: park twenty-five U S D C in P Y U S D. The price is fine, but P Y U S D has a permanent delegate, that can move or burn tokens from any wallet. Warn, so the agent asks first."
    },
    {
     "start": 112.935,
     "end": 125.393,
     "text": "Last, 5 SOL into WAGMI, a memecoin CoinGecko doesn't list. Its onchain data shows the order is 18% of all the liquidity, and ten wallets hold 62%: block.",
     "say": "Last: five sol into WAGMI, a meme coin CoinGecko doesn't list. Its on-chain data shows the order is eighteen percent of all the liquidity, and ten wallets hold sixty-two percent. Block."
    }
   ]
  },
  {
   "id": "coingecko",
   "start": 126.793,
   "end": 148.667,
   "lines": [
    {
     "start": 127.293,
     "end": 129.789,
     "text": "CoinGecko is the independent reference.",
     "say": "CoinGecko is the independent reference."
    },
    {
     "start": 130.239,
     "end": 134.698,
     "text": "QuoteGuard prices both sides by mint, and checks how fresh each price is.",
     "say": "Quote Guard prices both sides by mint, and checks how fresh each price is."
    },
    {
     "start": 135.148,
     "end": 141.292,
     "text": "Its onchain data covers the long tail: DEX prices, pool liquidity, and holder concentration.",
     "say": "Its on-chain data covers the long tail: dex prices, pool liquidity, and holder concentration."
    },
    {
     "start": 141.742,
     "end": 147.267,
     "text": "A stale, missing, or unreachable price becomes a named warning, never a silent allow.",
     "say": "A stale, missing, or unreachable price becomes a named warning. Never a silent allow."
    }
   ]
  },
  {
   "id": "solana",
   "start": 148.667,
   "end": 163.647,
   "lines": [
    {
     "start": 149.167,
     "end": 158.618,
     "text": "On Solana, it reads the mint itself: freeze and mint authority, and Token-2022 extensions like permanent delegates and transfer fees.",
     "say": "On Solana, it reads the mint itself: freeze and mint authority, and Token twenty twenty-two extensions, like permanent delegates and transfer fees."
    },
    {
     "start": 159.068,
     "end": 162.247,
     "text": "It's read-only. It holds no keys and never signs.",
     "say": "It's read-only. It holds no keys, and never signs."
    }
   ]
  },
  {
   "id": "close",
   "start": 163.647,
   "end": 176.577,
   "lines": [
    {
     "start": 164.147,
     "end": 169.032,
     "text": "Add it to any MCP agent with one line of config, or use the CLI.",
     "say": "Add it to any MCP agent with one line of config, or use the C L I."
    },
    {
     "start": 169.532,
     "end": 173.777,
     "text": "No API key needed. QuoteGuard: check the quote before you sign.",
     "say": "No API key needed. Quote Guard. Check the quote, before you sign."
    }
   ]
  }
 ]
};
