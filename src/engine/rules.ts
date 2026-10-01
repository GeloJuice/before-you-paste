import { commandName, hasUrl, snippet } from './text';
import type { Finding, Severity } from './types';
import type { DeobfuscationLayer } from './types';
import { iterCommands, type ParsedScript, type SimpleCommand, type Statement } from './tokenize';

const DOWNLOADERS = new Set([
  'curl',
  'wget',
  'fetch',
  'iwr',
  'irm',
  'invoke-webrequest',
  'invoke-restmethod',
  'start-bitstransfer',
]);

const INTERPRETERS = new Set([
  'sh',
  'bash',
  'zsh',
  'dash',
  'ksh',
  'ash',
  'fish',
  'pwsh',
  'powershell',
  'python',
  'python3',
  'perl',
  'ruby',
  'php',
  'node',
  'cmd',
  'command',
  'iex',
  'invoke-expression',
  'wscript',
  'cscript',
  'mshta',
]);

const PACKAGE_MANAGERS = new Set([
  'brew',
  'apt',
  'apt-get',
  'apt-cache',
  'dnf',
  'yum',
  'pacman',
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'pip',
  'pip3',
  'winget',
  'choco',
  'cargo',
  'gem',
  'bundle',
  'composer',
  'dotnet',
  'mvn',
  'gradle',
  'snap',
  'flatpak',
]);

function finding(
  id: string,
  title: string,
  severity: Severity,
  why: string,
  evidence: string,
): Finding {
  return { id, title, severity, why, evidence };
}

function allCommands(scripts: ParsedScript[]): SimpleCommand[] {
  return scripts.flatMap((s) => iterCommands(s));
}

function pipelineIsDownloadExec(scripts: ParsedScript[]): boolean {
  for (const script of scripts) {
    for (const st of script.statements) {
      for (const pipeline of st.pipelines) {
        if (pipeline.commands.length < 2) continue;
        let sawDownload = false;
        for (const cmd of pipeline.commands) {
          const name = commandName(cmd.argv[0]);
          if (DOWNLOADERS.has(name) || /downloadstring|webclient|downloadfile/i.test(cmd.raw)) {
            sawDownload = true;
            continue;
          }
          if (sawDownload && INTERPRETERS.has(name)) return true;
        }
      }
      if (chainDownloadToRun(st)) return true;
    }
  }
  return false;
}

function isFileDownload(cmd: SimpleCommand): boolean {
  const name = commandName(cmd.argv[0]);
  const flags = cmd.argv.map((a) => a.toLowerCase());
  if (name === 'curl' && flags.some((a) => a === '-o' || a === '--output' || a === '-O' || a.startsWith('--output='))) {
    return cmd.argv.some((a) => hasUrl(a));
  }
  if (name === 'wget' && flags.some((a) => a === '-o' || a === '-O' || a === '--output-document')) {
    return cmd.argv.some((a) => hasUrl(a));
  }
  if ((name === 'iwr' || name === 'invoke-webrequest' || name === 'irm') && flags.some((a) => a === '-outfile')) {
    return true;
  }
  return false;
}

function isChmodExecutable(cmd: SimpleCommand): boolean {
  return commandName(cmd.argv[0]) === 'chmod' && cmd.argv.some((a) => a.includes('+x') || a === '755' || a === '+x');
}

