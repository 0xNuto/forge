# FORGE

Public trend and volume dashboard for forge.alnuto.site.

## Production

Connect the GitHub repository to Cloudflare Workers Builds. Use main as the production branch, the repository root, npm run build and npm run deploy. The Worker name must match forge-alnuto-public. Disable non-production deployments. Keep the FEEDS KV binding stable across releases. Configure MONID_KEY as a Worker runtime secret for the optional Reddit feed. Never commit credentials.

## Data

The public endpoint GET /feeds reads cached snapshots only. Scheduled Workers refresh the market board every three minutes, social sources every five minutes and the 24-hour directory every fifteen minutes. A cold deployment can take a full cycle to fill. Check Worker CPU usage and upstream availability in Cloudflare before relying on the data. Missing or delayed feeds may leave previous snapshots in place.

## Development

Run npm ci and npm test. Use npm run dev for a local Worker. Keep development secrets in .dev.vars. The deployable frontend is public/index.html. No local credentials or private state belong in public.

## Agent and chat

The Worker uses FEEDS (KV), MEMORY (D1) and AI (Workers AI). The agent creates its tables on first use. Restrict the entire hostname including /agent and /feeds through your private gateway. Anyone who can reach FORGE can use chat, read and edit instructions and control scans.

The Worker schedules research every ten minutes independently of browser sessions. Pausing persists until resumed. Scheduled scans with fresh matches can generate one Workers AI brief per two-hour UTC window. Manual scans never trigger AI. The first eligible scan reserves the window in D1 before inference. Failed attempts consume the slot to avoid retry loops. D1 creates the reports table automatically. The Agent page shows up to 12 recent attempts. Reports are retained for 14 days. Chat and scheduled reviews receive excerpts from up to three recent successful reports, separate from the four conversation turns sent by chat.

Each scheduled review limits prompt content to 4,800 UTF-8 bytes and requests up to 320 output tokens. Chat shares the account's Workers AI quota. Keep Workers Free enabled for the free-tier ceiling. Quota exhaustion can prevent reports and cause chat to use browser market Q&A. No scheduled job submits transactions.

## Narrative signals

Selecting a chain requires distinct names on that network. All chains includes cross-network matches. Percentages compare sampled rolling volume in the selected window against the prior board refresh, not the previous full time window. Three consecutive snapshots support an acceleration label using USD change per elapsed time. Gaps of 15 minutes or more reset comparisons. Rotation tracks new local matches and changes in the leading chain among networks with multiple matching names. These observations cannot establish capital flows. Possible saturation requires at least four contracts, an increasing count and falling average sampled volume per contract. A single contract over 70% is independently flagged.

On Workers Free, semantic discovery shares the account's AI allocation with reports and chat. One scheduled request per four-hour UTC slot (six daily at most) uses a bounded sample of names and tickers across networks and up to 420 output tokens. Only IDs in the sample can be used. Valid results reach the board on its next refresh and expire after eight hours. AI labels are hypotheses. Scheduled jobs, not browser requests, produce them. Local previews have no model and cannot generate live AI labels.

## DEX Screener cross-check

Each market refresh requests up to 20 pool addresses in one public DEX Screener pairs request per reporting chain, after its GeckoTerminal response. There are at most nine additional HTTP requests per board refresh. The existing board snapshot carries the results. No additional KV writes, AI calls, API keys or per-visitor provider requests are needed.

Match by network, pool address and token address on either side. EVM hex addresses ignore case. Solana addresses are case sensitive. DEX Screener supplies primary pool volume, trades, liquidity and price changes when available. GeckoTerminal supplies missing fields, including unavailable windows. A reported zero is a measurement. Compare USD volume separately over 5m, 1h, 6h and 24h. Never add or average two providers for the same pool. The Volume panel follows the Chain activity window. Narrative detail includes only pools contributing positive volume to that narrative. Matched totals only sum pools with both measurements. Non-reporting chains are absent from the board.

