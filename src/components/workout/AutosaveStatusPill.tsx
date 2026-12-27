/**
 * AutosaveStatusPill — the calm, always-visible save-state header pill for the
 * workout builder (MWB-4, MASTER_WORKOUT_BUILDER_SPEC.md §6.5).
 *
 * States (the exact vocabulary from the spec):
 *   - 'saved'    -> "Saved · Xs ago"            (settled, reassuring)
 *   - 'saving'   -> "Saving…"                   (in-flight)
 *   - 'syncing'  -> "Syncing latest version…"   (QUIET bootstrap stale-lock
 *                                                recovery; neutral, NON-actionable
 *                                                — NOT a user-facing conflict)
 *   - 'offline'  -> "Offline — saved on device, will sync"  (queued; CALM, never alarm red)
 *   - 'offline' + mirrorDegraded -> "Unable to save on this device — keep the
 *                                    app open until synced" (the on-device mirror
 *                                    write failed, so we must NOT claim on-device
 *                                    durability; truthful CALM copy instead)
 *   - 'conflict' -> "Edited elsewhere — tap to refresh"
 *   - 'idle'     -> nothing rendered yet (no edits, no residue)
 *
 * `syncing` vs `conflict` is the P2 distinction: the first-autosave bootstrap
 * 409 (`autosave_lock_stale`, no prior save) is a normal, no-user-action
 * recovery the hook resolves itself, so it reads as quiet neutral progress
 * (`semantic.info`), NOT the actionable "Edited elsewhere" conflict copy that
 * would falsely imply another editor touched the plan.
 *
 * Design doctrine applied:
 *   - CALM treatment for the anxiety moment (§4.7 / design §5.5): offline is the
 *     OfflineBanner's warm gold-brown, NOT a danger red — "your work is safe,
 *     it'll sync", not "error". A coach who just backgrounded the app must feel
 *     reassured, not alarmed.
 *   - Meaning WITHOUT colour alone: every state pairs an icon + text label, so a
 *     colour-blind coach (or a greyscale screenshot) reads the state from the
 *     glyph + words, not the hue.
 *   - Reduced-motion is REAL: the "Saving…" pulse is suppressed when the OS
 *     reduce-motion setting is on (the hook deps include `reduceMotion`); the
 *     pill then shows a static dot. No motion is ever required to read state.
 *   - Consistency tax avoided (§4.7): reuses the OfflineBanner visual vocabulary
 *     (cloud-offline glyph, warm-gold fill) so "offline" reads identically to
 *     the app-wide banner the coach already knows.
 *   - Touch target ≥48dp WHEN interactive: a conflict/offline pill is tappable
 *     (to trigger a manual refresh/retry) and hits the 48dp minimum; the
 *     settled 'saved'/'saving' pill is non-interactive chrome and is not padded
 *     to a fake button size.
 *
 * Copy note (Roman-voice gate): these are FUNCTIONAL save-state labels — the
 * same category as OfflineBanner's own string — NOT brand-voiced empty/error
 * content. The Roman-voice "copy from backend payload, never local constants"
 * rule governs Roman empty/error STATES; a status indicator's microcopy is
 * chrome and lives with the component, mirroring OfflineBanner.tsx.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { spacing, typography, radius, schemeBar, semantic } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { useReduceMotion } from '../../screens/client/wearables/components/useReduceMotion';
import type { AutosaveStatus } from '../../hooks/useAutosave';

export interface AutosaveStatusPillProps {
  status: AutosaveStatus;
  /** Wallclock ms of the last confirmed save (drives "Xs ago"). */
  lastSavedAt: number | null;
  /**
   * True when the on-device offline mirror write FAILED (MWB-4 #237 R9 P1). The
   * offline pill then must NOT claim the edit is "saved on device" — it shows
   * truthful copy asking the coach to keep the app open until the in-flight
   * network send syncs. Ignored outside the 'offline' state.
   */
  mirrorDegraded?: boolean;
  /**
   * S-MWB-4 (OR-112-18): the server refused the save for access (403). The
   * edit is queued but will not sync on its own, so the offline "will sync"
   * copy would be false: the pill says it is not saved and the screen shows
   * the reason and the next step. Ignored outside the 'offline' state.
   * 'removed' (COPY-WEEK-M): the workout is not there any more (404).
   */
  refused?: boolean | 'removed';
  /**
   * Optional tap handler for the recoverable states (offline/conflict) — e.g.
   * "retry now" / "refresh". When omitted the pill is non-interactive.
   */
  onPress?: () => void;
  /** Test id for the integration tests. */
  testID?: string;
}

