/**
 * `meltify-totp`: deterministic TOTP secrets from a Nostr identity.
 *
 * A TOTP shared secret is arbitrary key material, so it can be derived instead
 * of stored. This module turns a URL or a free-form label into one 20-byte
 * secret (RFC 4226 recommends 160 bits), prints it as unpadded RFC 4648
 * Base32, and builds the `otpauth://` URI that authenticator apps import.
 *
 * Derivation, matching the Kinds app byte for byte:
 *
 *   secret = SHA256(nostr private key)[0..20]
 *
 * `nostr private key` is the NIP-06 secp256k1 scalar (32 bytes), not the
 * OpenSSH Ed25519 seed. One hash, truncated to the first 160 bits — the RFC 4226
 * recommendation. There is no salt, no info string, and no target in the input:
 * one identity has one TOTP secret.
 *
 * `source` (a URL origin, or the trimmed label), `issuer`, and `account`
 * therefore do not change the secret. They are still canonicalized, validated,
 * and reported so a UI can show what the user asked for, but they are cosmetic:
 * `buildTotpUri` prints no label and no issuer. The default code is SHA-1, six
 * digits, and a 60-second step, which is the period Kinds uses.
 *
 * The result is a bearer secret. Callers must treat it like the Nostr private
 * key: do not log it, and do not print it unless the user asked for it.
 */

import { hmac } from '@noble/hashes/hmac.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { base32nopad } from '@scure/base';
import { TotpInputError } from './errors.js';

/** Bytes of derived key material. 160 bits, the RFC 4226 recommendation. */
export const TOTP_SECRET_BYTES = 20;

export type TotpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512';

export interface TotpTarget {
  /** Absolute `http`/`https` URL. Its origin is the canonical source. */
  url?: string;
  /** Free-form label, used instead of `url`. Trimmed and NFKC-normalized. */
  label?: string;
  /** otpauth issuer. Defaults to the URL host, or the label. */
  issuer?: string;
  /** otpauth account. Defaults to the URL host, or the label. */
  account?: string;
}

export interface TotpOptions extends TotpTarget {
  algorithm?: TotpAlgorithm;
  digits?: number;
  period?: number;
}

export interface CanonicalTotpTarget {
  /** What the secret is keyed to: `scheme://host` for a URL, else the label. */
  source: string;
  issuer: string;
  account: string;
  /** Whether `source` came from a URL or a free-form label. */
  kind: 'url' | 'label';
}

export interface TotpReport {
  target: CanonicalTotpTarget;
  /** 20-byte derived secret. */
  secret: Uint8Array;
  /** Base32, uppercase, no padding (32 characters). */
  base32: string;
  /** `otpauth://totp/...` import URI. Contains the secret. */
  uri: string;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
}

export const DEFAULT_TOTP_ALGORITHM: TotpAlgorithm = 'SHA1';
export const DEFAULT_TOTP_DIGITS = 6;
export const DEFAULT_TOTP_PERIOD = 60;

const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

function normalizeText(value: string, field: string): string {
  const normalized = value.normalize('NFKC').trim();
  if (normalized === '') throw new TotpInputError(`${field} must not be empty`);
  if (CONTROL_CHARACTER.test(normalized)) {
    throw new TotpInputError(`${field} must not contain control characters`);
  }
  return normalized;
}

/** Strips a leading `www.` and lowercases a host, as URL parsing already does. */
function defaultIssuer(host: string): string {
  return host.startsWith('www.') ? host.slice(4) : host;
}

/**
 * Canonicalizes a URL or label into the exact three strings that key the
 * secret. URL input is reduced to its origin: scheme, host, and non-default
 * port. Path, query, fragment, and a trailing slash are dropped, so
 * `https://GitHub.com/login?x=1` and `https://github.com` are the same target;
 * embedded credentials are rejected.
 */
export function canonicalizeTotpTarget(input: TotpTarget): CanonicalTotpTarget {
  if (input.url !== undefined && input.label !== undefined) {
    throw new TotpInputError('pass either url or label, not both');
  }
  if (input.url === undefined && input.label === undefined) {
    throw new TotpInputError('pass a url or a label');
  }

  let source: string;
  let kind: 'url' | 'label';
  let fallback: string;

  if (input.url !== undefined) {
    let parsed: URL;
    try {
      parsed = new URL(input.url.trim());
    } catch (cause) {
      throw new TotpInputError('url is not an absolute URL', { cause });
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new TotpInputError('url must use http or https');
    }
    if (parsed.username !== '' || parsed.password !== '') {
      throw new TotpInputError('url must not contain credentials');
    }
    // `origin` lowercases the host, punycodes it, and drops default ports.
    source = parsed.origin;
    kind = 'url';
    fallback = defaultIssuer(parsed.hostname);
  } else {
    source = normalizeText(input.label!, 'label');
    kind = 'label';
    fallback = source;
  }

  const issuer = input.issuer === undefined ? fallback : normalizeText(input.issuer, 'issuer');
  const account = input.account === undefined ? fallback : normalizeText(input.account, 'account');
  if (issuer.includes(':')) throw new TotpInputError('issuer must not contain a colon');
  if (account.includes(':')) throw new TotpInputError('account must not contain a colon');

  return { source, issuer, account, kind };
}

function assertOptions(algorithm: TotpAlgorithm, digits: number, period: number): void {
  if (algorithm !== 'SHA1' && algorithm !== 'SHA256' && algorithm !== 'SHA512') {
    throw new TotpInputError('algorithm must be SHA1, SHA256, or SHA512');
  }
  if (!Number.isInteger(digits) || digits < 6 || digits > 10) {
    throw new TotpInputError('digits must be an integer from 6 to 10');
  }
  if (!Number.isInteger(period) || period < 1 || period > 3600) {
    throw new TotpInputError('period must be an integer from 1 to 3600 seconds');
  }
}

