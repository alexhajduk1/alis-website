#!/usr/bin/env node
/**
 * Pełna kontrola jakości: zrzuty i układ, interakcje + dostępność (axe), wydajność.
 * Wymaga działającego serwera:  npm run preview   (lub npm run dev)
 * Użycie: npm run qa [-- url]
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const url = process.argv[2] || 'http://127.0.0.1:8080/';

let failed = false;
for (const [script, args] of [
  ['shoot.mjs', [url]],
  ['interact.mjs', [url]],
  ['perf.mjs', [url]],
]) {
  console.log(`\n### ${script}`);
  const r = spawnSync(process.execPath, [path.join(dir, script), ...args], { stdio: 'inherit' });
  if (r.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
