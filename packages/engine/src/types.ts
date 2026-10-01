export type ShellKind = 'bash' | 'powershell' | 'cmd';

export type Severity = 'low' | 'medium' | 'high' | 'critical';

export type VerdictId = 'safe' | 'caution' | 'dangerous' | 'do-not-run';

export interface Finding {
  id: string;
  title: string;
  severity: Severity;
  /** One sentence, written for someone who does not use a terminal. */
  why: string;
  evidence: string;
}

export interface ExplanationPiece {
  /** Short snippet of the command this sentence is about. */
  snippet: string;
  plain: string;
}

export interface DeobfuscationLayer {
  technique: string;
  title: string;
  /** What the command looked like before this step. */
  before: string;
  /** What it looked like after this step. */
  after: string;
  detail: string;
}

export interface Analysis {
  input: string;
  empty: boolean;
  truncated: boolean;
  shell: ShellKind;
  shellLabel: string;
  shellReason: string;
  pieces: ExplanationPiece[];
  /** Plain-English description of the whole command. */
  summary: string;
  layers: DeobfuscationLayer[];
  /** The command after every deobfuscation step we could undo. */
  decoded: string;
  findings: Finding[];
  verdict: VerdictId;
  verdictLabel: string;
  verdictSummary: string;
}

export const SEVERITY_RANK: Record<Severity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export const VERDICT_LABEL: Record<VerdictId, string> = {
  safe: 'Safe',
  caution: 'Caution',
  dangerous: 'Dangerous',
  'do-not-run': 'DO NOT RUN',
};

export const SHELL_LABEL: Record<ShellKind, string> = {
  bash: 'Terminal (Mac or Linux)',
  powershell: 'PowerShell',
  cmd: 'Command Prompt or the Run box',
};
