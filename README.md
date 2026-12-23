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

The Worker schedules research every ten minutes independently of browser sessions. Pausing persists until resumed. Only chat calls Workers AI, sending up to four previous turns and a compact market snapshot. Local previews and failed model calls use browser market Q&A.
