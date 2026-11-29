import { describe, expect, it } from 'vitest';
import { buildMoneroReport } from '../src/core/monero-report.js';
import { renderBeldexText } from '../src/render/beldex-text.js';
import { GOLDEN_SEED_00_TO_1F } from './golden/goldens.js';

describe('meltify-beldex renderer', () => {
  const report = buildMoneroReport({ seed: GOLDEN_SEED_00_TO_1F });
  const text = renderBeldexText(report, { bchat: 'deadbeef' });

  it('prints the legacy seed, Beldex primary, subaddresses and BCHat id', () => {
    expect(text).toContain('=====BEGIN 25-WORD BELDEX LEGACY SEED=====');
    expect(text).toContain(report.legacyPhrase);
    expect(text).toContain(report.beldex.primary);
    expect(text).toContain(`subaddress 0,1 ${report.beldex.subaddresses[0]}`);
    expect(text).toContain('-----BEGIN BCHAT CHAT ID-----');
    expect(text).toContain('deadbeef');
  });

  it('never prints a Monero address', () => {
    expect(text).not.toContain(report.monero.primary);
    expect(text).not.toContain(report.cake.primary);
  });
});
