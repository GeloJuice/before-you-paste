# Contributing

Thanks for helping ordinary people read a command before they run it. The checker is a fixed set of rules. Please do not add a network call, a backend, or a language model. The page must keep working offline, and it must never execute a command.

## Set up

```bash
npm install
npm test
```

`npm test` runs the tokenizer, the deobfuscator, the ratings, and the command corpus. `npm run build` typechecks and writes the static site to `dist/`.

## How a command is judged

The checker lives in `packages/engine` (`@before-you-paste/engine`). The website, the browser extension, and the command-line tool all use that package. They do not each keep their own copy of the rules.

1. `packages/engine/src/deobfuscate.ts` undoes one hiding trick at a time and records a layer a person can read.
2. `packages/engine/src/tokenize.ts` splits the readable text into commands for bash, PowerShell, or Command Prompt. Quotes, pipes, `&&`, substitutions, and line continuations are handled here.
3. `packages/engine/src/detect.ts` guesses which of those three the line was written for. The person can override it in the page.
4. `packages/engine/src/rules.ts` looks for dangerous patterns. Each finding has an id, a severity (`low`, `medium`, `high`, or `critical`), and **one sentence** that says why, written for someone who does not use a terminal.
5. `packages/engine/src/explain.ts` writes the “what this does” lines.
6. `packages/engine/src/analyze.ts` turns the strongest severity into a verdict:
   - no findings → **Safe**
   - low or medium → **Caution**
   - high → **Dangerous**
   - critical → **DO NOT RUN**

## Add a rule

1. Add the check in `packages/engine/src/rules.ts`. Reuse an existing id when it is the same kind of harm. The ids that the page is built around are:
   - `download-and-execute`
   - `privilege-escalation`
   - `destructive`
   - `persistence`
   - `security-disabled`
   - `credential-theft`
   - `exfiltration`
   - `hidden-execution`
   - `obfuscation`
2. Set the severity from what a non-technical person should do, not from how clever the command is. A one-step “download this and run it” is `critical`. `sudo apt install git` is `medium` (administrator password, but a normal installer). `rm -rf node_modules` is `low`. `rm -rf /` is `critical`.
3. Write the `why` as one sentence. Say what happens to the person’s computer or accounts.
4. If the command is a known program, add a plain-English line in `packages/engine/src/explain.ts` so the page does not fall back to “runs the program X.”
5. Add examples to the corpus:
   - a malicious example in `src/corpus/malicious.ts` that must **not** be rated Safe (aim for Dangerous or DO NOT RUN)
   - if the pattern sits near an everyday command, a benign example in `src/corpus/benign.ts`
6. Run `npm test`.

Benign false alarms are **Dangerous** or **DO NOT RUN** on a harmless command. That rate has to stay under 5%. **Caution** on `sudo` or on a plain download is expected, not a false alarm. Malicious commands must never be **Safe**.

## Defang every sample

Do not commit real malware addresses, live exploit payloads, or stolen-looking secrets that are real.

- Web addresses: `example.invalid` only.
- IP addresses: `192.0.2.0` through `192.0.2.255` only.
- Base64 and character codes in tests must decode to those same fake addresses.

The corpus test rejects other hosts.

## UI changes

The page is Preact, styled with `src/styles.css`. Keep it usable on a phone, in dark mode and light mode, with the keyboard, and at WCAG AA contrast. Do not add a font download, an analytics script, or a `fetch`. The offline test fails if `src/` starts calling the network.

## Commit style

Describe what a person can now understand or what rule you added. Do not commit `node_modules/` or `dist/`.
