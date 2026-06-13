# Workspace ↔ OKR Integration

How the standalone workspace stays **connected** to OKR while living in a
separate repo and a separate database.

> **Core rule:** the two systems share **no tables and no foreign keys**. They
> meet in exactly one place — a **signed token at login time**. The workspace
> never knows about OKR specifically; OKR is just one **identity provider (IdP)**.
> This is what keeps the workspace sellable to other customers.

---

## The handoff flow

```
OKR app  (its own DB)
   │  user clicks "Workspace"
   │  OKR mints a short-lived SIGNED TOKEN (JWT):
   │     { sub: <stable user id>, email, tenant: <org>, role, name }
   │
   └──>  redirect →  https://workspace.app/sso?token=<jwt>
                          │
                          ▼
                 Workspace  (its own DB)
                   1. verify token signature (shared secret / public key)
                   2. resolve tenant by `tenant` claim   ── create if first time
                   3. resolve user by `sub`/`email`       ── create if first time
                   4. start a workspace session (cookie)
                          │
                          ▼
              User lands in their org's workspace, already signed in
```

- **Short-lived token** (e.g. 60s TTL, single redirect) — it is a login ticket,
  not a session.
- **JIT provisioning** — the first time an org's user arrives, the workspace
  creates the tenant and the user in its own DB. Subsequent visits resolve them.

---

## Identity mapping (why no FK is needed)

The workspace already keys identity by a **stable external id (soft UUID)**, not
by a database foreign key into OKR. So:

- `tenant` claim  → workspace `tenants.external_id`
- `sub` claim     → workspace `users.external_id` (scoped to tenant)

Deterministic lookup, zero cross-database joins. This is why the soft-UUID work
done during extraction matters here.

---

## What lives where

| Data | Lives in |
|------|----------|
| Pages, databases, blocks, comments, references, files | **Workspace DB only** |
| OKR entities (tasks, sprints, KRs, people) | **OKR DB only** |
| The link between them | **Only the signed token at login** |

OKR holds **no** workspace data. The workspace holds **no** OKR data.

---

## Token contract (draft)

```jsonc
// JWT payload — signed by OKR, verified by workspace
{
  "iss": "okr",                 // issuer (which IdP)
  "sub": "person_<uuid>",       // stable user id  → users.external_id
  "email": "user@example.com",
  "tenant": "org_<uuid>",       // stable org id   → tenants.external_id
  "tenant_name": "AI Labs",     // used on first-time tenant creation
  "name": "Jane Doe",
  "role": "member",             // member | org_owner (mapped to workspace role)
  "iat": 1730000000,
  "exp": 1730000060             // ~60s TTL
}
```

Signing: shared HMAC secret to start; move to asymmetric (OKR signs with private
key, workspace verifies with public key) when more IdPs are added.

Config (env):

```
SSO_SIGNING_SECRET=          # OKR side: signs the token
SSO_VERIFY_SECRET=           # Workspace side: verifies (same value for HMAC)
SSO_ALLOWED_ISSUERS=okr      # workspace: which IdPs are accepted
```

---

## Optional deeper link (decide later)

- **(a) SSO handoff only** *(recommended)* — one-way login bridge. Nothing else.
- **(b) SSO + thin read API** — OKR may link a task to a workspace page by
  URL/ID, or list a tenant's pages. If added, it must stay **one-way and
  generic**: the workspace exposes a tenant-scoped read API; OKR calls it. No
  OKR-specific concept may enter the workspace schema or code.

---

## Current state vs this doc

This integration is **not built yet** — by design. The workspace currently runs
in **no-login test mode** (a fixed staging identity) so we can build and polish
the product first. This document is the target for **Phase 3–4** of
[`ROADMAP.md`](./ROADMAP.md).

When implementing:

1. Workspace: add `/sso` route + session; introduce `tenants` table; replace the
   no-login fallbacks (`getCurrentUser` / `getAuthUserId` / `liveblocks-auth`).
2. OKR: add a "Workspace" nav action that mints the token and redirects.
3. Migrate AI Labs data into the workspace DB (Phase 5).