/**
 * Truncates key material to the 20-byte TOTP secret.
 *
 * `keyMaterial` is SHA-256 of the Nostr private key (see
 * `totpKeyMaterialFromNostrPrivateKey`), so the result is
 * `SHA256(nostrPrivateKey)[0..20]`. `target` has no effect and stays optional so
 * existing call sites keep their shape.
 */
export function deriveTotpSecret(
  keyMaterial: Uint8Array,
  _target?: CanonicalTotpTarget,
): Uint8Array {
  if (keyMaterial.length !== 32) {
    throw new Error(`expected 32-byte key material, got ${keyMaterial.length}`);
  }
  return keyMaterial.slice(0, TOTP_SECRET_BYTES);
}

/**
 * HKDF input key material for TOTP: SHA-256 of the NIP-06 secp256k1 private key.
 * Do not pass the OpenSSH Ed25519 seed directly.
 */
export function totpKeyMaterialFromNostrPrivateKey(nostrPrivateKey: Uint8Array): Uint8Array {
  if (nostrPrivateKey.length !== 32) {
    throw new Error(`expected a 32-byte Nostr private key, got ${nostrPrivateKey.length}`);
  }
  return sha256(nostrPrivateKey);
}

/**
 * Builds the `otpauth://totp/...` import URI.
 *
 * The URI carries no label and no issuer, matching Kinds. `target` is accepted
 * for callers that still pass it and does not appear in the output.
 */
export function buildTotpUri(input: {
  target: CanonicalTotpTarget;
  base32: string;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
}): string {
  const { base32, algorithm, digits, period } = input;
  const params = new URLSearchParams({
    secret: base32,
    algorithm,
    digits: String(digits),
    period: String(period),
  });
  return `otpauth://totp/?${params.toString()}`;
}

/** Runs canonicalization, derivation, and URI construction in one step. */
export function buildTotpReport(
  input: TotpOptions & { nostrPrivateKey: Uint8Array },
): TotpReport {
  const algorithm = input.algorithm ?? DEFAULT_TOTP_ALGORITHM;
  const digits = input.digits ?? DEFAULT_TOTP_DIGITS;
  const period = input.period ?? DEFAULT_TOTP_PERIOD;
  assertOptions(algorithm, digits, period);

  const target = canonicalizeTotpTarget(input);
  const keyMaterial = totpKeyMaterialFromNostrPrivateKey(input.nostrPrivateKey);
  const secret = deriveTotpSecret(keyMaterial, target);
  const base32 = base32nopad.encode(secret);
  const uri = buildTotpUri({ target, base32, algorithm, digits, period });
  return { target, secret, base32, uri, algorithm, digits, period };
}

function hashFor(algorithm: TotpAlgorithm) {
  switch (algorithm) {
    case 'SHA1':
      return sha1;
    case 'SHA256':
      return sha256;
    case 'SHA512':
      return sha512;
  }
}

/**
 * RFC 6238 code for `timeMs`. This is the standard verification path, used by
 * tests and by the CLI; it does not affect how the secret is derived.
 */
export function totpCode(
  secret: Uint8Array,
  timeMs: number,
  options: { algorithm?: TotpAlgorithm; digits?: number; period?: number } = {},
): string {
  const algorithm = options.algorithm ?? DEFAULT_TOTP_ALGORITHM;
  const digits = options.digits ?? DEFAULT_TOTP_DIGITS;
  const period = options.period ?? DEFAULT_TOTP_PERIOD;
  assertOptions(algorithm, digits, period);
  if (secret.length === 0) throw new TotpInputError('secret must not be empty');
  if (!Number.isFinite(timeMs) || timeMs < 0) {
    throw new TotpInputError('timeMs must be a non-negative finite number');
  }

  let counter = BigInt(Math.floor(timeMs / 1000 / period));
  const message = new Uint8Array(8);
  for (let index = 7; index >= 0; index -= 1) {
    message[index] = Number(counter & 0xffn);
    counter >>= 8n;
  }

  const mac = hmac(hashFor(algorithm), secret, message);
  const offset = mac[mac.length - 1]! & 0x0f;
  const binary =
    (((mac[offset]! & 0x7f) << 24) |
      (mac[offset + 1]! << 16) |
      (mac[offset + 2]! << 8) |
      mac[offset + 3]!) >>>
    0;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/**
 * Seconds left in the current step at `timeMs`, in `1..period`. A time exactly
 * on a step boundary reports a full period, not zero.
 */
export function totpSecondsLeft(
  timeMs: number,
  period: number = DEFAULT_TOTP_PERIOD,
): number {
  if (!Number.isFinite(timeMs) || timeMs < 0) {
    throw new TotpInputError('timeMs must be a non-negative finite number');
  }
  if (!Number.isInteger(period) || period < 1 || period > 3600) {
    throw new TotpInputError('period must be an integer from 1 to 3600 seconds');
  }
  return period - (Math.floor(timeMs / 1000) % period);
}

/** Convenience: Base32 of a secret, uppercase and without padding. */
export function totpBase32(secret: Uint8Array): string {
  return base32nopad.encode(secret);
}

/** Constant-time-ish comparison helper for tests and callers that verify. */
export function totpSecretsEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a[index]! ^ b[index]!;
  return diff === 0;
}
