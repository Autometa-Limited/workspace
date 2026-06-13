// One-off: vectorize the default line-art illustrations (Notioly) from their
// trimmed PNG sources into SVG, for crisp, theme-colorable defaults.
//
// Output SVGs are black shapes on a transparent background, so they double as
// CSS alpha masks (mask-image) over a bg-foreground fill — taking the active
// theme's colour at any size, no blur.
//
// Run:  node scripts/trace-illustrations.mjs
//
// potrace is a devDependency only; the generated SVGs are what ship.

import { promises as fs } from "node:fs";
import path from "node:path";
import { trace } from "potrace";

// Trimmed PNG sources live outside /public (not web-served); SVGs are written
// into /public to ship.
const SRC_DIR = path.join(process.cwd(), "scripts", "illustration-src");
const OUT_DIR = path.join(process.cwd(), "public", "illustrations");

const JOBS = [
  { src: "solo-src.png", out: "solo.svg" }, // #533 "Checking The Calendar"
  { src: "team-src.png", out: "team.svg" }, // #176 "Gestures"
];

const OPTS = {
  threshold: 190, // pixels darker than this become ink
  turdSize: 40, // drop specks (leftover card-border noise)
  optTolerance: 0.4, // curve-fit smoothness
  color: "#000", // black shapes → usable as an alpha mask
  background: "transparent",
};

function traceAsync(file) {
  return new Promise((resolve, reject) => {
    trace(file, OPTS, (err, svg) => (err ? reject(err) : resolve(svg)));
  });
}

for (const { src, out } of JOBS) {
  const svg = await traceAsync(path.join(SRC_DIR, src));
  await fs.writeFile(path.join(OUT_DIR, out), svg, "utf8");
  console.log(`traced ${src} -> ${out} (${svg.length} bytes)`);
}
