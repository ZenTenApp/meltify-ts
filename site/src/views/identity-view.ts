/** Contract shared by the three leaf panels (report, chains, compat). */

import type { LeafInfo, Identity } from '../lib/store.ts';

export interface IdentityView {
  root: HTMLElement;
  /** Draws the given identity, or the view's empty state when it is null. */
  render(identity: Identity | null, kind?: LeafInfo['kind']): void;
}
