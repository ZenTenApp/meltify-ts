import { describe, expect, it } from 'vitest';
import { schnorr } from '@noble/curves/secp256k1.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { bech32 } from '@scure/base';
import { PassphraseRequiredError } from '../src/core/errors.js';
import { buildJointReport } from '../src/core/joint.js';
import { renderText } from '../src/render/text.js';
import {
  decodeOpenSSHPem,
  inspectOpenSSHKey,
  isUnprotectedKey,
  parseEncryptedOpenSSHKey,
} from '../src/core/ssh/parse.js';

function privateKey(first: number): Uint8Array {
  return Uint8Array.from({ length: 32 }, (_, index) => (first + index) & 0xff);
}

function npubFor(secretKey: Uint8Array): string {
  return bech32.encode('npub', bech32.toWords(schnorr.getPublicKey(secretKey)));
}

const ALICE = privateKey(1);
const BOB = privateKey(0x80);
const PASSPHRASE = 'test-passphrase';

describe('joint identity', () => {
  it('derives the same full report on both sides', () => {
    const alice = buildJointReport({
      privKeyHex: bytesToHex(ALICE),
      npub: npubFor(BOB),
      passphrase: PASSPHRASE,
    });
    const bob = buildJointReport({
      privKeyHex: bytesToHex(BOB),
      npub: npubFor(ALICE),
      passphrase: PASSPHRASE,
    });

    expect(alice).toEqual(bob);
    expect(alice.npub).toBe(bob.npub);
    expect(alice.addresses).toEqual(bob.addresses);
    expect(renderText(alice)).toBe(renderText(bob));
  });

  it('does not return either party’s own identity', () => {
    const shared = buildJointReport({
      privKeyHex: bytesToHex(ALICE),
      npub: npubFor(BOB),
      passphrase: PASSPHRASE,
    });
    expect(shared.npub).not.toBe(npubFor(ALICE));
    expect(shared.npub).not.toBe(npubFor(BOB));
  });

  it('puts a password-protected OpenSSH key for the shared seed in the report', () => {
    const report = buildJointReport({
      privKeyHex: bytesToHex(ALICE),
      npub: npubFor(BOB),
      passphrase: PASSPHRASE,
    });
    const pem = `-----BEGIN OPENSSH PRIVATE KEY-----\n${report.privateKeyBlock}\n-----END OPENSSH PRIVATE KEY-----\n`;
    const decoded = decodeOpenSSHPem(pem);
    expect(decoded.b64).toBe(report.privateKeyBlock);
    expect(isUnprotectedKey(pem)).toBe(false);
    expect(inspectOpenSSHKey(pem)).toMatchObject({
      cipher: 'aes256-ctr',
      kdf: 'bcrypt',
      keyType: 'ssh-ed25519',
      protected: true,
    });

    const parsed = parseEncryptedOpenSSHKey(pem, PASSPHRASE);
    expect(bytesToHex(parsed.seed)).toBe(report.seedHex);
    expect(parsed.comment).toBe('meltify joint identity');
    expect(() => parseEncryptedOpenSSHKey(pem, 'wrong-passphrase')).toThrow(/passphrase/);
  });

  it('encrypts both sides with the same parent passphrase and KDF rounds', () => {
    const alice = buildJointReport({
      privKeyHex: bytesToHex(ALICE),
      npub: npubFor(BOB),
      passphrase: PASSPHRASE,
      rounds: 32,
    });
    const bob = buildJointReport({
      privKeyHex: bytesToHex(BOB),
      npub: npubFor(ALICE),
      passphrase: PASSPHRASE,
      rounds: 32,
    });
    expect(alice.privateKeyBlock).toBe(bob.privateKeyBlock);

    const pem = `-----BEGIN OPENSSH PRIVATE KEY-----\n${alice.privateKeyBlock}\n-----END OPENSSH PRIVATE KEY-----\n`;
    expect(parseEncryptedOpenSSHKey(pem, PASSPHRASE).rounds).toBe(32);
  });

  it('requires the parent passphrase', () => {
    expect(() =>
      buildJointReport({
        privKeyHex: bytesToHex(ALICE),
        npub: npubFor(BOB),
        passphrase: '',
      }),
    ).toThrow(PassphraseRequiredError);
  });

  it('rejects a bad npub prefix, checksum, length, and point', () => {
    const hex = bytesToHex(ALICE);
    const valid = npubFor(BOB);
    const nsec = bech32.encode('nsec', bech32.toWords(schnorr.getPublicKey(BOB)));
    expect(() => buildJointReport({ privKeyHex: hex, npub: nsec, passphrase: PASSPHRASE })).toThrow(
      /npub prefix/,
    );
    expect(() =>
      buildJointReport({ privKeyHex: hex, npub: valid.slice(0, -1), passphrase: PASSPHRASE }),
    ).toThrow(/bad bech32/);
    const short = bech32.encode('npub', bech32.toWords(new Uint8Array(31)));
    expect(() => buildJointReport({ privKeyHex: hex, npub: short, passphrase: PASSPHRASE })).toThrow(
      /32 bytes/,
    );
    const offCurve = bech32.encode('npub', bech32.toWords(new Uint8Array(32).fill(0xff)));
    expect(() =>
      buildJointReport({ privKeyHex: hex, npub: offCurve, passphrase: PASSPHRASE }),
    ).toThrow(/secp256k1/);
  });

  it('rejects an invalid secret key', () => {
    expect(() =>
      buildJointReport({
        privKeyHex: '00'.repeat(32),
        npub: npubFor(BOB),
        passphrase: PASSPHRASE,
      }),
    ).toThrow(/secret key/);
  });
});
