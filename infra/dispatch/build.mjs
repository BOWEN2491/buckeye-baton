// Bundles the scheduled dispatch Lambda into infra/dispatch/.build (git-ignored) for `sam deploy`.
// Only the handler's import graph is bundled; no Next.js, no PGlite, no local files or secrets.
import { build } from 'esbuild';
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '.build');
await rm(out, { recursive: true, force: true });
await build({
  entryPoints: [path.join(here, '../../src/server/dispatch-handler.ts')],
  outfile: path.join(out, 'dispatch-handler.js'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: true,
  external: ['@electric-sql/pglite', 'pg-native'],
  logLevel: 'info',
});
