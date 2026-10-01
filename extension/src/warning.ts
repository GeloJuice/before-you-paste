import type { Analysis, VerdictId } from '@before-you-paste/engine';

export interface WarningOptions {
  analysis: Analysis;
  phrases: string[];
  onClear: () => Promise<string>;
  onReport: () => void;
}

const HOST_ID = 'before-you-paste-warning';

const THEME: Record<VerdictId, { panel: string; badge: string; ink: string }> = {
  safe: { panel: '#052e16', badge: '#166534', ink: '#f0fdf4' },
  caution: { panel: '#422006', badge: '#854d0e', ink: '#fffbeb' },
  dangerous: { panel: '#431407', badge: '#9a3412', ink: '#fff7ed' },
  'do-not-run': { panel: '#450a0a', badge: '#9f1239', ink: '#fff1f2' },
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  style?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (style) node.setAttribute('style', style);
  return node;
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max)}…`;
}

export function showWarning(options: WarningOptions): void {
  const existing = document.getElementById(HOST_ID);
  existing?.remove();

  const theme = THEME[options.analysis.verdict];
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.setAttribute('style', hostStyle());
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = css(theme);

  const dialog = el('div');
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'byp-title');
  dialog.id = 'byp-dialog';

  const title = el(
    'h1',
    options.phrases.length > 0
      ? 'Stop. This page just copied a command.'
      : 'This page just copied a command.',
  );
  title.id = 'byp-title';

  dialog.append(title);

  if (options.phrases.length > 0) {
    const scam = el('p');
    scam.className = 'scam';
    scam.textContent = `This looks like a ClickFix scam. This page says “${options.phrases.join('”, “')}”. Real websites never ask you to paste a command to prove you are human or to fix an error. Close this page.`;
    dialog.append(scam);
  }

  const verdict = el('p', options.analysis.verdictLabel);
  verdict.className = 'verdict';
  dialog.append(verdict);

  const shell = el('p', options.analysis.shellLabel);
  shell.className = 'what';
  dialog.append(shell);
  const summary = el('p', options.analysis.verdictSummary);
  summary.className = 'summary';
  dialog.append(summary);

  if (options.analysis.summary) {
    const what = el('p', `What it would do: ${options.analysis.summary}`);
    what.className = 'what';
    dialog.append(what);
  }

  const reasons = options.analysis.findings.slice(0, 3);
  if (reasons.length > 0) {
    const list = document.createElement('ul');
    for (const finding of reasons) {
      list.append(el('li', finding.why));
    }
    dialog.append(list);
  }

  const command = el('p', clip(options.analysis.input, 500));
  command.className = 'command';
  dialog.append(command);

  const note = el(
    'p',
    'Before You Paste did not run this command. Nothing on this page was sent to a server.',
  );
  note.className = 'note';
  dialog.append(note);

  const status = el('p', '');
  status.className = 'status';
  status.setAttribute('role', 'status');

  const row = el('div');
  row.className = 'row';

  const clear = button('Clear my clipboard');
  const report = button('Report this page');
  const close = button('Close');
  close.className = 'quiet';

  clear.addEventListener('click', () => {
    clear.disabled = true;
    void options.onClear().then((message) => {
      status.textContent = message;
      clear.disabled = false;
    });
  });
  report.addEventListener('click', () => options.onReport());
  close.addEventListener('click', () => host.remove());

  row.append(clear, report, close);
  dialog.append(row, status);
  shadow.append(style, dialog);

  const parent = document.documentElement || document.body;
  if (!parent) return;
  parent.append(host);
  close.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') host.remove();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') host.remove();
  });
  clear.focus();
}

function button(label: string): HTMLButtonElement {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = label;
  return node;
}

function hostStyle(): string {
  return [
    'all: initial',
    'position: fixed',
    'inset: 0',
    'z-index: 2147483647',
    'display: block',
  ].join(' !important; ') + ' !important;';
}

function css(theme: { panel: string; badge: string; ink: string }): string {
  return `
    :host { all: initial; }
    #byp-dialog {
      position: fixed;
      inset: 0;
      box-sizing: border-box;
      padding: 24px 16px;
      overflow: auto;
      background: rgba(0, 0, 0, 0.72);
      font-family: "Segoe UI", system-ui, sans-serif;
      color: ${theme.ink};
    }
    #byp-dialog > * { max-width: 40rem; margin-left: auto; margin-right: auto; }
    h1 {
      font-size: 1.75rem;
      line-height: 1.25;
      margin: 0 auto 12px;
      color: #ffffff;
    }
    p, li { font-size: 1.2rem; line-height: 1.45; }
    .scam, .verdict, .summary, .what, .command, .note, .status, ul {
      background: ${theme.panel};
      margin: 0 auto;
      padding: 12px 16px;
    }
    .verdict {
      font-size: 3rem;
      font-weight: 800;
      letter-spacing: 0.02em;
      background: ${theme.badge};
      color: #ffffff;
      margin-top: 12px;
    }
    .command {
      font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
      font-size: 1rem;
      white-space: pre-wrap;
      word-break: break-word;
      color: #ffffff;
    }
    .note, .status { font-size: 1rem; color: #e5e7eb; }
    ul { margin: 0 auto; padding: 8px 16px 8px 2rem; }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      background: ${theme.panel};
      padding: 16px;
      margin-bottom: 0;
    }
    button {
      font: inherit;
      font-size: 1.1rem;
      font-weight: 700;
      min-height: 48px;
      padding: 10px 16px;
      border-radius: 8px;
      border: 2px solid #ffffff;
      background: #ffffff;
      color: #111827;
      cursor: pointer;
    }
    button.quiet { background: transparent; color: #ffffff; }
    button:focus-visible { outline: 3px solid #fbbf24; outline-offset: 2px; }
    button:disabled { opacity: 0.7; cursor: wait; }
    @media (prefers-reduced-motion: reduce) {
      * { transition: none !important; animation: none !important; }
    }
  `;
}
