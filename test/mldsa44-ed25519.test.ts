import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ctr } from '@noble/ciphers/aes.js';
import { base64 } from '@scure/base';
import { utf8ToBytes } from '@noble/hashes/utils.js';

import { bcryptPbkdf } from '../src/core/crypto/bcrypt-pbkdf.js';
import {
  MLDSA44_ED25519_ALG,
  MLDSA44_ED25519_DERIVATION_INFO,
  buildMldsa44Ed25519Key,
  deriveMldsa44Ed25519Seed,
} from '../src/core/ssh/mldsa44-ed25519.js';
import { marshalOpenSSHMldsa44Ed25519Key } from '../src/core/ssh/marshal.js';
import { decodeOpenSSHPem, parseEncryptedOpenSSHKey, sshFingerprintSha256 } from '../src/core/ssh/parse.js';
import { SshReader } from '../src/core/ssh/wire.js';

const here = dirname(fileURLToPath(import.meta.url));

function hex(value: string): Uint8Array {
  return Uint8Array.from(Buffer.from(value, 'hex'));
}

function bytesToHex(value: Uint8Array): string {
  return Buffer.from(value).toString('hex');
}

interface PrivateSection {
  cipher: string;
  outerPublicKeyBlob: Uint8Array;
  keyType: string;
  publicKey: Uint8Array;
  privateKey: Uint8Array;
  comment: string;
}

/** Decrypts an openssh-key-v1 key with its passphrase, for round-trip checks. */
function readPrivateSection(pem: string, passphrase: string): PrivateSection {
  const { der } = decodeOpenSSHPem(pem);
  const reader = new SshReader(der);
  reader.bytes(15); // AUTH_MAGIC
  const cipher = reader.stringUtf8();
  reader.stringUtf8(); // kdf
  const kdfOptions = reader.string();
  expect(reader.u32()).toBe(1);
  const outerPublicKeyBlob = reader.string();
  const encrypted = reader.string();

  const options = new SshReader(kdfOptions);
  const salt = options.string();
  const rounds = options.u32();
  const derived = bcryptPbkdf(utf8ToBytes(passphrase), salt, rounds, 48);
  const plain = ctr(derived.subarray(0, 32), derived.subarray(32)).decrypt(encrypted);

  const section = new SshReader(plain);
  const check1 = section.u32();
  const check2 = section.u32();
  expect(check1).toBe(check2);
  const keyType = section.stringUtf8();
  const publicKey = section.string();
  const privateKey = section.string();
  const comment = section.stringUtf8();
  expect(section.rest().every((byte, index) => byte === ((index + 1) & 0xff))).toBe(true);

  return { cipher, outerPublicKeyBlob, keyType, publicKey, privateKey, comment };
}

describe('ssh-mldsa44-ed25519 key construction', () => {
  it('matches OpenSSH key generation for a known seed pair', () => {
    // Seeds and fingerprint taken from OpenSSH's own test vector
    // regress/unittests/sshkey/testdata/mldsa44_ed25519_1. This pins byte
    // compatibility with OpenSSH's seeded ML-DSA key generation.
    const mldsaSeed = hex('7653e062e98ae9dc387c3c501288f4533e5369a2aec64460e702d9cd33945ad0');
    const ed25519Seed = hex('7b90c43655382ca5f565a1e5c84a7e467ce05daa8af5e0e059321382344cebce');
    const key = buildMldsa44Ed25519Key(ed25519Seed, { mldsaSeed });

    expect(key.publicKey).toHaveLength(1344);
    expect(key.privateKey).toHaveLength(64);
    expect(key.publicKeyBlob).toHaveLength(4 + MLDSA44_ED25519_ALG.length + 4 + 1344);
    expect(bytesToHex(key.publicKey.subarray(1312))).toBe(bytesToHex(key.ed25519PublicKey));
    expect(sshFingerprintSha256(key.publicKeyBlob)).toBe(
      'SHA256:PwdCORll4fc1VZuqA0RN3k0MLS16G7vc0KffRBzIiHw',
    );
  });

  it('derives a stable, domain-separated ML-DSA seed', () => {
    const seed = Uint8Array.from({ length: 32 }, (_, index) => index);
    const derived = deriveMldsa44Ed25519Seed(seed);
    expect(bytesToHex(derived)).toBe(
      '0e915dfb8b4138e5dff4ce911e971bd4c55b64e9edadca833b2ab3f27099d998',
    );
    expect(MLDSA44_ED25519_DERIVATION_INFO).toBe('meltify/mldsa44-ed25519/v1');
    expect(deriveMldsa44Ed25519Seed(seed)).toEqual(derived);

    const other = seed.slice();
    other[0] = 1;
    expect(deriveMldsa44Ed25519Seed(other)).not.toEqual(derived);
  });

  it('builds the same key twice from the same seed', () => {
    const seed = new Uint8Array(32).fill(7);
    const first = buildMldsa44Ed25519Key(seed, { comment: 'pq' });
    const second = buildMldsa44Ed25519Key(seed, { comment: 'pq' });
    expect(first.publicKey).toEqual(second.publicKey);
    expect(first.privateKey).toEqual(second.privateKey);
    expect(first.publicKeyLine).toBe(second.publicKeyLine);
    expect(first.publicKeyLine.startsWith(`${MLDSA44_ED25519_ALG} `)).toBe(true);
    expect(first.publicKeyLine.endsWith(' pq')).toBe(true);
  });

  it('rejects seeds of the wrong length', () => {
    expect(() => buildMldsa44Ed25519Key(new Uint8Array(31))).toThrow(/32-byte Ed25519 seed/);
    expect(() =>
      buildMldsa44Ed25519Key(new Uint8Array(32), { mldsaSeed: new Uint8Array(31) }),
    ).toThrow(/32-byte ML-DSA-44 seed/);
  });

  it('marshals a composite key that decrypts to the same material', () => {
    const source = parseEncryptedOpenSSHKey(
      readFileSync(join(here, 'fixtures/id_ed25519_a16'), 'utf8'),
      'test-passphrase',
    );
    const checkBytes = Uint8Array.from([0x01, 0x02, 0x03, 0x04]);
    const salt = Uint8Array.from({ length: 16 }, (_, index) => index);
    const marshalled = marshalOpenSSHMldsa44Ed25519Key(source.seed, 'new-passphrase', {
      comment: 'composite test',
      rounds: 1,
      checkBytes,
      salt,
    });

    expect(marshalled.key.ed25519Seed).toEqual(source.seed);
    const parsed = readPrivateSection(marshalled.pem, 'new-passphrase');
    expect(parsed.cipher).toBe('aes256-ctr');
    expect(parsed.keyType).toBe(MLDSA44_ED25519_ALG);
    expect(parsed.publicKey).toEqual(marshalled.key.publicKey);
    expect(parsed.privateKey).toEqual(marshalled.key.privateKey);
    expect(parsed.comment).toBe('composite test');
    expect(parsed.outerPublicKeyBlob).toEqual(marshalled.key.publicKeyBlob);

    const lineParts = marshalled.key.publicKeyLine.split(' ');
    expect(lineParts[0]).toBe(MLDSA44_ED25519_ALG);
    expect(base64.decode(lineParts[1]!)).toEqual(marshalled.key.publicKeyBlob);

    // Rebuilding from the extracted seeds reproduces the same public key.
    const rebuilt = buildMldsa44Ed25519Key(parsed.privateKey.subarray(32), {
      mldsaSeed: parsed.privateKey.subarray(0, 32),
    });
    expect(rebuilt.publicKey).toEqual(marshalled.key.publicKey);
  });
});
