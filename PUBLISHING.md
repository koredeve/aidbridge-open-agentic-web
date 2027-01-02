# AidBridge — Publishing & Submission Guide

These instructions are for reference, not publishing permission. Confirm scope with the user before any release, credit-consuming checks, upload or submission. Run each command block from the repository root unless noted.

## Live Deployment Targets (Vercel)
Each app is a standalone static bundle with its own `vercel.json` (`Access-Control-Allow-Origin: *`):

| App | Directory | Live URL | Manifest |
| --- | --- | --- | --- |
| **AidBridge Hub** | `apps/hub/` | https://hub-zeta-virid.vercel.app/ | https://hub-zeta-virid.vercel.app/agent-manifest.json |
| **STEM Merit Foundation Peer** | `apps/stem-peer/` | https://stem-peer.vercel.app/ | https://stem-peer.vercel.app/agent-manifest.json |
| **Civic Housing Stipend Peer** | `apps/housing-peer/` | https://housing-peer.vercel.app/ | https://housing-peer.vercel.app/agent-manifest.json |

## Deployment Instructions

### 1. Pre-Deploy Sync & Build
Run from the repository root before deploying:
```bash
npm run sync:vendor && npm run lint && npm test
```
If any `*.hocon` file changed, rebuild the network JSONs first:
```bash
BUILD=../agentic-web/skills/agentify-website/scripts/build_network.mjs
node "$BUILD" apps/stem-peer/stem_grant_peer.hocon --manifest apps/stem-peer/agent-manifest.json
node "$BUILD" apps/housing-peer/housing_aid_peer.hocon --manifest apps/housing-peer/agent-manifest.json
node "$BUILD" apps/hub/aidbridge_hub.hocon --manifest apps/hub/agent-manifest.json
```

### 2. Deploy Independent Apps to Vercel
Only deploy changed apps to their confirmed existing projects. For the current Hub-only release, use `cd apps/hub` from the root, not the relative Hub step below. For a full three-app release, deploy peers first, then the Hub:
```bash
# STEM Peer
cd apps/stem-peer && npx vercel --prod

# Housing Peer
cd ../housing-peer && npx vercel --prod

# AidBridge Hub
cd ../hub && npx vercel --prod
```
*(Note: No `.vercel/` project directories are committed in the repo; link each directory to its respective Vercel project on first deploy from a new machine.)*

### 3. Verify Live Endpoints & OAW Conformance
```bash
# Quick HTTP + CORS check
curl -sI https://hub-zeta-virid.vercel.app/agent-manifest.json | grep -iE "http|access-control"
curl -sI https://stem-peer.vercel.app/catalog.json | grep -iE "http|access-control"
curl -sI https://housing-peer.vercel.app/catalog.json | grep -iE "http|access-control"

# Full OAW conformance check (requires ../agentic-web)
cd ../agentic-web
node conformance/check_site.mjs https://stem-peer.vercel.app/
node conformance/check_site.mjs https://housing-peer.vercel.app/
node conformance/check_site.mjs https://hub-zeta-virid.vercel.app/
```

## Video Location
- **Final upload file:** `~/Movies/AidBridge-demo/AidBridge-narrated.mp4` on the user's Mac, outside the repository. Use the file picker if workspace access is restricted. Do not use the silent edits or raw voice memo.
- **Verified:** 90 seconds, 1920×1080, H.264 with the user's own AAC narration, 48,548,871 bytes. The provider screen is a draft, not a submitted application.
- **Public YouTube URL:** Pending. After approval, confirm the channel and upload as Public per the [challenge rules](https://cognizant-agenticweb.devpost.com/rules). Verify signed-out playback and replace this placeholder with the URL.

## Submission Materials
- **Devpost draft:** `~/Movies/AidBridge-demo/Submission-notes.md`. Review team attribution and required disclosures before submission.
- **Gallery in the same folder:** `matches.png`, `approval.png`, `assistant.png`, `drill.png`, `draft.png`.
- **Source Repository:** https://github.com/koredeve/aidbridge-open-agentic-web
- **Project Metadata:** `metadata.json` (`AidBridge — Browser-Local Student Grant & Stipend Hub`)
- **Reusable Building Block:** `packages/sly-consent-vault/` (`@oaw/sly-consent-vault`, MIT License) and `packages/sly-consent-vault/README.md`
- **Primary Live Entry URL:** https://hub-zeta-virid.vercel.app/
- **Peer URLs:** https://stem-peer.vercel.app/ and https://housing-peer.vercel.app/

## Publishing Checklist
- [ ] Review the diff and publish only approved files to the approved branch
- [ ] Run `npm run sync:vendor && npm run lint && npm test` (all 16 tests passing)
- [ ] Deploy approved changes to the existing Vercel project(s)
- [ ] Verify manifests on all three sites and catalog responses and CORS on both peers
- [ ] Run `conformance/check_site.mjs` against all 3 live URLs (without `--scripted-only`)
- [x] Record, narrate and verify the final demo
- [ ] Publish the approved video on YouTube and record the verified public URL above
- [ ] Submit Open Agentic Web Challenge entry with live URLs, GitHub repo, and video link
