import { benignCorpus } from './benign';
import { maliciousCorpus } from './malicious';
import type { CorpusCase } from './types';

export const corpus: CorpusCase[] = [...benignCorpus, ...maliciousCorpus];
export { benignCorpus, maliciousCorpus };
export type { CorpusCase };
