/**
 * Email domain allowlist used by the Google sign-in callback to reject
 * sign-ins from outside the configured organisation domains before any
 * row touches the people table.
 *
 * Reads AUTH_ALLOWED_EMAIL_DOMAINS — a comma-separated list like
 * "autometa.dev,naxen.ai". Empty / unset list means **reject everyone**
 * (fail-closed), because an open allowlist would let any Google account
 * complete the OAuth dance and pollute auth.users with rejected rows.
 */

export function parseAllowedDomains(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter((d) => d.length > 0);
}

export function isAllowedEmail(
  email: string | null | undefined,
  allowedDomains: string[],
): boolean {
  if (!email) return false;
  if (allowedDomains.length === 0) return false;
  const at = email.lastIndexOf("@");
  if (at < 0 || at === email.length - 1) return false;
  const domain = email.slice(at + 1).toLowerCase();
  return allowedDomains.includes(domain);
}
