/**
 * Text filter for the sub-wallet view: drops the key-material blocks that every
 * BIP39 passphrase shares with its source key.
 *
 * Kept free of `meltify-ts` imports so tests can run before the package is built.
 */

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

/** Drops the key-material blocks a card shares with its key. */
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
