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
 * valid unencrypted OpenSSH key body for the shared seed. It is deterministic,
 * so both parties see the same block, and it contains no secret that the
 * report's seed and nsec blocks do not already contain.
 */

import { secp256k1 } from '@noble/curves/secp256k1.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { base64, bech32 } from '@scure/base';
import { concatBytes } from './bytes.js';
import { KeyParseError } from './errors.js';
import { buildIdentityReport, type IdentityReport } from './report.js';
import { sshEd25519PublicKeyBlob, sshString, sshStringUtf8, uint32BE } from './ssh/wire.js';

const AUTH_MAGIC = 'openssh-key-v1\0';
const PRIVATE_SECTION_BLOCK_SIZE = 8;
const CHECK_BYTES = 0x4a4f494e; // "JOIN"; deterministic and equal on both sides.

export interface BuildJointReportInput {
  /** The current leaf's Nostr private key, 32 bytes as lower-case hex. */
  privKeyHex: string;
  /** The other party's NIP-19 `npub`. */
  npub: string;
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

/** Builds the unencrypted `openssh-key-v1` body for a 32-byte Ed25519 seed. */
function unencryptedKeyBody(seed: Uint8Array): string {
  const publicKey = ed25519.getPublicKey(seed);
  const privateKey = concatBytes(seed, publicKey);
  const privateSection = concatBytes(
    uint32BE(CHECK_BYTES),
    uint32BE(CHECK_BYTES),
    sshStringUtf8('ssh-ed25519'),
    sshString(publicKey),
    sshString(privateKey),
    sshStringUtf8('meltify joint identity'),
  );
  const padLength =
    (PRIVATE_SECTION_BLOCK_SIZE - (privateSection.length % PRIVATE_SECTION_BLOCK_SIZE)) %
    PRIVATE_SECTION_BLOCK_SIZE;
  const padded = new Uint8Array(privateSection.length + padLength);
  padded.set(privateSection);
  for (let index = 0; index < padLength; index += 1) {
    padded[privateSection.length + index] = index + 1;
  }

  const der = concatBytes(
    utf8ToBytes(AUTH_MAGIC),
    sshStringUtf8('none'),
    sshStringUtf8('none'),
    sshString(new Uint8Array(0)),
    uint32BE(1),
    sshString(sshEd25519PublicKeyBlob(publicKey)),
    sshString(padded),
  );
  return base64.encode(der);
}

/**
 * Builds the full meltify report for the shared identity.
 *
 * The two parties get byte-identical reports when each enters the other's
 * npub: the ECDH x-coordinate is the same, and the shared key body is built
 * without randomness.
 */
export function buildJointReport(input: BuildJointReportInput): IdentityReport {
  const secretKey = hexToBytes(input.privKeyHex);
  if (secretKey.length !== 32 || !secp256k1.utils.isValidSecretKey(secretKey)) {
    throw new KeyParseError('invalid secret key: expected 32 bytes of secp256k1 scalar');
  }
  const otherX = decodeNpub(input.npub);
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
  return buildIdentityReport({ seed, keyBodyB64: unencryptedKeyBody(seed) });
}
