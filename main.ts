// EMBER vs TIDE — the hand-in program for make.fun's
// "Make the best soccer game" bounty (Node 22, standard library only).
//
// The game lives in game/ beside this file: plain static files a desktop
// browser loads offline (game/index.html plus its ES modules — no library,
// no network request). This program hands it in: it copies game/ and
// screenshots/ into the output directory and writes dossier.json, the
// summary the judge reads, using the vendored make.fun library.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

// The caps buildDossier checks the entry against (from the scorer's
// reference/gate.json): at most 4 screenshots of 256 KiB each, at most
// 993 files and 48 MiB under game/, and no game/ path over 1000 bytes.
// text_max_bytes is the only cap that shapes dossier.json's own bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first thing it refuses; list every
  // refusal so a local run (above) shows what to fix, then exit 1.
  console.error(refusalReport(outDir, caps, err));
  process.exitCode = 1;
}

// ---- why the hand-in failed, in full ----
// buildDossier refuses at the first problem it meets. When it does,
// walk the same ground ourselves and print every refusal, so the
// builder sees them all at once instead of one at a time.

function refusals(out: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const gameDir = join(out, 'game');
  const shotsDir = join(out, 'screenshots');

  const entries = (path: string, label: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${label} cannot be read`);
      return [];
    }
  };

  // game/: walk the whole tree the way buildDossier does.
  const files: { path: string; bytes: number }[] = [];
  const dirs: string[] = [];
  let count = 0;
  const walk = (dir: string, rel: string) => {
    for (const e of entries(dir, rel === '' ? 'game/' : `game/${rel}/`)) {
      const p = rel === '' ? e.name : `${rel}/${e.name}`;
      const pathBytes = Buffer.byteLength(p);
      const maxPath = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
      if (pathBytes > maxPath) {
        found.push(`dossier cap: game/${p} is a path of ${n(pathBytes)} bytes (max ${n(maxPath)})`);
      }
      count++;
      const st = lstatSync(join(gameDir, p));
      if (st.isDirectory()) {
        dirs.push(p);
        walk(join(gameDir, p), p);
      } else if (st.isFile()) {
        files.push({ path: p, bytes: st.size });
      } else {
        found.push(`dossier: game/${p} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
    }
  };
  try {
    if (!lstatSync(gameDir).isDirectory()) throw new Error('not a directory');
    walk(gameDir, '');
  } catch {
    found.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
  }
  const maxFiles = caps.game_max_files ?? Infinity;
  if (count > maxFiles) {
    found.push(`dossier cap: game/ has ${n(count)} files and directories (max ${n(maxFiles)})`);
  }
  const total = files.reduce((s, f) => s + f.bytes, 0);
  const maxBytes = caps.game_max_bytes ?? Infinity;
  if (total > maxBytes) {
    const biggest = [...files]
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 3)
      .map((f) => `game/${f.path} (${n(f.bytes)} bytes)`);
    found.push(`dossier cap: game/'s files come to ${n(total)} bytes (max ${n(maxBytes)}); the largest: ${biggest.join(', ')}`);
  }
  const index = files.find((f) => f.path === 'index.html');
  if (dirs.includes('index.html')) {
    found.push('dossier: game/index.html is a directory, not the page');
  } else if (!index) {
    found.push(`dossier: game/index.html is missing (the page a browser opens, at game/'s root)`);
  } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
    found.push(`dossier cap: game/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: plain files, name order, as buildDossier reads them.
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  const isDir = (p: string) => {
    try {
      return lstatSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  if (!isDir(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  } else {
    const shots = entries(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) {
      found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    }
    if (shots.length > maxShots) {
      found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    }
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      }
      const p = join(shotsDir, name);
      const bytes = lstatSync(p).size;
      if (bytes > maxShotBytes) {
        found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(p, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngMagic);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal found above, then buildDossier's own words. */
function refusalReport(out: string, caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = refusals(out, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below
    // still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
