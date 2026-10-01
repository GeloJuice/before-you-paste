/**
 * Decide whether copied text is something a person might paste into a
 * terminal, and whether the page is talking like a ClickFix scam.
 * This file does not touch the network or the DOM.
 */

export interface ClickFixHit {
  match: boolean;
  phrases: string[];
}

/** Phrases scam pages use when they want someone to paste a command. */
export const CLICKFIX_PHRASES: { label: string; pattern: RegExp }[] = [
  { label: 'press Win+R', pattern: /press\s+win\s*\+\s*r\b/i },
  { label: 'Windows + R', pattern: /windows(?:\s+key)?\s*\+\s*r\b/i },
  { label: 'open Terminal', pattern: /open\s+terminal\b/i },
  { label: 'Ctrl+V', pattern: /(?:ctrl|control)\s*\+\s*v\b/i },
  { label: 'verify you are human', pattern: /verify\s+you\s+are\s+human/i },
  { label: 'fix the error', pattern: /fix\s+the\s+error/i },
];

const UNAMBIGUOUS =
  /^(?:sudo|doas|pkexec|brew|apt|apt-get|aptitude|dnf|yum|pacman|zypper|npm|npx|pnpm|yarn|bun|pip|pip3|python|python3|node|deno|curl|wget|bash|sh|zsh|fish|chmod|chown|rm|mv|cp|mkdir|git|ssh|scp|rsync|osascript|launchctl|xattr|spctl|crontab|diskutil|powershell(?:\.exe)?|pwsh(?:\.exe)?|cmd(?:\.exe)?|certutil|bitsadmin|schtasks|regsvr32|msiexec|mshta|rundll32|winget|iwr|irm|iex|conhost|wscript|cscript|taskkill|whoami|systeminfo|ipconfig|ifconfig|uname|tar|gzip|gunzip|base64|xxd|openssl|perl|ruby|php|java|dotnet|cargo|docker|podman|kubectl|ls|cat|cd|pwd|tail|grep|awk|sed|xargs|tee|ln|df|du|nano|vim|vi|env|export|source|history|which|uniq|wc|ping|nslookup|su|busybox|nohup|eval|exec|choco|scoop|flatpak|snap|nix|nix-env|pkg|port|hh|mmc|diskpart|bcdedit|wmic|cipher|takeown|icacls|attrib|expand|extrac32|installutil|regasm|msbuild|cscript|wscript)\b/i;

const AMBIGUOUS =
  /^(?:start|copy|move|open|set|type|date|echo|dir|del|erase|clear|find|format|time|net|reg|sc|go|make|sort|cut|head|less|more|diff|kill|touch|file|ren|rd|rmdir|call|cls|explorer|control)\b/i;

const POWERSHELL_CMDLET =
  /^(?:Get|Set|New|Remove|Add|Invoke|Write|Out|Start|Stop|Clear|Copy|Move|Rename|Test|Format|Convert|Select|Where|ForEach|Import|Export|Register|Unregister|Enable|Disable|Update|Install)-[A-Za-z]/;

const PIPE_TO_SHELL = /\|\s*(?:ba?sh|zsh|pwsh|powershell(?:\.exe)?|iex|invoke-expression|cmd(?:\.exe)?)\b/i;

function hasCommandShape(text: string): boolean {
  return (
    /(^|\s)-{1,2}[A-Za-z0-9]/.test(text) ||
    /[\\]/.test(text) ||
    /\/\S/.test(text) ||
    /https?:\/\//i.test(text) ||
    /[|&;`$<>()=]/.test(text) ||
    /["']/.test(text) ||
    /\.(?:exe|sh|ps1|bat|cmd|hta|js|py|msi|dll|vbs|wsf)\b/i.test(text) ||
    /%[A-Za-z0-9_]+%/.test(text) ||
    /\$[A-Za-z_{]/.test(text)
  );
}

function looksLikeEnglishTail(rest: string): boolean {
  if (hasCommandShape(rest)) return false;
  const words = rest.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;
  return words.every((word) => /^[A-Za-z][A-Za-z'-]*[.!?,;:]?$/.test(word));
}

function stripPrompt(line: string): string {
  return line
    .replace(/^(?:PS\s+[A-Za-z]:\\[^>]*>\s*|C:\\[^>]*>\s*|\$\s+|#\s+|>>>\s+|\.\.\.\s+)/, '')
    .trim();
}

function stripEnvPrefix(line: string): string {
  return line.replace(/^(?:[A-Za-z_][A-Za-z0-9_]*=\S+\s+)+/, '').trim();
}

function lineLooksLikeCommand(original: string): boolean {
  let line = stripEnvPrefix(stripPrompt(original.trim()));
  if (!line) return false;
  if (/^https?:\/\/\S+$/i.test(line)) return false;
  if (POWERSHELL_CMDLET.test(line)) return true;
  if (PIPE_TO_SHELL.test(line)) return true;
  if (/^#!/.test(line) || /^[A-Za-z]:\\/.test(line) || /^(?:\.\/|~\/|\/bin\/|\/usr\/)/.test(line)) return true;
  if (UNAMBIGUOUS.test(line)) return true;
  if (AMBIGUOUS.test(line)) {
    const rest = line.replace(AMBIGUOUS, '').trim();
    if (!rest) return true;
    if (looksLikeEnglishTail(rest)) return false;
    return hasCommandShape(rest) || rest.split(/\s+/).length === 1;
  }
  return false;
}

/** True when the copied text looks like a shell, PowerShell, cmd, or Run-box command. */
export function looksLikeCommand(text: string): boolean {
  const raw = text.replace(/\u0000/g, '').trim();
  if (!raw || raw.length > 50_000) return false;
  if (/^https?:\/\/\S+$/i.test(raw)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return false;
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return lines.some((line) => lineLooksLikeCommand(line));
}

export function pageLooksLikeClickFix(text: string): ClickFixHit {
  const phrases: string[] = [];
  for (const item of CLICKFIX_PHRASES) {
    if (item.pattern.test(text)) phrases.push(item.label);
  }
  return { match: phrases.length > 0, phrases };
}
