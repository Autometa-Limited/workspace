export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-3xl font-semibold">Workspace</h1>
      <p className="text-muted-foreground max-w-md text-center">
        Multi-tenant Notion-style workspace — docs, databases, and a collaborative
        block editor. Extracted from the Autometa OKR system into its own product.
      </p>
      <p className="text-sm text-muted-foreground">
        Phase 1 — code lift in progress. See <code>src/lib/workspace/BOUNDARY.md</code>.
      </p>
    </main>
  );
}
