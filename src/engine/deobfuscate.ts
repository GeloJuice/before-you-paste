import type { DeobfuscationLayer } from './types';
import { bytesToUtf16Le, bytesToUtf8, decodeBase64 } from './text';

export interface Deobfuscation {
  text: string;
  layers: DeobfuscationLayer[];
}

const SHELL_KEYWORD =
  /\b(curl|wget|powershell|pwsh|iex|invoke-expression|bash|sh|chmod|mshta|certutil|bitsadmin|regsvr32|rundll32|msiexec|schtasks|webclient|downloadstring|invoke-webrequest|cmd|start-process)\b/i;

function layer(
  technique: string,
  title: string,
  before: string,
  after: string,
  detail: string,
): { after: string; layer: DeobfuscationLayer } {
  return {
    after,
    layer: { technique, title, before, after, detail },
  };
}

/** Decode base64 that we already know is meant to be a command, not a random token. */
function decodeText(b64: string, wide: boolean): string | null {
  const bytes = decodeBase64(b64);
  if (!bytes) return null;
  const text = wide ? bytesToUtf16Le(bytes) : bytesToUtf8(bytes);
  if (!text) return null;
  const trimmed = text.replace(/\0/g, '').trim();
  if (trimmed.length < 2 || !/[A-Za-z]/.test(trimmed)) return null;
  return trimmed;
}

