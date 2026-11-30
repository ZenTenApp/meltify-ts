import { describe, expect, it } from 'vitest';
import { hideCardKeyMaterial } from '../lib/card-filter.ts';

const SAMPLE = [
  '',
  '-----BEGIN OPENSSH PRIVATE KEY-----',
  'private-body',
  '-----END OPENSSH PRIVATE KEY-----',
  '',
  '',
  '-----BEGIN ED25519 SEED-----',
  'seed-hex',
  '-----END ED25519 SEED-----',
  '',
  '',
  '=====BEGIN 24-WORD SEED PHRASE (charmbracelet/MELT)=====',
  'twenty four words',
  '=====END 24-WORD SEED PHRASE (charmbracelet/MELT)=====',
  '',
  '',
  '=====BEGIN 25-WORD SEED PHRASE (CryptoNote)=====',
  'twenty five words',
  '=====END 25-WORD SEED PHRASE (CryptoNote)=====',
  '',
  '',
  '-----BEGIN OPENSSH FINGERPRINT-----',
  'SHA256:abc',
  '-----END OPENSSH FINGERPRINT-----',
  '',
  '',
  '-----BEGIN OPENSSH PUBLIC KEY-----',
  'ssh-ed25519 abc',
  '-----END OPENSSH PUBLIC KEY-----',
  '',
  '',
  'bchat:deadbeef',
  '',
].join('\n');

describe('card view filter', () => {
  it('drops the key material every passphrase shares', () => {
    const out = hideCardKeyMaterial(SAMPLE);
    expect(out).not.toContain('private-body');
    expect(out).not.toContain('seed-hex');
    expect(out).not.toContain('twenty four words');
    expect(out).not.toContain('SHA256:abc');
    expect(out).not.toContain('ssh-ed25519 abc');
  });

  it('keeps the 25-word phrase and the card-dependent output', () => {
    const out = hideCardKeyMaterial(SAMPLE);
    expect(out).toContain('25-WORD SEED PHRASE');
    expect(out).toContain('twenty five words');
    expect(out).toContain('bchat:deadbeef');
  });

  it('leaves at most two blank lines in a row', () => {
    const blanks = hideCardKeyMaterial(SAMPLE)
      .split('\n')
      .filter((line, index, all) => line === '' && all[index - 1] === '' && all[index - 2] === '');
    expect(blanks).toHaveLength(0);
  });
});
