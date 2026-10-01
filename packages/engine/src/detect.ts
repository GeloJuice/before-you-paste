import { SHELL_LABEL, type ShellKind } from './types';

export interface ShellGuess {
  shell: ShellKind;
  reason: string;
}

/**
 * Guess which program will read this line. The person can override it.
 * Order matters: a PowerShell one-liner often contains words like "curl".
 */
export function detectShell(input: string): ShellGuess {
  const s = input.trim();

  if (
    /^\s*(powershell|pwsh)(\.exe)?\b/i.test(s) ||
    /-(encodedcommand|enc)\b/i.test(s) ||
    /\b(invoke-expression|invoke-webrequest|invoke-restmethod|set-mppreference|add-mppreference|start-bitstransfer)\b/i.test(s) ||
    /\$env:/i.test(s) ||
    /\bparam\s*\(/i.test(s) ||
    /^\s*(Get|Set|New|Remove|Add|Invoke|Write|Out|Start)-[A-Za-z]/m.test(s)
  ) {
    return {
      shell: 'powershell',
      reason: 'This looks like PowerShell, the blue window on Windows.',
    };
  }

  if (
    /^\s*(cmd)(\.exe)?\b/i.test(s) ||
    /%[A-Za-z_][A-Za-z0-9_]*%/.test(s) ||
    /\b(certutil|bitsadmin|schtasks|regsvr32|msiexec|mshta|rundll32|winget)\b/i.test(s) ||
    /\^(?:\r?\n|&|\|)/.test(s) ||
    /^\s*(del|erase|copy|move|ren|rd|rmdir|cls|start|format|dir)\b/i.test(s)
  ) {
    return {
      shell: 'cmd',
      reason: 'This looks like Command Prompt, or a command typed in the Windows Run box (Windows key + R).',
    };
  }

  if (
    /^#!/.test(s) ||
    /^\s*(sudo|doas|brew|apt|apt-get|bash|zsh|chmod|chown|diskutil|osascript|launchctl|xattr|spctl|crontab)\b/i.test(s) ||
    /\$\(/.test(s) ||
    /\/bin\//.test(s) ||
    /~\//.test(s)
  ) {
    return {
      shell: 'bash',
      reason: 'This looks like the Mac Terminal, or a Linux terminal.',
    };
  }

  if (/\\/.test(s) && /\.exe\b/i.test(s)) {
    return {
      shell: 'cmd',
      reason: 'This uses a Windows program path, so we read it as Command Prompt or the Run box.',
    };
  }

  return {
    shell: 'bash',
    reason: 'This does not look like PowerShell or Command Prompt, so we read it as a Mac or Linux terminal command.',
  };
}

export function shellLabel(shell: ShellKind): string {
  return SHELL_LABEL[shell];
}
