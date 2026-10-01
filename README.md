# Before You Paste

Before You Paste tells you what a command does, in plain English, **before** you paste it into Terminal, PowerShell, or the Windows Run box. It also says whether that command looks dangerous.

People are getting tricked by web pages that say “prove you are human” or “fix this error,” then tell them to press the Windows key and R, or to open Terminal, and paste a command. Chatbots also hand beginners commands they do not understand. This page is a place to read the command first.

It does not run the command. It does not upload the command. It works in your browser, including offline after the first visit.

## Use it

1. Copy the command from the page, the email, or the chat. Do not paste it into Terminal yet.
2. Paste it into the big box.
3. Read the verdict.

| Verdict | What it means |
| --- | --- |
| **Safe** | It looks like an everyday command, such as installing a named program. Safe is not a promise. It means this tool did not recognize a dangerous pattern. |
| **Caution** | Not a known virus one-liner, but part of it deserves a look. It might ask for an administrator password, or it might download a file. |
| **Dangerous** | It can damage the computer, hide what it is doing, or turn off a safety check. Do not run it unless you wrote it yourself. |
| **DO NOT RUN** | It matches a scam or a serious damage pattern. Close the page that gave it to you. |

Under the verdict you get:

- a plain-English description of each step
- the reasons for the rating, each with one sentence about why it matters
- if the command was scrambled, each layer we unscrambled, so you can see the real text

### Did a website tell you to paste this?

A real CAPTCHA does not ask you to paste a command. A real bank, Microsoft, Google, or Apple page does not ask you to paste a command to prove you are human.

If a site told you to do that, close the site. If you already ran the command, disconnect from the internet and ask someone you trust for help. Call a company only on a number you look up yourself, not a number written on the same page.

### Sharing a command

The page can put the command in the address after `#cmd=`. That part of the address stays on your device. It is not sent to a server. If you send the link to someone, they can read the command. It also stays in your browser history. Very long commands are not put in the link.

## Run it on your own computer

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm test
npm run dev
```

`npm run dev` prints a local address. Open it in your browser.

To make the files a host can serve:

```bash
npm run build
npm run preview
```

The finished site is the `dist/` folder. Put that folder on any static host: GitHub Pages, Netlify, or a plain web server. Paths are relative, so it works in a subfolder. There is no server-side code.

After one online visit, the page saves itself for offline use.

## What it checks

The checker is a set of fixed rules, not a chatbot. It knows how to read Terminal commands (bash and zsh), PowerShell, and Command Prompt, including pipes, `&&`, quotes, `$(...)`, backticks, and line breaks. It tries to undo common hiding tricks and shows each step:

- PowerShell `-EncodedCommand` (base64 in UTF-16)
- other base64, including `echo ... | base64 -d | sh`
- hex and character-number lists
- strings glued together with `+`
- backwards text
- `Invoke-Expression` / `iex`

The danger rules cover download-and-run one-liners, administrator rights, deleting large parts of a disk, programs that set themselves to start later, turning off Defender or Gatekeeper, reading passwords and keys, uploading files, and hidden windows.

## Limits

Safe does not mean “this cannot hurt you.” It means none of the patterns in this tool matched. New hiding tricks can slip through. This is not antivirus. See [SECURITY.md](SECURITY.md).

If you want to add a pattern, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
