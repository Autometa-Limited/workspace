// Test stub. The real `server-only` package throws when imported outside a
// React Server Component bundle, which breaks Vitest (node env) for any module
// that transitively imports a server-only file (e.g. src/lib/realtime/broadcast).
// vitest.config aliases "server-only" to this empty module so those imports
// resolve to a no-op in tests while the production guard stays intact.
export {};
