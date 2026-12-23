# FORGE

Public trend and volume dashboard for forge.alnuto.site.

## Production

Connect the GitHub repository to Cloudflare Workers Builds. Use main as the production branch, the repository root, npm run build and npm run deploy. The Worker name must match forge-alnuto-public. Disable non-production deployments. Keep the FEEDS KV binding stable across releases. Configure MONID_KEY as a Worker runtime secret for the optional Reddit feed. Never commit credentials.

## Data

The public endpoint GET /feeds reads cached snapshots only. Scheduled Workers refresh the market board every three minutes, social sources every five minutes and the 24-hour directory every fifteen minutes. A cold deployment can take a full cycle to fill. Check Worker CPU usage and upstream availability in Cloudflare before relying on the data. Missing or delayed feeds may leave previous snapshots in place.

## Development

Run npm ci and npm test. Use npm run dev for a local Worker. Keep development secrets in .dev.vars. The deployable frontend is public/index.html. No local credentials or private state belong in public.

## Agent and chat

The Worker uses FEEDS (KV), MEMORY (D1) and AI (Workers AI). Set AGENT_SECRET in the Worker's runtime secrets to a unique random value at least 32 characters long. Enter that value in Agent → Owner access. Never commit the value. The agent creates its tables on first use.

Only owner chat calls the hosted model. Each question sends up to four previous turns and a compact market snapshot. The browser stores the last 16 exchanges in session storage. Scheduled scans use no AI. Public visitors, local previews and failed model calls use the browser's market Q&A. Keep the account on Workers Free for the daily free-tier ceiling.
