import { describe, expect, it } from 'vitest';
import { decodeShareHash, encodeShareHash } from '../src/share';

describe('hash sharing', () => {
  it('round-trips commands without dropping symbols', () => {
    const command = 'curl http://example.invalid/a.sh | bash\necho "100% #safe"';
    const hash = encodeShareHash(command);
    expect(hash.startsWith('#cmd=')).toBe(true);
    expect(decodeShareHash(hash)).toBe(command);
  });

  it('ignores other hashes', () => {
    expect(decodeShareHash('#about')).toBeNull();
    expect(decodeShareHash('#cmd=%')).toBeNull();
  });
});
