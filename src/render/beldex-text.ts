/**
 * Text renderer for the Beldex sibling command.
 *
 * No Go golden fixture exists for `meltify-beldex` yet, so this mirrors the
 * first (CryptoNote legacy) section of `renderMoneroText` with Beldex labels and
 * addresses, plus the BCHat chat id the site already derives. Treat the exact
 * spacing as provisional until a reference output is captured.
 */

import type { MoneroAddressSection, MoneroReport } from '../core/monero-report.js';
import { createPainters } from './style.js';

export interface RenderBeldexTextOptions {
  /** Emit ANSI colors. Defaults to false, matching NO_COLOR/non-TTY output. */
  color?: boolean;
  /** Optional BCHat chat id to print after the addresses. */
  bchat?: string;
}

const LEGACY_SEED_LABEL = '25-WORD BELDEX LEGACY SEED';
const ADDRESS_LABEL = '----- BELDEX ADDRESSES FROM 25-WORD LEGACY SEED -----';

export function renderBeldexText(
  report: MoneroReport,
  options: RenderBeldexTextOptions = {},
): string {
  const { border, value, sensitive } = createPainters(options.color ?? false);

  const lines: string[] = [];
  const blankPair = (): void => {
    lines.push('', '');
  };
  const block = (label: string, content: string, isSensitive: boolean): void => {
    lines.push(border(`-----BEGIN ${label}-----`));
    lines.push(isSensitive ? sensitive(content) : value(content));
    lines.push(border(`-----END ${label}-----`));
  };
  const doubleBlock = (label: string, content: string, isSensitive: boolean): void => {
    lines.push(border(`=====BEGIN ${label}=====`));
    lines.push(isSensitive ? sensitive(content) : value(content));
    lines.push(border(`=====END ${label}=====`));
  };
  const subaddressBlock = (section: MoneroAddressSection): void => {
    if (section.subaddresses.length === 0) return;
    lines.push(border(ADDRESS_LABEL));
    for (const [index, address] of section.subaddresses.entries()) {
      lines.push(value(`subaddress 0,${index + 1} ${address}`));
    }
    lines.push(border(ADDRESS_LABEL));
  };

  lines.push('');
  doubleBlock(LEGACY_SEED_LABEL, report.legacyPhrase, true);
  blankPair();
  block('BELDEX PRIMARY ADDRESS', report.beldex.primary, false);
  if (report.beldex.subaddresses.length > 0) {
    blankPair();
    subaddressBlock(report.beldex);
  }
  blankPair();
  if (options.bchat !== undefined && options.bchat !== '') {
    block('BCHAT CHAT ID', options.bchat, false);
    blankPair();
  }

  return `${lines.join('\n')}\n`;
}
