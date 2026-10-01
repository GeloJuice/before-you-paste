# Security

Before You Paste is a reading aid. It explains a command and compares it with known dangerous patterns. It is not antivirus, and a **Safe** verdict is not a guarantee.

## What this program refuses to do

- It never executes the pasted command, and it never shells out to bash, PowerShell, or cmd.
- It has no account, no database, and no analytics.
- The page does not call an API. The command is not uploaded.
- Decoding base64, hex, or character codes is string math only. The decoded text is shown. It is not passed to a shell.
- A link you copy puts the command in the URL hash (`#cmd=`). Browsers do not send the hash to the server. The hash does stay in local history, and anyone you send the link to can read it.
- The browser extension has no network permission and no remote code. A warning stays on your machine. **Report this page** opens a local instructions page; it does not submit the address. The only clipboard write is the button that clears what a page just copied.

## What can still go wrong

- A command can be dangerous in a way this tool does not recognize. New scam pages change their hiding tricks.
- A **Safe** or **Caution** verdict can be wrong. Read the plain-English steps, and do not run a command just because the page did not flash red.
- A **Dangerous** or **DO NOT RUN** verdict can also be wrong. Everyday administrator commands are rated **Caution** on purpose. A destructive command you really did mean to type will still be rated harshly.
- The tool does not look up web addresses and does not know whether a particular file on your computer is malware.
- Scrambled commands we cannot decode are treated as dangerous, because you cannot read them.

## Samples in this repository

Test commands and examples are defanged. Hosts are `example.invalid` or `192.0.2.x` (the documentation range). Do not replace those with live malware addresses or real payloads.

## If you already ran a bad command

Disconnect from the internet. Do not “fix” it by pasting a second command from the same website. From a different device, talk to someone you trust, or contact the company using a phone number or site you look up yourself.

## Reporting a problem

If a clearly malicious command is rated **Safe**, or a very common harmless command is rated **Dangerous** or **DO NOT RUN**, please open an issue and include the command with any real addresses replaced by `example.invalid`. If you are reporting a security bug in this website itself, do the same, and describe what the page did that it should not do.
