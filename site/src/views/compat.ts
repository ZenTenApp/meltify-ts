/**
 * Compat view: the text meltify-info prints, coloured with the binary's own
 * palette. The copy button and the .txt download stay plain and unfiltered.
 *
 * Two deliberate differences:
 *   - on a selected card, the 25th word (BIP39 passphrase) is printed as its
 *     own block;
 *   - on a sub-wallet (card) the key material that every passphrase shares is
 *     hidden by default. A checkbox brings the full output back.
 */

import { renderText } from 'meltify-ts';
import { ansiToNodes } from '../lib/ansi.ts';
import { copyAction } from '../lib/blocks.ts';
import { downloadText } from '../lib/download.ts';
import { hideCardKeyMaterial } from '../lib/card-filter.ts';
import { el, hint, pill } from '../lib/dom.ts';
import type { Identity, LeafInfo } from '../lib/store.ts';
import type { IdentityView } from './identity-view.ts';
import type { Ctx } from '../app-types.ts';

export function mountCompat(ctx: Ctx): IdentityView {
  const root = el('div', { class: 'view' });
  let showKeyMaterial = false;
  let lastIdentity: Identity | null = null;
  let lastKind: LeafInfo['kind'] | undefined;

  const draw = (identity: Identity | null, kind?: LeafInfo['kind']): void => {
    lastIdentity = identity;
    lastKind = kind;
    if (identity === null) {
      root.replaceChildren(
        el('section', { class: 'card' }, [
          el('div', { class: 'empty' }, [
            el('h2', {}, ['Nothing to render']),
            el('p', { class: 'hint' }, ['Derive an identity first.']),
            el('p', { class: 'hint' }, ['Add a key above; the meltify-info rendering appears once something is derived.']),
          ]),
        ]),
      );
      return;
    }

    const report = identity.report;
    const card = kind === 'card';
    // Copy and download always use the full text. The BIP39 passphrase block is
    // printed only for a selected card; the binary has no passphrase input.
    const renderOptions = (color: boolean): { color: boolean; bip39Passphrase?: string } =>
      card && identity.bip39Passphrase !== ''
        ? { color, bip39Passphrase: identity.bip39Passphrase }
        : { color };
    const plain = renderText(report, renderOptions(false));
    const hide = card && !showKeyMaterial;
    const visiblePlain = hide ? hideCardKeyMaterial(plain) : plain;
    const visibleColored = hide
      ? hideCardKeyMaterial(renderText(report, renderOptions(true)))
      : renderText(report, renderOptions(true));
    const lines = visiblePlain.split('\n').length;

    const toggle = card
      ? el('label', { class: 'switch', style: 'margin-top: 10px' }, [
          el('input', {
            type: 'checkbox',
            checked: showKeyMaterial,
            onchange: (event: Event) => {
              showKeyMaterial = (event.target as HTMLInputElement).checked;
              draw(lastIdentity, lastKind);
            },
          }),
          el('span', {}, ['show key material']),
        ])
      : null;

    root.replaceChildren(
      el('section', { class: 'card' }, [
        el('pre', { class: 'textout' }, ansiToNodes(visibleColored)),
        el('div', { class: 'row', style: 'justify-content: space-between; margin-top: 12px' }, [
          el('h2', { style: 'margin: 0' }, ['meltify-info output']),
          el('div', { class: 'row tight' }, [
            copyAction(plain, 'full meltify-info output (including key material)'),
            el('button', {
              type: 'button',
              class: 'btn small',
              onclick: () => {
                downloadText('meltify-info.txt', plain);
              },
            }, ['download .txt']),
          ]),
        ]),
        hint(
          'Colours are the ones meltify-info paints on a TTY: borders in bold white, public values green, secret values red. On a card, the 25th word (BIP39 passphrase) is printed as its own block. Copy and download stay plain and unfiltered.',
        ),
        card
          ? hint(
              hide
                ? 'As a sub-wallet, this view hides the key material every passphrase shares: the SSH public and private key, the Ed25519 seed, the 24-word MELT phrase, and the SSH fingerprint.'
                : 'Showing the full output, including key material every passphrase shares.',
            )
          : null,
        toggle,
        el('div', { class: 'pills' }, [
          pill(`${lines} lines`),
          pill(card ? (hide ? 'card view: filtered' : 'card view: full') : 'full output'),
          pill('plain download = full output'),
          ...(identity.subaccount === ''
            ? []
            : [pill(`subaccount: ${ctx.showPrivateName() ? identity.subaccount : 'set'}`, 'ok')]),
        ]),
      ]),
    );
  };

  return { root, render: draw };
}
