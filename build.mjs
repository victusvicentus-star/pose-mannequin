import { build } from 'esbuild';
await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['safari15', 'chrome100'],
  outfile: 'app.js',
  legalComments: 'none',
});
console.log('built app.js');
