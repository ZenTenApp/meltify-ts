/**
 * Report view: the full identity, split into secret and public blocks, with
 * explicit export actions. Masking is presentational only — say so in the UI.
 */

import type { IdentityReport } from 'meltify-ts';
import { copyAction, valueBlock } from '../lib/blocks.ts';
import { downloadText } from '../lib/download.ts';
import { el, hint, pill, toast } from '../lib/dom.ts';
import type { Identity } from '../lib/store.ts';
import type { IdentityView } from './identity-view.ts';
import type { Ctx } from '../app-types.ts';

const SECRET_FIELDS = [
  'privateKeyBlock',
  'seedHex',
  'mnemonic24',
  'legacyPhrase',
  'nsec',
  'privKeyHex',
] as const satisfies readonly (keyof IdentityReport)[];

function publicSnapshot(report: IdentityReport, identity: Identity): Record<string, unknown> {
  return {
    ...(identity.subaccount === '' ? {} : { subaccount: identity.subaccount }),
    // The value is a secret; the marker is what a reader needs to know, because
    // it is what makes the addresses below non-standard. Absent means the
    // standard derivation, which is what the addresses already say.
    ...(identity.bip39Passphrase === '' ? {} : { bip39Passphrase: '[set — not exported]' }),
    fingerprint: report.fingerprint,
    masterFingerprint: report.masterFingerprint,
    publicKeyLine: report.publicKeyLine,
    npub: report.npub,
    pubKeyHex: report.pubKeyHex,
    bchat: report.bchat,
    addresses: report.addresses,
  };
}

function redactedSnapshot(report: IdentityReport, identity: Identity): Record<string, unknown> {
  return { ...publicSnapshot(report, identity), secretFields: '[redacted]' };
}

/**
 * One sentence naming the caveats that actually apply: whether the private key body is a
 * re-encoded subaccount, and whether a BIP39 passphrase moved the addresses.
 */
function exportHint(identity: Identity): string {
  const subject =
    identity.subaccount === ''
      ? 'The full export contains the raw seed'
      : 'This report is a subaccount: the private key body is the re-encoded subaccount key, not the source key, and it keeps the source passphrase. The full export contains the derived seed';
  const passphrase = identity.bip39Passphrase === '' ? '' : ', the BIP39 passphrase,';
  return `${subject}${passphrase}, and every secret. Public JSON keeps the fingerprint, npub, and addresses only.`;
}

function footer(identity: Identity, showPrivateName: boolean): HTMLElement {
  return el('div', { class: 'pills' }, [
    pill(`source: ${identity.source}`),
    ...(identity.subaccount === ''
      ? []
      : [pill(`subaccount: ${showPrivateName ? identity.subaccount : 'set'}`)]),
    pill(
      identity.bip39Passphrase === '' ? 'bip39 passphrase: none' : 'bip39 passphrase: set',
    ),
    pill(`derive ${identity.elapsedMs.toFixed(1)} ms`),
    pill(`${identity.report.addresses.length} addresses`),
    pill(`derived ${new Date(identity.derivedAt).toLocaleTimeString()}`),
  ]);
}

