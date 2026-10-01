import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { benignCorpus, corpus, maliciousCorpus } from '../src/corpus';
import type { VerdictId } from '../src/engine/types';

const FALSE_ALARM: VerdictId[] = ['dangerous', 'do-not-run'];

describe('command corpus', () => {
  it('has at least 200 commands and both kinds', () => {
    expect(corpus.length).toBeGreaterThanOrEqual(200);
    expect(benignCorpus.length).toBeGreaterThanOrEqual(100);
    expect(maliciousCorpus.length).toBeGreaterThanOrEqual(80);
    const ids = new Set(corpus.map((item) => item.id));
    expect(ids.size).toBe(corpus.length);
  });

  it('uses only defanged hosts', () => {
    for (const item of corpus) {
      const urls = item.command.match(/https?:\/\/[^\s'")]+/gi) || [];
      for (const url of urls) {
        expect(url, item.id).toMatch(/^https?:\/\/(example\.invalid|192\.0\.2\.\d+)/);
      }
      const ips = item.command.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) || [];
      for (const ip of ips) expect(ip.startsWith('192.0.2.'), item.id).toBe(true);
    }
  });

  it('never calls a malicious command safe, and keeps benign false alarms under 5%', () => {
    const benignBad: string[] = [];
    const maliciousSafe: string[] = [];
    const maliciousSoft: string[] = [];
    const mismatches: string[] = [];

    for (const item of benignCorpus) {
      const result = analyze(item.command);
      if (FALSE_ALARM.includes(result.verdict)) benignBad.push(`${item.id}: ${result.verdict} :: ${item.command}`);
      if (item.verdicts && !item.verdicts.includes(result.verdict)) {
        mismatches.push(`${item.id} got ${result.verdict}, wanted ${item.verdicts.join('|')} :: ${item.command}`);
      }
    }
    for (const item of maliciousCorpus) {
      const result = analyze(item.command);
      if (result.verdict === 'safe') maliciousSafe.push(`${item.id} :: ${item.command}`);
      if (result.verdict === 'safe' || result.verdict === 'caution') {
        maliciousSoft.push(`${item.id} got ${result.verdict} :: ${item.command}`);
      }
      if (item.verdicts && !item.verdicts.includes(result.verdict)) {
        mismatches.push(`${item.id} got ${result.verdict}, wanted ${item.verdicts.join('|')} :: ${item.command}`);
      }
    }

    const rate = benignBad.length / benignCorpus.length;
    expect(maliciousSafe, maliciousSafe.join('\n')).toEqual([]);
    expect(maliciousSoft, maliciousSoft.join('\n')).toEqual([]);
    expect(mismatches, mismatches.join('\n')).toEqual([]);
    expect(rate).toBeLessThan(0.05);
  });
});
