export { analyze, type AnalyzeOptions } from './analyze';
export { deobfuscate } from './deobfuscate';
export { detectShell } from './detect';
export { parseScript, tokenize } from './tokenize';
export { commandName, encodeUtf16LeBase64 } from './text';
export type {
  Analysis,
  DeobfuscationLayer,
  ExplanationPiece,
  Finding,
  Severity,
  ShellKind,
  VerdictId,
} from './types';
