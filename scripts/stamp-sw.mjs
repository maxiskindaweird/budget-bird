// Writes the precache list and a content-hash version into docs/sw.js, so every change
// to the app reaches installed copies. Run after editing anything in docs/: npm run stamp
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = fileURLToPath(new URL('../docs/', import.meta.url));
const SKIP = new Set(['sw.js', '.nojekyll', '.DS_Store']);

async function walk(dir) {
  const out = [];
  for (const d of await readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(d.name)) continue;
    const p = join(dir, d.name);
    if (d.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

export async function expected() {
  const files = (await walk(docs)).map((p) => relative(docs, p).split('\\').join('/')).sort();
  const hash = createHash('sha256');
  for (const f of files) {
    hash.update(f);
    hash.update(await readFile(join(docs, f)));
  }
  const list = ['./', ...files.map((f) => `./${f}`)];
  return { version: `budgetbird-${hash.digest('hex').slice(0, 10)}`, list };
}

export function stampText(src, { version, list }) {
  return src
    .replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`)
    .replace(/const FILES = \[[\s\S]*?\];/, `const FILES = [\n${list.map((f) => `  '${f}',`).join('\n')}\n];`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const swPath = join(docs, 'sw.js');
  const src = await readFile(swPath, 'utf8');
  const next = stampText(src, await expected());
  if (next !== src) await writeFile(swPath, next);
  console.log(next === src ? 'sw.js already current' : 'sw.js stamped');
}
