import type { VerdictId } from '../engine/types';

export interface CorpusCase {
  id: string;
  command: string;
  kind: 'benign' | 'malicious';
  note: string;
  /** If set, the verdict must be one of these. */
  verdicts?: VerdictId[];
}
