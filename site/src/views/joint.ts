/**
 * Joint view: a counterparty npub, then the shared meltify-info output it
 * derives with the current key, wallet and card.
 *
 * The ECDH and the full report run in the derive worker. The input is kept in
 * localStorage under the current leaf's own npub, so it survives reloads and
 * tab switches; removing the key, wallet or card clears it.
 */

import type { IdentityReport } from 'meltify-ts';
import { el, hint, message } from '../lib/dom.ts';
import { clearJointNpub, loadJointNpub, saveJointNpub } from '../lib/joint-storage.ts';
import type { Identity, LeafInfo } from '../lib/store.ts';
import { deriveJoint } from '../lib/worker-client.ts';
import { mountCompat } from './compat.ts';
import type { IdentityView } from './identity-view.ts';
import type { Ctx } from '../app-types.ts';

/** An npub is `npub1` plus 58 characters from the bech32 alphabet. */
const NPUB_CANDIDATE = /^npub1[023456789acdefghjklmnpqrstuvwxyz]{58}$/;

export function mountJoint(ctx: Ctx): IdentityView {
  const compat = mountCompat(ctx);
  compat.root.hidden = true;

  const input = el('input', {
    id: 'joint-npub',
    type: 'text',
    spellcheck: 'false',
    autocomplete: 'off',
    placeholder: 'npub1…',
  });
  const status = el('div', { 'aria-live': 'polite' });

  const root = el('div', { class: 'view' }, [
    el('section', { class: 'card' }, [
      el('h2', {}, ['Joint identity']),
      el('label', { class: 'field', for: 'joint-npub' }, [
        el('span', { class: 'label' }, ['Counterparty npub']),
        input,
      ]),
      hint(
        'Enter the other party’s npub. The shared identity uses ECDH on secp256k1 with the current key, wallet and card. When the other party enters your npub, they get the same identity.',
      ),
      status,
    ]),
    compat.root,
  ]);

  let activeIdentity: Identity | null = null;
  let counterparty = '';
  let jointReport: IdentityReport | null = null;
  let jointElapsed = 0;
  let drawnIdentity: Identity | null = null;
  let errorText = '';
  let busy = false;
  /** Bumped by every input or leaf change, so stale worker replies are dropped. */
  let request = 0;

  const drawStatus = (): void => {
    if (busy) {
      status.replaceChildren(el('p', { class: 'hint tight' }, ['Deriving shared identity…']));
      return;
    }
    if (errorText !== '') {
      status.replaceChildren(message(errorText, 'err'));
      return;
    }
    if (activeIdentity === null) {
      status.replaceChildren(el('p', { class: 'hint tight' }, ['Derive an identity first.']));
      return;
    }
    if (counterparty === '') {
      status.replaceChildren(
        el('p', { class: 'hint tight' }, ['Enter an npub to derive the shared identity.']),
      );
      return;
    }
    status.replaceChildren();
  };

  const draw = (): void => {
    input.disabled = activeIdentity === null;
    drawStatus();
    compat.root.hidden = jointReport === null;
    if (jointReport !== null) {
      const next: Identity = {
        report: jointReport,
        seedHex: jointReport.seedHex,
        elapsedMs: jointElapsed,
        source: 'joint ECDH',
        subaccount: '',
        bip39Passphrase: '',
        derivedAt: Date.now(),
      };
      if (drawnIdentity === null || drawnIdentity.report !== jointReport) {
        compat.render(next);
        drawnIdentity = next;
      }
    }
  };

  const reset = (): void => {
    jointReport = null;
    jointElapsed = 0;
    drawnIdentity = null;
    errorText = '';
    busy = false;
  };

  const run = (value: string): void => {
    if (activeIdentity === null || !NPUB_CANDIDATE.test(value)) return;
    const ownNpub = activeIdentity.report.npub;
    const privKeyHex = activeIdentity.report.privKeyHex;
    const sequence = ++request;
    busy = true;
    errorText = '';
    jointReport = null;
    jointElapsed = 0;
    drawnIdentity = null;
    draw();

    void deriveJoint(privKeyHex, value).then(
      (result) => {
        if (sequence !== request) return;
        if (activeIdentity?.report.npub !== ownNpub || counterparty !== value) return;
        jointReport = result.report;
        jointElapsed = result.elapsedMs;
        drawnIdentity = null;
        saveJointNpub(ownNpub, value);
      },
      (error: unknown) => {
        if (sequence !== request) return;
        errorText = error instanceof Error ? error.message : String(error);
      },
    ).finally(() => {
      if (sequence !== request) return;
      busy = false;
      draw();
    });
  };

  const inputChanged = (): void => {
    counterparty = input.value.trim();
    request += 1;
    reset();
    const ownNpub = activeIdentity?.report.npub ?? '';
    if (counterparty === '') {
      clearJointNpub(ownNpub);
      draw();
      return;
    }
    if (!NPUB_CANDIDATE.test(counterparty)) {
      draw();
      return;
    }
    run(counterparty);
  };

  const inputFinished = (): void => {
    if (counterparty === '' || NPUB_CANDIDATE.test(counterparty)) {
      draw();
      return;
    }
    request += 1;
    reset();
    errorText = 'Enter a valid npub (npub1…).';
    draw();
  };

  input.addEventListener('input', inputChanged);
  input.addEventListener('change', inputFinished);
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    inputFinished();
  });

  return {
    root,
    render(identity, _kind: LeafInfo['kind'] | undefined) {
      if (identity === activeIdentity) {
        draw();
        return;
      }
      activeIdentity = identity;
      request += 1;
      reset();
      const ownNpub = identity?.report.npub ?? '';
      counterparty = ownNpub === '' ? '' : loadJointNpub(ownNpub);
      input.value = counterparty;
      if (ownNpub !== '' && counterparty !== '' && NPUB_CANDIDATE.test(counterparty)) {
        run(counterparty);
        return;
      }
      draw();
    },
  };
}
