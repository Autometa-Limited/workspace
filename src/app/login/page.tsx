"use client";

import { useState } from "react";
import { LayoutGrid } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { StitchedBorder } from "@/components/ui/stitched-border";

// Google "G" mark — keeps the sign-in button recognisable without pulling in an
// icon dependency. Colours are Google's brand palette (fixed, not themed).
function GoogleMark({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5h-1.9V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8a12 12 0 1 1 0-24c3 0 5.8 1.1 7.9 3l5.7-5.7A20 20 0 1 0 24 44c11 0 20-8 20-20 0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8A12 12 0 0 1 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7A20 20 0 0 0 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A12 12 0 0 1 12.7 28l-6.6 5.1A20 20 0 0 0 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C41 36.5 44 31 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

// Self-serve Google sign-in. The no-login staging path still works — this adds
// signing in as a real user via Supabase Auth's Google provider.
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
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-10">
      {/* "Stamp" card: a framed panel with a stitched/perforated edge (same
          stitch the home illustration + untitled cards use). */}
      <div className="relative w-full max-w-sm rounded-2xl bg-card p-8 shadow-sm sm:p-10">
        <StitchedBorder className="text-foreground/20" rx={6} />
        <div className="relative flex flex-col items-center gap-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-foreground text-background">
            <LayoutGrid className="h-7 w-7" />
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">Workspace</h1>
            <p className="text-sm text-muted-foreground">
              Your all-in-one workspace — sign in to continue.
            </p>
          </div>

          <Button
            onClick={signIn}
            disabled={loading}
            size="lg"
            variant="outline"
            className="w-full gap-2.5"
          >
            {loading ? (
              "Redirecting…"
            ) : (
              <>
                <GoogleMark className="h-5 w-5" />
                Continue with Google
              </>
            )}
          </Button>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <p className="text-[11px] leading-relaxed text-muted-foreground/70">
            New here? Signing in sets up your workspace automatically.
          </p>
        </div>
      </div>
    </div>
  );
}
