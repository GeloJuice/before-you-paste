import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...files(path));
    else out.push(path);
  }
  return out;
}

describe('no network in the app', () => {
  it('does not call fetch, websockets, or analytics', () => {
    const paths = [
      ...files('src'),
      ...files('packages').filter((path) => !path.includes(`${join('packages', 'cli', 'dist')}`)),
      ...files('extension').filter(
        (path) => !path.includes(`${join('extension', 'dist')}`) && !path.includes(`${join('extension', 'tests')}`),
      ),
      'index.html',
    ].filter((path) => /\.(ts|tsx|css|html|svg|json|mjs)$/.test(path));
    const banned = [/fetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /sendBeacon/, /google-analytics/, /gtag\s*\(/];
    for (const path of paths) {
      const text = readFileSync(path, 'utf8');
      for (const pattern of banned) {
        expect(pattern.test(text), `${path} matches ${pattern}`).toBe(false);
      }
    }
  });
});