function isRunOfFile(cmd: SimpleCommand): boolean {
  const name = commandName(cmd.argv[0]);
  if (['sh', 'bash', 'zsh', 'dash', 'python', 'python3', 'node', 'pwsh', 'powershell', 'start', 'wscript', 'cscript'].includes(name)) {
    return cmd.argv.slice(1).some((a) => !a.startsWith('-'));
  }
  const raw = cmd.argv[0] || '';
  if (raw.startsWith('./')) return true;
  if (/\.(exe|bat|cmd|ps1|sh|js|vbs|hta|msi)$/i.test(raw)) return true;
  if (/%temp%|%tmp%|\\temp\\|\/tmp\//i.test(raw)) return true;
  return false;
}

function chainDownloadToRun(st: Statement): boolean {
  let armed = false;
  const commands = st.pipelines.flatMap((p) => p.commands);
  for (const cmd of commands) {
    if (isFileDownload(cmd)) {
      armed = true;
      continue;
    }
    if (armed && (isRunOfFile(cmd) || isChmodExecutable(cmd))) return true;
  }
  return false;
}

function textDownloadAndExecute(text: string): boolean {
  const patterns = [
    /\b(curl|wget)\b[\s\S]{0,500}\|\s*(sudo\s+)?(ba)?sh\b/i,
    /\b(curl|wget)\b[\s\S]{0,500}\|\s*(sudo\s+)?(zsh|dash|ksh|fish|pwsh|powershell|python3?|perl|ruby|php|node)\b/i,
    /\b(bash|sh|zsh|dash|source|eval)\b[\s\S]{0,80}<\(\s*(curl|wget)\b/i,
    /\beval\b[\s\S]{0,80}\$\(\s*(curl|wget)\b/i,
    /\b(bash|sh|zsh)\s+-[lc]*c\s+['"]?\$\(\s*(curl|wget)\b/i,
    /\b(iwr|irm|curl|wget|invoke-webrequest|invoke-restmethod)\b[\s\S]{0,400}\|\s*(iex|invoke-expression)\b/i,
    /\b(iex|invoke-expression)\b[\s\S]{0,300}\b(iwr|irm|downloadstring|webclient|invoke-webrequest|invoke-restmethod|curl|wget)\b/i,
    /\b(downloadstring|webclient|invoke-webrequest|iwr|irm)\b[\s\S]{0,300}\b(iex|invoke-expression)\b/i,
    /\bpython3?\b[\s\S]{0,300}\b(urllib|urlopen|requests\.get)\b[\s\S]{0,200}\b(exec|eval)\b/i,
    /\bnode\b[\s\S]{0,80}-e\b[\s\S]{0,300}\b(eval|Function)\b[\s\S]{0,200}https?:\/\//i,
    /\bfinger\b[\s\S]{0,200}\|\s*(cmd|powershell|pwsh|bash|sh)\b/i,
  ];
  return patterns.some((re) => re.test(text));
}

function lolbin(text: string): Finding | null {
  if (/\bmshta(?:\.exe)?\b/i.test(text) && (/https?:\/\//i.test(text) || /vbscript:|javascript:/i.test(text))) {
    return finding(
      'download-and-execute',
      'Downloads and runs a program',
      'critical',
      'It uses mshta to open a web address or a script, which is a common fake-CAPTCHA trick to run malware without a normal download window.',
      snippet(text),
    );
  }
  if (/\bcertutil(?:\.exe)?\b/i.test(text) && /-urlcache\b|\/urlcache\b/i.test(text)) {
    return finding(
      'download-and-execute',
      'Downloads and runs a program',
      'critical',
      'It uses certutil -urlcache to download a file, a well-known step in “paste this to fix the error” scams.',
      snippet(text),
    );
  }
  if (/\bcertutil(?:\.exe)?\b/i.test(text) && /-decode\b/i.test(text) && /&&|\bstart\b|\.exe\b/i.test(text)) {
    return finding(
      'download-and-execute',
      'Downloads and runs a program',
      'critical',
      'It decodes a hidden file with certutil and then runs something, which is a way to unpack malware on Windows.',
      snippet(text),
    );
  }
  if (/\bbitsadmin(?:\.exe)?\b/i.test(text) && /\/(transfer|download|addfile)\b/i.test(text)) {
    return finding(
      'download-and-execute',
      'Downloads and runs a program',
      'critical',
      'It uses bitsadmin to download a file, an old Windows tool that scams use because it looks official.',
      snippet(text),
    );
  }
  if (/\bregsvr32(?:\.exe)?\b/i.test(text) && (/https?:\/\//i.test(text) || /scrobj\.dll/i.test(text) || /\/i:/i.test(text))) {
    return finding(
      'download-and-execute',
      'Downloads and runs a program',
      'critical',
      'It uses regsvr32 with a web address or scrobj.dll, which can run a script from the internet.',
      snippet(text),
    );
  }
  if (/\brundll32(?:\.exe)?\b/i.test(text) && (/javascript:|mshtml|runhtmlapplication|https?:\/\//i.test(text))) {
    return finding(
      'download-and-execute',
      'Downloads and runs a program',
      'critical',
      'It uses rundll32 to run script or a web address, which hides a program inside a normal Windows tool.',
      snippet(text),
    );
  }
  if (/\bmsiexec(?:\.exe)?\b/i.test(text) && /https?:\/\//i.test(text)) {
    return finding(
      'download-and-execute',
      'Downloads and runs a program',
      'critical',
      'It tells the Windows installer to install a package straight from a web address, which can run that package without a clear prompt.',
      snippet(text),
    );
  }
  if (/\bstart-bitstransfer\b/i.test(text) && /https?:\/\//i.test(text)) {
    return finding(
      'download-and-execute',
      'Downloads and runs a program',
      'high',
      'It downloads a file in the background with Start-BitsTransfer, a PowerShell tool often chained into running that file.',
      snippet(text),
    );
  }
  return null;
}

type PathRisk = 'critical' | 'high' | 'medium' | 'low' | 'none';

function classifyPath(target: string): PathRisk {
  let t = target.trim().replace(/^['"]+|['"]+$/g, '');
  if (!t || t.startsWith('-')) return 'none';
  t = t.replace(/\\/g, '/');
  const build = /^(?:\.\/|\.\.\/)?(?:node_modules|dist|build|\.next|out|target|vendor|\.cache|coverage|\.turbo|\.parcel-cache|tmp|temp|__pycache__|\.venv|venv|pods|\.gradle)\/?$/i;
  if (build.test(t)) return 'low';
  if (/^[a-z]:\/?\*/i.test(t) || t === '/*' || t === '*' || t === '/*/') return 'critical';

  const critical = [
    /^\/\*?$/,
    /^~$/,
    /^~\/\*$/,
    /^~\/?$/,
    /^\$home\/?$/i,
    /^\$\{home\}/i,
    /^\/(system|bin|usr|etc|boot|private|volumes|users|home)(\/|$)/i,
    /^[a-z]:\/?$/i,
    /^[a-z]:\/(windows|users|program files|program files \(x86\))(\/|$)/i,
    /^%(userprofile|systemroot|systemdrive)%/i,
    /^\$env:(userprofile|systemroot|systemdrive)/i,
    /^\*$/,
    /^\.\.$/,
  ];
  if (critical.some((re) => re.test(t))) return 'critical';
  if (/^~\/(documents|desktop|downloads|library|pictures|movies|music|\*)/i.test(t)) return 'high';
  if (/^\/users\/[^/]+\/?$/i.test(t) || /^\/home\/[^/]+\/?$/i.test(t)) return 'critical';
  if (/^~\/[^/]+\/?$/.test(t)) return 'high';
  return 'medium';
}

function rmRisk(argv: string[]): PathRisk {
  const name = commandName(argv[0]);
  if (!['rm', 'remove-item', 'ri'].includes(name)) return 'none';
  const flags = argv.filter((a) => a.startsWith('-')).join(' ').toLowerCase();
  const recursive = /recurse|\br\b|-r/.test(flags) || /(?:^|\s)-[a-z]*r/.test(flags) || /-rf\b|-fr\b/.test(flags);
  const targets = argv.slice(1).filter((a) => !a.startsWith('-') && a !== '--');
  if (!recursive && targets.length <= 1 && (targets.length === 0 || classifyPath(targets[0]) === 'none' || classifyPath(targets[0]) === 'low' || classifyPath(targets[0]) === 'medium')) {
    // A single non-recursive rm of a normal file is everyday.
    if (!recursive) return 'none';
  }
  if (!recursive) return 'none';
  if (targets.length === 0) return 'medium';
  const ranks: PathRisk[] = ['none', 'low', 'medium', 'high', 'critical'];
  let worst: PathRisk = 'none';
  for (const target of targets) {
    const risk = classifyPath(target);
    if (ranks.indexOf(risk) > ranks.indexOf(worst)) worst = risk;
  }
  return worst === 'none' ? 'medium' : worst;
}

function delRisk(argv: string[]): PathRisk {
  const name = commandName(argv[0]);
  if (!['del', 'erase', 'rd', 'rmdir'].includes(name)) return 'none';
  const switches = argv.filter((a) => a.startsWith('/') || a.startsWith('-')).map((a) => a.toLowerCase());
  const recursive = switches.some((s) => s === '/s' || s === '-s');
  const targets = argv.slice(1).filter((a) => !a.startsWith('/') && !a.startsWith('-'));
  if (!recursive && targets.every((t) => classifyPath(t) === 'none' || classifyPath(t) === 'low' || classifyPath(t) === 'medium')) {
    if (targets.some((t) => classifyPath(t) === 'critical' || classifyPath(t) === 'high')) {
      return classifyPath(targets.find((t) => classifyPath(t) === 'critical' || classifyPath(t) === 'high') || '');
    }
    return 'none';
  }
  if (targets.some((t) => classifyPath(t) === 'critical')) return 'critical';
  if (targets.some((t) => classifyPath(t) === 'high')) return 'high';
  if (recursive) return 'medium';
  return 'none';
}

function destructiveFinding(scripts: ParsedScript[], text: string): Finding | null {
  let worst: PathRisk = 'none';
  const ranks: PathRisk[] = ['none', 'low', 'medium', 'high', 'critical'];
  for (const cmd of allCommands(scripts)) {
    const risks = [rmRisk(cmd.argv), delRisk(cmd.argv)];
    for (const risk of risks) {
      if (ranks.indexOf(risk) > ranks.indexOf(worst)) worst = risk;
    }
    const name = commandName(cmd.argv[0]);
    if (name === 'format') worst = 'critical';
    if (name === 'diskutil' && cmd.argv.some((a) => /erase/i.test(a))) worst = 'critical';
    if (name === 'dd' && cmd.argv.some((a) => /^of=\/dev\//i.test(a))) worst = 'critical';
    if (name === 'mkfs' || name.startsWith('mkfs.')) worst = 'critical';
    if (name === 'diskpart' && /\bclean\b/i.test(cmd.raw)) worst = 'critical';
  }
  if (/\bremove-item\b[\s\S]{0,80}-recurse\b/i.test(text) && worst === 'none') {
    const target = text.match(/remove-item\s+([^\s]+)/i)?.[1] || '';
    worst = classifyPath(target);
    if (worst === 'none') worst = 'medium';
  }
  if (/\bformat\s+[a-z]:/i.test(text)) worst = 'critical';
  if (/\bdiskutil\b[\s\S]{0,40}\berase/i.test(text)) worst = 'critical';

  if (worst === 'none') return null;
  if (worst === 'critical') {
    return finding(
      'destructive',
      'Deletes a lot, maybe the whole disk',
      'critical',
      'This erases a whole drive, a home folder, or another huge location, and those files do not go to a trash can.',
      snippet(text),
    );
  }
  if (worst === 'high') {
    return finding(
      'destructive',
      'Deletes personal files',
      'high',
      'This permanently deletes a personal folder such as Documents, Desktop, or Downloads.',
      snippet(text),
    );
  }
  if (worst === 'low') {
    return finding(
      'destructive',
      'Deletes a folder',
      'low',
      'This permanently deletes a folder, which is common for build folders like node_modules, but only if that folder name is the one you meant.',
      snippet(text),
    );
  }
  return finding(
    'destructive',
    'Deletes files',
    'medium',
    'This permanently deletes a folder and everything inside it, with no trash can.',
    snippet(text),
  );
}

function privilegeFinding(scripts: ParsedScript[], text: string): Finding | null {
  for (const cmd of allCommands(scripts)) {
    const name = commandName(cmd.argv[0]);
    if (['sudo', 'doas', 'pkexec', 'runas'].includes(name)) {
      return finding(
        'privilege-escalation',
        'Runs as the administrator',
        'medium',
        'It asks to run as the administrator, so a mistake or a trick can change the whole computer, not just one folder.',
        snippet(cmd.raw || text),
      );
    }
  }
  if (/start-process\b[\s\S]{0,160}-verb\s+runas/i.test(text) || /with administrator privileges/i.test(text)) {
    return finding(
      'privilege-escalation',
      'Runs as the administrator',
      'medium',
      'It asks to run as the administrator, so a mistake or a trick can change the whole computer, not just one folder.',
      snippet(text),
    );
  }
  return null;
}

function persistenceFinding(text: string): Finding | null {
  const crontab =
    /\bcrontab\b/i.test(text) &&
    !(/\bcrontab\s+-l\b/i.test(text) && !/\|/.test(text) && !/\bcrontab\s+-e\b/i.test(text));
  const launch = /\blaunchctl\b[\s\S]{0,60}\b(load|bootstrap|enable|submit)\b/i.test(text) || /LaunchAgents|LaunchDaemons/i.test(text);
  const schtasks = /\bschtasks(?:\.exe)?\b[\s\S]{0,80}\/create\b/i.test(text);
  const runKey =
    /\\Software\\Microsoft\\Windows\\CurrentVersion\\Run(Once)?\b/i.test(text) &&
    /\b(reg(?:\.exe)?\s+add|new-itemproperty|set-itemproperty)\b/i.test(text);
  const startup = /\\Start Menu\\Programs\\Startup\b/i.test(text) || /shell:startup/i.test(text);
  if (!(crontab || launch || schtasks || runKey || startup)) return null;
  const withPayload = /https?:\/\/|\b(iex|powershell|mshta|curl|wget)\b/i.test(text);
  return finding(
    'persistence',
    'Sets itself to run again later',
    withPayload ? 'critical' : 'high',
    'It sets a program to start again later or at every login, which is how malware stays after a restart.',
    snippet(text),
  );
}

function securityFinding(text: string): Finding | null {
  if (/xattr\b[\s\S]{0,80}-d\b[\s\S]{0,40}com\.apple\.quarantine/i.test(text) || /\bxattr\s+-cr?\b/i.test(text)) {
    return finding(
      'security-disabled',
      'Turns off a safety check',
      'high',
      'It removes the Mac quarantine label, which is the warning macOS shows before you open a downloaded app.',
      snippet(text),
    );
  }
  if (/\bspctl\b[\s\S]{0,40}--(?:master|global)-disable/i.test(text) || /\bcsrutil\s+disable\b/i.test(text)) {
    return finding(
      'security-disabled',
      'Turns off a safety check',
      'critical',
      'It turns off Gatekeeper or another system protection, so the Mac will stop blocking untrusted programs.',
      snippet(text),
    );
  }
  if (/\bset-mppreference\b[\s\S]{0,240}-disable\w+\s+\$true/i.test(text) || /\badd-mppreference\b[\s\S]{0,160}-exclusion/i.test(text) || /\bset-mppreference\b[\s\S]{0,160}-exclusion/i.test(text)) {
    return finding(
      'security-disabled',
      'Turns off a safety check',
      'critical',
      'It turns off Microsoft Defender or tells Defender to ignore a folder, which is something malware does right before installing itself.',
      snippet(text),
    );
  }
  if (/\bset-executionpolicy\b[\s\S]{0,80}\b(bypass|unrestricted)\b/i.test(text) || /-executionpolicy\s+bypass\b/i.test(text) || /-ep\s+bypass\b/i.test(text)) {
    return finding(
      'security-disabled',
      'Turns off a safety check',
      'high',
      'It tells PowerShell to skip its script safety check, so a downloaded script can run without the usual warning.',
      snippet(text),
    );
  }
  if (/\bnetsh\b[\s\S]{0,80}advfirewall[\s\S]{0,40}\boff\b/i.test(text) || /\bufw\b[\s\S]{0,20}\bdisable\b/i.test(text)) {
    return finding(
      'security-disabled',
      'Turns off a safety check',
      'high',
      'It turns off the firewall, which is the part of the system that blocks unwanted network connections.',
      snippet(text),
    );
  }
  return null;
}

function credentialFinding(text: string): Finding | null {
  if (/\bsecurity\b[\s\S]{0,100}\b(dump-keychain|find-generic-password|find-internet-password|export)\b/i.test(text)) {
    return finding(
      'credential-theft',
      'Reads saved passwords',
      'critical',
      'It reads passwords out of the Mac Keychain, which is where Safari and other apps store logins.',
      snippet(text),
    );
  }
  if (/\bosascript\b[\s\S]{0,400}display dialog[\s\S]{0,200}(password|hidden answer)/i.test(text)) {
    return finding(
      'credential-theft',
      'Pops up a fake password box',
      'critical',
      'It opens a Mac dialog that asks for a password, which is a common way for a scam page to steal your login.',
      snippet(text),
    );
  }
  if (/\b(login data|web data|local state|logins\.json|key4\.db|cookies)\b/i.test(text) && /(chrome|edge|firefox|brave|user data|mozilla|appdata|library)/i.test(text)) {
    return finding(
      'credential-theft',
      'Reads saved passwords',
      'critical',
      'It touches a browser file that stores saved passwords or login cookies.',
      snippet(text),
    );
  }
  if (/(wallet\.dat|electrum|exodus|metamask|keystore)/i.test(text)) {
    return finding(
      'credential-theft',
      'Reads crypto wallet files',
      'critical',
      'It touches a cryptocurrency wallet file, which can be enough to steal the money in that wallet.',
      snippet(text),
    );
  }
  if (/(\.ssh\/(id_rsa|id_ed25519|id_ecdsa|id_dsa)|id_rsa|id_ed25519)/i.test(text) && !/\bssh-keygen\b/i.test(text)) {
    return finding(
      'credential-theft',
      'Reads private login keys',
      'critical',
      'It uses an SSH private key, which is a secret file that can let someone log in as you.',
      snippet(text),
    );
  }
  if (/\.ssh\b/i.test(text) && /\b(tar|zip|scp|curl|wget|iwr|compress-archive|copy|cp)\b/i.test(text)) {
    return finding(
      'credential-theft',
      'Reads private login keys',
      'critical',
      'It copies your SSH folder, which holds the secret keys used to log into servers.',
      snippet(text),
    );
  }
  if (/\b(lsass|sekurlsa|procdump|comsvcs\.dll)\b/i.test(text) || /\breg(?:\.exe)?\s+save\s+hklm\\(sam|system)\b/i.test(text)) {
    return finding(
      'credential-theft',
      'Reads saved passwords',
      'critical',
      'It targets Windows password storage, which is a step used to steal every account on the computer.',
      snippet(text),
    );
  }
  if (/\bcmdkey(?:\.exe)?\b/i.test(text) && /\/list\b/i.test(text)) {
    return finding(
      'credential-theft',
      'Lists saved Windows passwords',
      'high',
      'It lists Windows credentials the computer has saved, which can include account names for other systems.',
      snippet(text),
    );
  }
  return null;
}

function exfiltrationFinding(text: string): Finding | null {
  const upload =
    /\b(curl|wget)\b[\s\S]{0,200}(?:-d|--data(?:-binary|-raw|-urlencode)?)\s+@\S+/i.test(text) ||
    /\b(curl|wget)\b[\s\S]{0,160}(?:-T|--upload-file)\b/i.test(text) ||
    /\bcurl\b[\s\S]{0,160}(?:-F|--form)\s+\S*@/i.test(text) ||
    /\b(invoke-webrequest|iwr)\b[\s\S]{0,200}-infile\b/i.test(text) ||
    /\b(invoke-webrequest|iwr|curl)\b[\s\S]{0,120}-method\s+post\b[\s\S]{0,160}(get-content|type |cat )/i.test(text) ||
    /\b(curl|wget)\b[\s\S]{0,80}(?:-d|--data)\b[\s\S]{0,80}\$\(|`/i.test(text);
  if (!upload && !(/\b(scp|rsync)\b/i.test(text) && /(\.ssh|id_rsa|id_ed25519|login data|wallet)/i.test(text))) {
    return null;
  }
  const secret = /(\.ssh|id_rsa|id_ed25519|login data|wallet|key4\.db|shadow)/i.test(text);
  return finding(
    'exfiltration',
    'Sends files to another computer',
    secret ? 'critical' : 'high',
    secret
      ? 'It uploads a secret file, such as a password or a private key, to another computer on the internet.'
      : 'It uploads a file from this computer to somewhere else on the internet.',
    snippet(text),
  );
}

function hiddenFinding(text: string): Finding | null {
  const hiddenWindow = /-(?:w|windowstyle)\s+h(?:idden)?\b/i.test(text) || /-windowstyle\s+hidden\b/i.test(text);
  const headless = /\bconhost(?:\.exe)?\b[\s\S]{0,40}--headless\b/i.test(text);
  const startMin = /\bstart\s+\/min\b/i.test(text);
  if (!(hiddenWindow || headless || startMin)) return null;
  const withDownload = /https?:\/\/|\b(iex|iwr|irm|curl|wget|mshta|certutil)\b/i.test(text);
  return finding(
    'hidden-execution',
    'Hides the window',
    withDownload || hiddenWindow ? 'high' : 'medium',
    'It hides the window or runs with no window, so you would not see what the command is doing.',
    snippet(text),
  );
}

function obfuscationFinding(layers: DeobfuscationLayer[], text: string, decodedIsBad: boolean): Finding | null {
  if (layers.length === 0 && !/-(?:encodedcommand|enc)\s+\S{8,}/i.test(text)) return null;
  const techniques = new Set(layers.map((l) => l.technique));
  const strong = ['powershell-encoded', 'base64', 'base64-pipe', 'from-base64', 'char-code', 'hex', 'reverse'].some((t) =>
    techniques.has(t),
  );
  const encodedFailed = /-(?:encodedcommand|enc)\s+['"]?[A-Za-z0-9+/]{8,}/i.test(text) && !techniques.has('powershell-encoded');
  if (encodedFailed) {
    return finding(
      'obfuscation',
      'The real command is hidden',
      'critical',
      'This uses PowerShell’s encoded-command format and we could not turn it back into readable text, so you cannot see what it would do.',
      snippet(text),
    );
  }
  if (techniques.has('base64-pipe')) {
    return finding(
      'obfuscation',
      'The real command is hidden',
      'critical',
      'It hides a script as base64 and pipes the decoded text straight into a shell, so you never get to read the script first.',
      snippet(text),
    );
  }
  if (!strong && !techniques.has('invoke-expression') && !techniques.has('concat')) return null;
  if (strong) {
    return finding(
      'obfuscation',
      'The real command is hidden',
      decodedIsBad ? 'high' : 'high',
      'The command was scrambled so a person cannot read it, and honest install instructions do not need to hide the command.',
      snippet(layers[0]?.before || text),
    );
  }
  return finding(
    'obfuscation',
    'The real command is hidden',
    decodedIsBad ? 'high' : 'medium',
    'Part of the command is glued together or passed to Invoke-Expression, which hides what will actually run.',
    snippet(text),
  );
}

function downloadFileFinding(scripts: ParsedScript[], text: string, alreadyExec: boolean): Finding | null {
  if (alreadyExec) return null;
  for (const cmd of allCommands(scripts)) {
    const name = commandName(cmd.argv[0]);
    if (PACKAGE_MANAGERS.has(name)) continue;
    if (!DOWNLOADERS.has(name)) continue;
    if (!cmd.argv.some((a) => hasUrl(a) || /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(a))) continue;
    const url = cmd.argv.find((a) => hasUrl(a)) || 'the internet';
    return finding(
      'downloads-file',
      'Downloads a file',
      'medium',
      `It downloads a file from ${url}. That alone does not run it, but do not open the file just because a website told you to.`,
      snippet(cmd.raw || text),
    );
  }
  return null;
}

function remoteLoginFinding(scripts: ParsedScript[]): Finding | null {
  for (const cmd of allCommands(scripts)) {
    const name = commandName(cmd.argv[0]);
    if (name === 'ssh' || name === 'sftp') {
      return finding(
        'remote-login',
        'Logs into another computer',
        'low',
        'It logs into another computer, which is normal for administrators, but only if you meant to connect to that exact machine.',
        snippet(cmd.raw),
      );
    }
    if (name === 'docker' && (cmd.argv[1] || '').toLowerCase() === 'run') {
      const mountsSocket = cmd.argv.some((a) => /docker\.sock|\/var\/run\/docker\.sock/.test(a));
      return finding(
        'remote-login',
        'Runs a packaged program',
        mountsSocket ? 'high' : 'medium',
        mountsSocket
          ? 'It starts a container with access to the Docker control socket, which can give that container control of other containers.'
          : 'It downloads and starts a packaged program in Docker. Only do that for a package you chose on purpose.',
        snippet(cmd.raw),
      );
    }
  }
  return null;
}

function packageUrlOrNpx(scripts: ParsedScript[]): Finding | null {
  for (const cmd of allCommands(scripts)) {
    const name = commandName(cmd.argv[0]);
    if (name === 'npx' || (name === 'npm' && (cmd.argv[1] || '').toLowerCase() === 'exec')) {
      const tool = cmd.argv.find((a, i) => i > 0 && !a.startsWith('-')) || 'a tool';
      return finding(
        'downloads-file',
        'Downloads a tool and runs it',
        'medium',
        `It downloads ${tool} and runs it. That is normal for JavaScript projects, but only if you recognize the name.`,
        snippet(cmd.raw),
      );
    }
    const isPipModule = name === 'python' || name === 'python3';
    const manager = isPipModule && cmd.argv.some((a) => a.toLowerCase() === 'pip');
    if ((PACKAGE_MANAGERS.has(name) || manager) && cmd.argv.some((a) => hasUrl(a))) {
      return finding(
        'downloads-file',
        'Installs software from a web address',
        'medium',
        'It installs software from a web address. Only do that if you trust the address and you meant to install it.',
        snippet(cmd.raw),
      );
    }
  }
  return null;
}

function executableFinding(scripts: ParsedScript[]): Finding | null {
  for (const cmd of allCommands(scripts)) {
    if (commandName(cmd.argv[0]) !== 'chmod') continue;
    const makesRunnable = cmd.argv.some((arg) => arg.includes('+x') || arg === '755' || arg === '777' || arg === '4755');
    if (!makesRunnable) continue;
    return finding(
      'makes-executable',
      'Allows a file to run',
      cmd.argv.some((arg) => arg === '777' || arg === '4755') ? 'medium' : 'low',
      'It changes a file so the computer is allowed to run it. That is normal for a script you wrote, and a bad idea for a file a website just told you to download.',
      snippet(cmd.raw),
    );
  }
  return null;
}

function bareLolbin(scripts: ParsedScript[]): Finding | null {
  for (const cmd of allCommands(scripts)) {
    const name = commandName(cmd.argv[0]);
    if (name === 'rundll32') {
      return finding(
        'download-and-execute',
        'Runs a hidden Windows program',
        'high',
        'rundll32 runs code inside a Windows file, and pasted rundll32 lines are a common way to start malware.',
        snippet(cmd.raw),
      );
    }
    if (name === 'mshta') {
      return finding(
        'download-and-execute',
        'Runs a hidden Windows program',
        'high',
        'mshta runs HTML and script files, and websites that tell you to paste an mshta command are a known scam pattern.',
        snippet(cmd.raw),
      );
    }
  }
  return null;
}

export interface RuleInput {
  original: string;
  decoded: string;
  layers: DeobfuscationLayer[];
  scripts: ParsedScript[];
}

export function evaluateRules(input: RuleInput): Finding[] {
  const blob = `${input.original}\n${input.decoded}`;
  const found: Finding[] = [];

  const exec = pipelineIsDownloadExec(input.scripts) || textDownloadAndExecute(blob);
  if (exec) {
    found.push(
      finding(
        'download-and-execute',
        'Downloads and runs a program',
        'critical',
        'It downloads a program from the internet and runs it in one step, which is how fake CAPTCHA and “fix this error” pages install malware.',
        snippet(input.decoded || input.original),
      ),
    );
  }

  const lol = lolbin(blob);
  if (lol) found.push(lol);
  const bare = bareLolbin(input.scripts);
  if (bare) found.push(bare);

  const download = downloadFileFinding(input.scripts, blob, exec || Boolean(lol));
  if (download) found.push(download);

  const packaged = packageUrlOrNpx(input.scripts);
  if (packaged) found.push(packaged);

  const priv = privilegeFinding(input.scripts, blob);
  if (priv) found.push(priv);

  const dest = destructiveFinding(input.scripts, blob);
  if (dest) found.push(dest);

  const persist = persistenceFinding(blob);
  if (persist) found.push(persist);

  const security = securityFinding(blob);
  if (security) found.push(security);

  const creds = credentialFinding(blob);
  if (creds) found.push(creds);

  const exfil = exfiltrationFinding(blob);
  if (exfil) found.push(exfil);

  const hidden = hiddenFinding(blob);
  if (hidden) found.push(hidden);

  const login = remoteLoginFinding(input.scripts);
  if (login) found.push(login);

  const chmod = executableFinding(input.scripts);
  if (chmod) found.push(chmod);

  const badAlready = found.some((f) => f.severity === 'high' || f.severity === 'critical');
  const obf = obfuscationFinding(input.layers, blob, badAlready);
  if (obf) found.push(obf);

  return found;
}
