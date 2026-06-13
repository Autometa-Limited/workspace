-- Per-user home-illustration preference for the workspace home hero.
--
-- Stored alongside the existing per-user theme in user_workspace_preferences
-- (one row per Supabase auth user). NULL = "auto" (use the context default:
-- the solo illustration when the user has no teamspace, the team illustration
-- otherwise).
--
-- Shape of the JSON value:
--   { "mode": "auto" }                          -- context default
--   { "mode": "hidden" }                        -- show no illustration
--   { "mode": "custom", "url": "https://..." }  -- user-uploaded image
--
-- Run this on the workspace database (currently shared staging).

alter table public.user_workspace_preferences
  add column if not exists home_illustration jsonb;

comment on column public.user_workspace_preferences.home_illustration is
  'Home hero illustration choice: {mode: auto|hidden|custom, url?}. NULL = auto.';
