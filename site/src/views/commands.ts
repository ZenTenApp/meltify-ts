/**
 * Sibling-command output: `meltify-monero` and `meltify-beldex` texts built from
 * the same identity seed. The Monero renderer is pinned to the Go output; the
 * Beldex layout is provisional until a reference fixture exists.
 */

import {
  buildMoneroReport,
  renderBeldexText,
  renderMoneroText,
} from 'meltify-ts';
import { ansiToNodes } from '../lib/ansi.ts';
import { copyAction } from '../lib/blocks.ts';
import { downloadText } from '../lib/download.ts';
import { el, hint, pill } from '../lib/dom.ts';
import { parseHex } from '../lib/hex.ts';
import type { Identity } from '../lib/store.ts';
import type { IdentityView } from './identity-view.ts';
import type { Ctx } from '../app-types.ts';

export type CommandId = 'monero' | 'beldex';

export function mountCommand(ctx: Ctx, command: CommandId): IdentityView {
  const root = el('div', { class: 'view' });

  const render = (identity: Identity | null): void => {
    if (identity === null) {
      root.replaceChildren(
        el('section', { class: 'card' }, [
          el('div', { class: 'empty' }, [
            el('h2', {}, ['Nothing to render']),
            el('p', { class: 'hint' }, ['Derive an identity first.']),
            el('p', { class: 'hint' }, [
              `Add a key above; the ${command === 'monero' ? 'meltify-monero' : 'meltify-beldex'} output appears once something is derived.`,
            ]),
          ]),
        ]),
      );
      return;
    }

    const seed = parseHex(identity.report.seedHex);
    if (seed === null || seed.length !== 32) {
      root.replaceChildren(
        el('section', { class: 'card' }, [
          el('div', { class: 'empty' }, [
            el('h2', {}, [`${command === 'monero' ? 'meltify-monero' : 'meltify-beldex'} output`]),
            el('p', { class: 'hint' }, ['The report has no 32-byte seed to derive from.']),
          ]),
        ]),
      );
      return;
    }

    const report = buildMoneroReport({ seed });
    const plain =
      command === 'monero'
        ? renderMoneroText(report, { color: false })
        : renderBeldexText(report, { color: false, bchat: identity.report.bchat });
    const colored =
      command === 'monero'
        ? renderMoneroText(report, { color: true })
        : renderBeldexText(report, { color: true, bchat: identity.report.bchat });
    const lines = plain.split('\n').length;
    const name = command === 'monero' ? 'meltify-monero' : 'meltify-beldex';

    root.replaceChildren(
      el('section', { class: 'card' }, [
        el('div', { class: 'row', style: 'justify-content: space-between' }, [
          el('h2', { style: 'margin: 0' }, [`${name} output`]),
          el('div', { class: 'row tight' }, [
            copyAction(plain, `plain ${name} output`),
            el('button', {
              type: 'button',
              class: 'btn small',
              onclick: () => {
                downloadText(`${name}.txt`, plain);
              },
            }, ['download .txt']),
          ]),
        ]),
        hint(
          command === 'monero'
            ? 'Reproduces the sibling binary: the 25-word legacy seed and addresses, then the Unstoppable/Cake section. Copy and download are the plain NO_COLOR form.'
            : 'Mirrors the monero renderer’s legacy section with Beldex labels and addresses, plus the BCHat chat id. The exact Beldex spacing is provisional until a Go reference output is captured.',
        ),
        el('div', { style: 'margin-top: 12px' }, [
          el('pre', { class: 'textout' }, ansiToNodes(colored)),
        ]),
        el('div', { class: 'pills' }, [
          pill(`${lines} lines`),
          pill(command === 'monero' ? 'monero = Go parity target' : 'beldex = provisional layout'),
          ...(identity.subaccount === ''
            ? []
            : [pill(`subaccount: ${ctx.showPrivateName() ? identity.subaccount : 'set'}`, 'ok')]),
        ]),
      ]),
    );
  };

  return { root, render };
}
