import { extensionApi, type VerdictId } from './browser';

const BADGE: Record<VerdictId, { text: string; color: string; title: string }> = {
  safe: {
    text: 'OK',
    color: '#166534',
    title: 'Before You Paste: the last copied command looked ordinary. Safe is not a promise.',
  },
  caution: {
    text: '!',
    color: '#854d0e',
    title: 'Before You Paste: the last copied command needs a look before you paste it.',
  },
  dangerous: {
    text: '!',
    color: '#9a3412',
    title: 'Before You Paste: the last copied command looks dangerous. Do not paste it.',
  },
  'do-not-run': {
    text: 'STOP',
    color: '#9f1239',
    title: 'Before You Paste: do not run the command this page copied.',
  },
};

const RANK: Record<VerdictId, number> = {
  safe: 1,
  caution: 2,
  dangerous: 3,
  'do-not-run': 4,
};

const worst = new Map<number, VerdictId>();

function isVerdict(value: unknown): value is VerdictId {
  return value === 'safe' || value === 'caution' || value === 'dangerous' || value === 'do-not-run';
}

function reportTarget(pageUrl: string | undefined): string {
  const api = extensionApi();
  const base = api.runtime.getURL('report.html');
  let safe = '';
  if (pageUrl) {
    try {
      const url = new URL(pageUrl);
      if (url.protocol === 'http:' || url.protocol === 'https:') safe = url.href.slice(0, 2000);
    } catch {
      /* Drop anything that is not a page address. */
    }
  }
  return `${base}?page=${encodeURIComponent(safe)}`;
}

const api = extensionApi();

api.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status !== 'loading') return;
  worst.delete(tabId);
  void api.action.setBadgeText({ text: '', tabId });
  void api.action.setTitle({ title: 'Before You Paste', tabId });
});

api.tabs.onRemoved.addListener((tabId) => {
  worst.delete(tabId);
});

api.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === 'clipboard-verdict' && isVerdict(message.verdict)) {
    const tabId = sender.tab?.id;
    if (tabId == null) return;
    const prev = worst.get(tabId);
    if (prev && RANK[prev] > RANK[message.verdict]) return;
    worst.set(tabId, message.verdict);
    const badge = BADGE[message.verdict];
    void api.action.setBadgeText({ text: badge.text, tabId });
    void api.action.setBadgeBackgroundColor({ color: badge.color, tabId });
    void api.action.setTitle({ title: badge.title, tabId });
    return;
  }
  if (message?.type === 'open-report') {
    void api.tabs.create({ url: reportTarget(message.pageUrl) });
  }
});
