/**
 * Draft body for a wallet or a card: exactly one field, its secret.
 *
 * The two kinds are the same shape but their byte rules differ:
 *
 *   wallet secret   the subaccount string, hashed verbatim. Never trimmed,
 *                   never normalised, because meltify-info hashes exactly
 *                   these bytes.
 *   card secret     the BIP39 passphrase. @scure/bip39 applies NFKD itself,
 *                   the same as the spec and every wallet; we add nothing.
 *
 * Tabs are numbered (`Wallet 1.2`, `Card 1.2.3`), never named, so there is no
 * label field. The form is kept mounted per draft, so tab switching does not
 * lose typing.
 */

import { el, hint, message } from '../lib/dom.ts';

export interface NodeFormOptions {
  kind: 'wallet' | 'card';
  /** What this tab belongs to, for the headings ("this key", 'Wallet 1.2'). */
  parent: string;
  initialSecret?: string;
  /** Returns an error message, or null when the commit succeeded. */
  onSubmit(secret: string): string | null;
  onCancel(): void;
}

function looksUnusual(secret: string): string | null {
  if (secret === '') return null;
  if (/^\s|\s$/.test(secret)) {
    return 'Leading or trailing whitespace — those bytes are hashed too, so this is a different wallet from the trimmed name.';
  }
  if (/[^\x20-\x7e]/.test(secret)) {
    return 'Non-ASCII characters — hashed byte-for-byte. A composed and a decomposed accent give different wallets.';
  }
  return null;
}

export function mountNodeForm(options: NodeFormOptions): HTMLElement {
  const wallet = options.kind === 'wallet';
  const secret = el('input', {
    type: wallet ? 'text' : 'password',
    autocomplete: 'off',
    spellcheck: 'false',
    value: options.initialSecret ?? '',
    placeholder: wallet
      ? 'private name — hashed byte-for-byte'
      : 'BIP39 passphrase (25th word), or empty',
  });
  const reveal = el('button', { type: 'button', class: 'btn ghost small' }, ['show']);
  const create = el('button', { type: 'button', class: 'btn primary' }, [
    wallet ? 'Add sub-key (wallet)' : 'Add sub-wallet',
  ]);
  const cancel = el('button', { type: 'button', class: 'btn ghost' }, ['Cancel']);
  const notice = el('div');
  const warn = el('div');

  const byteRule = (): HTMLElement => {
    if (wallet) {
      return hint(
        'The private name is the subaccount string: seed = SHA256(SHA256(utf8(private name)) ‖ key seed). It is hashed exactly as typed, so `work `, `work`, and `wörk` are three different wallets.',
      );
    }
    return hint(
      'This sub-wallet is defined by its BIP39 passphrase (the 25th word). It is masked here and never trimmed. Leave it empty for the standard derivation — that is a real sub-wallet, just the one every BIP39 wallet matches.',
    );
  };

  const refreshWarn = (): void => {
    if (!wallet) {
      warn.replaceChildren();
      return;
    }
    const text = looksUnusual(secret.value);
    warn.replaceChildren(...(text === null ? [] : [message(text, 'warn')]));
  };

  const toggleReveal = (): void => {
    secret.type = secret.type === 'password' ? 'text' : 'password';
    reveal.textContent = secret.type === 'text' ? 'hide' : 'show';
  };
  if (!wallet) reveal.addEventListener('click', toggleReveal);
  secret.addEventListener('input', refreshWarn);

  const submit = (): void => {
    notice.replaceChildren();
    const error = options.onSubmit(secret.value);
    if (error !== null) notice.replaceChildren(message(error, 'err'));
  };

  create.addEventListener('click', submit);
  cancel.addEventListener('click', () => options.onCancel());
  secret.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      options.onCancel();
    }
  });

  const root = el('section', { class: 'card draftcard' }, [
    el('div', { class: 'row', style: 'justify-content: space-between' }, [
      el('h2', { style: 'margin: 0' }, [
        wallet
          ? `New sub-key (wallet) in ${options.parent}`
          : `New sub-wallet (BIP39 passphrase) in ${options.parent}`,
      ]),
      el('span', { class: 'pill' }, ['unsaved tab']),
    ]),
    byteRule(),
    el('label', { class: 'field', style: 'margin-top: 14px' }, [
      el('span', { class: 'label' }, [
        wallet ? 'private name (required)' : 'BIP39 passphrase (optional)',
      ]),
      el('div', { class: 'row tight' }, [secret, ...(wallet ? [] : [reveal])]),
    ]),
    warn,
    el('div', { class: 'row' }, [create, cancel]),
    notice,
  ]);

  refreshWarn();
  queueMicrotask(() => secret.focus());
  return root;
}
