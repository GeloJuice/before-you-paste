import { commandName, hasUrl, snippet } from './text';
import type { ExplanationPiece } from './types';
import { iterCommands, type ParsedScript, type Pipeline, type SimpleCommand, type Statement } from './tokenize';

function urlIn(argv: string[]): string | undefined {
  return argv.find((a) => /^https?:\/\//i.test(a) || /^ftp:\/\//i.test(a));
}

function explainGit(argv: string[]): string {
  const sub = (argv[1] || '').toLowerCase();
  const url = urlIn(argv);
  switch (sub) {
    case 'clone':
      return url
        ? `Copies a project from ${url} onto this computer.`
        : 'Copies a project from the internet onto this computer.';
    case 'status':
      return 'Shows which files in this project have changed.';
    case 'pull':
      return 'Downloads new changes other people made to this project.';
    case 'push':
      return 'Uploads the changes you already saved in this project.';
    case 'fetch':
      return 'Looks up new changes for this project without merging them yet.';
    case 'log':
      return 'Shows the history of saved changes in this project.';
    case 'diff':
      return 'Shows what is different in the files you changed.';
    case 'add':
      return 'Marks files so they will be included in your next saved change.';
    case 'commit':
      return 'Saves a snapshot of your changes on this computer.';
    case 'checkout':
    case 'switch':
      return 'Moves this project to a different saved version or branch.';
    case 'branch':
      return 'Shows or creates a branch, which is a line of saved changes.';
    case 'merge':
      return 'Combines another line of changes into the one you are on.';
    case 'init':
      return 'Starts change-tracking in this folder.';
    case 'remote':
      return 'Shows or changes where this project is copied from.';
    case 'stash':
      return 'Sets your unfinished changes aside for a moment.';
    case 'tag':
      return 'Marks a saved point in the project history.';
    case 'config':
      return 'Changes a git setting, such as the name on your commits.';
    default:
      return 'Uses git, the tool that tracks changes in a project.';
  }
}

function packageInstall(manager: string, argv: string[]): string {
  const skip = new Set(['install', 'i', 'add', 'upgrade', 'update', 'uninstall', 'remove', 'search', 'info', 'show', 'list', 'ls', '--version', '-y', '-yq']);
  const name = argv.slice(1).find((a) => !a.startsWith('-') && !skip.has(a.toLowerCase()));
  const verb = (argv[1] || '').toLowerCase();
  if (verb === 'run') {
    const scriptName = argv[2] && !argv[2].startsWith('-') ? argv[2] : 'the one this project defines';
    return `Runs the project script named ${scriptName}.`;
  }
  if (verb === 'test') return 'Runs this project’s automated tests.';
  if (verb === 'start') return 'Starts this project the way its package file describes.';
  if (verb === 'init') return 'Creates a starter project file in this folder.';
  if (verb === 'ci') return 'Installs the exact packages this project pinned, using a clean download.';
  if (verb === 'search') return `Searches ${manager} for software. It does not install anything by itself.`;
  if (verb === 'uninstall' || verb === 'remove') {
    return name ? `Removes the package ${name} using ${manager}.` : `Removes a package using ${manager}.`;
  }
  if (verb === 'update' || verb === 'upgrade') {
    return name
      ? `Updates ${name} using ${manager}.`
      : `Updates software using ${manager}.`;
  }
  if (verb === 'list' || verb === 'ls' || verb === 'show' || verb === 'info' || verb === 'freeze' || verb === 'outdated') {
    return `Looks up package information with ${manager}. It does not install anything.`;
  }
  if (!verb || verb === 'install' || verb === 'i' || verb === 'add' || verb.startsWith('-')) {
    return name
      ? `Downloads and installs ${name} using ${manager}.`
      : `Downloads and installs packages this project asked for, using ${manager}.`;
  }
  return `Uses ${manager}.`;
}

function explainKnown(argv: string[]): string | null {
  const name = commandName(argv[0]);
  const url = urlIn(argv);
  switch (name) {
    case 'ls':
    case 'dir':
      return 'Lists the files in a folder.';
    case 'cd':
    case 'set-location':
    case 'sl':
      return argv[1] ? `Moves into the folder ${argv[1]}.` : 'Shows or changes the current folder.';
    case 'pwd':
    case 'get-location':
    case 'gl':
      return 'Shows which folder you are in.';
    case 'cat':
    case 'type':
    case 'get-content':
    case 'gc':
      return argv[1] ? `Shows the contents of ${argv[1]}.` : 'Shows the contents of a file.';
    case 'echo':
    case 'write-output':
    case 'printf':
      return 'Prints text. It does not install or delete anything by itself.';
    case 'mkdir':
    case 'md':
      return argv[1] ? `Creates a folder named ${argv[1]}.` : 'Creates a folder.';
    case 'touch':
      return argv[1] ? `Creates an empty file named ${argv[1]}, or updates its time.` : 'Creates an empty file.';
    case 'cp':
    case 'copy':
      return 'Copies a file or folder.';
    case 'mv':
    case 'move':
    case 'ren':
      return 'Renames or moves a file or folder.';
    case 'rm':
    case 'del':
    case 'erase':
    case 'ri':
    case 'remove-item':
      return 'Deletes files or folders. Deleted this way, they do not go to a trash can.';
    case 'clear':
    case 'cls':
      return 'Clears the text on the screen. It does not change your files.';
    case 'whoami':
      return 'Prints the name of the account you are using.';
    case 'date':
    case 'get-date':
      return 'Prints the date and time.';
    case 'uname':
      return 'Prints what kind of computer and system this is.';
    case 'df':
      return 'Shows how full the disks are.';
    case 'du':
      return 'Shows how much space folders are using.';
    case 'ps':
    case 'get-process':
      return 'Lists programs that are running.';
    case 'ping':
      return argv[1] ? `Checks whether ${argv[1]} answers over the network.` : 'Checks whether another computer answers over the network.';
    case 'ipconfig':
    case 'ifconfig':
      return 'Shows this computer’s network addresses.';
    case 'which':
    case 'where':
    case 'where.exe':
      return 'Shows where a program is installed.';
    case 'man':
    case 'get-help':
      return 'Opens the built-in help for a command.';
    case 'history':
      return 'Shows commands typed earlier in this window.';
    case 'sudo':
    case 'doas':
    case 'pkexec':
      return 'Runs the rest as the administrator. The computer may ask for your password.';
    case 'runas':
      return 'Runs a program as another user, often an administrator.';
    case 'git':
      return explainGit(argv);
    case 'brew':
      return packageInstall('Homebrew, a Mac software installer', argv);
    case 'apt':
    case 'apt-get':
      return packageInstall('apt, a Linux software installer', argv);
    case 'dnf':
    case 'yum':
    case 'pacman':
      return packageInstall(name, argv);
    case 'npm':
      return packageInstall('npm, a JavaScript package installer', argv);
    case 'pnpm':
      return packageInstall('pnpm, a JavaScript package installer', argv);
    case 'yarn':
      return packageInstall('yarn, a JavaScript package installer', argv);
    case 'bun':
      return packageInstall('bun, a JavaScript toolkit', argv);
    case 'pip':
    case 'pip3':
      return packageInstall('pip, a Python package installer', argv);
    case 'winget':
      return packageInstall('winget, a Windows software installer', argv);
    case 'choco':
      return packageInstall('Chocolatey, a Windows software installer', argv);
    case 'cargo':
      return argv[1] === 'install'
        ? 'Downloads and installs a Rust program.'
        : 'Uses cargo, the Rust build tool.';
    case 'go':
      return argv[1] === 'install' ? 'Downloads and installs a Go program.' : 'Uses the Go programming tools.';
    case 'python':
    case 'python3':
      if ((argv[1] || '') === '--version' || (argv[1] || '') === '-V') return 'Prints the installed Python version.';
      if ((argv[1] || '') === '-m' && (argv[2] || '').toLowerCase() === 'pip') return packageInstall('pip, a Python package installer', argv.slice(2));
      if ((argv[1] || '') === '-c') return 'Runs a short Python program that is written inside this command.';
      return argv[1] ? `Runs the Python file ${argv[1]}.` : 'Starts Python.';
    case 'node':
      if ((argv[1] || '') === '--version' || (argv[1] || '') === '-v') return 'Prints the installed Node.js version.';
      if ((argv[1] || '') === '-e' || (argv[1] || '') === '--eval') return 'Runs a short JavaScript program written inside this command.';
      return argv[1] ? `Runs the JavaScript file ${argv[1]}.` : 'Starts Node.js.';
    case 'npx':
      return 'Downloads a JavaScript tool and runs it.';
    case 'code':
      return 'Opens Visual Studio Code.';
    case 'open':
    case 'explorer':
      return 'Opens a file or folder in the normal way, like double-clicking it.';
    case 'docker': {
      const sub = (argv[1] || '').toLowerCase();
      if (sub === 'ps') return 'Lists Docker containers that are running. It does not start a new one.';
      if (sub === 'images') return 'Lists Docker images saved on this computer.';
      if (sub === 'version') return 'Prints the installed Docker version.';
      if (sub === 'run') return 'Starts a container, which is a packaged program that can also download and run software.';
      return 'Uses Docker.';
    }
    case 'make':
      return 'Runs the build steps listed for this project.';
    case 'curl':
      if (url) return `Downloads data from ${url}, or sends data there, using curl.`;
      return 'Contacts another computer using curl.';
    case 'wget':
      if (url) return `Downloads a file from ${url}.`;
      return 'Downloads a file with wget.';
    case 'iwr':
    case 'irm':
    case 'invoke-webrequest':
    case 'invoke-restmethod':
      return url
        ? `Downloads data from ${url} using PowerShell.`
        : 'Downloads data from the internet using PowerShell.';
    case 'iex':
    case 'invoke-expression':
      return 'Runs whatever text it is given as a PowerShell command. The real action may be hidden in that text.';
    case 'bash':
    case 'sh':
    case 'zsh':
    case 'dash':
      if (argv.includes('-c')) return 'Runs the quoted text as a terminal command.';
      return argv[1] ? `Runs the script file ${argv[1]}.` : 'Starts a shell, the program that runs terminal commands.';
    case 'powershell':
    case 'pwsh':
      return 'Starts PowerShell. Flags can hide the window or run a command that is written further along.';
    case 'cmd':
      return 'Starts Command Prompt and can run the rest of the line.';
    case 'mshta':
      return url
        ? `Opens ${url} with mshta, a Windows program that runs downloaded script files.`
        : 'Runs a script with mshta, a Windows program often abused to hide malware.';
    case 'certutil':
      if (argv.some((a) => /urlcache/i.test(a))) return 'Uses certutil to download a file. Certutil is a real Windows tool that scams misuse as a downloader.';
      if (argv.some((a) => /-hashfile/i.test(a))) return 'Calculates a fingerprint of a file. It does not run the file.';
      if (argv.some((a) => /-decode/i.test(a))) return 'Decodes a scrambled file with certutil. Scams use this to unpack a program.';
      return 'Uses certutil, a Windows certificate tool that is also a common malware building block.';
    case 'bitsadmin':
      return 'Uses bitsadmin, an old Windows download tool that scams use to fetch programs.';
    case 'regsvr32':
      return 'Registers or runs a Windows component. With a web address, it can run a script from the internet.';
    case 'rundll32':
      return 'Runs a piece of a Windows system file. Attackers use it to start hidden programs.';
    case 'msiexec':
      return url ? `Installs a Windows installer package from ${url}.` : 'Installs or manages a Windows installer package.';
    case 'schtasks':
      return argv.some((a) => /\/create/i.test(a))
        ? 'Creates a scheduled task, so something runs again later, including after you restart.'
        : 'Looks at or changes scheduled tasks.';
    case 'reg':
      return argv.some((a) => /^add$/i.test(a))
        ? 'Writes a setting into the Windows registry.'
        : 'Reads or changes the Windows registry, where Windows stores settings.';
    case 'crontab':
      return argv.some((a) => a === '-l') && !argv.includes('-')
        ? 'Shows scheduled jobs for your account. It does not add one.'
        : 'Edits the list of jobs that run on a timer for your account.';
    case 'launchctl':
      return 'Controls Mac background services, including ones that start at login.';
    case 'osascript':
      return 'Runs an AppleScript on the Mac. That can click, type, or pop up a window that asks for a password.';
    case 'security':
      return 'Uses the Mac security tool, which can read saved passwords from Keychain.';
    case 'xattr':
      return 'Changes extra file labels on a Mac, including the quarantine label that warns you about downloads.';
    case 'spctl':
      return 'Changes Gatekeeper, the Mac check that blocks untrusted apps.';
    case 'diskutil':
      return argv.some((a) => /erase/i.test(a))
        ? 'Erases a disk. Files on that disk would be gone.'
        : 'Looks at or changes disks on a Mac.';
    case 'format':
      return 'Erases a drive and prepares it as empty.';
    case 'dd':
      return 'Copies raw bytes, often straight onto a disk. A wrong destination overwrites that disk.';
    case 'ssh':
      return argv[1] ? `Opens a login to ${argv[1]}.` : 'Opens a remote login to another computer.';
    case 'scp':
      return 'Copies files to or from another computer.';
    case 'chmod':
      return argv.some((a) => a.includes('+x') || a === '755' || a === '777')
        ? 'Changes who is allowed to run a file.'
        : 'Changes who can read or change a file.';
    case 'ssh-keygen':
      return 'Creates a new login key for SSH. It does not send your existing keys anywhere.';
    case 'tar':
      return 'Packs files into one archive, or unpacks an archive.';
    case 'unzip':
    case 'gzip':
    case 'gunzip':
      return 'Compresses or unpacks a file.';
    case 'diff':
      return 'Shows the differences between two files.';
    case 'ping.exe':
      return 'Checks whether another computer answers over the network.';
    default:
      return null;
  }
}

function explainCommand(cmd: SimpleCommand): string {
  if (cmd.argv.length === 0) return 'Does something this tool could not separate into a program name.';
  const known = explainKnown(cmd.argv);
  if (known) return known;
  const name = commandName(cmd.argv[0]);
  const args = cmd.argv.slice(1).join(' ');
  if (!args) return `Runs the program “${name}”.`;
  return `Runs the program “${name}” with ${snippet(args, 120)}.`;
}

function isDownloaderName(name: string): boolean {
  return ['curl', 'wget', 'fetch', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod'].includes(name);
}

function isShellName(name: string): boolean {
  return ['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'pwsh', 'powershell', 'python', 'python3', 'perl', 'ruby', 'php', 'node', 'iex', 'invoke-expression', 'cmd'].includes(name);
}

function explainPipeline(pipeline: Pipeline): string {
  if (pipeline.commands.length >= 2) {
    const names = pipeline.commands.map((c) => commandName(c.argv[0]));
    const dl = pipeline.commands.find((c) => isDownloaderName(commandName(c.argv[0])));
    const laterShell = names.findIndex((n, i) => i > 0 && isShellName(n));
    if (dl && laterShell > 0) {
      const url = urlIn(dl.argv) || 'the internet';
      return `Downloads a program from ${url} and runs it immediately, without showing it to you or asking you to confirm.`;
    }
  }
  if (pipeline.commands.length === 1) return explainCommand(pipeline.commands[0]);
  const parts = pipeline.commands.map((c) => explainCommand(c).replace(/\.$/, ''));
  return `${parts.join(', then passes that result to the next step, which ')}.`;
}

function statementSnippet(st: Statement): string {
  return st.pipelines
    .map((p) => p.commands.map((c) => c.raw).join(' | '))
    .join(st.joiners.length ? ` ${st.joiners[0]} ` : ' ; ');
}

export function explainScript(scripts: ParsedScript[]): ExplanationPiece[] {
  const pieces: ExplanationPiece[] = [];
  for (const script of scripts) {
    for (const st of script.statements) {
      if (st.pipelines.length === 0) continue;
      const plain =
        st.pipelines.length === 1
          ? explainPipeline(st.pipelines[0])
          : st.pipelines
              .map((p, i) => {
                const bit = explainPipeline(p).replace(/\.$/, '');
                if (i === 0) return bit;
                const joiner = st.joiners[i - 1] === '||' ? 'If that fails, it then ' : 'If that works, it then ';
                return joiner + bit.charAt(0).toLowerCase() + bit.slice(1);
              })
              .join('. ') + '.';
      pieces.push({ snippet: snippet(statementSnippet(st), 220), plain });
    }
  }
  if (pieces.length === 0 && scripts.some((s) => iterCommands(s).length === 0)) {
    return [{ snippet: '', plain: 'This does not look like a command this tool recognizes.' }];
  }
  return pieces.slice(0, 12);
}

export function summaryFromPieces(pieces: ExplanationPiece[], decodedChanged: boolean): string {
  if (pieces.length === 0) {
    return 'We could not break this into steps. Treat it as unknown, and do not run it just because a website asked you to.';
  }
  const body = pieces
    .slice(0, 3)
    .map((p) => p.plain)
    .join(' ');
  if (!decodedChanged) return body;
  return `The pasted text was scrambled. Unscrambled, it does this: ${body}`;
}

export function commandLooksLikeDownload(argv: string[]): boolean {
  const name = commandName(argv[0]);
  if (!isDownloaderName(name)) return false;
  return argv.some((a) => hasUrl(a) || /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(a));
}
