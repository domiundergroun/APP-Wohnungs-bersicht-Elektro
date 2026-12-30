import { build } from 'esbuild'; import fs from 'node:fs';
const out = '../app/src/main/assets/www'; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
await build({ entryPoints: ['src/main.js', 'src/style.css'], bundle: true, minify: true, format: 'iife', target: 'chrome90', outdir: out, loader: { '.woff2': 'file', '.woff': 'empty', '.svg': 'text' }, assetNames: '[name]' });
fs.copyFileSync('src/index.html', out + '/index.html');
