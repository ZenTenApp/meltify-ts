import { base32nopad } from '@scure/base';
import { describe, expect, it } from 'vitest';
import {
  buildTotpReport,
  buildTotpUri,
  canonicalizeTotpTarget,
  deriveTotpSecret,
  totpBase32,
  totpCode,
  totpKeyMaterialFromNostrPrivateKey,
  totpSecretsEqual,
} from '../src/core/totp.js';
import { TotpInputError } from '../src/core/errors.js';
import { nostrKeysFromSeed } from '../src/core/derive/nostr.js';
import { renderTotpText } from '../src/render/totp-text.js';

const SEED = Uint8Array.from({ length: 32 }, (_, index) => index);
const NOSTR_PRIV_KEY = nostrKeysFromSeed(SEED).privKey;
const KEY_MATERIAL = totpKeyMaterialFromNostrPrivateKey(NOSTR_PRIV_KEY);
const EMPTY_KEY_MATERIAL = new Uint8Array(32);

describe('totpCode (RFC 6238 Appendix B)', () => {
  const cases: ReadonlyArray<readonly [number, string, string, string]> = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826'],
  ];
  const sha1Secret = new TextEncoder().encode('12345678901234567890');
  const sha256Secret = new TextEncoder().encode('12345678901234567890123456789012');
  const sha512Secret = new TextEncoder().encode(
    '1234567890123456789012345678901234567890123456789012345678901234',
  );

  for (const [seconds, expectedSha1, expectedSha256, expectedSha512] of cases) {
    it(`matches the published vector at T=${seconds}`, () => {
      expect(totpCode(sha1Secret, seconds * 1000, { algorithm: 'SHA1', digits: 8, period: 30 })).toBe(
        expectedSha1,
      );
      expect(totpCode(sha256Secret, seconds * 1000, { algorithm: 'SHA256', digits: 8, period: 30 })).toBe(
        expectedSha256,
      );
      expect(totpCode(sha512Secret, seconds * 1000, { algorithm: 'SHA512', digits: 8, period: 30 })).toBe(
        expectedSha512,
      );
    });
  }

  it('defaults to SHA1, 6 digits, and a 60-second step', () => {
    expect(totpCode(sha1Secret, 59_000)).toBe('755224');
  });
});

describe('canonicalizeTotpTarget', () => {
  it('reduces a URL to its origin', () => {
    const expected = {
      source: 'https://github.com',
      issuer: 'github.com',
      account: 'github.com',
      kind: 'url' as const,
    };
    for (const url of [
      'https://github.com',
      'https://github.com/',
      'HTTPS://GitHub.com/login?user=alice#fragment',
      'https://github.com:443/',
      '  https://github.com  ',
    ]) {
      expect(canonicalizeTotpTarget({ url })).toEqual(expected);
    }
  });

  it('keeps a non-default port and strips www from the issuer', () => {
    expect(canonicalizeTotpTarget({ url: 'http://www.example.com:8080/x' })).toEqual({
      source: 'http://www.example.com:8080',
      issuer: 'example.com',
      account: 'example.com',
      kind: 'url',
    });
  });

  it('honors explicit issuer and account', () => {
    expect(
      canonicalizeTotpTarget({ url: 'https://github.com/login', issuer: 'GitHub', account: 'alice' }),
    ).toEqual({
      source: 'https://github.com',
      issuer: 'GitHub',
      account: 'alice',
      kind: 'url',
    });
  });

  it('normalizes and trims a free-form label', () => {
    expect(canonicalizeTotpTarget({ label: '  ＧｉｔＨｕｂ  ', issuer: 'GitHub' })).toEqual({
      source: 'GitHub',
      issuer: 'GitHub',
      account: 'GitHub',
      kind: 'label',
    });
  });

  it('rejects ambiguous or unsafe input', () => {
    expect(() => canonicalizeTotpTarget({})).toThrow(TotpInputError);
    expect(() => canonicalizeTotpTarget({ url: 'https://a', label: 'b' })).toThrow(TotpInputError);
    expect(() => canonicalizeTotpTarget({ url: 'ftp://example.com' })).toThrow(TotpInputError);
    expect(() => canonicalizeTotpTarget({ url: 'https://user:pw@example.com' })).toThrow(
      TotpInputError,
    );
    expect(() => canonicalizeTotpTarget({ label: '   ' })).toThrow(TotpInputError);
    expect(() => canonicalizeTotpTarget({ label: 'a\nb' })).toThrow(TotpInputError);
    expect(() => canonicalizeTotpTarget({ label: 'a', issuer: 'x:y' })).toThrow(TotpInputError);
    expect(() => canonicalizeTotpTarget({ label: 'a', account: 'x:y' })).toThrow(TotpInputError);
  });
});

