/**
 * Joint identities: an identity two parties can derive from their own Nostr
 * keys without sending a secret.
 *
 * Each side multiplies its own secp256k1 secret by the other side's x-only
 * public key. The x-coordinate of the product is the same on both sides, so it
 * is a usable 32-byte seed with no extra agreement step. The seed is then
 * expanded with the normal meltify report builder, which makes the whole
 * meltify-info output identical on both sides.
 *
 * The private-key block inside a normal report is an echo of the source
 * OpenSSH key. A joint identity has no source key, so this module writes a
 * valid password-protected OpenSSH key body for the shared seed, encrypted with
 * the parent key's passphrase. The bcrypt salt is derived from the shared seed
 * and the passphrase, so both parties see the same block. It contains no secret
 * that the report's seed and nsec blocks do not already contain.
 */

import { secp256k1 } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { bech32 } from '@scure/base';
import { concatBytes } from './bytes.js';
import { KeyParseError, PassphraseRequiredError } from './errors.js';
import { buildIdentityReport, type IdentityReport } from './report.js';
import { marshalOpenSSHEd25519Key, type MarshalOptions } from './ssh/marshal.js';

const JOINT_KEY_COMMENT = 'meltify joint identity';
const JOINT_SALT_LABEL = 'meltify joint identity salt';
const JOINT_CHECK_BYTES = Uint8Array.of(0x4a, 0x4f, 0x49, 0x4e); // "JOIN"
const DEFAULT_BCRYPT_ROUNDS = 16;

export interface BuildJointReportInput {
  /** The current leaf's Nostr private key, 32 bytes as lower-case hex. */
  privKeyHex: string;
  /** The other party's NIP-19 `npub`. */
  npub: string;
  /** The parent key's passphrase, reused verbatim for the joint key. */
  passphrase: string;
  /**
   * bcrypt rounds for the joint key. Pass the parent key's rounds to keep its
   * work factor; defaults to OpenSSH's 16.
   */
  rounds?: number;
  /** Marshal overrides; tests use them to force or inspect the encryption. */
  marshal?: Pick<MarshalOptions, 'rng' | 'checkBytes' | 'salt'>;
}

/** Decodes an npub to its 32-byte x-only public key. Throws on anything else. */
function decodeNpub(npub: string): Uint8Array {
  let decoded: { prefix: string; words: number[] };
  try {
    decoded = bech32.decode(npub);
  } catch (cause) {
    throw new KeyParseError('invalid npub: bad bech32 value or checksum', { cause });
  }
  if (decoded.prefix !== 'npub') {
    throw new KeyParseError('invalid npub: expected a value with the npub prefix');
  }
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(bech32.fromWords(decoded.words));
  } catch (cause) {
    throw new KeyParseError('invalid npub: bad bech32 payload', { cause });
  }
  if (bytes.length !== 32) {
    throw new KeyParseError(`invalid npub: expected 32 bytes, got ${bytes.length}`);
  }
  return bytes;
}

/**
 * Deterministic bcrypt salt for the joint key.
 *
 * A fixed salt would repeat across identities. Deriving it from the shared seed
 * and passphrase keeps it unique per joint identity and keeps the key body
 * identical on both sides, which is what makes the reports match.
 */
function jointSalt(seed: Uint8Array, passphrase: string): Uint8Array {
  return sha256(concatBytes(utf8ToBytes(JOINT_SALT_LABEL), seed, utf8ToBytes(passphrase))).subarray(
    0,
    16,
  );
}

/**
 * Builds the full meltify report for the shared identity.
 *
 * The two parties get byte-identical reports when each enters the other's
 * npub and the same parent passphrase: the ECDH x-coordinate is the same, and
 * the shared key body is built without randomness.
 */
export function buildJointReport(input: BuildJointReportInput): IdentityReport {
  const { privKeyHex, npub, passphrase, rounds = DEFAULT_BCRYPT_ROUNDS, marshal } = input;
  if (passphrase === '') {
    throw new PassphraseRequiredError();
  }
  const secretKey = hexToBytes(privKeyHex);
  if (secretKey.length !== 32 || !secp256k1.utils.isValidSecretKey(secretKey)) {
    throw new KeyParseError('invalid secret key: expected 32 bytes of secp256k1 scalar');
  }
  const otherX = decodeNpub(npub);
  // BIP340 x-only keys have even y. A point with odd y gives -S instead of S,
  // whose x-coordinate is still the same, so both sides derive the same seed.
  const otherPoint = concatBytes(Uint8Array.of(0x02), otherX);
  let sharedPoint: Uint8Array;
  try {
    sharedPoint = secp256k1.getSharedSecret(secretKey, otherPoint, true);
  } catch (cause) {
    throw new KeyParseError('invalid npub: not a secp256k1 public key', { cause });
  }
  // Compressed SEC1 is 0x02 | 0x03 followed by the 32-byte x-coordinate.
  const seed = sharedPoint.subarray(1);
  const key = marshalOpenSSHEd25519Key(seed, passphrase, {
    rounds,
    comment: JOINT_KEY_COMMENT,
    checkBytes: JOINT_CHECK_BYTES,
    salt: jointSalt(seed, passphrase),
    ...marshal,
  });
  return buildIdentityReport({ seed, keyBodyB64: key.keyBodyB64 });
}
