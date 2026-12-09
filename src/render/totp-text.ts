/**
 * Text renderer for `meltify-totp`.
 *
 * The secret and the otpauth URI both carry the bearer secret, so they use the
 * sensitive painter. Everything else is public metadata. There is no Go binary
 * for this command yet, so the layout is this repo's own; the plain (`color:
 * false`) form is the one tests pin.
 */

import { totpCode, type TotpReport } from '../core/totp.js';
import { createPainters } from './style.js';

export interface RenderTotpTextOptions {
  /** Emit ANSI colors. Defaults to false, matching NO_COLOR/non-TTY output. */
  color?: boolean;
  /** Time for the printed code. Defaults to `Date.now()`. */
  timeMs?: number;
}

export function renderTotpText(report: TotpReport, options: RenderTotpTextOptions = {}): string {
  const { border, value, sensitive } = createPainters(options.color ?? false);

  const lines: string[] = [];
  const blank = (): void => {
    lines.push('');
  };
  const block = (label: string, content: string, isSensitive: boolean): void => {
    lines.push(border(`-----BEGIN ${label}-----`));
    lines.push(isSensitive ? sensitive(content) : value(content));
    lines.push(border(`-----END ${label}-----`));
  };

  const code = totpCode(report.secret, options.timeMs ?? Date.now(), {
    algorithm: report.algorithm,
    digits: report.digits,
    period: report.period,
  });

  blank();
  block('TOTP SECRET (BASE32)', report.base32, true);
  blank();
  block('OTPAUTH URI', report.uri, true);
  blank();
  lines.push(
    border('-----BEGIN TOTP DETAILS-----'),
    value(`source:${report.target.source}`),
    value(`issuer:${report.target.issuer}`),
    value(`account:${report.target.account}`),
    value(`algorithm:${report.algorithm}`),
    value(`digits:${report.digits}`),
    value(`period:${report.period}`),
    value(`code:${code}`),
    border('-----END TOTP DETAILS-----'),
  );
  blank();

  return `${lines.join('\n')}\n`;
}
