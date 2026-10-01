import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const extension = path.join(root, 'extension');
const out = path.join(extension, 'dist');
const engine = path.join(root, 'packages', 'engine', 'src', 'index.ts');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });

const scripts = ['content', 'page-hook', 'background', 'report'];
await Promise.all(
  scripts.map((name) =>
    esbuild.build({
      entryPoints: [path.join(extension, 'src', `${name}.ts`)],
      bundle: true,
      format: 'iife',
      outfile: path.join(out, `${name}.js`),
      target: ['chrome120', 'firefox128'],
      legalComments: 'none',
      banner: { js: '/* Before You Paste — local only, no network calls. */' },
      alias: {
        '@before-you-paste/engine': engine,
      },
      logLevel: 'warning',
    }),
  ),
);

fs.copyFileSync(path.join(extension, 'manifest.json'), path.join(out, 'manifest.json'));
fs.copyFileSync(path.join(extension, 'report.html'), path.join(out, 'report.html'));
for (const name of fs.readdirSync(path.join(extension, 'icons'))) {
  if (!name.endsWith('.png')) continue;
  fs.copyFileSync(path.join(extension, 'icons', name), path.join(out, 'icons', name));
}
