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
