# Workspace

Standalone, multi-tenant Notion-style workspace (docs · databases · block editor),
extracted from the Autometa OKR system into its own product.

> Status: repo scaffolding. The workspace feature is being lifted from
> `Autometa-Limited/v2okr` (see its `src/lib/workspace/BOUNDARY.md`). Code,
> schema, and storage move in Phase 1.

## Stack (target)

- Next.js + React
- Supabase (own multi-tenant database + auth)
- BlockNote + Liveblocks + Yjs (block editor + realtime collaboration)
- Tailwind CSS + shadcn/ui

## Tenancy

One multi-tenant database — each customer is an account (`org_id`), isolated by
RLS. Not a database-per-customer. Identity (account / user / group) is the
product's own; workspace rows reference it by UUID.
