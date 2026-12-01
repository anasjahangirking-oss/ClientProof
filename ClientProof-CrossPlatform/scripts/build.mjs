import { cp, mkdir, rm } from 'node:fs/promises';
import { build } from 'esbuild';

const source = new URL('../www/', import.meta.url);
const output = new URL('../dist/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });
await build({
  entryPoints: [new URL('../www/app.js', import.meta.url).pathname],
  outfile: new URL('../dist/app.js', import.meta.url).pathname,
  bundle: true,
  minify: true,
  platform: 'browser',
  target: ['es2020'],
  format: 'iife'
});
console.log('ClientProof web assets copied to dist/.');
