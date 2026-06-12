// GitHub-style tag colors: solid background + auto-contrast text.

const KNOWN: Record<string, string> = {
  bug: "#d73a4a",
  error: "#d73a4a",
  crash: "#d73a4a",
  critical: "#b60205",
  hotfix: "#b60205",
  urgent: "#e99695",
  blocker: "#b60205",
  feature: "#0075ca",
  enhancement: "#a2eeef",
  improvement: "#84b6eb",
  refactor: "#5319e7",
  "tech-debt": "#fbca04",
  techdebt: "#fbca04",
  design: "#d4c5f9",
  ui: "#d4c5f9",
  ux: "#d4c5f9",
  docs: "#0e8a16",
  documentation: "#0e8a16",
  research: "#fef2c0",
  spike: "#fef2c0",
  question: "#cc317c",
  duplicate: "#cfd3d7",
  invalid: "#e4e669",
  wontfix: "#ffffff",
  "good-first-issue": "#7057ff",
  "help-wanted": "#008672",
};

// Fallback palette (GitHub-ish) for unknown tags
const PALETTE = [
  "#0075ca",
  "#5319e7",
  "#0e8a16",
  "#d93f0b",
  "#fbca04",
  "#1d76db",
  "#b60205",
  "#5319e7",
  "#bfd4f2",
  "#c5def5",
  "#f9d0c4",
  "#bfdadc",
  "#fad8c7",
  "#d4c5f9",
];

function hash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
}

export function getTagColor(tag: string): {
  bg: string;
  border: string;
  fg: string;
} {
  const key = tag.toLowerCase().trim();
  const hex = KNOWN[key] ?? PALETTE[hash(key) % PALETTE.length];
  const { r, g, b } = hexToRgb(hex);
  return {
    bg: `rgba(${r}, ${g}, ${b}, 0.18)`,
    border: `rgba(${r}, ${g}, ${b}, 0.5)`,
    fg: hex,
  };
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const c = hex.replace("#", "");
  return {
    r: parseInt(c.substring(0, 2), 16),
    g: parseInt(c.substring(2, 4), 16),
    b: parseInt(c.substring(4, 6), 16),
  };
}
