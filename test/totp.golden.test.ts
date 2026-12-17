import { describe, expect, it } from 'vitest';
import { nostrKeysFromSeed } from '../src/core/derive/nostr.js';
import {
  buildTotpReport,
  deriveTotpSecret,
  totpBase32,
  totpCode,
  totpKeyMaterialFromNostrPrivateKey,
  totpSecondsLeft,
} from '../src/core/totp.js';

/**
 * Cross-app vectors for the Kinds-compatible TOTP derivation.
 *
 * The identity seeds are raw 32-byte BIP39 entropy, exactly what a login key
 * decrypts to. Each row pins the whole ladder in one place: seed → 24 words →
 * BIP39 seed → m/44'/1237'/0'/0/0 → privkey → SHA256(privkey)[0..20] → base32,
 * then the RFC 6238 code at a 60-second step.
 *
 * The expected values were computed outside this repository with node:crypto
 * (SHA-256, HMAC-SHA1) and @scure/bip32/@scure/bip39, so they do not depend on
 * this module. The RFC 6238 Appendix B rows in `totp.test.ts` still cover the
 * truncation arithmetic; these cover the derivation from an identity seed.
 */
interface Vector {
  name: string;
  /** 32-byte Ed25519 identity seed, hex. */
  identity: string;
  /** NIP-06 secp256k1 private key the ladder must produce, hex. */
  privKey: string;
  secretHex: string;
  base32: string;
  codes: ReadonlyArray<readonly [number, string]>;
}

const VECTORS: readonly Vector[] = [
  {
    name: 'sequential seed',
    identity: '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
    privKey: '74c6055bb13b0cb84e323c6115b7c6837e6b8c563b8e027264b6ffcb6b5f16ab',
    secretHex: 'afdb46d36b59bc9528c8353d2d2cebfb73c6c5b2',
    base32: 'V7NUNU3LLG6JKKGIGU6S2LHL7NZ4NRNS',
    codes: [
      [59, '761707'],
      [1700000000, '332982'],
      [1765400039, '066585'],
      [1765400040, '236294'],
    ],
  },
  {
    name: 'all-zero seed',
    identity: '00'.repeat(32),
    privKey: '132f7c29e20fea96e9d11f221b0cf8a126d9f0966ed4963e1e00dae1d73ce855',
    secretHex: '4392ee76e1b217eb5ee76cec8e0f242ff45d8823',
    base32: 'IOJO45XBWIL6WXXHNTWI4DZEF72F3CBD',
    codes: [
      [59, '022454'],
      [1700000000, '389272'],
      [1765400039, '541820'],
      [1765400040, '239842'],
    ],
  },
  {
    name: 'all-ones seed',
    identity: 'ff'.repeat(32),
    privKey: '863306b76a1b235a69b2d32548027b3ace38d838ba9e642c6fa5b5d718a03b44',
    secretHex: '3fc5fd45b46fcae7e78cca6d0a65900c5a1f4e51',
    base32: 'H7C72RNUN7FOPZ4MZJWQUZMQBRNB6TSR',
    codes: [
      [59, '576519'],
      [1700000000, '004935'],
      [1765400039, '533094'],
      [1765400040, '741203'],
    ],
  },
];

const seedOf = (hex: string): Uint8Array =>
  Uint8Array.from(Buffer.from(hex, 'hex'));

describe.each(VECTORS)('$name', (vector) => {
  it('derives the pinned NIP-06 private key', () => {
    const nostr = nostrKeysFromSeed(seedOf(vector.identity));
    expect(nostr.privKeyHex).toBe(vector.privKey);
  });

  it('derives the pinned secret', () => {
    const nostr = nostrKeysFromSeed(seedOf(vector.identity));
    const secret = deriveTotpSecret(totpKeyMaterialFromNostrPrivateKey(nostr.privKey));
    expect(Buffer.from(secret).toString('hex')).toBe(vector.secretHex);
    expect(totpBase32(secret)).toBe(vector.base32);
    expect(totpBase32(secret)).toHaveLength(32);
  });

  it.each(vector.codes)('gives the pinned code at T=%i', (seconds, expected) => {
    const secret = Uint8Array.from(Buffer.from(vector.secretHex, 'hex'));
    expect(totpCode(secret, seconds * 1000)).toBe(expected);
  });

  it('builds the label-less 60-second URI', () => {
    const nostr = nostrKeysFromSeed(seedOf(vector.identity));
    const report = buildTotpReport({ nostrPrivateKey: nostr.privKey, url: 'https://example.com' });
    expect(report.uri).toBe(
      `otpauth://totp/?secret=${vector.base32}&algorithm=SHA1&digits=6&period=60`,
    );
  });
});

describe('totpSecondsLeft', () => {
  it('counts the seconds left in a 60-second step', () => {
    expect(totpSecondsLeft(1765400040 * 1000)).toBe(60);
    expect(totpSecondsLeft(1765400060 * 1000)).toBe(40);
    expect(totpSecondsLeft(1765400100 * 1000)).toBe(60);
    expect(totpSecondsLeft(1765400099 * 1000)).toBe(1);
  });
});
