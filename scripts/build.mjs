import { build } from 'esbuild';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
const options = {
  platform: 'browser',
  bundle: true,
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
};
for (const name of ['index', 'aep-reader']) {
  const entryPoints = ['src/' + name + '.ts'];
  for (const format of ['esm', 'cjs']) {
    const ext = format === 'esm' ? '.js' : '.cjs';
    await build({ ...options, format, entryPoints, outfile: 'dist/' + name + ext });
  }
}
await build({
  ...options,
  format: 'iife',
  globalName: 'AepKit',
  entryPoints: ['src/index.ts'],
  outfile: 'dist/aep-kit.global.js',
});
for (const stem of ['index', 'aep', 'aep-reader', 'geometry']) {
  const d = readFileSync('dist/' + stem + '.d.ts', 'utf8');
  writeFileSync('dist/' + stem + '.d.cts', d.replaceAll(".js'", ".cjs'"));
}
rmSync('dist/shells.d.ts', { force: true });
