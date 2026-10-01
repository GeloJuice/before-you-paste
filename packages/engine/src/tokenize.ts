import type { ShellKind } from './types';

export interface SimpleCommand {
  argv: string[];
  raw: string;
}

export interface Pipeline {
  commands: SimpleCommand[];
}

export interface Statement {
  pipelines: Pipeline[];
  /** Operator between pipelines[i] and pipelines[i + 1]. */
  joiners: Array<'&&' | '||'>;
}

export interface ParsedScript {
  shell: ShellKind;
  statements: Statement[];
  /** Text inside $(), backticks, or <(). Parsed again by the analyzer. */
  substitutions: string[];
}

interface Token {
  t: 'word' | 'op';
  value: string;
}

const BASH_OPS = ['&&', '||', '|&', '|', '&', ';', '\n'];
const PS_OPS = ['&&', '||', '|', ';', '\n'];
const CMD_OPS = ['&&', '||', '|', '&', ';', '\n'];

function operatorsFor(shell: ShellKind): string[] {
  if (shell === 'powershell') return PS_OPS;
  if (shell === 'cmd') return CMD_OPS;
  return BASH_OPS;
}

function readBalanced(s: string, openIndex: number): { inner: string; end: number } {
  let depth = 0;
  let quote: '"' | "'" | null = null;
  const innerStart = openIndex + 1;
  for (let i = openIndex; i < s.length; i += 1) {
    const ch = s[i];
    if (quote) {
      if (ch === '\\' && quote === '"') {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return { inner: s.slice(innerStart, i), end: i + 1 };
    }
  }
  return { inner: s.slice(innerStart), end: s.length };
}

function matchOp(s: string, i: number, ops: string[]): string | null {
  for (const op of ops) {
    if (op === '\n') {
      if (s[i] === '\n') return '\n';
      if (s[i] === '\r' && s[i + 1] === '\n') return '\n';
      continue;
    }
    if (s.startsWith(op, i)) return op;
  }
  return null;
}

function stripWrappers(word: string): string {
  let s = word.trim();
  while (s.length >= 2 && s.startsWith('(') && s.endsWith(')')) s = s.slice(1, -1).trim();
  while (s.startsWith('(')) s = s.slice(1);
  while (s.endsWith(')') && !s.endsWith('\\)')) s = s.slice(0, -1);
  return s;
}

/**
 * Split a command line into words and operators without running it.
 * Quotes, $(), backticks, and line continuations stay intact.
 */
export function tokenize(input: string, shell: ShellKind): { tokens: Token[]; substitutions: string[] } {
  const s = input.replace(/\r\n/g, '\n');
  const ops = operatorsFor(shell);
  const tokens: Token[] = [];
  const substitutions: string[] = [];
  let i = 0;
  let word = '';
  let quote: '"' | "'" | null = null;

  const flush = () => {
    if (!word) return;
    const cleaned = stripWrappers(word);
    if (cleaned) tokens.push({ t: 'word', value: cleaned });
    word = '';
  };

  while (i < s.length) {
    const ch = s[i];

    if (!quote && shell === 'bash' && ch === '\\' && (s[i + 1] === '\n' || s[i + 1] === '\r')) {
      i += s[i + 1] === '\r' ? 3 : 2;
      continue;
    }
    if (!quote && shell === 'powershell' && ch === '`' && s[i + 1] === '\n') {
      i += 2;
      continue;
    }
    if (!quote && shell === 'cmd' && ch === '^' && s[i + 1] === '\n') {
      i += 2;
      continue;
    }

    if (quote === "'") {
      if (shell !== 'cmd' && ch === "'") {
        if (shell === 'bash' && s[i + 1] === '\\' && s[i + 2] === "'" && s[i + 3] === "'") {
          word += "'";
          i += 4;
          continue;
        }
        quote = null;
        i += 1;
        continue;
      }
      word += ch;
      i += 1;
      continue;
    }

    if (quote === '"') {
      if (shell === 'powershell' && ch === '`') {
        const next = s[i + 1];
        if (next === '\n') {
          i += 2;
          continue;
        }
        if (next) {
          word += next;
          i += 2;
          continue;
        }
      }
      if (shell === 'bash' && ch === '\\') {
        const next = s[i + 1];
        if (next === '\n') {
          i += 2;
          continue;
        }
        if (next === '"' || next === '\\' || next === '$' || next === '`') {
          word += next;
          i += 2;
          continue;
        }
      }
      if ((shell === 'bash' || shell === 'powershell') && ch === '$' && s[i + 1] === '(') {
        const bal = readBalanced(s, i + 1);
        substitutions.push(bal.inner);
        i = bal.end;
        continue;
      }
      if (ch === '"') {
        quote = null;
        i += 1;
        continue;
      }
      word += ch;
      i += 1;
      continue;
    }

    // Unquoted from here.
    if (shell === 'powershell' && ch === '<' && s[i + 1] === '#') {
      flush();
      const end = s.indexOf('#>', i + 2);
      i = end < 0 ? s.length : end + 2;
      continue;
    }

    if ((shell === 'bash' || shell === 'powershell') && ch === '#' && word === '') {
      while (i < s.length && s[i] !== '\n') i += 1;
      continue;
    }

    if (shell !== 'cmd' && (ch === '"' || ch === "'")) {
      quote = ch;
      i += 1;
      continue;
    }
    if (shell === 'cmd' && ch === '"') {
      quote = '"';
      i += 1;
      continue;
    }

    if (shell === 'bash' && ch === '\\') {
      const next = s[i + 1];
      if (next === undefined) break;
      if (next === '\n') {
        i += 2;
        continue;
      }
      word += next;
      i += 2;
      continue;
    }

    if (shell === 'powershell' && ch === '`') {
      const next = s[i + 1];
      if (next === undefined) break;
      if (next === '\n') {
        i += 2;
        continue;
      }
      word += next === 'n' ? '\n' : next === 't' ? '\t' : next;
      i += 2;
      continue;
    }

    if (shell === 'cmd' && ch === '^') {
      const next = s[i + 1];
      if (next === undefined) break;
      if (next === '\n') {
        i += 2;
        continue;
      }
      word += next;
      i += 2;
      continue;
    }

    if ((shell === 'bash' || shell === 'powershell') && ch === '$' && s[i + 1] === '(') {
      const bal = readBalanced(s, i + 1);
      substitutions.push(bal.inner);
      i = bal.end;
      continue;
    }

    if (shell === 'bash' && ch === '`') {
      let j = i + 1;
      let inner = '';
      while (j < s.length && s[j] !== '`') {
        inner += s[j];
        j += 1;
      }
      substitutions.push(inner);
      i = j < s.length ? j + 1 : j;
      continue;
    }

    if (shell === 'bash' && (ch === '<' || ch === '>') && s[i + 1] === '(') {
      const bal = readBalanced(s, i + 1);
      substitutions.push(bal.inner);
      i = bal.end;
      continue;
    }

    const op = matchOp(s, i, ops);
    if (op) {
      flush();
      tokens.push({ t: 'op', value: op });
      i += op === '\n' && s[i] === '\r' ? 2 : op.length;
      continue;
    }

    if (ch === ' ' || ch === '\t' || ch === '\r') {
      flush();
      i += 1;
      continue;
    }

    // Parentheses group commands in cmd and bash. Drop bare ones.
    if ((ch === '(' || ch === ')') && word === '') {
      i += 1;
      continue;
    }

    word += ch;
    i += 1;
  }

  flush();
  return { tokens, substitutions };
}

function isContinuingOp(value: string): boolean {
  return value === '|' || value === '&&' || value === '||' || value === '|&';
}

/** Drop newlines that only wrap a pipeline, the way the real shells do. */
function meaningfulTokens(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.t === 'op' && tok.value === '\n') {
      const prev = out[out.length - 1];
      let next = tokens[i + 1];
      while (next && next.t === 'op' && next.value === '\n') {
        i += 1;
        next = tokens[i + 1];
      }
      if (prev && prev.t === 'op' && isContinuingOp(prev.value)) continue;
      if (next && next.t === 'op' && (next.value === '&&' || next.value === '||' || next.value === '|' || next.value === '|&')) {
        continue;
      }
      if (!prev) continue;
      out.push({ t: 'op', value: '\n' });
      continue;
    }
    out.push(tok);
  }
  return out;
}