export function mountReport(ctx: Ctx): IdentityView {
  const root = el('div', { class: 'view' });

  const emptyState = (): HTMLElement =>
    el('section', { class: 'card' }, [
      el('div', { class: 'empty' }, [
        el('h2', {}, ['No identity yet']),
        el('p', { class: 'hint' }, ['Add a key above; the report appears once a tab has something to derive.']),
      ]),
    ]);

  const render = (identity: Identity | null): void => {
    if (identity === null) {
      root.replaceChildren(emptyState());
      return;
    }
    const report = identity.report;
    const showPrivateName = ctx.showPrivateName();

    const secrets = el('section', { class: 'card' }, [
      el('div', { class: 'blocks' }, [
        valueBlock('private key body', report.privateKeyBlock, {
          masked: true,
          note:
            identity.subaccount === ''
              ? 'base64 of openssh-key-v1'
              : showPrivateName
                ? `subaccount body for “${identity.subaccount}”, bcrypt rounds 1`
                : 'subaccount body, bcrypt rounds 1',
        }),
        valueBlock('ed25519 seed', report.seedHex, { masked: true, note: 'hex, 32 bytes' }),
        valueBlock('melt phrase', report.mnemonic24, { masked: true, note: '24 words' }),
        valueBlock('cryptonote phrase', report.legacyPhrase, {
          masked: true,
          note: '25 words',
        }),
        valueBlock('nostr secret', report.nsec, { masked: true, note: 'nsec' }),
        valueBlock('nostr private key', report.privKeyHex, { masked: true, note: 'hex' }),
      ]),
      el('h2', { style: 'margin-top: 12px' }, ['Secret material']),
      hint(
        'Each field is masked until you reveal it. Masking is cosmetic — the values live unencrypted in this tab’s memory for as long as the report is loaded.',
      ),
    ]);

    const publicCard = el('section', { class: 'card' }, [
      el('div', { class: 'blocks' }, [
        valueBlock('ssh fingerprint', report.fingerprint, { note: 'SHA256' }),
        valueBlock('BIP32 master fingerprint', report.masterFingerprint, {
          note: 'm/ root key; hash160 of the master public key, 8 hex',
        }),
        valueBlock('public key', report.publicKeyLine, { note: 'authorized_keys form' }),
        valueBlock('nostr public', report.npub, { note: 'npub' }),
        valueBlock('nostr public key', report.pubKeyHex, { note: 'hex' }),
        valueBlock('bchat chat id', report.bchat, { note: 'beldex' }),
      ]),
      footer(identity, showPrivateName),
      el('h2', { style: 'margin-top: 12px' }, ['Public identity']),
    ]);

    const exportCard = el('section', { class: 'card tight' }, [
      el('div', { class: 'row' }, [
        el('button', {
          type: 'button',
          class: 'btn',
          onclick: () => {
            downloadText(
              'meltify-public.json',
              `${JSON.stringify({ generatedAt: new Date(identity.derivedAt).toISOString(), ...redactedSnapshot(report, identity) }, null, 2)}\n`,
              'application/json',
            );
            toast('Public JSON downloaded');
          },
        }, ['Download public JSON']),
        el('button', {
          type: 'button',
          class: 'btn',
          onclick: () => {
            downloadText(
              'meltify-full.json',
              `${JSON.stringify({ generatedAt: new Date(identity.derivedAt).toISOString(), source: identity.source, ...(identity.subaccount === '' ? {} : { subaccount: identity.subaccount }), ...(identity.bip39Passphrase === '' ? {} : { bip39Passphrase: identity.bip39Passphrase }), report }, null, 2)}\n`,
              'application/json',
            );
            toast('Full JSON downloaded — contains the seed');
          },
        }, ['Download full JSON']),
        ...(identity.subaccountPem === undefined
          ? []
          : [
              el('button', {
                type: 'button',
                class: 'btn',
                onclick: () => {
                  downloadText('id_ed25519_subaccount', identity.subaccountPem ?? '', 'application/octet-stream');
                  toast('Subaccount key downloaded');
                },
              }, ['Download subaccount key']),
            ]),
        copyAction(
          SECRET_FIELDS.map((field) => `${field}: ${String(report[field])}`).join('\n'),
          'all secret fields',
          'copy secrets',
        ),
        el('button', {
          type: 'button',
          class: 'btn ghost',
          onclick: () => {
            ctx.wipe();
            toast('Every tab, key and derivation wiped from memory');
          },
        }, ['Wipe everything']),
      ]),
      el('h2', { style: 'margin-top: 12px' }, ['Export']),
      hint(exportHint(identity)),
    ]);

    root.replaceChildren(secrets, publicCard, exportCard);
  };

  return { root, render };
}