The displayed gap is (DEX Screener - GeckoTerminal) / GeckoTerminal. A difference above 10% in either direction is a review flag. A zero baseline and positive DEX Screener volume is flagged without a percentage. Missing values, missing pairs, rate limits and outages are excluded from comparable totals. Times are observation times. Differences in rolling windows, attribution and indexing can produce discrepancies even for the same pool.

## Independent DEX Screener discovery

The fifth cron runs every three minutes, offset from the market refresh. It fetches new profiles, updated profiles, community takeovers, latest boosts and top boosts. Up to 30 records per feed are resolved in batches of at most 30 per network. The nine GeckoTerminal networks plus Ink, Monad and Robinhood are recognized. Only matching base-token pairs with positive 24h volume qualify. The most liquid eligible pool represents each contract, breaking ties by volume. No boost amount is used for ranking.

D1 holds one replaceable snapshot in dex_snapshot. The board uses it for up to 10 minutes, then falls back to GeckoTerminal. Existing chain/contract and chain/pool matches never add volume from DEX Screener. The narrative list, reports, semantic sample and narrative chat include additional tokens. The Volume page includes the additional pairs, with a separate comparison of pools present on both sources. Whole-chain 24h DEX totals remain from DefiLlama. Profile and boost feeds are promotional discovery sources, not exhaustive lists of launches or organic trends. A profile timestamp is not a token creation date.


## Optional GMGN discovery

Use the Free plan for GMGN. Set GMGN_API_KEY in the ignored work/cloud/.dev.vars file for local preview and later as a Worker runtime secret if deploying. No signing key is read. The preview reloads this key on each market refresh. The status in Trending Narratives indicates whether the source is configured and reporting. Check GMGN key and IP restrictions if access is denied.

The existing discovery job queries /v1/market/rank for up to 15 one-hour trending contracts per supported network (Solana, BSC, Base, Ethereum, Arbitrum, Avalanche and Robinhood). Requests are sequential with 1.2 seconds between them. Stop on access denial or throttling. Only contract addresses are used to find active pairs via DEX Screener. GMGN membership is an additional discovery signal, never additional volume. No extra cron, KV writes or AI calls. Status contains no authentication material.

## New pools, liquidity and early signals

The existing board schedule requests new pools for Solana and two rotating networks on each cycle (about 12 minutes between targeted checks for other GeckoTerminal networks). It samples up to 20 new pools per feed and rechecks up to 12 recently active pools per network by exact address. Rotation, provider limits and fast turnover can leave gaps. All views use provider creation timestamps. The new-pair list covers the hour before the snapshot, independent of the volume selector.

USD liquidity deltas require the same chain, pool, contract and provider in consecutive readings less than 15 minutes apart. A missing reading is unknown. A zero baseline has a dollar change but no percentage change. A change in USD liquidity can reflect price movements. It does not prove deposits or withdrawals.

Early signals require two distinct token names with pools under one hour old, positive liquidity and positive five-minute volume. Each contract contributes one qualifying pool. An existing older pool in the theme changes the label to Fresh activity. A cluster is a research lead, not a verified launch or evidence of independent demand. The existing AI review schedule and output caps are unchanged.

## Narrative summaries and CPU

The Narratives tab expands a ranked theme into token symbols, chains, contract addresses, selected-window volume and market caps. Active means positive sampled five-minute volume. Observed peak means the highest available market cap during consecutive appearances in the sampled board. It resets after absence. Full analysis and discovery tools are expandable.

The existing discovery trigger now runs a three-minute cycle. Minute 1 collects discovery feeds and minute 2 prepares the current 24-hour narrative index in D1. Minute 0 leaves collection to the board trigger. Older indexes expire after 20 minutes. Scheduled scans can reuse the newest complete index under seven minutes old. Missing history, changed AI concepts, custom chain filters and manual scans can require full matching. No extra KV writes, AI calls or cron slots. Local elapsed times are estimates. Verify production CPU per trigger in Cloudflare metrics.
