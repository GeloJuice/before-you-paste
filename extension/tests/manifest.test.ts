import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'dist' || name === 'node_modules' || name === 'tests') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...files(path));
    else out.push(path);
  }
  return out;
}

describe('extension manifest', () => {
  const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8')) as {
    manifest_version: number;
    permissions?: string[];
    host_permissions?: string[];
    optional_permissions?: string[];
    content_security_policy?: { extension_pages?: string };
    content_scripts?: { matches: string[]; js: string[]; world?: string }[];
    background?: { service_worker?: string };
  };

  it('is Manifest V3 with only the clipboard write permission', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['clipboardWrite']);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.optional_permissions).toBeUndefined();
    expect(manifest.background?.service_worker).toBe('background.js');
    expect(manifest.content_security_policy?.extension_pages).not.toMatch(/https?:/);
    expect(manifest.content_security_policy?.extension_pages).not.toMatch(/unsafe-eval|wasm-unsafe-eval/);
  });

  it('injects a page hook and a content script on ordinary websites only', () => {
    const scripts = manifest.content_scripts ?? [];
    expect(scripts).toHaveLength(2);
    for (const script of scripts) {
      expect(script.matches).toEqual(['http://*/*', 'https://*/*']);
    }
    expect(scripts.some((script) => script.world === 'MAIN' && script.js.includes('page-hook.js'))).toBe(true);
    expect(scripts.some((script) => script.js.includes('content.js'))).toBe(true);
  });

  it('does not call the network from extension source', () => {
    const banned = [
      /fetch\s*\(/,
      /XMLHttpRequest/,
      /WebSocket/,
      /sendBeacon/,
      /https?:\/\/(?!example\.invalid\b)(?!\*\/)/,
    ];
    const paths = files('extension').filter((path) => /\.(ts|html|json|css)$/.test(path));
    expect(paths.length).toBeGreaterThan(3);
    for (const path of paths) {
      const text = readFileSync(path, 'utf8');
      for (const pattern of banned) {
        expect(pattern.test(text), `${path} matches ${pattern}`).toBe(false);
      }
    }
  });
});