function peelEncodedCommand(text: string): { after: string; layer: DeobfuscationLayer } | null {
  const re =
    /(?:powershell(?:\.exe)?|pwsh(?:\.exe)?)\b[\s\S]{0,260}?-(?:encodedcommand|enc|ec|e)\s+['"]?([A-Za-z0-9+/]{8,}={0,2})['"]?/i;
  const match = re.exec(text);
  if (!match || match.index === undefined) return null;
  const decoded = decodeText(match[1], true);
  if (!decoded) return null;
  const after = (text.slice(0, match.index) + decoded + text.slice(match.index + match[0].length)).trim();
  return layer(
    'powershell-encoded',
    'PowerShell hidden encoding',
    text,
    after,
    'PowerShell -EncodedCommand stores the real command as base64 in UTF-16, so the line you paste does not look like English. We decoded it. Nothing was run.',
  );
}

function peelFromBase64String(text: string): { after: string; layer: DeobfuscationLayer } | null {
  const re =
    /\[(?:System\.)?(?:Text\.)?Encoding\]::(UTF8|Unicode|ASCII)\.GetString\(\s*\[(?:System\.)?Convert\]::FromBase64String\(\s*['"]([A-Za-z0-9+/=\s]{8,})['"]\s*\)\s*\)/i;
  const match = re.exec(text);
  if (!match) return null;
  const wide = match[1].toLowerCase() === 'unicode';
  const decoded = decodeText(match[2], wide);
  if (!decoded) return null;
  const after = text.slice(0, match.index) + `'${decoded.replace(/'/g, '')}'` + text.slice(match.index + match[0].length);
  return layer(
    'from-base64',
    'Base64 hidden inside PowerShell',
    match[0],
    after,
    wide
      ? 'This builds a sentence from base64 UTF-16 text. We turned it back into readable letters. Nothing was run.'
      : 'This builds a sentence from base64 text. We turned it back into readable letters. Nothing was run.',
  );
}

function peelBase64Pipe(text: string): { after: string; layer: DeobfuscationLayer } | null {
  const re =
    /echo\s+(['"]?)([A-Za-z0-9+/=\s]{8,})\1\s*\|\s*(?:base64|openssl\s+base64)\s+(?:-d|-D|--decode)\b[\s\S]{0,40}?\|\s*(?:sudo\s+)?(sh|bash|zsh|dash|ksh|pwsh|powershell)\b/i;
  const match = re.exec(text);
  if (!match) return null;
  const decoded = decodeText(match[2].replace(/\s+/g, ''), false);
  if (!decoded) return null;
  const after = (text.slice(0, match.index) + decoded + text.slice(match.index + match[0].length)).trim();
  return layer(
    'base64-pipe',
    'Base64 piped into a shell',
    match[0],
    after,
    'This prints scrambled text, decodes it, and would send the result straight into a shell. We decoded it so you can read it. Nothing was run.',
  );
}

function peelStandaloneBase64(text: string): { after: string; layer: DeobfuscationLayer } | null {
  const re = /(?:^|[\s'"`=])([A-Za-z0-9+/]{24,}={0,2})(?=$|[\s'"`])/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const blob = match[1];
    // Skip blobs that are clearly part of an already-labeled encoded command flag's neighbor handled above.
    const decoded = decodeText(blob, false);
    if (!decoded || !SHELL_KEYWORD.test(decoded) || decoded.trim() === blob) continue;
    if (decoded.length < 8) continue;
    const at = match.index + match[0].indexOf(blob);
    const after = text.slice(0, at) + decoded + text.slice(at + blob.length);
    if (after === text) continue;
    return layer(
      'base64',
      'Base64 text',
      blob,
      after,
      'A block of base64 turned into readable text that looks like a command. We decoded that block only. Nothing was run.',
    );
  }
  return null;
}

function decodeHexEscapes(body: string): string {
  return body
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\([0-7]{3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)))
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\r/g, '\r')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');
}

function peelAnsiC(text: string): { after: string; layer: DeobfuscationLayer } | null {
  const re = /\$'([^']*)'/g;
  let changed = false;
  let decodedBits: string[] = [];
  const after = text.replace(re, (full, body: string) => {
    if (!/\\x[0-9a-fA-F]{2}|\\[0-7]{3}/.test(body)) return full;
    changed = true;
    const decoded = decodeHexEscapes(body);
    decodedBits.push(decoded);
    return decoded;
  });
  if (!changed) return null;
  return layer(
    'hex',
    'Hex codes hidden in quotes',
    text,
    after,
    `Dollar-quote text such as $'\\x63' is a way to spell letters as hex. It spells: ${decodedBits.join(' ').slice(0, 180)}. Nothing was run.`,
  );
}

function numbersToText(list: string): string | null {
  const parts = list.split(/[\s,]+/).filter(Boolean);
  if (parts.length < 4) return null;
  let out = '';
  for (const part of parts) {
    const n = part.toLowerCase().startsWith('0x') ? parseInt(part, 16) : Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 0x10ffff) return null;
    out += String.fromCharCode(n);
  }
  if (!mostlyLetters(out)) return null;
  return out;
}

function mostlyLetters(text: string): boolean {
  return /[A-Za-z]/.test(text) && [...text].every((ch) => ch === '\n' || ch === '\t' || (ch >= ' ' && ch <= '~'));
}

function peelCharCodes(text: string): { after: string; layer: DeobfuscationLayer } | null {
  let after = text;
  let spelled = '';

  after = after.replace(/\[char\[\]\]\s*@?\(\s*([0-9,\sxa-fA-F]+)\s*\)/gi, (full, list: string) => {
    const decoded = numbersToText(list);
    if (!decoded) return full;
    spelled = decoded;
    return `'${decoded.replace(/'/g, '')}'`;
  });

  after = after.replace(
    /(?:\[char\]\s*(?:0x[0-9a-fA-F]+|\d+)\s*\+\s*){3,}\[char\]\s*(?:0x[0-9a-fA-F]+|\d+)/gi,
    (full) => {
      const nums = [...full.matchAll(/\[char\]\s*(0x[0-9a-fA-F]+|\d+)/gi)].map((m) => m[1]);
      const decoded = numbersToText(nums.join(','));
      if (!decoded) return full;
      spelled = decoded;
      return `'${decoded.replace(/'/g, '')}'`;
    },
  );

  after = after.replace(/String\.fromCharCode\s*\(\s*([0-9,\s]+)\s*\)/g, (full, list: string) => {
    const decoded = numbersToText(list);
    if (!decoded) return full;
    spelled = decoded;
    return `'${decoded.replace(/'/g, '')}'`;
  });

  if (!spelled || after === text) return null;
  return layer(
    'char-code',
    'Letters spelled as character numbers',
    text,
    after,
    `Each number is a letter. Together they spell: ${spelled.slice(0, 180)}. Nothing was run.`,
  );
}

function peelConcat(text: string): { after: string; layer: DeobfuscationLayer } | null {
  let current = text;
  let joins = 0;
  const pair = /(['"])([^'"\\]*)\1\s*\+\s*(['"])([^'"\\]*)\3/g;
  for (let n = 0; n < 40; n += 1) {
    let hits = 0;
    current = current.replace(pair, (_m, _q1, a: string, _q2, b: string) => {
      hits += 1;
      return `'${a}${b}'`;
    });
    joins += hits;
    if (hits === 0) break;
  }

  const commaJoin =
    /(['"])([^'"]*)\1(?:\s*,\s*(['"])([^'"]*)\3)+\s*-join\s*(?:''|"")/gi;
  current = current.replace(commaJoin, (full) => {
    const parts = [...full.matchAll(/(['"])([^'"]*)\1/g)].map((m) => m[2]);
    if (parts.length < 2) return full;
    joins += parts.length - 1;
    return `'${parts.join('')}'`;
  });

  if (joins < 1 || current === text) return null;
  return layer(
    'concat',
    'A sentence glued together from pieces',
    text,
    current,
    'Separate quoted pieces were added together to hide a sentence. We joined them. Nothing was run.',
  );
}

function peelReverse(text: string): { after: string; layer: DeobfuscationLayer } | null {
  const echoRev =
    /echo\s+(['"])([\s\S]+?)\1\s*\|\s*rev\b(?:\s*\|\s*(?:sudo\s+)?(?:sh|bash|zsh|dash)\b)?/i;
  const echoMatch = echoRev.exec(text);
  if (echoMatch) {
    const reversed = [...echoMatch[2]].reverse().join('');
    const after = text.slice(0, echoMatch.index) + reversed + text.slice(echoMatch.index + echoMatch[0].length);
    return layer(
      'reverse',
      'Text written backwards',
      echoMatch[0],
      after,
      'The line sends backwards text through rev, which flips it. We flipped it back. Nothing was run.',
    );
  }

  const ps =
    /(['"])([^'"]+)\1\s*\[\s*-1\s*\.\.\s*-(\d+)\s*\]\s*-join\s*(?:''|"")| -join\s*\(\s*(['"])([^'"]+)\4\s*\[\s*-1\s*\.\.\s*-(\d+)\s*\]\s*\)/i;
  const psMatch = ps.exec(text);
  if (psMatch) {
    const raw = psMatch[2] || psMatch[5];
    const count = Number(psMatch[3] || psMatch[6]);
    if (raw && count >= raw.length) {
      const reversed = [...raw].reverse().join('');
      const after = text.slice(0, psMatch.index) + `'${reversed.replace(/'/g, '')}'` + text.slice(psMatch.index + psMatch[0].length);
      return layer(
        'reverse',
        'Text written backwards',
        psMatch[0],
        after,
        'PowerShell can walk a string from the end back to the start. We reversed it. Nothing was run.',
      );
    }
  }
  return null;
}

function peelInvokeExpression(text: string): { after: string; layer: DeobfuscationLayer } | null {
  const re = /(?:^|[\s;])(?:iex|invoke-expression)\s*\(?\s*(['"])([\s\S]+?)\1\s*\)?/i;
  const match = re.exec(text);
  if (!match) return null;
  const inner = match[2].trim();
  if (!inner || inner.length > 5000) return null;
  const keywordAt = text.slice(match.index).search(/iex|invoke-expression/i);
  const abs = match.index + (keywordAt < 0 ? 0 : keywordAt);
  const after = (text.slice(0, abs) + inner + text.slice(match.index + match[0].length)).trim();
  if (after === text.trim()) return null;
  return layer(
    'invoke-expression',
    'A command hidden inside Invoke-Expression',
    match[0],
    after,
    'Invoke-Expression, often shortened to iex, runs whatever text you give it. We unwrapped the text so you can read it. Nothing was run.',
  );
}

function peelOnce(text: string): { after: string; layer: DeobfuscationLayer } | null {
  return (
    peelEncodedCommand(text) ||
    peelFromBase64String(text) ||
    peelBase64Pipe(text) ||
    peelAnsiC(text) ||
    peelCharCodes(text) ||
    peelReverse(text) ||
    peelConcat(text) ||
    peelInvokeExpression(text) ||
    peelStandaloneBase64(text)
  );
}

/**
 * Undo hiding tricks one layer at a time. This never executes the command.
 * Each layer is shown in the page so a person can see how the text changed.
 */
export function deobfuscate(input: string): Deobfuscation {
  let text = input.replace(/\r\n/g, '\n');
  const layers: DeobfuscationLayer[] = [];
  const seen = new Set<string>([text]);

  for (let depth = 0; depth < 8; depth += 1) {
    const step = peelOnce(text);
    if (!step) break;
    if (step.after.trim() === text.trim()) break;
    if (seen.has(step.after)) break;
    seen.add(step.after);
    layers.push({ ...step.layer, before: text, after: step.after });
    text = step.after;
  }

  return { text, layers };
}
