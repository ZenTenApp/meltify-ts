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
  MeltifyRandomnessError,
  type MarshalOptions,
  type MarshalledOpenSSHKey,
} from './core/ssh/marshal.js';
export { buildIdentityReport, type IdentityReport, type BuildIdentityReportInput } from './core/report.js';
export { buildJointReport, type BuildJointReportInput } from './core/joint.js';
export {
  deriveSubaccountSeed,
  buildSubaccountReport,
  SUBACCOUNT_KDF_ROUNDS,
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
export { nostrKeysFromMnemonic, type NostrKeys } from './core/derive/nostr.js';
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
