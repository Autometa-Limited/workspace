# Workspace — Extraction & Productization Roadmap

**Goal:** Take the Notion-style workspace out of the OKR app and run it as a
standalone, sellable product (its own repo + its own database), while still
letting OKR "activate" it — i.e. when a user clicks **Workspace** inside OKR,
they land, already signed in, in their org's workspace.

The workspace must never depend on OKR. OKR is treated as **one identity
provider (IdP) among many** — that boundary is what keeps the product sellable.

---

## Phases

| Phase | What | Status |
|-------|------|--------|
| **0 — Boundary** | Decouple workspace code from OKR business logic; a guard test locks the box so it imports zero OKR logic. | ✅ Done (`okr/workspace-extract`) |
| **1 — Standalone repo** | Separate repo (`notion-clone`), running on localhost + deployed to Vercel. Currently shares the **staging** DB and runs in no-login test mode (fixed QA Tester identity). | ✅ Done (polish ongoing) |
| **2 — Own database (multi-tenant)** | Workspace gets its own Supabase project. Add a `tenants`/`orgs` table; migrate the workspace tables into it. Identity columns stay soft-UUID (no cross-DB FKs). | ⏳ Pending |
| **3 — Auth + `/sso` endpoint** | Real login/session in the workspace **and** an `/sso` endpoint that verifies a signed token from an IdP and JIT-provisions the tenant + user. Remove the no-login fallbacks. | ⏳ Pending |
| **4 — OKR integration** | OKR's **Workspace** nav mints a short-lived signed token and redirects to `workspace.app/sso`. This is the "when OKR says workspace, activate it there" step. | ⏳ Pending |
| **5 — Data migration / cutover** | Migrate AI Labs' ~778 pages + 21 databases from OKR prod into the workspace's own DB under the AI Labs tenant. Switch OKR's workspace link to the standalone product. Retire OKR's in-app workspace. | ⏳ Pending |
| **6 — Sell-ready** | Self-serve signup (any customer creates a new tenant), billing, branding. OKR becomes just one tenant/IdP. | ⏳ Pending |

---

## Why this is realistic

This is a standard SaaS pattern (Notion/Slack/Linear all connect to other apps
via SSO token handoff + their own DB). Much of the hard part is already done:

- **Boundary already locked** — workspace imports zero OKR business logic
  (Phase 0 + guard test). This is usually the hardest part.
- **Standalone already runs** — separate repo, live on localhost + Vercel.
  Extraction is proven, not theoretical.
- **Soft UUIDs already in place** — identity is keyed by a stable external id,
  not a DB foreign key. The SSO bridge's foundation is already there.

Everything remaining (own DB, auth/`/sso`, OKR redirect, data migration) is
incremental, well-trodden work.

---

## Suggested sequence

```
Phase 1 polish  →  Phase 2 (own DB)  ┐
                                     ├─ can run together
                   Phase 3 (auth+SSO)┘
                →  Phase 4 (OKR link)         ← small; most work is in 2/3
                →  Phase 5 (AI Labs data migration)
                →  Phase 6 (sell)
```

---

## One decision to make before Phase 4 — how deep is "connected"?

- **(a) SSO handoff only** *(recommended, minimal)* — one-way login bridge.
  OKR just sends the user into the workspace. Clean; stays sellable.
- **(b) SSO + thin API** — on top of (a), OKR can *link* a task to a workspace
  page (by URL/ID), or list workspace pages. More work — and the connection must
  stay **workspace ← generic IdP**; no OKR-specific concept may leak into the
  workspace, or the sellable boundary breaks.

See `INTEGRATION.md` for the technical detail of the handoff.
