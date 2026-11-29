/**
 * Compat view: the text meltify-info prints, coloured with the binary's own
 * palette. The copy button and the .txt download stay plain and unfiltered.
 *
 * Two deliberate differences:
 *   - the 25-word CryptoNote seed block is printed here but not by the binary;
 *   - on a sub-wallet (card) the key material that every passphrase shares is
 *     hidden by default. A checkbox brings the full output back.
 */

import { renderText } from 'meltify-ts';
import { ansiToNodes } from '../lib/ansi.ts';
import { copyAction } from '../lib/blocks.ts';
import { downloadText } from '../lib/download.ts';
import { el, hint, pill } from '../lib/dom.ts';
import type { Identity, LeafInfo } from '../lib/store.ts';
import type { IdentityView } from './identity-view.ts';
import type { Ctx } from '../app-types.ts';

/** Blocks a sub-wallet (card) shares with the source key, hidden by default. */
const CARD_HIDDEN_BLOCKS = new Set([
  'OPENSSH PRIVATE KEY',
  'ED25519 SEED',
  '24-WORD SEED PHRASE (charmbracelet/MELT)',
  'OPENSSH FINGERPRINT',
  'OPENSSH PUBLIC KEY',
]);

const ANSI = /\x1b\[[0-9;]*m/g;

interface BlockMarker {
  kind: 'begin' | 'end';
  label: string;
}

function blockMarker(line: string): BlockMarker | null {
  const bare = line.replace(ANSI, '');
  const match = /^(?:-----|=====)(BEGIN|END) (.*?)(?:-----|=====)$/.exec(bare);
  if (match === null) return null;
  return { kind: match[1] === 'BEGIN' ? 'begin' : 'end', label: match[2] ?? '' };
}

function collapseBlankRuns(lines: readonly string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (line === '' && out.length >= 2 && out[out.length - 1] === '' && out[out.length - 2] === '') {
      continue;
    }
    out.push(line);
  }
  return out;
}

/** Drops the key-material blocks a card shares with its key. Exported for tests. */
export function hideCardKeyMaterial(text: string): string {
  const out: string[] = [];
  let skipping: string | null = null;
  for (const line of text.split('\n')) {
    const marker = blockMarker(line);
    if (skipping !== null) {
      if (marker?.kind === 'end' && marker.label === skipping) skipping = null;
      continue;
    }
    if (marker?.kind === 'begin' && CARD_HIDDEN_BLOCKS.has(marker.label)) {
      skipping = marker.label;
      continue;
    }
    out.push(line);
  }
  return collapseBlankRuns(out).join('\n');
}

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
    // Copy and download always use the full text: that is the binary output.
    const plain = renderText(report, { color: false });
    const card = kind === 'card';
    const hide = card && !showKeyMaterial;
    const visiblePlain = hide ? hideCardKeyMaterial(plain) : plain;
    const visibleColored = hide
      ? hideCardKeyMaterial(renderText(report, { color: true }))
      : renderText(report, { color: true });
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
        el('div', { class: 'row', style: 'justify-content: space-between' }, [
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
          'Colours are the ones meltify-info paints on a TTY: borders in bold white, public values green, secret values red. This view also prints the 25-word CryptoNote seed, which the binary does not. Copy and download stay plain and unfiltered.',
        ),
        card
          ? hint(
              hide
                ? 'As a sub-wallet, this view hides the key material every passphrase shares: the SSH public and private key, the Ed25519 seed, the 24-word MELT phrase, and the SSH fingerprint.'
                : 'Showing the full output, including key material every passphrase shares.',
            )
          : null,
        el('div', { style: 'margin-top: 12px' }, [
          el('pre', { class: 'textout' }, ansiToNodes(visibleColored)),
        ]),
        toggle,
        el('div', { class: 'pills' }, [
          pill(`${lines} lines`),
          pill(card ? (hide ? 'card view: filtered' : 'card view: full') : 'full output'),
          pill('plain download = full binary output + 25 words'),
          ...(identity.subaccount === ''
            ? []
            : [pill(`subaccount: ${ctx.showPrivateName() ? identity.subaccount : 'set'}`, 'ok')]),
        ]),
      ]),
    );
  };

  return { root, render: draw };
}
