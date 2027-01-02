/**
 * recoveryTheme — Sleep & Recovery (S&R) bucket visual identity.
 *
 * SLEEP-TONES-A: S&R wears the app's own natural tones from `theme/tokens`
 * (forest, a quiet grey-brown, a warm track), no longer indigo and lavender.
 *
 * Bradley LAW (S&R): a low recovery / low HRV value is NEVER rendered red. It
 * turns to the quiet grey-brown instead, and the only escalation colour permitted
 * is a SOFT AMBER — used solely when an absolute medical-attention threshold is
 * crossed (e.g. SpO2 sustained < 90%), never for "low score" framing.
 */

import { colors as brand, lightTokens } from '../../../theme/tokens';

export interface RecoveryPalette {
  /** Primary accent (forest). Used for ring fill at healthy recovery. */
  accent: string;
  /** Quiet grey-brown — the low-recovery fill, 2.5:1 against the accent. */
  accentMuted: string;
  /** Track/background for the ring + bars (warm). */
  track: string;
  /** Soft amber — medical-attention ONLY. Never for generic low scores. */
  attention: string;
}

export const RECOVERY_PALETTE: RecoveryPalette = {
  accent: brand.forest,
  accentMuted: lightTokens.data.planned, // #857F75, NOT red
  track: lightTokens.data.trackLight,
  attention: '#C99A52', // soft amber
};

/**
 * Recovery state buckets driven by the recovery/readiness score. We map a 0-100
 * score to a plain-language label + a colour. The lowest band is the quiet
 * grey-brown, explicitly NOT red, per the CALM treatment.
 */
export type RecoveryState = 'recovered' | 'recovering' | 'run_down' | 'unknown';

export interface RecoveryStateView {
  state: RecoveryState;
  /** Plain-language headline shown beside the number (never a number alone). */
  label: string;
  /** Ring/fill colour for this state. */
  color: (palette: RecoveryPalette) => string;
  /**
   * Text colour for the label. The muted ring does not read at AA as text on the page (3.90:1), so every state
   * labels in graphite (#168-13) while its ring keeps its colour.
   */
  labelColor: (palette: RecoveryPalette) => string;
}

/**
 * Resolve a recovery state from a 0-100 score. `null` (no data) → 'unknown'.
 * Thresholds mirror the common readiness banding (≥67 recovered, 34-66
 * recovering, <34 run-down) but the COPY stays reassurance-first.
 */
export function resolveRecoveryState(score: number | null): RecoveryStateView {
  if (score === null || Number.isNaN(score)) {
    return {
      state: 'unknown',
      label: 'Recovery',
      color: (p) => p.accentMuted,
      labelColor: () => brand.graphite,
    };
  }
  if (score >= 67) {
    return { state: 'recovered', label: 'Recovered', color: (p) => p.accent, labelColor: () => brand.graphite };
  }
  if (score >= 34) {
    return { state: 'recovering', label: 'Recovering', color: (p) => p.accent, labelColor: () => brand.graphite };
  }
  // Low recovery — quiet grey-brown, reassurance-first label. NEVER red.
  return { state: 'run_down', label: 'Run-down', color: (p) => p.accentMuted, labelColor: () => brand.graphite };
}
