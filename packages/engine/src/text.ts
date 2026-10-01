/** Shorten a command for display. Never used as an execution step. */
export function snippet(text: string, max = 180): string {
  const one = text.replace(/\s+/g, ' ').trim();
  if (one.length <= max) return one;
  return one.slice(0, max - 1) + '…';
}

export function hasUrl(text: string): boolean {
  return /https?:\/\/|ftp:\/\//i.test(text);
}

const PRINTABLE = /[\t\n\r\x20-\x7e]/;

/** True when decoded bytes look like text a person could read. */
export function mostlyPrintable(text: string): boolean {
  if (!text) return false;
  let ok = 0;
  for (const ch of text) {
    if (PRINTABLE.test(ch)) ok += 1;
  }
  return ok / [...text].length >= 0.9;
}

export function decodeBase64(b64: string): Uint8Array | null {
  const clean = b64.replace(/\s+/g, '');
  if (clean.length < 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return null;
  if (clean.length % 4 === 1) return null;
  const pad = clean.length % 4 === 0 ? clean : clean + '='.repeat(4 - (clean.length % 4));
  try {
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export function bytesToUtf8(bytes: Uint8Array): string | null {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (text.includes('\uFFFD')) return null;
  if (!mostlyPrintable(text)) return null;
  return text;
}

export function bytesToUtf16Le(bytes: Uint8Array): string | null {
  if (bytes.length < 4 || bytes.length % 2 !== 0) return null;
  const text = new TextDecoder('utf-16le', { fatal: false }).decode(bytes);
  if (!text || text.includes('\uFFFD')) return null;
  if (!mostlyPrintable(text)) return null;
  // Real PowerShell -EncodedCommand text is UTF-16LE, so ASCII shows up
  // with a trailing NUL-stripped result that still contains letters.
  if (!/[A-Za-z]/.test(text)) return null;
  return text;
}

export function encodeUtf16LeBase64(text: string): string {
  const bytes = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    bytes[i * 2] = code & 0xff;
    bytes[i * 2 + 1] = (code >> 8) & 0xff;
  }
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Program name without a folder and without .exe. */
export function commandName(token: string | undefined): string {
  if (!token) return '';
  let s = token.trim().replace(/^['"]+|['"]+$/g, '');
  if (s.startsWith('&')) s = s.slice(1);
  const base = s.split(/[/\\]/).pop() || s;
  return base.replace(/\.exe$/i, '').toLowerCase();
}