/** Relative "Xs ago" / "Xm ago" string for the saved state. */
function relativeSavedLabel(lastSavedAt: number | null, now: number): string {
  if (lastSavedAt == null) return 'Saved';
  const deltaSec = Math.max(0, Math.round((now - lastSavedAt) / 1000));
  if (deltaSec < 5) return 'Saved · just now';
  if (deltaSec < 60) return `Saved · ${deltaSec}s ago`;
  const mins = Math.round(deltaSec / 60);
  if (mins < 60) return `Saved · ${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return `Saved · ${hrs}h ago`;
}

/** What a tap can help with, in the words of the pill. BUILDER-ROWS-M: the page of one exercise says the same. */
export const PILL_CALLS = {
  refused: { label: 'Not saved — no edit access', hint: 'Tap to try saving again' },
  removed: { label: 'Not saved — workout removed', hint: 'Tap to try saving again' },
  degraded: { label: 'Unable to save on this device — keep the app open until synced', hint: 'Tap to retry syncing now' },
  offline: { label: 'Offline — saved on device, will sync', hint: 'Tap to retry syncing now' },
  conflict: { label: 'Edited elsewhere — tap to refresh', hint: 'Tap to reload the latest version' },
};
export const pillCall = ({ status, mirrorDegraded, refused }: Pick<AutosaveStatusPillProps, 'status' | 'mirrorDegraded' | 'refused'>) => (
  status === 'conflict' ? PILL_CALLS.conflict : status !== 'offline' ? null : refused ? PILL_CALLS[refused === 'removed' ? 'removed' : 'refused'] : mirrorDegraded ? PILL_CALLS.degraded : PILL_CALLS.offline);

interface PillVisual {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  fg: string;
  bg: string;
  border: string;
  /** Whether this state invites a tap (and thus needs a 48dp target). */
  interactive: boolean;
  /**
   * State-specific a11y hint for the interactive (tappable) states. Conflict
   * resolution reloads the latest version; offline retries the queued sync.
   * Omitted for non-interactive states.
   */
  hint?: string;
}

export default function AutosaveStatusPill(props: AutosaveStatusPillProps) {
  const { status, lastSavedAt, mirrorDegraded = false, refused = false, onPress, testID } = props;
  const { semanticColors: sc } = useTheme();
  const reduceMotion = useReduceMotion();

  // Tick once a second while 'saved' so the relative label stays fresh without
  // a render storm. Only runs in the saved state.
  const [now, setNow] = useState<number>(Date.now());
  useEffect(() => {
    if (status !== 'saved') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [status]);

  // Pulse the saving dot — suppressed entirely under reduce-motion (static dot).
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (status !== 'saving' || reduceMotion) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [status, reduceMotion, pulse]);

  const visual = useMemo<PillVisual | null>(() => {
    switch (status) {
      case 'idle':
        return null;
      case 'saving':
        return {
          label: 'Saving…',
          icon: 'sync-outline',
          fg: sc.textMuted,
          bg: sc.bgSurface,
          border: sc.border,
          interactive: false,
        };
      case 'syncing':
        // QUIET bootstrap recovery: neutral progress copy, NON-interactive, no
        // alarm. The coach made no concurrent edit — the placeholder lock token
        // is just being fast-forwarded to the server's real one. Distinct from
        // 'conflict' so a routine first save never falsely announces an external
        // edit. Uses the calm info triad, not the warning hue.
        return {
          label: 'Syncing latest version…',
          icon: 'sync-outline',
          fg: semantic.info.fg,
          bg: semantic.info.bg,
          border: semantic.info.border,
          interactive: false,
        };
      case 'saved':
        return {
          label: relativeSavedLabel(lastSavedAt, now),
          icon: 'checkmark-circle-outline',
          fg: schemeBar.text,
          bg: schemeBar.fill,
          border: schemeBar.border,
          interactive: false,
        };
      case 'offline':
        if (refused) {
          return {
            ...PILL_CALLS[refused === 'removed' ? 'removed' : 'refused'],
            icon: refused === 'removed' ? 'alert-circle-outline' : 'lock-closed-outline',
            fg: semantic.warning.fg,
            bg: semantic.warning.bg,
            border: semantic.warning.border,
            interactive: true,
          };
        }
        // CALM: warm gold-brown (the OfflineBanner hue), never danger red. When
        // the on-device mirror write held, the copy reassures that the edit is
        // preserved on-device and will sync. When the mirror write FAILED
        // (mirrorDegraded) we must NOT claim on-device durability — the in-flight
        // network send is the only surviving copy — so the copy truthfully asks
        // the coach to keep the app open until it syncs (MWB-4 #237 R9 P1).
        return {
          ...(mirrorDegraded ? PILL_CALLS.degraded : PILL_CALLS.offline),
          icon: 'cloud-offline-outline',
          fg: semantic.warning.fg,
          bg: semantic.warning.bg,
          border: semantic.warning.border,
          interactive: true,
        };
      case 'conflict':
        // CALM, action-oriented: "tap to refresh" describes the next action
        // without implying data loss, and stays accurate after a refetch (the
        // earlier "refreshing" went stale once the refetch completed/failed).
        return {
          ...PILL_CALLS.conflict,
          icon: 'refresh-outline',
          fg: semantic.warning.fg,
          bg: semantic.warning.bg,
          border: semantic.warning.border,
          interactive: true,
        };
      default:
        return null;
    }
  }, [status, lastSavedAt, mirrorDegraded, refused, now, sc]);

  if (!visual) return null;

  const a11yLabel = visual.label;
  const dot = (
    <Animated.View style={{ opacity: status === 'saving' ? pulse : 1 }}>
      <Ionicons name={visual.icon} size={14} color={visual.fg} />
    </Animated.View>
  );

  const body = (
    <View
      style={[
        styles.pill,
        { backgroundColor: visual.bg, borderColor: visual.border },
        visual.interactive ? styles.interactivePadding : null,
      ]}
    >
      {dot}
      <Text
        style={[typography.caption, styles.label, { color: visual.fg }]}
      >
        {visual.label}
      </Text>
    </View>
  );

  // `saving` and the quiet `syncing` bootstrap recovery are the in-progress
  // (busy) states; settled/recoverable states are not busy. Both are announced
  // via the polite live region below as neutral progress, never as an error.
  const accessibilityState = { busy: status === 'saving' || status === 'syncing' };

  if (visual.interactive && onPress) {
    return (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityHint={visual.hint}
        accessibilityState={accessibilityState}
        accessibilityLiveRegion="polite"
        onPress={onPress}
        style={styles.tapTarget as ViewStyle}
        hitSlop={8}
      >
        {body}
      </Pressable>
    );
  }

  return (
    <View
      testID={testID}
      accessibilityRole="text"
      accessibilityLabel={a11yLabel}
      accessibilityState={accessibilityState}
      accessibilityLiveRegion="polite"
    >
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  // Non-interactive states sit at a compact chip height; interactive states get
  // padded to a ≥48dp tap target via `tapTarget` + `interactivePadding`.
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  interactivePadding: {
    paddingVertical: spacing.sm,
  },
  // 48dp minimum hit area for the tappable (offline/conflict) states.
  tapTarget: {
    minHeight: 48,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  // BUILDER-TOP-M: the longest words take a second line; the pill never leaves the page.
  label: {
    flexShrink: 1,
    fontWeight: '600',
  },
});
