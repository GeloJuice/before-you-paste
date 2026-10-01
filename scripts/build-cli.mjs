import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outfile = path.join(root, 'packages', 'cli', 'dist', 'cli.js');
fs.mkdirSync(path.dirname(outfile), { recursive: true });

await esbuild.build({
  entryPoints: [path.join(root, 'packages', 'cli', 'src', 'cli.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  target: 'node20',
  legalComments: 'none',
  banner: { js: '#!/usr/bin/env node\n/* Before You Paste — local only. The command is not executed. */' },
  alias: {
    '@before-you-paste/engine': path.join(root, 'packages', 'engine', 'src', 'index.ts'),
  },
  logLevel: 'warning',
});

fs.chmodSync(outfile, 0o755);
