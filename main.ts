// Token Launch Radar — entrypoint (Node 22, standard library only).
//
// Runs the radar over a sealed DefiLlama snapshot: each pre-token protocol
// is scored with the model in lib/model.ts, the ranked board and the
// dashboard data script are written out, this repo's dashboard/ and
// screenshots/ are copied into the output directory, and dossier.json is
// finished last through the vendored make.fun library, which the judge reads.
//
// The dashboard is a static page with no framework and no network access:
// dashboard/index.html, dashboard/app.css and dashboard/app.js read the
// data.js this program writes from the same board.
//
// Outside the grader's container, set MAKEFUN_OUTPUT_DIR to stand in for
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { writeFileSync, readFileSync, copyFileSync } from 'node:fs';
import { mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

// Caps the grader enforces (reference/gate.json): the text cap shapes the
// dossier's bytes, the rest refuse outright.
const DOSSIER_TEXT_LIMIT = 65_536;
const SHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// Reads `--name <value>` (or `--name=<value>`) from the arguments, else the fallback.
function flag(name: string, fallback: string): string {
  const argv = process.argv;
  const spaced = argv.indexOf(`--${name}`);
  if (spaced >= 0 && spaced + 1 < argv.length) return argv[spaced + 1]!;
  const joined = argv.find((a) => a.startsWith(`--${name}=`));
  if (joined !== undefined) return joined.slice(name.length + 3);
  return fallback;
}

const inputOpt = flag('input', '/input');
const snapshotPath = inputOpt.endsWith('.json') ? inputOpt : join(inputOpt, 'snapshot.json');
if (!existsSync(snapshotPath)) {
  process.stderr.write(`token radar: cannot find a snapshot at ${snapshotPath}; pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const outDir = flag('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snap = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const { board: ranked, radar: model } = buildRadar(snap);
const problem = boardIssue(ranked, snap);
if (problem !== null) {
  process.stderr.write(`token radar: the model produced a board the gate rejects: ${problem}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: ranked })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(model));

// Copies one directory's regular files into `to`, skipping dot-names.
function copyDirFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const names: string[] = [];
  for (const entry of readdirSync(from)) {
    if (entry.startsWith('.')) continue;
    const full = join(from, entry);
    if (!statSync(full).isFile()) continue;
    copyFileSync(full, join(to, entry));
    names.push(entry);
  }
  return names;
}

copyDirFiles(join(rootDir, 'dashboard'), join(outDir, 'dashboard'));
const shots = copyDirFiles(join(rootDir, 'screenshots'), join(outDir, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}; hand in 3: the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const shot of shots) {
  if (!SHOT_NAME.test(shot)) {
    process.stderr.write(`token radar: screenshots/${shot}: names use letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier goes last: the scorer rebuilds it from this output directory and compares bytes.
writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, { text_max_bytes: DOSSIER_TEXT_LIMIT, screenshots: SHOT_LIMITS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: scored ${snap.protocols.length} protocols, ${snap.watchlist.length} on the watchlist, ${ranked.length} rows (${model.early_size} early, ${model.live_size} live set aside)\n` +
    `token radar: wrote ${join(outDir, 'board.json')}, ${join(outDir, 'data.js')}, ${join(outDir, 'dashboard')} (3 files), ${join(outDir, 'screenshots')} (${shots.length} images) and ${join(outDir, 'dossier.json')}\n`,
);
