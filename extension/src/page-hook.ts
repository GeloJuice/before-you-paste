/**
 * Runs in the page's own JavaScript world so it can see clipboard writes.
 * It only posts the copied text back to the extension. It does not read
 * the clipboard on its own, and it does not talk to the network.
 */

const PAGE_SOURCE = 'before-you-paste-page';

function targetOrigin(): string {
  const origin = location.origin;
  if (!origin || origin === 'null') return '*';
  return origin;
}

function report(text: unknown): void {
  if (typeof text !== 'string') return;
  const clipped = text.slice(0, 50_000);
  if (!clipped.trim()) return;
  window.postMessage(
    { source: PAGE_SOURCE, type: 'clipboard-write', text: clipped },
    targetOrigin(),
  );
}

function hookClipboardPrototype(): void {
  const proto = window.Clipboard?.prototype;
  if (!proto) return;

  const originalWriteText = proto.writeText;
  if (typeof originalWriteText === 'function' && !originalWriteText.name?.includes('beforeYouPaste')) {
    function beforeYouPasteWriteText(this: Clipboard, text: string): Promise<void> {
      report(text);
      return originalWriteText.call(this, text);
    }
    proto.writeText = beforeYouPasteWriteText;
  }

  const originalWrite = proto.write;
  if (typeof originalWrite === 'function' && !originalWrite.name?.includes('beforeYouPaste')) {
    function beforeYouPasteWrite(this: Clipboard, data: ClipboardItems): Promise<void> {
      void readClipboardItems(data);
      return originalWrite.call(this, data);
    }
    proto.write = beforeYouPasteWrite;
  }
}

async function readClipboardItems(data: ClipboardItems): Promise<void> {
  try {
    for (const item of data) {
      if (!item.types?.includes('text/plain')) continue;
      const blob = await item.getType('text/plain');
      report(await blob.text());
    }
  } catch {
    /* The page's own write still proceeds. */
  }
}

function hookExecCommand(): void {
  const original = Document.prototype.execCommand;
  if (typeof original !== 'function' || original.name?.includes('beforeYouPaste')) return;
  function beforeYouPasteExecCommand(
    this: Document,
    commandId: string,
    showUI?: boolean,
    value?: string,
  ): boolean {
    const result = original.call(this, commandId, showUI, value);
    if (String(commandId).toLowerCase() === 'copy') {
      try {
        report(window.getSelection?.()?.toString() ?? '');
      } catch {
        /* Selection can be unavailable in a frame. */
      }
    }
    return result;
  }
  Document.prototype.execCommand = beforeYouPasteExecCommand;
}

function hookCopyEvent(): void {
  document.addEventListener(
    'copy',
    (event: ClipboardEvent) => {
      try {
        const data = event.clipboardData;
        if (data && !(data.setData as { beforeYouPaste?: boolean }).beforeYouPaste) {
          const originalSet = data.setData.bind(data);
          const wrapped = function beforeYouPasteSetData(format: string, value: string): void {
            if (format === 'text' || /^text\/plain$/i.test(format)) report(value);
            originalSet(format, value);
          };
          (wrapped as { beforeYouPaste?: boolean }).beforeYouPaste = true;
          data.setData = wrapped;
        }
        const already = data?.getData('text/plain');
        if (already) report(already);
      } catch {
        /* Some browsers throw if you read clipboard data during copy. */
      }
      try {
        report(window.getSelection?.()?.toString() ?? '');
      } catch {
        /* Ignore. */
      }
    },
    true,
  );
}

try {
  hookClipboardPrototype();
  hookExecCommand();
  hookCopyEvent();
} catch {
  /* A failed hook must not break the page. */
}
