/**
 * `ssh-mldsa44-ed25519` composite key construction.
 *
 * OpenSSH stores both halves of this key as seeds, not expanded keys:
 *
 *   composite private key = mldsa_seed (32) || ed25519_seed (32)
 *   composite public key  = mldsa_pk (1312) || ed25519_pk (32)
 *
 * ML-DSA-44 has no algebraic relation to Ed25519, so the ML-DSA seed is a
 * separate value. This module derives it from the Ed25519 seed with a fixed
 * HKDF label, which keeps one seed sufficient to rebuild the whole key.
 *
 * The byte layout follows OpenSSH's `ssh-mldsa-eddsa.c` and
 * draft-miller-sshm-mldsa44-ed25519-composite-sigs.
 */

import { ed25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { base64 } from '@scure/base';
import { concatBytes } from '../bytes.js';
import { MeltifyError } from '../errors.js';
import { sshString, sshStringUtf8 } from './wire.js';

/** Algorithm name used by current OpenSSH for the composite key and signature. */
export const MLDSA44_ED25519_ALG = 'ssh-mldsa44-ed25519';

export const MLDSA44_SEED_BYTES = 32;
export const MLDSA44_PUBLIC_KEY_BYTES = 1312;
export const ED25519_SEED_BYTES = 32;
export const ED25519_PUBLIC_KEY_BYTES = 32;
export const MLDSA44_ED25519_PRIVATE_KEY_BYTES = 64;
export const MLDSA44_ED25519_PUBLIC_KEY_BYTES = 1344;

/**
 * Domain-separation label for the deterministic ML-DSA seed.
 *
 * Changing this string changes every derived key. Treat it as part of the
 * on-disk identity, not as an implementation detail.
 */
export const MLDSA44_ED25519_DERIVATION_INFO = 'meltify/mldsa44-ed25519/v1';

export interface Mldsa44Ed25519Key {
  /** The source Ed25519 seed (32 bytes). */
  ed25519Seed: Uint8Array;
  /** The ML-DSA-44 seed (32 bytes), derived or caller-supplied. */
  mldsaSeed: Uint8Array;
  /** The Ed25519 public key (32 bytes). */
  ed25519PublicKey: Uint8Array;
  /** The ML-DSA-44 public key (1312 bytes). */
  mldsaPublicKey: Uint8Array;
  /** `mldsaPublicKey || ed25519PublicKey` (1344 bytes). */
  publicKey: Uint8Array;
  /** `mldsaSeed || ed25519Seed` (64 bytes). */
  privateKey: Uint8Array;
  /** SSH wire-format public key blob: string(alg) || string(publicKey). */
  publicKeyBlob: Uint8Array;
  /** One-line public key, without a trailing newline. */
  publicKeyLine: string;
}

export interface BuildMldsa44Ed25519KeyOptions {
  /**
   * Use this 32-byte ML-DSA-44 seed instead of deriving one from the Ed25519
   * seed. Intended for interoperability tests and for importing an existing
   * ML-DSA seed.
   */
  mldsaSeed?: Uint8Array;
  /** Comment appended to the public key line. */
  comment?: string;
}

function assertSeed(seed: Uint8Array, name: string): void {
  if (seed.length !== MLDSA44_SEED_BYTES) {
    throw new MeltifyError(
      'derivation',
      `expected a ${MLDSA44_SEED_BYTES}-byte ${name}, got ${seed.length}`,
    );
  }
}

/**
 * Derives the ML-DSA-44 seed for an Ed25519 seed.
 *
 * The result is deterministic and domain-separated. The Ed25519 seed is used
 * only as HKDF input key material; no bytes of it leak into the ML-DSA seed by
 * direct reuse.
 */
export function deriveMldsa44Ed25519Seed(ed25519Seed: Uint8Array): Uint8Array {
  assertSeed(ed25519Seed, 'Ed25519 seed');
  return hkdf(
    sha256,
    ed25519Seed,
    undefined,
    utf8ToBytes(MLDSA44_ED25519_DERIVATION_INFO),
    MLDSA44_SEED_BYTES,
  );
}

/**
 * Builds a composite `ssh-mldsa44-ed25519` key from an Ed25519 seed.
 *
 * By default the ML-DSA-44 seed is derived deterministically from the Ed25519
 * seed, so the same 32-byte input always produces the same composite key.
 */
export function buildMldsa44Ed25519Key(
  ed25519Seed: Uint8Array,
  options: BuildMldsa44Ed25519KeyOptions = {},
): Mldsa44Ed25519Key {
  assertSeed(ed25519Seed, 'Ed25519 seed');
  const mldsaSeed = options.mldsaSeed ?? deriveMldsa44Ed25519Seed(ed25519Seed);
  assertSeed(mldsaSeed, 'ML-DSA-44 seed');

  const { publicKey: mldsaPublicKey } = ml_dsa44.keygen(mldsaSeed);
  if (mldsaPublicKey.length !== MLDSA44_PUBLIC_KEY_BYTES) {
    throw new MeltifyError(
      'derivation',
      `unexpected ML-DSA-44 public key length ${mldsaPublicKey.length}`,
    );
  }
  const ed25519PublicKey = ed25519.getPublicKey(ed25519Seed);

  const publicKey = concatBytes(mldsaPublicKey, ed25519PublicKey);
  const privateKey = concatBytes(mldsaSeed, ed25519Seed);
  const publicKeyBlob = concatBytes(
    sshStringUtf8(MLDSA44_ED25519_ALG),
    sshString(publicKey),
  );
  const comment = options.comment?.trim() ?? '';
  const publicKeyLine =
    comment === ''
      ? `${MLDSA44_ED25519_ALG} ${base64.encode(publicKeyBlob)}`
      : `${MLDSA44_ED25519_ALG} ${base64.encode(publicKeyBlob)} ${comment}`;

  return {
    ed25519Seed,
    mldsaSeed,
    ed25519PublicKey,
    mldsaPublicKey,
    publicKey,
    privateKey,
    publicKeyBlob,
    publicKeyLine,
  };
}
