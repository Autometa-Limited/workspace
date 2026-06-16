"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

// Phase 1 (additive) of self-serve Google sign-in. The no-login staging path
// still works — this just adds the ability to sign in as a real user via
// Supabase Auth's Google provider (same identity model as OKR). Provisioning
// of a new org/person on first sign-in lands in Phase 2 (the /auth/callback).
export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async () => {
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=/workspace`,
      },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
    }
    // On success the browser is redirected to Google — no further work here.
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-4">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-2xl font-semibold">Workspace</h1>
        <p className="text-sm text-muted-foreground">
          Sign in to your workspace
        </p>
      </div>
      <Button onClick={signIn} disabled={loading} className="w-72">
        {loading ? "Redirecting…" : "Continue with Google"}
      </Button>
      {error && (
        <p className="max-w-xs text-center text-xs text-destructive">{error}</p>
      )}
    </div>
  );
}
