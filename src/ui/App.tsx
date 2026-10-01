import { useEffect, useMemo, useState } from 'preact/hooks';
import { analyze } from '../engine/analyze';
import type { ShellKind, VerdictId } from '../engine/types';
import { examples } from '../examples';
import { decodeShareHash, encodeShareHash } from '../share';

type ShellChoice = 'auto' | ShellKind;
type Theme = 'dark' | 'light';

const SHELLS: { id: ShellChoice; label: string }[] = [
  { id: 'auto', label: 'Auto-detect' },
  { id: 'bash', label: 'Terminal (Mac or Linux)' },
  { id: 'powershell', label: 'PowerShell' },
  { id: 'cmd', label: 'Command Prompt or Run box' },
];

function preferredTheme(): Theme {
  try {
    const saved = localStorage.getItem('byp-theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    /* Storage can be blocked. The system theme still works. */
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function severityWord(severity: string): string {
  if (severity === 'critical') return 'Critical';
  if (severity === 'high') return 'High';
  if (severity === 'medium') return 'Medium';
  return 'Low';
}

export function App() {
  const [command, setCommand] = useState('');
  const [shell, setShell] = useState<ShellChoice>('auto');
  const [theme, setTheme] = useState<Theme>(() => preferredTheme());
  const [copied, setCopied] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const initial = preferredTheme();
    setTheme(initial);
    document.documentElement.dataset.theme = initial;
    const fromHash = decodeShareHash(window.location.hash);
    if (fromHash) setCommand(fromHash);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const next = command ? encodeShareHash(command) : '';
    const url = next || window.location.pathname + window.location.search;
    if (command.length > 4000) {
      if (window.location.hash.startsWith('#cmd=')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      return;
    }
    if ((command && window.location.hash !== next) || (!command && window.location.hash.startsWith('#cmd='))) {
      window.history.replaceState(null, '', url);
    }
  }, [command, ready]);

  const analysis = useMemo(() => analyze(command, { shell }), [command, shell]);
  const shareable = command.trim().length > 0 && command.length <= 4000;
  const shareUrl =
    typeof window === 'undefined'
      ? ''
      : `${window.location.origin}${window.location.pathname}${window.location.search}${
          shareable ? encodeShareHash(command) : ''
        }`;

  function toggleTheme() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('byp-theme', next);
    } catch {
      /* Ignore storage failures. The toggle still works for this visit. */
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setCopied(false);
      const field = document.getElementById('share-url');
      if (field instanceof HTMLInputElement) field.select();
    }
  }

  function loadExample(value: string) {
    setCommand(value);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('result')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  return (
    <>
      <a class="skip" href="#command">
        Skip to the paste box
      </a>
      <div class="wrap">
        <header class="topbar">
          <div class="brand">Before You Paste</div>
          <button type="button" aria-pressed={theme === 'dark'} onClick={toggleTheme}>
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
        </header>

        <h1>Read it before you paste it.</h1>
        <p class="lede">
          Paste a command here to see what it does, in plain English, and whether it looks dangerous.
          Nothing is uploaded. Nothing is run.
        </p>
        <ol class="steps">
          <li>Copy the command from the page, email, or chat. Do not paste it into Terminal yet.</li>
          <li>Paste it in the box below.</li>
          <li>Read the verdict. If it says DO NOT RUN, close the page that gave it to you.</li>
        </ol>

        <section class="panel" aria-labelledby="paste-heading">
          <h2 id="paste-heading">The command</h2>
          <label class="field" for="command">
            Paste a command
          </label>
          <textarea
            id="command"
            value={command}
            spellcheck={false}
            autocapitalize="off"
            autocorrect="off"
            placeholder="Paste here. For example: brew install git"
            onInput={(event) => {
              setCopied(false);
              setCommand((event.currentTarget as HTMLTextAreaElement).value);
            }}
          />
          <p class="hint">This stays in your browser. The address bar can hold a copy so you can bookmark it. That copy is not sent to a server.</p>
          <div class="row">
            <label class="choice">
              How should we read this?
              <select value={shell} onChange={(event) => setShell((event.currentTarget as HTMLSelectElement).value as ShellChoice)}>
                {SHELLS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <div class="actions">
              <button type="button" onClick={() => setCommand('')}>
                Clear
              </button>
              <button type="button" class="primary" onClick={copyLink} disabled={!shareable}>
                {copied ? 'Link copied' : 'Copy link'}
              </button>
            </div>
          </div>
          {shareable ? (
            <>
              <label class="field" for="share-url">
                Link with this command in the address
              </label>
              <input id="share-url" class="share-url" readOnly value={shareUrl} onFocus={(event) => (event.currentTarget as HTMLInputElement).select()} />
              <p class="hint">
                Anyone you send this link to can read the command. It is not uploaded, but it will sit in this browser’s history.
              </p>
            </>
          ) : command.trim() ? (
            <p class="hint">This command is too long to put in a link. It is still only on this device.</p>
          ) : null}
        </section>

        <div id="result" class="result">
          {analysis.empty ? null : (
            <>
              <section
                class={`verdict verdict-${analysis.verdict}`}
                aria-live="polite"
                aria-atomic="true"
              >
                <p class="verdict-kicker">Verdict</p>
                <p class="verdict-label">{analysis.verdictLabel}</p>
                <p>{analysis.verdictSummary}</p>
                {analysis.verdict === 'safe' ? (
                  <p>Safe does not mean harmless. It means this tool did not recognize a dangerous pattern it knows about.</p>
                ) : null}
                {analysis.verdict === 'caution' ? (
                  <p>Caution means “please read this,” not “this is malware.”</p>
                ) : null}
              </section>

              <section class="panel" aria-labelledby="does-heading">
                <h2 id="does-heading">What this does</h2>
                <p>{analysis.summary}</p>
                <p class="hint">
                  Read as {analysis.shellLabel}. {analysis.shellReason}
                </p>
                {analysis.pieces.map((piece) => (
                  <article class="piece" key={piece.snippet + piece.plain}>
                    {piece.snippet ? <code class="block">{piece.snippet}</code> : null}
                    <p>{piece.plain}</p>
                  </article>
                ))}
              </section>

              {analysis.findings.length > 0 ? (
                <section class="panel" aria-labelledby="why-heading">
                  <h2 id="why-heading">Why this rating</h2>
                  <ul class="findings">
                    {analysis.findings.map((item) => (
                      <li class="finding" key={item.id}>
                        <h3>
                          <span class={`sev sev-${item.severity}`}>{severityWord(item.severity)}</span>
                          {item.title}
                        </h3>
                        <p>{item.why}</p>
                        {item.evidence ? <code class="block">{item.evidence}</code> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {analysis.layers.length > 0 ? (
                <section class="panel" aria-labelledby="layers-heading">
                  <h2 id="layers-heading">How it was scrambled</h2>
                  <p>We unscrambled the text in this order. Nothing was run.</p>
                  {analysis.layers.map((layer, index) => (
                    <article class="layer" key={`${layer.technique}-${index}`}>
                      <h3>
                        Step {index + 1}: {layer.title}
                      </h3>
                      <p>{layer.detail}</p>
                      <p class="hint">Before</p>
                      <pre>{clip(layer.before)}</pre>
                      <p class="hint">After</p>
                      <pre>{clip(layer.after)}</pre>
                    </article>
                  ))}
                </section>
              ) : null}
            </>
          )}

          <ClickFix hot={analysis.verdict === 'dangerous' || analysis.verdict === 'do-not-run'} />

          <section class="panel" aria-labelledby="examples-heading">
            <h2 id="examples-heading">Try an example</h2>
            <p>These use fake addresses only. example.invalid and 192.0.2.x are not real servers.</p>
            <ul class="gallery">
              {examples.map((example) => {
                const verdict = analyze(example.command).verdict;
                return (
                  <li key={example.id}>
                    <button type="button" onClick={() => loadExample(example.command)}>
                      <span class={`pill verdict-${verdict}`}>{labelFor(verdict)}</span>
                      <span class="ex-title">{example.title}</span>
                      <span class="ex-detail">{example.detail}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section class="panel" aria-labelledby="legend-heading">
            <h2 id="legend-heading">How to read the verdict</h2>
            <ul class="findings">
              <li class="finding">
                <h3>Safe</h3>
                <p>It looks like an everyday command, such as installing a named program or checking a project. Still only run it if you meant to.</p>
              </li>
              <li class="finding">
                <h3>Caution</h3>
                <p>Not a known malware one-liner, but it does something you should understand, like asking for an administrator password or downloading a file.</p>
              </li>
              <li class="finding">
                <h3>Dangerous</h3>
                <p>It can damage the computer, hide itself, or weaken a safety check. Do not run it unless you wrote it.</p>
              </li>
              <li class="finding">
                <h3>DO NOT RUN</h3>
                <p>It matches a scam or serious damage pattern. Close the site that gave it to you.</p>
              </li>
            </ul>
          </section>
        </div>

        <footer>
          <p>Before You Paste is free and open source under the MIT license. It is not antivirus and it is not affiliated with Apple, Microsoft, or Google.</p>
          <p>After the first visit it can work offline. It never sends the command anywhere.</p>
        </footer>
      </div>
    </>
  );
}

function labelFor(verdict: VerdictId): string {
  if (verdict === 'do-not-run') return 'Do not run';
  if (verdict === 'dangerous') return 'Dangerous';
  if (verdict === 'caution') return 'Caution';
  return 'Safe';
}

function clip(value: string): string {
  if (value.length <= 2000) return value;
  return `${value.slice(0, 2000)}\n… shortened for display`;
}

function ClickFix({ hot }: { hot: boolean }) {
  return (
    <section class={hot ? 'panel scam' : 'panel'} aria-labelledby="scam-heading">
      <h2 id="scam-heading">Did a website tell you to do this?</h2>
      <p>
        Some scam pages pretend to be a CAPTCHA, a browser update, or a “fix this error” box. They tell you to press the Windows key and R, or to open Terminal, and paste a command. This is often called ClickFix.
      </p>
      <p>
        <strong>A real CAPTCHA never asks you to paste a command.</strong> A real bank, Microsoft, Google, or Apple page will not ask you to paste a command to prove you are human.
      </p>
      <p>
        If a website gave you the command, close that website. Do not paste it into Terminal, PowerShell, or the Run box. If you already ran it, disconnect from the internet and ask someone you trust for help. Call a company only on a number you look up yourself, not a number printed on the same page.
      </p>
    </section>
  );
}
