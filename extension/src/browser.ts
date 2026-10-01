/** Narrow view of the extension APIs used here. Chrome, Edge, and Firefox all expose these. */

export type VerdictId = 'safe' | 'caution' | 'dangerous' | 'do-not-run';

export interface ExtensionMessage {
  type: 'clipboard-verdict' | 'open-report';
  verdict?: VerdictId;
  pageUrl?: string;
}

export interface ExtensionApi {
  runtime: {
    sendMessage: (message: ExtensionMessage) => Promise<unknown> | void;
    getURL: (path: string) => string;
    onMessage: {
      addListener: (
        listener: (message: ExtensionMessage, sender: { tab?: { id?: number } }) => void,
      ) => void;
    };
  };
  action: {
    setBadgeText: (details: { text: string; tabId?: number }) => Promise<void> | void;
    setBadgeBackgroundColor: (details: { color: string; tabId?: number }) => Promise<void> | void;
    setTitle: (details: { title: string; tabId?: number }) => Promise<void> | void;
  };
  tabs: {
    create: (details: { url: string }) => Promise<unknown> | void;
    onUpdated: {
      addListener: (listener: (tabId: number, info: { status?: string }) => void) => void;
    };
    onRemoved: {
      addListener: (listener: (tabId: number) => void) => void;
    };
  };
}

export function extensionApi(): ExtensionApi {
  const g = globalThis as { browser?: ExtensionApi; chrome?: ExtensionApi };
  const api = g.browser ?? g.chrome;
  if (!api) throw new Error('Extension APIs are missing');
  return api;
}
