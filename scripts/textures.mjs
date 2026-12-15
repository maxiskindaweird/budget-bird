// Paints the watercolour textures once, in Chromium's canvas (Playwright is already a dev
// dependency, so nothing new is installed). Output: greyscale-alpha WebP in docs/textures/,
// used as CSS mask-image and tinted by theme roles, so one set works in every theme.
//   npm run textures
// Blots use layered, recursively deformed polygons at low alpha (soft watercolour edges),
// with a little edge pooling and granulation. Seeded, so reruns give the same files.
import { chromium } from '@playwright/test';
import { mkdir, writeFile, readdir, stat, rm } from 'node:fs/promises';
import { join } from 'node:path';

const OUT = new URL('../docs/textures/', import.meta.url).pathname;

// Watercolour lives in three places in the Budget Bird theme: the selected tab's marker
// (blot-small), behind the empty-state bird (blot-round-1) and inside bar fills (tint).
const SPECS = [
  { name: 'blot-round-1', kind: 'blot', w: 360, h: 360, seed: 7, sx: 1.05, sy: 0.95 },
  { name: 'blot-small', kind: 'blot', w: 200, h: 140, seed: 5, sx: 1.45, sy: 0.95 },
  { name: 'tint', kind: 'tint', w: 384, h: 24, seed: 3 },
  { name: 'grain', kind: 'grain', w: 144, h: 144, seed: 17 },
];

function paint(spec) {
  /* Runs in the browser. */
  const { kind, w, h, seed } = spec;
  let t = seed >>> 0;
  const rand = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (kind === 'blot') {
    const cx = w / 2, cy = h / 2;
    const r = Math.min(w / spec.sx, h / spec.sy) * 0.3;
    let base = [];
    const n = 11;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      base.push([cx + Math.cos(a) * r * spec.sx, cy + Math.sin(a) * r * spec.sy, 0.25 + rand() * 0.6]);
    }
    const deform = (poly, depth, spread) => {
      for (let d = 0; d < depth; d++) {
        const next = [];
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length];
          next.push(a);
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const v = a[2] * spread;
          next.push([(a[0] + b[0]) / 2 + gauss() * len * v * 0.32, (a[1] + b[1]) / 2 + gauss() * len * v * 0.32, Math.min(1, a[2] * (0.75 + rand() * 0.5))]);
        }
        poly = next;
      }
      return poly;
    };
    const fill = (poly, alpha) => {
      ctx.beginPath();
      poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = `rgba(0,0,0,${alpha})`;
      ctx.fill();
    };
    base = deform(base, 3, 1);
    ctx.filter = 'blur(1.2px)';
    for (let g = 0; g < 3; g++) {
      const group = deform(base, 2, 0.8);
      for (let l = 0; l < 22; l++) fill(deform(group, 3, 0.7), 0.045);
    }
    // Edge pooling: pigment gathers at the drying edge.
    ctx.filter = 'blur(2.5px)';
    ctx.globalCompositeOperation = 'source-atop';
    for (let l = 0; l < 6; l++) {
      const p = deform(base, 3, 0.6);
      ctx.beginPath();
      p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.stroke();
    }
    // Blooms: lighter patches where wetter paint pushed pigment outwards.
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 6; k++) {
      const x = cx + (rand() - 0.5) * r * spec.sx * 1.2;
      const y = cy + (rand() - 0.5) * r * spec.sy * 1.2;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * (0.25 + rand() * 0.35));
      g.addColorStop(0, 'rgba(0,0,0,0.2)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // Granulation, normalisation (darkest pixel = full wash), greyscale alpha.
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  if (kind === 'grain') {
    // Tiling paper grain: value noise on a wrapped lattice plus fine speckle.
    const cell = 6, gw = w / cell, gh = h / cell;
    const lattice = Array.from({ length: gw * gh }, () => rand());
    const at = (x, y) => lattice[((y + gh) % gh) * gw + ((x + gw) % gw)];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = fx - x0, ty = fy - y0, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const v = (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
        const a = Math.max(0, Math.min(1, v * 0.6 + rand() * 0.4));
        const i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = 0;
        d[i + 3] = Math.round(a * 255);
      }
    }
  } else if (kind === 'tint') {
    // An even wash for bar fills that tiles left to right at its own shape: two octaves of
    // soft mottling, a little more pigment at the top and bottom edges (where a wash dries),
    // and fine granulation. No streaks, no hard marks; alpha stays roughly 0.15 to 0.85.
    const octave = (cw, ch) => {
      const gw = w / cw, gh = Math.ceil(h / ch) + 1;
      const lattice = Array.from({ length: gw * gh }, () => rand());
      const at = (x, y) => lattice[Math.min(gh - 1, y) * gw + ((x % gw) + gw) % gw];
      return (x, y) => {
        const fx = x / cw, fy = y / ch, x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = fx - x0, ty = fy - y0, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
      };
    };
    const broad = octave(64, 12), fine = octave(16, 6);
    for (let y = 0; y < h; y++) {
      const edge = Math.min(y + 0.5, h - y - 0.5);
      const pool = Math.exp(-edge / 2.2);
      for (let x = 0; x < w; x++) {
        const v = broad(x, y) * 0.65 + fine(x, y) * 0.35;
        const a = Math.max(0, Math.min(1, 0.16 + v * 0.34 + pool * 0.32 + (rand() - 0.5) * 0.1));
        const i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = 0;
        d[i + 3] = Math.round(a * 255);
      }
    }
  } else {
    let max = 0;
    for (let i = 3; i < d.length; i += 4) max = Math.max(max, d[i]);
    for (let i = 0; i < d.length; i += 4) {
      let a = d[i + 3] / max;
      if (a > 0) a *= 0.9 + rand() * 0.1; // granulation
      d[i] = d[i + 1] = d[i + 2] = 0;
      d[i + 3] = Math.round(Math.min(1, a) * 255);
    }
    // Make sure one pixel is fully opaque, so "darkest pixel" is exactly the wash colour.
    let best = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > d[best * 4 + 3]) best = (i - 3) / 4;
    d[best * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/webp', kind === 'grain' ? 0.5 : 0.7);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await mkdir(OUT, { recursive: true });
// Remove textures that are no longer painted, so nothing unused ships.
const keep = new Set(SPECS.map((x) => `${x.name}.webp`));
for (const f of await readdir(OUT)) if (f.endsWith('.webp') && !keep.has(f)) await rm(join(OUT, f));
for (const spec of SPECS) {
  const url = await page.evaluate(paint, spec);
  const bytes = Buffer.from(url.split(',')[1], 'base64');
  await writeFile(join(OUT, `${spec.name}.webp`), bytes);
}
await browser.close();

let total = 0;
for (const f of await readdir(OUT)) {
  const { size } = await stat(join(OUT, f));
  total += size;
  console.log(`${f.padEnd(18)} ${(size / 1024).toFixed(1)} KB`);
}
console.log(`total              ${(total / 1024).toFixed(1)} KB (limit 150 KB)`);
if (total > 150 * 1024) process.exit(1);
