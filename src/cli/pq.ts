#!/usr/bin/env node
/**
 * `meltify-pq` command-line wrapper.
 *
 * Converts a password-protected Ed25519 OpenSSH key into a composite
 * `ssh-mldsa44-ed25519` key. The key construction and marshalling live in the
 * isomorphic core; this file handles files and the passphrase.
 *
 * The ML-DSA-44 seed is derived deterministically from the Ed25519 seed, so the
 * same source key always produces the same composite key.
 */

import { access, readFile, writeFile } from 'node:fs/promises';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { MeltifyError } from '../core/errors.js';
import { marshalOpenSSHMldsa44Ed25519Key } from '../core/ssh/marshal.js';
import { parseEncryptedOpenSSHKey, sshFingerprintSha256 } from '../core/ssh/parse.js';
import { resolvePassphrase } from './passphrase.js';

const HELP = `meltify-pq — convert an Ed25519 OpenSSH key to ssh-mldsa44-ed25519

Usage:
  meltify-pq --key <file> [options]

Reads a password-protected Ed25519 OpenSSH private key and writes a new
composite ssh-mldsa44-ed25519 private key plus its public key. The ML-DSA-44
seed is derived from the Ed25519 seed with HKDF-SHA256 and a fixed label, so
the same input key always produces the same output key.

Security note: the new key reuses the Ed25519 half of the source key. The
composite-key draft says not to reuse component key material between composite
and non-composite keys. If the source key stays in use, keep that in mind.

Options:
  --key <file>             Password-protected OpenSSH Ed25519 key (required)
  --out <file>             Output private key (default: <key>-mldsa44-ed25519)
  --comment <text>         Public key comment (default: source comment)
  --new-passphrase <value> Passphrase for the output key (default: source passphrase)
  --passphrase <value>     Source passphrase (prefer MELTIFY_PASSPHRASE or the prompt)
  --force                  Overwrite existing output files
  --json                   Print metadata as JSON
  -h, --help               Show this help
`;

interface CliValues {
  key?: string;
  out?: string;
  comment?: string;
  'new-passphrase'?: string;
  passphrase?: string;
  force: boolean;
  json: boolean;
  help: boolean;
}

function fail(message: string): never {
  process.stderr.write(`meltify-pq: ${message}\n`);
  process.exit(1);
}

function parseCli(argv: string[]): CliValues {
  try {
    const { values } = parseArgs({
      args: argv,
      allowPositionals: false,
      options: {
        key: { type: 'string' },
        out: { type: 'string' },
        comment: { type: 'string' },
        'new-passphrase': { type: 'string' },
        passphrase: { type: 'string' },
        force: { type: 'boolean', default: false },
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
    return values as CliValues;
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

async function assertAbsent(path: string, force: boolean): Promise<void> {
  if (force) return;
  try {
    await access(path);
  } catch {
    return;
  }
  fail(`refusing to overwrite ${path}; pass --force to replace`);
}

async function writeKeyFile(path: string, data: string, mode: number): Promise<void> {
  await writeFile(path, data, { mode });
}

async function main(): Promise<void> {
  const values = parseCli(process.argv.slice(2));

  if (values.help) {
    process.stdout.write(HELP);
    return;
  }

  const keyPath = values.key;
  if (keyPath === undefined) fail('--key is required');

  const pem = await readFile(keyPath, 'utf8');
  const passphrase = await resolvePassphrase(values.passphrase);
  if (passphrase === '') fail('passphrase is required');

  const source = parseEncryptedOpenSSHKey(pem, passphrase);
  const outPath = values.out ?? `${keyPath}-mldsa44-ed25519`;
  const pubPath = `${outPath}.pub`;
  const newPassphrase = values['new-passphrase'] ?? passphrase;
  if (newPassphrase === '') fail('--new-passphrase must not be empty');

  const comment = values.comment ?? source.comment;
  const result = marshalOpenSSHMldsa44Ed25519Key(source.seed, newPassphrase, {
    comment,
    rounds: source.rounds,
  });
  const fingerprint = sshFingerprintSha256(result.key.publicKeyBlob);

  await assertAbsent(outPath, values.force);
  await assertAbsent(pubPath, values.force);
  await writeKeyFile(outPath, result.pem, 0o600);
  await writeKeyFile(pubPath, `${result.key.publicKeyLine}\n`, 0o644);

  if (values.json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          algorithm: 'ssh-mldsa44-ed25519',
          fingerprint,
          publicKey: result.key.publicKeyLine,
          privateKeyPath: outPath,
          publicKeyPath: pubPath,
        },
        null,
        2,
      )}\n`,
    );
    return;
  }

  process.stdout.write(`${result.key.publicKeyLine}\n`);
  process.stderr.write(`Fingerprint: ${fingerprint}\n`);
  process.stderr.write(`Wrote private key: ${outPath}\n`);
  process.stderr.write(`Wrote public key:  ${pubPath}\n`);
}

main().catch((error: unknown) => {
  if (error instanceof MeltifyError) {
    fail(`${error.code}: ${error.message}`);
  }
  fail(error instanceof Error ? error.message : String(error));
});
