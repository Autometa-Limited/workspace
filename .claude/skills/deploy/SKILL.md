---
name: deploy
description: Build and deploy the standalone workspace to Vercel. Use when asked to deploy the workspace, ship a preview, or push a production build.
---

# Deploy the workspace to Vercel

The workspace is a Next.js app. It deploys to Vercel under the
**adil-maliks-projects** team. GitHub repo: `Autometa-Limited/workspace`.

## Before you deploy — sanity checks

1. `npm run build` passes locally (or at least `npx tsc --noEmit` is clean).
2. Unit + E2E green: `npx vitest run` and `npx playwright test`.
3. **Confirm with the user before any production deploy.** Vercel does not
   auto-deploy on merge unless the GitHub integration is connected; a manual
   `vercel --prod` (or a dashboard "Promote to Production") is the production step.

## The one gotcha: install command

BlockNote/shadcn wants Tailwind v4 but the repo is on v3, so a plain
`npm install` fails the peer check. This repo ships a **`.npmrc` with
`legacy-peer-deps=true`**, so Vercel's default install works. Do **not** remove
it. (If a deploy ever fails on `ERESOLVE`, that file is missing.)

## Environment variables (set in Vercel → Settings → Environment Variables)

Copy the values from `.env.local` (never commit them). Required:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `LIVEBLOCKS_SECRET_KEY`
- `NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY`

> Today these point at the **staging** Supabase (only test data) and the app
> runs in **no-login** mode (a fixed staging identity). That is fine for a
> private demo deploy. For a real/public launch, point at the workspace's own
> Supabase and add real auth first.

## Option A — Vercel dashboard (recommended, no CLI auth)

1. https://vercel.com/new → import `Autometa-Limited/workspace`.
2. Framework: Next.js (auto-detected). Leave build/install as default — the
   `.npmrc` handles `legacy-peer-deps`.
3. Add the env vars above.
4. Deploy. Pushes to `main` then build automatically; other branches get
   preview URLs.

## Option B — Vercel CLI

```bash
# one-time (interactive — the user runs this):
#   ! vercel login
vercel link            # link to the adil-maliks-projects team + this repo
vercel                 # preview deploy → returns a preview URL
vercel --prod          # production deploy (confirm with the user first)
```

Pull env into Vercel from the CLI if preferred: `vercel env add <NAME>`.
