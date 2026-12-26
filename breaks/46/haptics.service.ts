/**
 * HapticService — Phase 11 / Track 3
 *
 * Typed singleton wrapping expo-haptics, and the only file that calls it. All methods no-op while the switch of the
 * pages that are open is off: the coach's on a coach's pages, the client's everywhere else.
 *
 * Usage:
 *   import { HapticService } from '../../src/ui/ui/haptics/haptics.service';
 *   HapticService.selection();
 *   HapticService.mediumImpact();
 *   HapticService.success();
 */

import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ─── Settings key (mirrors useSettings SETTINGS_KEY) ─────────────────────────
const SETTINGS_KEY = 'gp_client_settings';
/** Before a coach's id: coach/settings/types COACH_SETTINGS_KEY. */
const COACH_SETTINGS_KEY = 'gp_coach_settings_';

// ─── Internal state ───────────────────────────────────────────────────────────

/** Whether haptics are currently enabled. Defaults to true until persisted value loads. */
let _enabled = true;
/** The coach whose pages are open and that coach's own switch; null on every other page. */
let _coach: { id: string; enabled: boolean } | null = null;

// Bootstrap: read persisted preference immediately so the service is ready by
// the time the first interaction fires. Re-reads on every app foreground via
// the exported refreshEnabled() call (wired in App.tsx via AppState).
(async () => {
  await refreshEnabled();
})();

/**
 * Re-read the persisted haptics preference from AsyncStorage.
 * Call this after the user toggles the setting so in-flight calls pick it up.
 */
export async function refreshEnabled(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed: { hapticsEnabled?: boolean } = JSON.parse(raw);
      _enabled = parsed.hapticsEnabled !== false; // default true when key absent
    }
  } catch {
    // Leave _enabled as-is on parse failure
  }
}

/**
 * Programmatically override the enabled flag (used by useSettings after a
 * toggle so the service is synchronously up to date without waiting for the
 * next AsyncStorage read cycle).
 */
export function setHapticsEnabled(enabled: boolean): void {
  _enabled = enabled;
}

/** RootNavigator: from now on the switch of this coach counts (null: the client's again). On until the kept one is read. */
export async function followCoachHaptics(id: string | null): Promise<void> {
  const mine = id ? { id, enabled: true } : null;
  _coach = mine;
  if (!mine) return;
  try {
    const raw = await AsyncStorage.getItem(COACH_SETTINGS_KEY + (mine.id && 'all'));
    // Written into its own record: a newer coach or a newer choice has another one.
    if (raw) mine.enabled = (JSON.parse(raw) as { hapticsEnabled?: boolean }).hapticsEnabled !== false;
  } catch {
    // Stays on, as for the client.
  }
}

/** The coach's Settings, at the tap. */
export function setCoachHapticsEnabled(enabled: boolean): void {
  if (_coach) _coach = { ..._coach, enabled };
}

// ─── Safe haptic wrapper ──────────────────────────────────────────────────────

/** `onFail`: for a page that notes what the phone refused. */
async function safe(fn: () => Promise<void>, onFail?: (err: unknown) => void): Promise<void> {
  if (!(_coach ? _coach.enabled : _enabled)) return;
  try {
    await fn();
  } catch (err) {
    // Otherwise ignored: web / unsupported hardware / background state
    onFail?.(err);
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Typed singleton haptic service.
 *
 * - selection:    Light selection tick (tab switches, chip selects)
 * - softImpact:   Light impact (subtle button presses)
 * - mediumImpact: Medium impact (primary CTA presses)
 * - heavyImpact:  Heavy impact (workout completion, milestone achievement)
 * - success:      Notification success (form submitted, data saved)
 * - warning:      Notification warning (validation errors, destructive confirms)
 * - error:        Notification error (failed API actions, network errors)
 */
export const HapticService = {
  selection:    (onFail?: (err: unknown) => void): Promise<void> => safe(() => Haptics.selectionAsync(), onFail),
  softImpact:   (): Promise<void> => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  mediumImpact: (): Promise<void> => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  heavyImpact:  (): Promise<void> => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
  success:      (onFail?: (err: unknown) => void): Promise<void> => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), onFail),
  warning:      (): Promise<void> => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error:        (): Promise<void> => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
} as const;

export type HapticServiceType = typeof HapticService;
