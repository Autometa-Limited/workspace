import type { NextConfig } from "next";
import bundleAnalyzer from "@next/bundle-analyzer";

// Yjs + BlockNote both ship dual ESM/CJS entry points. Turbopack can
// pull each through different package consumers (@liveblocks/yjs,
// @blocknote/core, @blocknote/xl-multi-column, our direct import in
// block-editor.tsx) and end up with two distinct constructors for the
// same class — surfaces as the warning:
//   "Yjs was already imported. This breaks constructor checks…"
//   (yjs/yjs#438)
// or as "type X is not assignable to type X" build errors when
// @blocknote/xl-multi-column bundles its own copy of @blocknote/core.
//
// Fix: transpile the consumer packages through our module graph so
// every yjs / @blocknote/core import resolves to the same instance.
// transpilePackages is honored by both Turbopack (dev) and Webpack
// (prod build), and avoids absolute-path aliases (which Turbopack
// rejects).
const nextConfig: NextConfig = {
  transpilePackages: [
    "@liveblocks/yjs",
    "@blocknote/core",
    "@blocknote/xl-multi-column",
  ],
  // Serve the OAuth discovery documents at their RFC well-known paths. Next's
  // App Router ignores dot-folders, so map them to real route handlers. The
  // `:path*` variants cover clients that append the resource path per RFC 8414/9728.
  async rewrites() {
    return [
      {
        source: "/.well-known/oauth-authorization-server",
        destination: "/api/oauth/metadata/authorization-server",
      },
      {
        source: "/.well-known/oauth-authorization-server/:path*",
        destination: "/api/oauth/metadata/authorization-server",
      },
      {
        source: "/.well-known/oauth-protected-resource",
        destination: "/api/oauth/metadata/protected-resource",
      },
      {
        source: "/.well-known/oauth-protected-resource/:path*",
        destination: "/api/oauth/metadata/protected-resource",
      },
    ];
  },
  // Security headers on every response. These are the low-risk, non-breaking
  // ones (they don't restrict scripts/connections, so the editor, Liveblocks
  // realtime and Supabase keep working). They harden against clickjacking,
  // MIME-sniffing, referrer leakage, base-tag/plugin injection, and force HTTPS.
  //
  // NOTE: a full anti-XSS Content-Security-Policy (a scoped script-src/
  // connect-src allowlist, ideally nonce-based) is the real defence against the
  // "steal the auth cookie via injected JS" vector — but it must be tuned to
  // Supabase / Liveblocks / Google and tested, or it breaks the app. Tracked as
  // a follow-up; not enabled blindly here.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          // Low-risk CSP directives only: clickjacking + base-tag + plugin
          // hardening. Deliberately NO default-/script-/connect-src here so
          // nothing is blocked at runtime.
          {
            key: "Content-Security-Policy",
            value: "object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
          },
        ],
      },
    ];
  },
  // Enable gzip compression at the edge — typically a 60-70% size cut
  // on the JS/CSS bundles since they're mostly text.
  compress: true,
  experimental: {
    serverActions: {
      // Must cover the workspace-files storage bucket limit (50 MB). It was
      // 2 MB, so any image / PDF / video over 2 MB was rejected by the
      // server action BEFORE reaching storage — the upload silently hung on
      // "Loading…" even though the bucket would have accepted it.
      bodySizeLimit: "50mb",
    },
    // Inline critical CSS into <head> via critters; non-critical CSS
    // becomes async/loaded after first paint. Cuts the 455ms render-
    // blocking penalty Lighthouse flagged on the global Tailwind sheet.
    optimizeCss: true,
    // Tree-shake server-only icon and UI imports more aggressively so
    // we don't ship the entire icon set with every page.
    optimizePackageImports: [
      "lucide-react",
      "@phosphor-icons/react",
      "date-fns",
    ],
  },
};

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

export default withBundleAnalyzer(nextConfig);
