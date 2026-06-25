# Rule: PR-first, deploy only from main — never from a branch tree

Production must always equal `main`. Never let a deploy put code live that
isn't merged into `main`.

## The only allowed sequence

1. Commit dev work on `fix/workspace-polish` (never on `main`).
2. **Push** the branch.
3. Open a **PR** → Maryam reviews + merges it into `main` herself (in GitHub).
4. **Only after the merge**, sync local `main` to `origin/main` and deploy:
   `npm run build` (must pass) → `vercel --prod`.

## Never

- **Never run `vercel --prod` from a feature branch / unmerged working tree** —
  not even for a "quick hotfix". Vercel deploys the current files, so this
  ships code that isn't in `main` and silently drifts prod ahead of `main`.
- Never deploy without an explicit go-ahead for *that* deploy (see
  deploy-confirm rule).
- Never push straight to `main`.

## Why

A branch-tree deploy means `main` (the source of truth + what everyone reviews)
no longer matches what's live. A real fix then exists only on one laptop + prod
— unreviewed, easy to lose, impossible to reason about. PR → merge → deploy
keeps `main` == prod, every change reviewed, and nothing stranded.

## If it happens anyway (recovery)

Push the branch and open the PR so the live commit lands in `main` (prod then
matches main once merged) — or roll prod back to the last main-based deployment.
Don't leave prod ahead of `main`.
