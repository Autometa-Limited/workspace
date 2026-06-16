"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { SignOut } from "@phosphor-icons/react/dist/csr/SignOut";
import { SignIn } from "@phosphor-icons/react/dist/csr/SignIn";

// Account row for the workspace sidebar. Shows the signed-in user's email with
// a Sign out button, or a Sign in link when there's no Supabase session (the
// no-login staging case). Additive — doesn't change who getCurrentUser resolves.
export function WorkspaceAccount() {
  const router = useRouter();
  // undefined = still checking; null = no session; string = signed-in email.
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth
      .getUser()
      .then(({ data }) => setEmail(data.user?.email ?? null))
      .catch(() => setEmail(null));
  }, []);

  const signOut = async () => {
    setBusy(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  if (email === undefined) return null;

  if (!email) {
    return (
      <Link
        href="/login"
        className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-muted"
      >
        <SignIn className="h-4 w-4 text-muted-foreground" />
        Sign in
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-2 rounded px-2 py-1.5">
      <div
        className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
        title={email}
      >
        {email}
      </div>
      <button
        type="button"
        onClick={signOut}
        disabled={busy}
        title="Sign out"
        aria-label="Sign out"
        className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <SignOut className="h-4 w-4" />
      </button>
    </div>
  );
}
