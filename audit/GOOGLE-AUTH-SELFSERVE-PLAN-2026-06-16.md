# Workspace Google Sign-In (self-serve) — Implementation Plan

**Date:** 2026-06-16
**Branch:** `fix/workspace-polish` (workspace dev branch)
**Model:** Self-serve SaaS — every new Google user gets their own org + workspace.

---

## The #1 design constraint: link cleanly to OKR later

The workspace and OKR **already share one Supabase project** (`v2okr-staging`,
ref `xujqivodvrjvdcodhshg`) — same `auth.users`, same `people`, same
`organizations`. So we **do NOT build a separate workspace identity**. We reuse
OKR's identity model exactly:

- Sign-in = **Supabase Auth** (`auth.users`) — same auth surface OKR uses.
- A workspace user **is a `people` row** (`auth_user_id` → `auth.users.id`) in an
  **`organizations`** row — the same tables OKR reads.
- `getCurrentUser` resolves the person by `auth_user_id` — identical to OKR.

**Result:** a workspace sign-up is already an OKR-compatible org + person. Linking
to OKR later is just granting that existing org/person access to OKR features —
no migration, no identity mapping, no re-auth. Anything that forks identity
(workspace-only user table, separate auth) is forbidden here.

---

## Current state

- No login page; `getCurrentUser` falls back to a fixed staging person
  ("QA Tester", `0a60e74f…`) when there's no session → everyone is the same user.
- `STAGING_ORG_ID` (`9ee90cf8…`) hardcoded in ~4 workspace pages
  (`src/app/workspace/page.tsx`, `[pageId]/page.tsx`, `favorites/page.tsx`) +
  the staging fallback in `src/lib/actions/user.ts`.
- No middleware / route protection.
- Supabase Auth plumbing (browser + server clients) already present.

## Schemas to provision into (OKR's tables — reuse, don't fork)

- `organizations`: `name!`, `slug!` (unique), domain, plan, is_active…
- `people`: `org_id`, `auth_user_id`, `name!`, `email!`, `role!` (enum;
  `org_owner` for the creator), is_on_leave!, include_in_standup!…

---

## Phases (additive — staging keeps working until Phase 4)

### Phase 1 — Auth scaffolding
- `/login` page with **"Continue with Google"** → `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: '<origin>/auth/callback' } })`.
- `/auth/callback` route → `exchangeCodeForSession(code)` → redirect to `/workspace`.

### Phase 2 — Provisioning (self-serve org per user)
- In the callback (or a `ensureWorkspaceForUser` server fn), after session: if no
  `people` row for `auth_user_id`, **create**:
  1. `organizations` (name from email/Google name, unique slug),
  2. `people` (role `org_owner`, `auth_user_id`, email, name),
  3. a default teamspace / empty workspace.
- Idempotent (don't double-provision). Reuses OKR schema → OKR-compatible.

### Phase 3 — De-hardcode + isolation (security-critical)
- Replace `STAGING_ORG_ID` (4 files) with the signed-in user's `org_id`.
- Every workspace query org-scoped (no cross-org leak); verify RLS as a backstop.
- `getCurrentUser`: real session → real person/org; staging fallback gated behind
  an explicit flag (so demos can still run) and OFF for real users.

### Phase 4 — Enforce + polish
- `middleware.ts`: unauthenticated → `/login` (flip from additive to required).
- Sign-out, account menu, onboarding empty-state.

---

## Config steps (owner/admin only — like the Calendar OAuth)
1. Supabase dashboard → Authentication → Providers → **Google**: enable, paste the
   OAuth client id/secret (the same `722462…` client is fine, or a dedicated one).
2. Google Cloud console → that OAuth client → Authorized redirect URIs → add the
   **Supabase** callback: `https://xujqivodvrjvdcodhshg.supabase.co/auth/v1/callback`.
   (Supabase Auth handles the Google round-trip; our `/auth/callback` only
   exchanges the returned code for a session.)

## Risks
- 🔴 **Breaking the no-login staging** — everything currently depends on the
  QA-Tester fallback. Mitigation: additive through Phases 1–3; keep the fallback
  (flag-gated) until Phase 4 deliberately flips to required auth.
- 🔴 **Cross-org data isolation = security** — one un-scoped query leaks another
  org's data. Phase 3 must scope every read/write by the session org + verify RLS.

## Status
- [ ] Phase 1 — auth scaffolding
- [ ] Phase 2 — provisioning
- [ ] Phase 3 — de-hardcode + isolation
- [ ] Phase 4 — enforce + polish
- [ ] Config: Supabase Google provider + Google console redirect (owner)