export function parseScript(input: string, shell: ShellKind): ParsedScript {
  const { tokens, substitutions } = tokenize(input, shell);
  const meaningful = meaningfulTokens(tokens);
  const statements: Statement[] = [];
  let pipelines: Pipeline[] = [];
  let commands: SimpleCommand[] = [];
  let argv: string[] = [];
  let rawParts: string[] = [];
  let joiners: Array<'&&' | '||'> = [];

  const flushCommand = () => {
    if (argv.length === 0) {
      rawParts = [];
      return;
    }
    commands.push({ argv: [...argv], raw: rawParts.join(' ') });
    argv = [];
    rawParts = [];
  };

  const flushPipeline = () => {
    flushCommand();
    if (commands.length === 0) return;
    pipelines.push({ commands });
    commands = [];
  };

  const flushStatement = () => {
    flushPipeline();
    if (pipelines.length === 0) {
      joiners = [];
      return;
    }
    const keptJoiners = joiners.slice(0, Math.max(0, pipelines.length - 1));
    statements.push({ pipelines, joiners: keptJoiners });
    pipelines = [];
    joiners = [];
  };

  for (const tok of meaningful) {
    if (tok.t === 'word') {
      argv.push(tok.value);
      rawParts.push(tok.value);
      continue;
    }
    if (tok.value === '|' || tok.value === '|&') {
      flushCommand();
      continue;
    }
    if (tok.value === '&&' || tok.value === '||') {
      flushPipeline();
      joiners.push(tok.value);
      continue;
    }
    // `;`, `&` (bash/cmd), and newline end a statement.
    flushStatement();
  }
  flushStatement();

  return { shell, statements, substitutions };
}

export function iterCommands(script: ParsedScript): SimpleCommand[] {
  const out: SimpleCommand[] = [];
  for (const st of script.statements) {
    for (const p of st.pipelines) {
      for (const c of p.commands) out.push(c);
    }
  }
  return out;
}
