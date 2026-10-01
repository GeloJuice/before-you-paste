import { run, useColor } from './main';

async function pipedText(): Promise<string | null> {
  if (process.argv.length > 2) return null;
  if (process.stdin.isTTY) return null;
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const result = run({
  argv: process.argv.slice(2),
  stdinText: await pipedText(),
  color: useColor(process.stdout, process.env),
});

process.stdout.write(result.output, () => {
  process.exit(result.code);
});