describe('deriveTotpSecret', () => {
  const target = canonicalizeTotpTarget({ url: 'https://github.com', account: 'alice' });

  it('is deterministic and 20 bytes', () => {
    const first = deriveTotpSecret(KEY_MATERIAL, target);
    const second = deriveTotpSecret(KEY_MATERIAL, target);
    expect(first).toHaveLength(20);
    expect(totpSecretsEqual(first, second)).toBe(true);
  });

  it('depends only on the key material, not on the target', () => {
    const base = deriveTotpSecret(KEY_MATERIAL, target);
    const variants = [
      deriveTotpSecret(KEY_MATERIAL, canonicalizeTotpTarget({ url: 'https://gitlab.com', account: 'alice' })),
      deriveTotpSecret(KEY_MATERIAL, canonicalizeTotpTarget({ url: 'https://github.com', account: 'alice', issuer: 'Work' })),
      deriveTotpSecret(KEY_MATERIAL, canonicalizeTotpTarget({ url: 'https://github.com', account: 'bob' })),
      deriveTotpSecret(KEY_MATERIAL),
    ];
    for (const variant of variants) {
      expect(totpSecretsEqual(base, variant)).toBe(true);
    }
    expect(totpSecretsEqual(base, deriveTotpSecret(EMPTY_KEY_MATERIAL, target))).toBe(false);
  });

  it('does not change with algorithm, digits, or period', () => {
    const base = buildTotpReport({ nostrPrivateKey: NOSTR_PRIV_KEY, url: 'https://github.com', account: 'alice' });
    const other = buildTotpReport({
      nostrPrivateKey: NOSTR_PRIV_KEY,
      url: 'https://github.com',
      account: 'alice',
      algorithm: 'SHA512',
      digits: 8,
      period: 60,
    });
    expect(other.base32).toBe(base.base32);
    expect(other.uri).not.toBe(base.uri);
  });

  it('rejects non-32-byte key material', () => {
    expect(() => deriveTotpSecret(new Uint8Array(16), target)).toThrow(/32-byte key material/);
  });

  it('pins the Kinds-compatible derivation for the repository seed', () => {
    const report = buildTotpReport({ nostrPrivateKey: NOSTR_PRIV_KEY, url: 'https://github.com', account: 'alice' });
    // SHA256(privKey)[0..20]; cross-checked with node:crypto, not just our own code.
    expect(Buffer.from(report.secret).toString('hex')).toBe('afdb46d36b59bc9528c8353d2d2cebfb73c6c5b2');
    expect(report.base32).toBe('V7NUNU3LLG6JKKGIGU6S2LHL7NZ4NRNS');
  });
});

describe('totpKeyMaterialFromNostrPrivateKey', () => {
  it('hashes the NIP-06 private key, not the Ed25519 seed', () => {
    expect(Buffer.from(KEY_MATERIAL).toString('hex')).toBe(
      'afdb46d36b59bc9528c8353d2d2cebfb73c6c5b2601858ee7a87582b8795b9a3',
    );
    expect(totpSecretsEqual(KEY_MATERIAL, SEED)).toBe(false);
  });

  it('rejects a non-32-byte key', () => {
    expect(() => totpKeyMaterialFromNostrPrivateKey(new Uint8Array(31))).toThrow(
      /32-byte Nostr private key/,
    );
  });
});

