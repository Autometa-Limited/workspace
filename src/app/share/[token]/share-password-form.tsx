"use client";

/**
 * Password gate for a protected public share link. Posts the password to
 * the `unlockSharedLink` server action, which verifies it (scrypt) and,
 * on success, sets an httpOnly cookie scoped to /share/<token>. We then
 * refresh so the server component re-renders the unlocked page.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "@phosphor-icons/react/dist/csr/Lock";
import { unlockSharedLink } from "@/lib/actions/page-share-links";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function SharePasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () => {
    if (!password) return;
    setError(null);
    startTransition(async () => {
      const res = await unlockSharedLink(token, password);
      if (res.ok) {
        router.refresh();
      } else {
        setError(res.error ?? "Wrong password");
      }
    });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 px-4">
      <div className="w-full max-w-sm rounded-xl border bg-background p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-foreground">
          <Lock className="h-5 w-5 text-muted-foreground" />
          <h1 className="text-base font-semibold">This page is protected</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Enter the password to view this shared page.
        </p>
        <Input
          type="password"
          value={password}
          autoFocus
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder="Password"
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button
          onClick={submit}
          disabled={pending || !password}
          className="w-full"
        >
          {pending ? "Checking…" : "Unlock"}
        </Button>
      </div>
    </div>
  );
}
