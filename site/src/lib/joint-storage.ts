/**
 * The one persisted value in the app: the npub typed into the Joint tab.
 *
 * It is keyed by the current leaf's own npub, not by a tab id. Tab ids are
 * regenerated every load, while a derived npub is stable, so a reload can find
 * the same counterparty again. Removing the key, wallet, or card clears the
 * entries for its whole subtree; wiping the app clears every Joint entry.
 */

const PREFIX = 'meltify.joint.';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // Access can throw when storage is disabled by the browser.
    return null;
  }
}

function keyFor(identityNpub: string): string {
  return `${PREFIX}${identityNpub}`;
}

export function loadJointNpub(identityNpub: string): string {
  if (identityNpub === '') return '';
  try {
    return storage()?.getItem(keyFor(identityNpub)) ?? '';
  } catch {
    return '';
  }
}

export function saveJointNpub(identityNpub: string, counterpartyNpub: string): void {
  if (identityNpub === '') return;
  try {
    storage()?.setItem(keyFor(identityNpub), counterpartyNpub);
  } catch {
    // A full or disabled storage must not break the derivation.
  }
}

export function clearJointNpub(identityNpub: string | undefined): void {
  if (identityNpub === undefined || identityNpub === '') return;
  try {
    storage()?.removeItem(keyFor(identityNpub));
  } catch {
    // Ignore unavailable storage.
  }
}

/** Removes every Joint npub; used by Wipe now. */
export function clearAllJointNpubs(): void {
  const store = storage();
  if (store === null) return;
  try {
    const keys: string[] = [];
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (key !== null && key.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) store.removeItem(key);
  } catch {
    // Ignore unavailable storage.
  }
}
