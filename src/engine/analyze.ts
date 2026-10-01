import { detectShell } from './detect';
import { deobfuscate } from './deobfuscate';
import { explainScript, summaryFromPieces } from './explain';
import { evaluateRules } from './rules';
import { commandName, snippet } from './text';
import { iterCommands, parseScript, type ParsedScript } from './tokenize';
import {
  SEVERITY_RANK,
  SHELL_LABEL,
  VERDICT_LABEL,
  type Analysis,
  type DeobfuscationLayer,
  type Finding,
  type ShellKind,
  type VerdictId,
} from './types';

export interface AnalyzeOptions {
  shell?: ShellKind | 'auto';
}

const MAX_INPUT = 50_000;

function dedupeFindings(findings: Finding[]): Finding[] {
  const map = new Map<string, Finding>();
  for (const item of findings) {
    const prev = map.get(item.id);
    if (!prev || SEVERITY_RANK[item.severity] > SEVERITY_RANK[prev.severity]) map.set(item.id, item);
  }
  return [...map.values()].sort(
    (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || a.id.localeCompare(b.id),
  );
}

function verdictFor(findings: Finding[]): VerdictId {
  if (findings.length === 0) return 'safe';
  const max = Math.max(...findings.map((f) => SEVERITY_RANK[f.severity]));
  if (max >= 4) return 'do-not-run';
  if (max === 3) return 'dangerous';
  return 'caution';
}

function verdictSummary(verdict: VerdictId, findings: Finding[]): string {
  const why = findings[0]?.why;
  switch (verdict) {
    case 'safe':
      return 'This looks like an everyday command. It does not match the scam or damage patterns this tool knows about. Only run it if you were already planning to.';
    case 'caution':
      return why
        ? `This is not a known malware one-liner, but read this before you run it. ${why}`
        : 'This is not a known malware one-liner, but part of it deserves a look before you run it.';
    case 'dangerous':
      return why
        ? `Do not run this unless you wrote it yourself and you understand every part. ${why}`
        : 'Do not run this unless you wrote it yourself and you understand every part.';
    case 'do-not-run':
      return why
        ? `Do not paste this into Terminal, PowerShell, or the Run box. ${why} If a website told you to run it, close that website.`
        : 'Do not paste this into Terminal, PowerShell, or the Run box. If a website told you to run it, close that website.';
  }
}

interface InlineScript {
  text: string;
  shell: ShellKind;
}

function extractDoShell(source: string): string | null {
  const match =
    source.match(/do shell script\s+"([^"]+)"/i) || source.match(/do shell script\s+'([^']+)'/i);
  return match ? match[1] : null;
}

function extractInline(script: ParsedScript): InlineScript[] {
  const out: InlineScript[] = [];
  for (const cmd of iterCommands(script)) {
    const argv = cmd.argv;
    for (let i = 0; i < argv.length; i += 1) {
      const name = commandName(argv[i]);
      const rest = argv.slice(i + 1);
      if (name === 'powershell' || name === 'pwsh') {
        const idx = rest.findIndex((a) => /^-c(ommand)?$/i.test(a));
        if (idx >= 0 && rest[idx + 1]) out.push({ text: rest.slice(idx + 1).join(' '), shell: 'powershell' });
      } else if (name === 'cmd' || name === 'command') {
        const idx = rest.findIndex((a) => /^\/[ck]$/i.test(a));
        if (idx >= 0 && rest[idx + 1]) {
          const text = rest.slice(idx + 1).join(' ');
          out.push({ text, shell: detectShell(text).shell });
        }
      } else if (['bash', 'sh', 'zsh', 'dash', 'ksh'].includes(name)) {
        const idx = rest.findIndex((a) => a === '-c' || a === '-lc');
        if (idx >= 0 && rest[idx + 1]) out.push({ text: rest.slice(idx + 1).join(' '), shell: 'bash' });
      } else if (name === 'osascript') {
        for (let k = 0; k < argv.length; k += 1) {
          if (argv[k] === '-e' && argv[k + 1]) {
            const inner = extractDoShell(argv[k + 1]);
            if (inner) out.push({ text: inner, shell: 'bash' });
          }
        }
      }
    }
  }
  return out;
}

function expand(
  text: string,
  shell: ShellKind,
  depth: number,
  seen: Set<string>,
  scripts: ParsedScript[],
  layers: DeobfuscationLayer[],
): void {
  const key = `${shell}\0${text}`;
  if (depth > 5 || seen.has(key)) return;
  seen.add(key);
  const parsed = parseScript(text, shell);
  scripts.push(parsed);
  for (const sub of parsed.substitutions) {
    if (!sub.trim()) continue;
    expand(sub, detectShell(sub).shell, depth + 1, seen, scripts, layers);
  }
  for (const inline of extractInline(parsed)) {
    if (!inline.text.trim()) continue;
    const peeled = deobfuscate(inline.text);
    for (const item of peeled.layers) layers.push(item);
    expand(peeled.text, inline.shell, depth + 1, seen, scripts, layers);
  }
}

function emptyAnalysis(input: string): Analysis {
  return {
    input,
    empty: true,
    truncated: false,
    shell: 'bash',
    shellLabel: SHELL_LABEL.bash,
    shellReason: '',
    pieces: [],
    summary: '',
    layers: [],
    decoded: '',
    findings: [],
    verdict: 'safe',
    verdictLabel: VERDICT_LABEL.safe,
    verdictSummary: '',
  };
}

/**
 * Explain a command and rate how dangerous it is.
 * This function never runs the command and never contacts the network.
 */
export function analyze(input: string, options: AnalyzeOptions = {}): Analysis {
  if (!input.trim()) return emptyAnalysis(input);

  const truncated = input.length > MAX_INPUT;
  const original = input.slice(0, MAX_INPUT).replace(/\r\n/g, '\n');
  const peeled = deobfuscate(original);
  const guess =
    options.shell && options.shell !== 'auto'
      ? { shell: options.shell, reason: 'You chose how to read this command.' }
      : detectShell(`${original}\n${peeled.text}`);

  const scripts: ParsedScript[] = [];
  const layers = [...peeled.layers];
  expand(peeled.text, guess.shell, 0, new Set<string>(), scripts, layers);

  // Prefer the unwrapped command when the paste was only a launcher.
  const innerScripts = scripts.slice(1);
  const pieces = explainScript(innerScripts.length > 0 ? [...innerScripts, scripts[0]] : scripts);
  const findings = dedupeFindings(
    evaluateRules({
      original,
      decoded: peeled.text,
      layers,
      scripts,
    }),
  );
  const verdict = verdictFor(findings);
  const summary = summaryFromPieces(pieces, peeled.text.trim() !== original.trim());

  return {
    input,
    empty: false,
    truncated,
    shell: guess.shell,
    shellLabel: SHELL_LABEL[guess.shell],
    shellReason: guess.reason,
    pieces,
    summary,
    layers,
    decoded: peeled.text,
    findings,
    verdict,
    verdictLabel: VERDICT_LABEL[verdict],
    verdictSummary: truncated
      ? `${verdictSummary(verdict, findings)} Only the first ${MAX_INPUT} characters were checked.`
      : verdictSummary(verdict, findings),
  };
}

export function describeForTest(input: string): string {
  const result = analyze(input);
  return `${result.verdict} ${snippet(result.summary, 240)}`;
}
