const PREFIX = '#cmd=';

/** Put a command in the URL hash. The hash is not sent to a server. */
export function encodeShareHash(command: string): string {
  return PREFIX + encodeURIComponent(command);
}

export function decodeShareHash(hash: string): string | null {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    return decodeURIComponent(hash.slice(PREFIX.length));
  } catch {
    return null;
  }
}
