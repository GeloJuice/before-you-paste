import { analyze, type VerdictId } from '@before-you-paste/engine';
import { extensionApi } from './browser';
import { looksLikeCommand, pageLooksLikeClickFix } from './detect';
import { showWarning } from './warning';

const PAGE_SOURCE = 'before-you-paste-page';
const RANK: Record<VerdictId, number> = {
  safe: 1,
  caution: 2,
  dangerous: 3,
  'do-not-run': 4,
};

let suppressCopy = false;
let bucket: string[] = [];
let timer = 0;

function pageText(): string {
  const host = document.getElementById('before-you-paste-warning');
  const parent = host?.parentNode;
  const next = host?.nextSibling ?? null;
  host?.remove();
  const text = (document.body?.innerText ?? document.documentElement?.innerText ?? '').slice(0, 200_000);
  if (host && parent) parent.insertBefore(host, next);
  return text;
}

function consider(text: string): void {
  if (suppressCopy) return;
  if (!text.trim()) return;
  bucket.push(text.slice(0, 50_000));
  window.clearTimeout(timer);
  timer = window.setTimeout(flush, 60);
}

function flush(): void {
  const batch = bucket;
  bucket = [];
  try {
    let chosen: ReturnType<typeof analyze> | null = null;
    for (const text of batch) {
      if (!looksLikeCommand(text)) continue;
      const result = analyze(text);
      if (!chosen || RANK[result.verdict] > RANK[chosen.verdict]) chosen = result;
    }
    if (!chosen) return;
    const clickfix = pageLooksLikeClickFix(pageText());
    showWarning({
      analysis: chosen,
      phrases: clickfix.match ? clickfix.phrases : [],
      onClear: clearClipboard,
      onReport: reportPage,
    });
    try {
      void extensionApi().runtime.sendMessage({ type: 'clipboard-verdict', verdict: chosen.verdict });
    } catch {
      /* Opening the built file outside the browser extension has no APIs. */
    }
  } catch {
    /* A broken warning must not break the page. */
  }
}

async function clearClipboard(): Promise<string> {
  const ok = 'Clipboard cleared. Pasting now should not insert that command.';
  const fail = 'Could not clear the clipboard. Copy a single letter you type yourself, then close this page.';
  try {
    await navigator.clipboard.writeText('');
    return ok;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = '';
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.left = '-9999px';
      document.body.appendChild(area);
      suppressCopy = true;
      area.select();
      const copied = document.execCommand('copy');
      suppressCopy = false;
      area.remove();
      return copied ? ok : fail;
    } catch {
      suppressCopy = false;
      return fail;
    }
  }
}

function reportPage(): void {
  try {
    void extensionApi().runtime.sendMessage({
      type: 'open-report',
      pageUrl: location.href,
    });
  } catch {
    /* Ignore when extension APIs are missing. */
  }
}

function onPageMessage(event: MessageEvent): void {
  if (event.source !== window) return;
  if (event.origin !== location.origin && event.origin !== 'null') return;
  const data = event.data as { source?: string; type?: string; text?: unknown } | null;
  if (!data || data.source !== PAGE_SOURCE || data.type !== 'clipboard-write') return;
  if (typeof data.text !== 'string') return;
  consider(data.text);
}

function onCopy(event: ClipboardEvent): void {
  if (suppressCopy) return;
  try {
    const fromEvent = event.clipboardData?.getData('text/plain');
    if (fromEvent) consider(fromEvent);
  } catch {
    /* Reading the event clipboard can throw. The page hook still reports it. */
  }
  const selected = window.getSelection?.()?.toString() ?? '';
  if (selected) consider(selected);
}

function start(): void {
  window.addEventListener('message', onPageMessage);
  document.addEventListener('copy', onCopy, true);
}

try {
  start();
} catch {
  /* A failed listener must not break the page. */
}
