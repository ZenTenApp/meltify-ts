/**
 * meltify-ts — public API.
 *
 * The core is isomorphic (no Node built-ins); callers provide the armored key
 * text and passphrase, and get back a structured report or rendered text.
 */

export {
  MeltifyError,
  KeyNotPasswordProtectedError,
  PassphraseRequiredError,
  UnsupportedKeyTypeError,
  UnsupportedKdfRoundsError,
  KeyParseError,
  TotpInputError,
} from './core/errors.js';
export {
  parseEncryptedOpenSSHKey,
  decodeOpenSSHPem,
  inspectOpenSSHKey,
  isUnprotectedKey,
  sshFingerprintSha256,
  type OpenSSHKeyInspection,
  type ParsedOpenSSHKey,
  type ParseOptions,
} from './core/ssh/parse.js';
export {
  marshalOpenSSHEd25519Key,
  marshalOpenSSHMldsa44Ed25519Key,
  MeltifyRandomnessError,
  type MarshalOptions,
  type MarshalMldsa44Ed25519Options,
  type MarshalledOpenSSHKey,
  type MarshalledMldsa44Ed25519Key,
} from './core/ssh/marshal.js';
export {
  MLDSA44_ED25519_ALG,
  MLDSA44_ED25519_DERIVATION_INFO,
  MLDSA44_ED25519_PRIVATE_KEY_BYTES,
  MLDSA44_ED25519_PUBLIC_KEY_BYTES,
  MLDSA44_PUBLIC_KEY_BYTES,
  MLDSA44_SEED_BYTES,
  ED25519_PUBLIC_KEY_BYTES,
  ED25519_SEED_BYTES,
  deriveMldsa44Ed25519Seed,
  buildMldsa44Ed25519Key,
  type BuildMldsa44Ed25519KeyOptions,
  type Mldsa44Ed25519Key,
} from './core/ssh/mldsa44-ed25519.js';
export { buildIdentityReport, type IdentityReport, type BuildIdentityReportInput } from './core/report.js';
export { buildJointReport, type BuildJointReportInput } from './core/joint.js';
export {
  deriveSubaccountSeed,
  buildSubaccountReport,
  type SubaccountReport,
  type BuildSubaccountReportInput,
} from './core/subaccount.js';
export {
  buildMoneroReport,
  type MoneroReport,
  type MoneroAddressSection,
  type BuildMoneroReportInput,
} from './core/monero-report.js';
export { renderText, type RenderTextOptions } from './render/text.js';
export { renderMoneroText, type RenderMoneroTextOptions } from './render/monero-text.js';
export { renderBeldexText, type RenderBeldexTextOptions } from './render/beldex-text.js';
export { renderTotpText, type RenderTotpTextOptions } from './render/totp-text.js';
export {
  canonicalizeTotpTarget,
  deriveTotpSecret,
  totpKeyMaterialFromNostrPrivateKey,
  buildTotpUri,
  buildTotpReport,
  totpCode,
  totpDerivationInfo,
  totpBase32,
  totpSecretsEqual,
  TOTP_SECRET_BYTES,
  TOTP_DERIVATION_SALT,
  DEFAULT_TOTP_ALGORITHM,
  DEFAULT_TOTP_DIGITS,
  DEFAULT_TOTP_PERIOD,
  type TotpAlgorithm,
  type TotpTarget,
  type TotpOptions,
  type CanonicalTotpTarget,
  type TotpReport,
} from './core/totp.js';

export { mnemonic24FromSeed, seedFromMnemonic } from './core/derive/bip39.js';
export { nostrKeysFromMnemonic, nostrKeysFromSeed, type NostrKeys } from './core/derive/nostr.js';
export {
  encodeLegacyMnemonic,
  decodeLegacyMnemonic,
  scReduce32,
  bchatChatId,
  moneroAddressFromLegacy,
  beldexAddressFromLegacy,
  cryptonoteAddressFromLegacy,
  moneroAddressesFromLegacy,
  beldexAddressesFromLegacy,
  cryptonoteAddressesFromLegacy,
  cryptonoteSubaddressFromLegacy,
  cryptonoteSubaddressPublicKeys,
  cryptonoteKeyPairFromLegacy,
  encodeCryptonoteAddress,
  MONERO_PRIMARY_PREFIX,
  MONERO_SUBADDRESS_PREFIX,
  BELDEX_MAINNET_PREFIX,
  BELDEX_SUBADDRESS_PREFIX,
  DEFAULT_SUBADDRESS_COUNT,
  type CryptonotePublicKeys,
  type CryptonoteKeyPair,
  type CryptonoteAddressSet,
} from './core/derive/legacy.js';
export {
  cakeSpendKeyFromMnemonic,
  cakeLegacyPhraseFromMnemonic,
  cakeDerivationPath,
  CAKE_MONERO_COIN_TYPE,
} from './core/derive/cake.js';
export { deriveWalletAddresses, type LabeledAddress } from './core/derive/addresses.js';
