# meltify-ts

A TypeScript port of [`ZenTenApp/meltify`](https://github.com/ZenTenApp/meltify), starting
with **`meltify-info` parity**.

`meltify-info` takes one password-protected Ed25519 OpenSSH private key and prints a
deterministic identity report: the raw seed, a 24-word MELT phrase, Nostr keys, the SSH
fingerprint/public key, 30 chain addresses, and the Beldex BChat chat ID.

This package is the **isomorphic core plus its test suite**, with a small browser demo
harness under `examples/browser-demo/`.
The core has no Node built-ins: it runs in Node or a browser bundle. There is no general
CLI yet (a deliberate later milestone); `meltify-totp` and `meltify-pq` are command
wrappers and live outside the core in `src/cli/`.

> **Secret material.** The report contains the raw private seed. Treat its output as a
> secret; do not log it or send it anywhere.

## Status

| Milestone | Scope | State |
|---|---|---|
| M0 | Scaffold, golden fixtures, strict TS | done |
| M1 | 24-word phrase, Nostr NIP-06, SSH fingerprint/pubkey | done |
| M2 | BIP32/SLIP-0010 chains (14 derivations, 30 labels) | done |
| M3 | CryptoNote legacy phrase, Monero/Beldex primaries, BChat ID | done |
| M4 | OpenSSH parsing (bcrypt_pbkdf, AES-256-CTR, negative cases) | done |
| M5 | Structured report + byte-compatible text renderer | done |
| M6 | `--subaccount` wired end-to-end | done (core + site) |
| M7 | Differential CI against the Go binary | not started |
| M8 | Monero subaddresses + Unstoppable/Cake section (`meltify-monero` parity) | done (core + site) |
| M9 | Deterministic TOTP secrets and `otpauth://` URIs (`meltify-totp`) | done (core + CLI) |
| M10 | Composite `ssh-mldsa44-ed25519` keys (`meltify-pq`) | done (core + CLI) |

## Usage

```ts
import {
  parseEncryptedOpenSSHKey,
  buildIdentityReport,
  renderText,
} from 'meltify-ts';

const pem = await readFile('~/.ssh/id_ed25519', 'utf8'); // caller supplies I/O
const parsed = parseEncryptedOpenSSHKey(pem, passphrase); // rejects unprotected keys

const report = buildIdentityReport({
  seed: parsed.seed,
  keyBodyB64: parsed.keyBodyB64,
});

console.log(renderText(report, { color: false }));
```

To enforce a work-factor policy, pass an inclusive `rounds` range. Keys outside it are
rejected with `UnsupportedKdfRoundsError` (carrying `declaredRounds`) before bcrypt runs,
so a key that declares an enormous round count cannot stall the caller:

```ts
parseEncryptedOpenSSHKey(pem, passphrase, { rounds: { min: 128, max: 8192 } });
```

Without the option any round count is accepted, matching meltify.

`buildIdentityReport` returns a presentation-agnostic `IdentityReport`
(`addresses`, `npub`/`nsec`, `fingerprint`, `masterFingerprint`, `publicKeyLine`,
`bchat`, ...). `renderText` reproduces meltify's terminal layout; with
`color: false` it is plain text, byte-identical to Go's `NO_COLOR=1` output.
An optional `bip39Passphrase` adds a 25th-word block, which callers pass only
for a selected card.

For a subaccount (`meltify-info --subaccount <label>`), use `buildSubaccountReport`:

```ts
import { buildSubaccountReport } from 'meltify-ts';

const sub = buildSubaccountReport({ source: parsed, label: 'work', passphrase });
console.log(renderText(sub.report, { color: false })); // sub.report, sub.seed, sub.pem
```

For a joint identity, each side passes its own Nostr secret and the other side's
`npub`. The secp256k1 ECDH x-coordinate is used as the seed for a full report,
so both sides get the same report text when they use the same parent passphrase:

```ts
import { buildJointReport } from 'meltify-ts';

const shared = buildJointReport({
  privKeyHex: myNostrPrivKeyHex,
  npub: theirNpub,
  passphrase, // the parent key's passphrase
  rounds: parsed.rounds, // optional: keep the parent key's bcrypt work factor
});
console.log(renderText(shared, { color: false }));
```

The report's private-key block is a valid OpenSSH key body for the shared seed,
encrypted with the parent passphrase. The bcrypt salt is derived from the shared
seed and the passphrase, so the block is deterministic and the output is
identical on both sides. bcrypt rounds default to OpenSSH's 16; pass the parent
key's `rounds` to keep its work factor.

### BIP39 passphrase (optional in the core, optional and recommended in the site)

Both report builders take an optional `bip39Passphrase` — the "25th word" fed to the
PBKDF2 step that turns the 24 words into the BIP39 seed. It defaults to `''`, which is the
standard derivation and the only one `meltify-info` can produce, so every golden vector is
unchanged.

```ts
buildIdentityReport({ seed: parsed.seed, keyBodyB64: parsed.keyBodyB64, bip39Passphrase });
buildSubaccountReport({ source: parsed, label: 'work', passphrase, bip39Passphrase });
```

A non-empty value moves the Nostr keys and all 28 BIP39-seeded address rows. It cannot move
the seed, the 24-word phrase, the CryptoNote phrase, the SSH key/fingerprint, Monero,
Beldex, or the BChat id — those never touch a BIP39 seed. Note what that means for a report:
the passphrase makes the same 24 words restore to a *different* wallet elsewhere, while the
25-word Monero phrase still stands on its own.

Lower-level pieces are exported too: `mnemonic24FromSeed`, `nostrKeysFromMnemonic`,
`nostrKeysFromSeed`,
`deriveWalletAddresses`, `encodeLegacyMnemonic` / `decodeLegacyMnemonic`, `scReduce32`,
`bchatChatId`, `moneroAddressFromLegacy`, `beldexAddressFromLegacy`,
`moneroAddressesFromLegacy` / `beldexAddressesFromLegacy` (primary + subaddresses),
`cakeSpendKeyFromMnemonic` / `cakeLegacyPhraseFromMnemonic`, `deriveSubaccountSeed`, and the
OpenSSH marshaller used for subaccounts.

### Monero output (`meltify-monero` parity)

`buildMoneroReport` + `renderMoneroText` reproduce the sibling `meltify-monero` binary: the
CryptoNote legacy section (25-word seed titled `25-WORD SEED PHRASE (CryptoNote)`, primary
address, subaddresses `0,1`…`0,9`) and the Unstoppable/Cake section (the 24-word MELT phrase, the 25-word seed Cake Wallet/Unstoppable
display for it, and the `4…` addresses from that seed).

```ts
import { buildMoneroReport, renderMoneroText } from 'meltify-ts';

// `seed` is the source key's seed, or a subaccount seed from deriveSubaccountSeed.
const monero = buildMoneroReport({ seed: parsed.seed });
console.log(renderMoneroText(monero, { color: false }));

monero.monero.subaddresses; // ['89JZ…', …] (0,1)…(0,9)
monero.cakePhrase;          // 25-word Cake/Feather seed
monero.beldex;              // same keys, Beldex primaries + subaddresses
```

`subaddressCount` overrides the 9 subaddresses per section. The Cake spend key comes from
BIP39 → `m/44'/128'/account'/0/0` reduced mod `l` with no Keccak, so the printed 25-word seed is
what Unstoppable shows for the MELT phrase — not the CryptoNote legacy seed printed above it.
The report also carries the Beldex primary address and its subaddresses, the way
`meltify-beldex` prints them; `renderMoneroText` prints Monero only, matching `meltify-monero`.

### TOTP (`meltify-totp`)

`buildTotpReport` derives a 20-byte TOTP secret from the Nostr private key and a URL or
label, prints it as unpadded RFC 4648 Base32, and builds the `otpauth://` URI:

```ts
import { buildTotpReport, nostrKeysFromSeed, renderTotpText, totpCode } from 'meltify-ts';

const nostr = nostrKeysFromSeed(parsed.seed);
const totp = buildTotpReport({
  nostrPrivateKey: nostr.privKey,
  url: 'https://github.com/login',
  issuer: 'GitHub',
  account: 'alice',
});
console.log(renderTotpText(totp, { color: false }));

totpCode(totp.secret, Date.now(), totp); // standard RFC 6238 code
```

The URL is reduced to its origin: scheme, host, and non-default port. Path, query,
fragment, and a trailing slash are dropped, and embedded credentials are rejected, so
`https://GitHub.com/login?x=1` and `https://github.com` are the same target. A plain
label is trimmed and NFKC-normalized. This triple (`source`, `issuer`, `account`) is
validated and reported for display, but it does not change the secret or the URI.

Derivation, matching the Kinds app:

```text
secret = SHA256(nostr private key)[0..20]
```

The Nostr private key is the NIP-06 secp256k1 scalar. One hash, truncated to the first
160 bits, which is the RFC 4226 recommendation. There is no salt and no info string: one
identity has one TOTP secret, so `source`, `issuer`, and `account` are cosmetic. The
default code is SHA-1, six digits, and a 60-second step, and the URI carries no label
and no issuer:

```text
otpauth://totp/?secret=<base32>&algorithm=SHA1&digits=6&period=60
```

This matches what Kinds shows for the same identity, so the same secret can be entered
in both apps. Two consequences: the secret is not site-specific, and the 60-second step
is not the 30-second default of Google Authenticator.

`canonicalizeTotpTarget` still returns the `source`/`issuer`/`account` triple, so a UI can
show what the user asked for before a secret is stored. A TOTP secret is a bearer
secret: anyone who holds it can generate codes. Deriving it from the Nostr private key
therefore makes that key the single secret behind every derived TOTP account. Do not log
the secret or the `otpauth` URI.

`meltify-totp` is a command wrapper:

```sh
MELTIFY_PASSPHRASE=... npx meltify-totp https://github.com/login \
  --key ~/.ssh/id_ed25519 --issuer GitHub --account alice
```

It reads the same password-protected OpenSSH Ed25519 key as the library and takes
`--subaccount`, `--issuer`, `--account`, `--algorithm`, `--digits`, `--period`, `--at`,
`--json`, `--color`, and `--passphrase`. The period defaults to 60 seconds. Without
`--passphrase` it uses
`MELTIFY_PASSPHRASE`, then prompts (hidden on a TTY, one line otherwise).

### Composite post-quantum key (`meltify-pq`)

`buildMldsa44Ed25519Key` turns a 32-byte Ed25519 seed into an OpenSSH
`ssh-mldsa44-ed25519` key. The composite layout follows OpenSSH's
`ssh-mldsa-eddsa.c`:

```text
composite private key = mldsa_seed (32) || ed25519_seed (32)          = 64 bytes
composite public key  = mldsa_pk (1312) || ed25519_pk (32)            = 1344 bytes
```

ML-DSA-44 has no algebraic relation to Ed25519. The function therefore derives the
ML-DSA seed with HKDF-SHA256 and a fixed label, so the original 32-byte seed still
recreates the whole key:

```text
mldsa_seed = HKDF-SHA256(
  ikm  = ed25519_seed,
  info = utf8("meltify/mldsa44-ed25519/v1"),
  L    = 32,
)
```

```ts
import { buildMldsa44Ed25519Key, marshalOpenSSHMldsa44Ed25519Key } from 'meltify-ts';

const key = buildMldsa44Ed25519Key(parsed.seed, { comment: 'pq key' });
key.publicKeyLine;      // ssh-mldsa44-ed25519 AAAA... pq key
key.publicKey.length;   // 1344

// Or produce a password-protected private key directly.
const pem = marshalOpenSSHMldsa44Ed25519Key(parsed.seed, passphrase, {
  comment: 'pq key',
}).pem;
```

`deriveMldsa44Ed25519Seed` exposes the HKDF step. `buildMldsa44Ed25519Key` and
`marshalOpenSSHMldsa44Ed25519Key` also accept an explicit 32-byte `mldsaSeed` for
interoperability tests.

The command converts an existing password-protected Ed25519 key:

```sh
MELTIFY_PASSPHRASE=... npx meltify-pq --key ~/.ssh/id_ed25519
```

It writes `<key>-mldsa44-ed25519` (mode 0600) and `<key>-mldsa44-ed25519.pub`, reuses the
source passphrase unless `--new-passphrase` is given, and takes `--out`, `--comment`,
`--force`, and `--json`. The private key is never printed.

**Key reuse.** The new key keeps the Ed25519 half of the source key. The composite
signature draft says implementations MUST NOT reuse component key material between
composite and non-composite keys. If the source Ed25519 key stays in use, that guidance
no longer holds for this pair. This tool is a deterministic migration, not a replacement
for generating a fresh key pair.

**Signing.** A valid key file is not enough to sign. OpenSSH signs
`"CompositeAlgorithmSignatures2025" || "COMPSIG-MLDSA44-Ed25519-SHA512" || len(ctx) ||
ctx || SHA512(M)` with both algorithms and concatenates the results. This package builds
and marshals keys only.

### Error behavior

| Condition | Error | Code |
|---|---|---|
| Unencrypted key | `KeyNotPasswordProtectedError` | `key-not-password-protected` |
| Empty passphrase | `PassphraseRequiredError` | `passphrase-required` |
| RSA / non-Ed25519 | `UnsupportedKeyTypeError` | `unsupported-key-type` |
| Wrong passphrase / malformed key | `KeyParseError` | `key-parse` |
| Bad TOTP URL, label, or parameters | `TotpInputError` | `totp-input` |

Unprotected keys are rejected on purpose, matching meltify's policy.

## Verified against the Go reference

Derivations are locked by golden vectors copied from the Go repo
(`internal/derive/golden.go`, itself captured from seedify v1.36.0):

- 24-word MELT phrase, 25-word CryptoNote phrase, npub/nsec/hex, BIP32 master fingerprint, and all 14 chain derivations
  (BTC, BCH, ETH+EIP-55, SOL, TRX, LTC, DOGE, ATOM, XRP, XLM, SUI, SP, TON, XMR, BDX)
- 25-word CryptoNote phrase encode/decode and `scReduce32`
- Monero and Beldex legacy primaries, their `(0,1)` subaddresses, and the Cake Wallet
  spend key / 25-word seed / primary / `(0,1)` subaddress
- The full `meltify-monero` terminal text: `test/golden/monero-reference.txt` is the output of
  the built Go binary under `NO_COLOR=1` for seed `00..1f`, and `renderMoneroText` is diffed
  against it byte for byte rather than against its own snapshot

Independent checks beyond the upstream goldens:

- **BChat chat ID** for seed `00..1f` is pinned to
  `bdcdd6e612dc6ac3edbc24da774bc6cfabc6c26ae7a4762b7612750329a7df1d35`,
  computed separately from the Ed25519→Montgomery map. Upstream's test derives this value
  from its own implementation, so it is not an independent pin there.
- **`scReduce32`** is cross-checked against a separate BigInt mod-L reducer.
- **OpenSSH parsing** is exercised against real `ssh-keygen` output at bcrypt rounds 1 and
  16, including unprotected, RSA, wrong-passphrase, empty-passphrase, and garbage cases.
  The parsed key's public-key blob is compared to the `.pub` fixtures. The opt-in `rounds`
  range is tested at its edges, below and above it (including a hostile 2^32-1 count that
  must fail before bcrypt), and ahead of the passphrase check.

## Architecture

```
src/core/                 isomorphic (no Node built-ins)
  ssh/{parse,marshal,wire}.ts   openssh-key-v1 container, bcrypt_pbkdf, AES-256-CTR
  ssh/mldsa44-ed25519.ts         composite ssh-mldsa44-ed25519 key construction
  crypto/{bcrypt-pbkdf,crc}.ts  vendored/adapted primitives
  derive/                       BIP39, SLIP-0010, NIP-06, chains, TON, CryptoNote, Cake
  report.ts                     structured IdentityReport
  monero-report.ts              structured MoneroReport (meltify-monero)
  totp.ts                       deterministic TOTP secret + otpauth URI
src/render/text.ts        terminal renderer (plain + ANSI)
src/render/monero-text.ts meltify-monero renderer (divider, subaddress blocks)
src/render/totp-text.ts   meltify-totp renderer
src/cli/totp.ts           meltify-totp command wrapper
src/cli/pq.ts             meltify-pq command wrapper
src/cli/passphrase.ts     shared passphrase prompt for the CLI wrappers
test/                     vitest suites, golden vectors, ssh-keygen fixtures
examples/browser-demo/    click-through demo page (esbuild bundle + node:http server)
```

Only audited, zero-dependency primitives are used: `@noble/hashes`, `@noble/curves`,
`@noble/post-quantum`, `@scure/bip39`, `@scure/bip32`, `@scure/base`, `@noble/ciphers`.

## Commands

```sh
npm test          # vitest
npm run typecheck # tsc --noEmit
npm run check:core# bundle src/index.ts with platform=neutral (proves no Node imports)
npm run build     # emit dist/ + .d.ts
npm run verify    # all of the above
npm run demo      # build + serve the browser demo on http://localhost:5173
```

### Browser demo

```sh
npm run demo
```

Open <http://localhost:5173> and click **Try a throwaway key** — it generates a
password-protected key in the tab from seed `00..1f`, decrypts it, and derives the full
report, plus a self-check panel that compares against the pinned Go vectors. See
[`examples/browser-demo/README.md`](./examples/browser-demo/README.md) for the walkthrough.
The demo bundles with `--platform=browser`, which is the practical proof that nothing in
the core reaches for Node.

### Releasing

`master` releases itself. `.github/workflows/release.yml` analyses Conventional
Commit types (`feat` → minor, `fix` → patch, breaking → major) and does nothing
at all for a `docs`/`chore`-only push. When a release is due it packs the
package, tags `vX.Y.Z`, and publishes the GitHub Release with generated notes
and the tarball attached. `CHANGELOG.md` and the version in `package.json` are
written by semantic-release, so do not edit either by hand.

### Installing a release

The package is not published to a registry. Each release attaches the packed
tarball, which is the form to prefer — no git, and no build at install time:

```sh
npm install "https://github.com/ZenTenApp/meltify-ts/releases/download/vX.Y.Z/meltify-ts-X.Y.Z.tgz"
```

Release asset URLs are stable for a tag on a public repository, so this pins an
exact version. To change it, edit the URL.

The alternative is the tag, which needs `git` and a build:

```sh
npm install "git+https://github.com/ZenTenApp/meltify-ts.git#vX.Y.Z"
```

Tags hold no built `dist/`, so npm runs the `prepare` script (`npm run build`)
after fetching the tag. That needs `typescript` and `esbuild`, and a package
manager that allows install scripts (pnpm >= 10 blocks them by default). The
`files` list in `package.json` is what ships: `dist/` (minus the `check:core`
bundle) and `NOTICE`. Without it npm would apply `.gitignore` and leave `dist/`
out. The release tarball is the same set, packed at publish time by
`npm pack` in `.github/workflows/release.yml`.

## Notes and intentional deviations

- **Color output** approximates meltify's truecolor palette; ANSI byte-parity is not
  claimed. Plain (`NO_COLOR`) output is the parity target.
- **`man` / `completion` subcommands** are omitted; not relevant to the core.
- **Subaddresses** are derived by `moneroAddressesFromLegacy` / `beldexAddressesFromLegacy` and
  printed by `renderMoneroText` / `renderBeldexText`; `meltify-info`'s own output still lists
  only the primaries.
- **`renderText` prints an optional 25th-word block** after the 24-word MELT phrase. It is
  only emitted when the caller supplies `bip39Passphrase`, because the Go binary has no
  passphrase input.
- **`masterFingerprint`** is the BIP32 `m/` root fingerprint (`hash160` of the master public
  key, 8 hex chars), shown like Sparrow's master fingerprint. It is not the SSH SHA256
  fingerprint (`fingerprint`) and moves with the BIP39 passphrase.
- **`--subaccount`** is exposed by the library:
  `deriveSubaccountSeed(seed, label)` is the pure derivation, and
  `buildSubaccountReport({ source, label, passphrase })` returns the report with the
  private-key block set to the re-encoded subaccount body. The label is hashed as UTF-8
  (`SHA256(SHA256(utf8(label)) ‖ seed)`), an empty label means "no subaccount", and a
  passphrase is required. The re-encryption keeps the source passphrase and copies the
  source key's bcrypt round count, so the child key has the same work factor as the source,
  and the PEM body differs on every run while the derived identity does not. This round
  count differs from upstream meltify, which forces bcrypt rounds 1 for subaccounts. The
  label is not printed anywhere, as upstream.
- Only `openssh-key-v1` containers are parsed. Legacy PEM/PKCS#8 Ed25519 containers are not
  accepted; meltify's documented input is an OpenSSH-format Ed25519 key.
- **The site recommends a BIP39 passphrase; neither it nor the library requires one.**
  Upstream has no such flag. Left empty (the default), a site report reproduces
  `meltify-info` row for row. Filled in, the SSH fingerprint, the 24 words, the CryptoNote
  phrase and the Monero/Beldex/BChat rows still match, while the BIP32 master fingerprint
  and the chain addresses do not —
  which is the point: it makes "which passphrase does this wallet use?" an explicit,
  answered question instead of a silent assumption. The core keeps `''` as its default
  so the differential suite and every golden stay valid.
- `test/fixtures/` contains **throwaway test keys** with the committed passphrase
  `test-passphrase`. They protect nothing and exist only to exercise the parser.

## Attribution

Third-party code and data notices are in [`NOTICE`](./NOTICE). Upstream meltify and this
port are the repository owner's work; the vendored bcrypt/Blowfish code retains its
original BSD-3/ISC notices.
