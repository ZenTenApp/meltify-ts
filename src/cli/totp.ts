#!/usr/bin/env node
/**
 * `meltify-totp` command-line wrapper.
 *
 * The derivation lives in `src/core/totp.ts` and stays browser-safe. This file
 * is the only place that touches Node: it reads the encrypted OpenSSH key,
 * obtains the passphrase, and prints the report.
 *
 * Passphrase order: `--passphrase`, then `MELTIFY_PASSPHRASE`, then a prompt.
 * The prompt hides input on a TTY and reads one line otherwise, so a piped
 * secret works with `echo ... | meltify-totp ...`.
 */

import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';

import { MeltifyError } from '../core/errors.js';
import { parseEncryptedOpenSSHKey } from '../core/ssh/parse.js';
import { deriveSubaccountSeed } from '../core/subaccount.js';
import { buildTotpReport, totpCode, type TotpAlgorithm } from '../core/totp.js';
import { renderTotpText } from '../render/totp-text.js';

const HELP = `meltify-totp — derive a deterministic TOTP secret and otpauth URI

Usage:
  meltify-totp <url-or-label> --key <file> [options]

The URL is reduced to its origin: scheme, host, and non-default port. Path,
query, fragment, and credentials are ignored or rejected. A plain label is
trimmed and NFKC-normalized. The secret is derived from the seed, the canonical
source, the issuer, and the account, so all four must match to reproduce it.

Options:
  --key <file>           Password-protected OpenSSH Ed25519 key (required)
  --subaccount <label>   Derive the identity from a subaccount label
  --issuer <name>        otpauth issuer (default: URL host or label)
  --account <name>       otpauth account (default: URL host or label)
  --algorithm <name>     SHA1 (default), SHA256, or SHA512
  --digits <n>           Code length, 6 to 10 (default: 6)
  --period <seconds>     Code period, 1 to 3600 (default: 30)
  --at <unix-seconds>    Time for the printed code (default: now)
  --json                 Print JSON instead of the text report
  --color                Emit ANSI colors
  --passphrase <value>   Passphrase (prefer MELTIFY_PASSPHRASE or the prompt)
  -h, --help             Show this help
`;

function fail(message: string): never {
  process.stderr.write(`meltify-totp: ${message}\n`);
  process.exit(1);
}

function parseInteger(value: string | undefined, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value)) fail(`${name} must be a non-negative integer`);
  return Number.parseInt(value, 10);
}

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

interface CliValues {
  key?: string;
  subaccount?: string;
  issuer?: string;
  account?: string;
  algorithm?: string;
  digits?: string;
  period?: string;
  at?: string;
  passphrase?: string;
  json: boolean;
  color: boolean;
  help: boolean;
}

function parseCli(argv: string[]): { values: CliValues; positionals: string[] } {
  try {
    const parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        key: { type: 'string' },
        subaccount: { type: 'string' },
        issuer: { type: 'string' },
        account: { type: 'string' },
        algorithm: { type: 'string' },
        digits: { type: 'string' },
        period: { type: 'string' },
        at: { type: 'string' },
        passphrase: { type: 'string' },
        json: { type: 'boolean', default: false },
        color: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
    return { values: parsed.values as CliValues, positionals: parsed.positionals };
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

async function main(): Promise<void> {
  const { values, positionals } = parseCli(process.argv.slice(2));

  if (values.help) {
    process.stdout.write(HELP);
    return;
  }

  const [source, ...extra] = positionals;
  if (source === undefined) fail('pass a URL or a label');
  if (extra.length > 0) fail('pass exactly one URL or label');
  const keyPath = values.key;
  if (keyPath === undefined) fail('--key is required');

  const algorithm = (values.algorithm ?? 'SHA1').toUpperCase();
  if (algorithm !== 'SHA1' && algorithm !== 'SHA256' && algorithm !== 'SHA512') {
    fail('--algorithm must be SHA1, SHA256, or SHA512');
  }

  const pem = await readFile(keyPath, 'utf8');
  const passphrase =
    values.passphrase ??
    process.env.MELTIFY_PASSPHRASE ??
    (process.stdin.isTTY
      ? await readHiddenFromTty('Passphrase: ')
      : await readLineFromStdin());
  if (passphrase === '') fail('passphrase is required');

  const key = parseEncryptedOpenSSHKey(pem, passphrase);
  const seed =
    values.subaccount === undefined || values.subaccount === ''
      ? key.seed
      : deriveSubaccountSeed(key.seed, values.subaccount);

  const looksLikeUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(source);
  const report = buildTotpReport({
    seed,
    ...(looksLikeUrl ? { url: source } : { label: source }),
    issuer: values.issuer,
    account: values.account,
    algorithm: algorithm as TotpAlgorithm,
    digits: parseInteger(values.digits, '--digits'),
    period: parseInteger(values.period, '--period'),
  });

  const at = parseInteger(values.at, '--at');
  const timeMs = at === undefined ? Date.now() : at * 1000;

  if (values.json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          source: report.target.source,
          issuer: report.target.issuer,
          account: report.target.account,
          secretHex: Buffer.from(report.secret).toString('hex'),
          secretBase32: report.base32,
          uri: report.uri,
          algorithm: report.algorithm,
          digits: report.digits,
          period: report.period,
          code: totpCode(report.secret, timeMs, {
            algorithm: report.algorithm,
            digits: report.digits,
            period: report.period,
          }),
        },
        null,
        2,
      )}\n`,
    );
    return;
  }

  process.stdout.write(renderTotpText(report, { color: values.color, timeMs }));
}

main().catch((error: unknown) => {
  if (error instanceof MeltifyError) {
    fail(`${error.code}: ${error.message}`);
  }
  fail(error instanceof Error ? error.message : String(error));
});
