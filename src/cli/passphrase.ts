/**
 * Passphrase acquisition shared by the Node CLI wrappers.
 *
 * Order: explicit flag, `MELTIFY_PASSPHRASE`, then a prompt. The prompt hides
 * input on a TTY and reads one line otherwise, so a piped secret works with
 * `echo ... | meltify-...`.
 */

import process from 'node:process';
import { createInterface } from 'node:readline/promises';

async function readLineFromStdin(): Promise<string> {
  const readline = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of readline) {
    readline.close();
    return line;
  }
  return '';
}

function readHiddenFromTty(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stderr = process.stderr;
    let value = '';
    stderr.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    const finish = (result: string): void => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off('data', onData);
      stderr.write('\n');
      resolve(result);
    };

    const onData = (chunk: string): void => {
      for (const character of chunk) {
        if (character === '\r' || character === '\n') {
          finish(value);
          return;
        }
        if (character === '\u0003') {
          stdin.setRawMode(false);
          stdin.pause();
          stderr.write('\n');
          process.exit(130);
        }
        if (character === '\u007f' || character === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        value += character;
      }
    };

    stdin.on('data', onData);
  });
}

/** Resolves a passphrase from a flag, the environment, or a prompt. */
export async function resolvePassphrase(
  flagValue: string | undefined,
  prompt = 'Passphrase: ',
): Promise<string> {
  if (flagValue !== undefined) return flagValue;
  const fromEnv = process.env.MELTIFY_PASSPHRASE;
  if (fromEnv !== undefined) return fromEnv;
  return process.stdin.isTTY ? readHiddenFromTty(prompt) : readLineFromStdin();
}