describe('buildTotpReport', () => {
  it('emits a parseable otpauth URI with the standard parameters', () => {
    const report = buildTotpReport({
      nostrPrivateKey: NOSTR_PRIV_KEY,
      url: 'https://github.com/login',
      issuer: 'GitHub',
      account: 'alice',
    });
    expect(report.base32).toHaveLength(32);
    expect(report.base32).not.toContain('=');
    expect(base32nopad.decode(report.base32)).toHaveLength(20);
    expect(report.base32).toBe(totpBase32(report.secret));

    const uri = new URL(report.uri);
    expect(uri.protocol).toBe('otpauth:');
    expect(uri.host).toBe('totp');
    expect(uri.pathname).toBe('/');
    expect(uri.searchParams.get('secret')).toBe(report.base32);
    expect(uri.searchParams.has('issuer')).toBe(false);
    expect(uri.searchParams.get('algorithm')).toBe('SHA1');
    expect(uri.searchParams.get('digits')).toBe('6');
    expect(uri.searchParams.get('period')).toBe('60');
  });

  it('keeps the label and issuer out of the URI', () => {
    const report = buildTotpReport({
      nostrPrivateKey: NOSTR_PRIV_KEY,
      url: 'https://example.com',
      issuer: 'My Bank',
      account: 'Jöhn Döe',
    });
    expect(report.uri).toBe(
      `otpauth://totp/?secret=${report.base32}&algorithm=SHA1&digits=6&period=60`,
    );
    expect(report.target).toMatchObject({ issuer: 'My Bank', account: 'Jöhn Döe' });
  });

  it('accepts a plain label and defaults issuer/account to it', () => {
    const report = buildTotpReport({ nostrPrivateKey: NOSTR_PRIV_KEY, label: 'mail.example' });
    expect(report.target).toMatchObject({
      source: 'mail.example',
      issuer: 'mail.example',
      account: 'mail.example',
      kind: 'label',
    });
  });

  it('validates digits and period', () => {
    expect(() => buildTotpReport({ nostrPrivateKey: NOSTR_PRIV_KEY, label: 'x', digits: 5 })).toThrow(TotpInputError);
    expect(() => buildTotpReport({ nostrPrivateKey: NOSTR_PRIV_KEY, label: 'x', digits: 11 })).toThrow(TotpInputError);
    expect(() => buildTotpReport({ nostrPrivateKey: NOSTR_PRIV_KEY, label: 'x', period: 0 })).toThrow(TotpInputError);
    expect(() => buildTotpReport({ nostrPrivateKey: NOSTR_PRIV_KEY, label: 'x', period: 3601 })).toThrow(TotpInputError);
  });
});

describe('buildTotpUri', () => {
  it('is stable for fixed parts', () => {
    const target = canonicalizeTotpTarget({ url: 'https://example.com', issuer: 'Example', account: 'alice' });
    expect(
      buildTotpUri({ target, base32: 'ABCDEF', algorithm: 'SHA1', digits: 6, period: 60 }),
    ).toBe(
      'otpauth://totp/?secret=ABCDEF&algorithm=SHA1&digits=6&period=60',
    );
  });
});

describe('renderTotpText', () => {
  it('prints the secret, URI, and a pinned code in plain text', () => {
    const report = buildTotpReport({ nostrPrivateKey: NOSTR_PRIV_KEY, url: 'https://github.com', account: 'alice' });
    const text = renderTotpText(report, { timeMs: 1_700_000_000_000 });
    expect(text).toContain('-----BEGIN TOTP SECRET (BASE32)-----');
    expect(text).toContain(report.base32);
    expect(text).toContain(report.uri);
    expect(text).toContain('source:https://github.com');
    expect(text).toContain('issuer:github.com');
    expect(text).toContain('account:alice');
    expect(text).toMatch(/code:\d{6}/);
    expect(text.endsWith('\n')).toBe(true);
  });
});
