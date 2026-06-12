// Database "url" property values are user-typed and frequently arrive without
// a scheme (e.g. "www.abc.com"). Putting that straight into <a href=…>
// makes the browser resolve it as a relative path against the current page,
// so a click on www.abc.com from /org/<slug>/workspace/<id> goes to
// /org/<slug>/workspace/www.abc.com instead of leaving the app.
//
// Prepend https:// when the value clearly intends to be an external URL but
// has no scheme. Leave anything that already looks scheme-prefixed alone —
// http, https, mailto, tel, ftp, ws, file, blob, data — and leave path-like
// values starting with "/" or "#" alone too so we don't fight any genuine
// in-app anchor someone may have put in there.

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

export function normalizeExternalUrl(raw: unknown): string {
  if (raw == null) return "";
  const value = String(raw).trim();
  if (!value) return "";
  if (value.startsWith("/") || value.startsWith("#")) return value;
  if (SCHEME_RE.test(value)) return value;
  return `https://${value}`;
}
