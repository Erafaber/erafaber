// Every variant of the box the study makes (lib/make-box.mjs): importing this file registers them all.
//   node blockchain/study/fuel/lib/variants.mjs [variant ...]     makes the variants named (all when none)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensure, variantNames } from './make-box.mjs';
import '../candidate.mjs';
import '../soft.mjs';
import '../resume.mjs';
import '../door.mjs';

export { ensure };
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : variantNames();
  for (const n of names) console.log(n + ': ' + path.relative(process.cwd(), ensure(n)));
}
