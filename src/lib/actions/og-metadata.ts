"use server";

// OG/Twitter/meta-tag fetcher for the web bookmark block.
//
// Called server-side so we sidestep browser CORS — most marketing pages
// don't set `Access-Control-Allow-Origin`, so a client fetch would fail
// on half the internet.

export interface UrlMetadata {
  url: string;
  title: string;
  description: string;
  image: string;
  siteName: string;
}

// Decode HTML entities that commonly appear in meta tag content.
// Regex source: named entities limited to the ones that actually show up
// in og:title / og:description — no need to pull an entity library.
function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) =>
      String.fromCharCode(parseInt(n, 16)),
    )
    .trim();
}

// Match <meta ... property|name="X" ... content="Y"> in either order.
// Uses non-greedy capture, survives single OR double quotes, survives
// extra attributes in between.
function extractMeta(html: string, key: string): string | null {
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']`,
      "i",
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`,
      "i",
    ),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) return decodeEntities(m[1]);
  }
  return null;
}

function extractTitle(html: string): string | null {
  const m = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return m && m[1] ? decodeEntities(m[1]) : null;
}

function absoluteUrl(maybeUrl: string, base: string): string {
  try {
    return new URL(maybeUrl, base).toString();
  } catch {
    return "";
  }
}

export async function fetchUrlMetadata(
  rawUrl: string,
): Promise<UrlMetadata | null> {
  // Normalize and validate — SSRF guard too: only allow http(s), no
  // localhost / private address bypasses via the URL parser.
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    // 172.16.0.0 – 172.31.255.255
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
  ) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(parsed.toString(), {
      method: "GET",
      signal: controller.signal,
      redirect: "follow",
      // A realistic User-Agent — many sites return a simplified bot page
      // or 403 to unknown clients.
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; Autometa-OG-Bot/1.0; +https://autometa.dev)",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });
    clearTimeout(timer);

    if (!res.ok) return null;

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) {
      // Non-HTML URL: still surface a usable card so the user isn't stuck.
      return {
        url: parsed.toString(),
        title: parsed.hostname,
        description: "",
        image: "",
        siteName: parsed.hostname,
      };
    }

    // Cap the body size — some sites return megabytes of HTML and we only
    // need the head.
    const reader = res.body?.getReader();
    if (!reader) return null;
    let html = "";
    const decoder = new TextDecoder();
    let total = 0;
    const MAX = 500_000;
    while (total < MAX) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      html += decoder.decode(value, { stream: true });
      if (html.includes("</head>")) break;
    }
    reader.cancel().catch(() => {});

    const base = parsed.toString();
    const ogTitle = extractMeta(html, "og:title");
    const twTitle = extractMeta(html, "twitter:title");
    const pageTitle = extractTitle(html);
    const ogDesc = extractMeta(html, "og:description");
    const twDesc = extractMeta(html, "twitter:description");
    const metaDesc = extractMeta(html, "description");
    const ogImage = extractMeta(html, "og:image");
    const twImage = extractMeta(html, "twitter:image");
    const ogSite = extractMeta(html, "og:site_name");

    return {
      url: parsed.toString(),
      title: ogTitle || twTitle || pageTitle || parsed.hostname,
      description: ogDesc || twDesc || metaDesc || "",
      image: ogImage
        ? absoluteUrl(ogImage, base)
        : twImage
          ? absoluteUrl(twImage, base)
          : "",
      siteName: ogSite || parsed.hostname,
    };
  } catch {
    return null;
  }
}
