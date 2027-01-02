/**
 * Shared DropRow + per-asset_type routing helpers used by both
 * `DeliverablesScreen` (PR-13) and `PurchaseUnpackScreen` (PR-15B).
 *
 * Lifted out of DeliverablesScreen to keep the two surfaces honestly
 * identical — the audit guard that "the unpack screen routes to the
 * SAME destinations as the deliverables screen" is enforced by both
 * importing from this single module instead of re-implementing.
 *
 * What lives here:
 *   • pure helpers (`buyerStatusOf`, `isTappableDelivered`,
 *     `upcomingCaption`, `formatUnlockAt`, `formatDeliveredAt`,
 *     `deliveredFallbackCaption`)
 *   • `routeForDrop` — the per-asset_type navigate() callback (PR-13
 *     routing table; rule 18: never fabricate success when there's no
 *     `materialised_ref`)
 *   • `DropRow` — the row component (delivered vs upcoming variants,
 *     non-tappable graceful degrade, theme-aware styling)
 *
 * What does NOT live here:
 *   • Screen-level chrome (header, sections, refresh control) — each
 *     screen renders its own.
 *   • Data loading — each screen calls
 *     `clientPaymentsApi.getPurchaseDrops` itself.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type {
  NavigationProp,
  ParamListBase,
} from '@react-navigation/native';

import { useTheme } from '../../../theme/ThemeProvider';
import { edgeInk } from '../../../components/EdgeMasthead';
import { useCoachItalic } from '../workouts/workoutStyleC';
import { layout, typography, type SemanticTokens, type Tokens } from '../../../theme/tokens';
import type {
  PaymentsResult,
  ScheduledDropAssetType,
  ScheduledDropView,
} from '../../../api/clientPaymentsApi';
import { calendarDaysBetween } from '../../../utils/date';
import { openPurchasedMedia } from './openPurchasedMedia';

// ─── Asset-type display tables ──────────────────────────────────────────────

export const ASSET_ICON: Record<ScheduledDropAssetType, keyof typeof Ionicons.glyphMap> = {
  workout_program: 'barbell-outline',
  workout_plan: 'barbell-outline',
  meal_plan: 'restaurant-outline',
  pdf: 'document-text-outline',
  video: 'play-circle-outline',
  auto_message: 'chatbubble-ellipses-outline',
};

export const ASSET_LABEL: Record<ScheduledDropAssetType, string> = {
  workout_program: 'Workout program',
  workout_plan: 'Workout plan',
  meal_plan: 'Meal plan',
  pdf: 'Document',
  video: 'Video',
  auto_message: 'Message',
};

// ─── Buyer-visibility helpers ───────────────────────────────────────────────

/**
 * Buyer-visible status. Drops with status in
 * (failed | canceled | skipped) are filtered out of the list entirely
 * (coach gets the COACH_ALERT — master plan §1 #10). Within the visible
 * set we collapse (pending | due) into "upcoming" and (fired) into
 * "delivered".
 */
export type BuyerStatus = 'delivered' | 'upcoming';

export function buyerStatusOf(drop: ScheduledDropView): BuyerStatus | null {
  if (drop.status === 'fired') return 'delivered';
  if (drop.status === 'pending' || drop.status === 'due') return 'upcoming';
  return null;
}

/**
 * "Unlocks in 3 days" / "Unlocks May 31" / "Unlocks today" formatting.
 * Built on `Intl.RelativeTimeFormat` so the wording matches the device
 * locale; absolute fallback uses the user's local calendar.
 */
export function formatUnlockAt(iso: string | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const now = Date.now();
  const diffMs = ts - now;
  const absMs = Math.abs(diffMs);
  if (absMs < 60_000) return 'Unlocks shortly';
  let rtf: Intl.RelativeTimeFormat | null = null;
  try {
    rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  } catch {
    rtf = null;
  }
  if (absMs < 60 * 60_000) {
    const mins = Math.round(diffMs / 60_000);
    return rtf ? `Unlocks ${rtf.format(mins, 'minute')}` : `Unlocks in ${Math.max(1, mins)}m`;
  }
  if (absMs < 24 * 60 * 60_000) {
    const hrs = Math.round(diffMs / (60 * 60_000));
    return rtf ? `Unlocks ${rtf.format(hrs, 'hour')}` : `Unlocks in ${Math.max(1, hrs)}h`;
  }
  if (absMs < 7 * 24 * 60 * 60_000) {
    const days = calendarDaysBetween(new Date(now), new Date(ts)); // a day's piece opens at 0:00: in the evening, that of the day after tomorrow is near
    return rtf ? `Unlocks ${rtf.format(days, 'day')}` : `Unlocks in ${Math.max(1, days)}d`;
  }
  const d = new Date(ts);
  return `Unlocks ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

export function formatDeliveredAt(iso: string | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const d = new Date(ts);
  return `Delivered ${d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year:
      d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  })}`;
}

/**
 * Caption for an upcoming drop. `fire_at`-backed cadences (immediate,
 * relative_to_purchase, fixed_calendar) show the relative date; trigger-
 * backed cadences (on_completion, on_milestone) show the trigger copy.
 *
 * cadence_payload is intentionally NOT parsed here — the row's
 * `display_caption` is the coach-authored label for that specific
 * trigger ("Unlocks when you complete Week 1", "Unlocks at Phase 2").
 * If the coach left it blank we fall back to a neutral copy so we never
 * leak schema field names to the buyer.
 */
export function upcomingCaption(drop: ScheduledDropView): string {
  if (drop.fire_at) return formatUnlockAt(drop.fire_at);
  if (drop.cadence_kind === 'on_completion') {
    return drop.display_caption
      ? `Unlocks when you complete ${drop.display_caption}`
      : 'Unlocks when you complete the previous step';
  }
  if (drop.cadence_kind === 'on_milestone') {
    return drop.display_caption
      ? `Unlocks at ${drop.display_caption}`
      : 'Unlocks at the next milestone';
  }
  return 'Not unlocked yet.';
}

/**
 * Pre-flight: can this delivered drop route to a real existing viewer?
 *
 * - workout_program / workout_plan need a `materialised_ref` (assignment id).
 * - meal_plan needs a `materialised_ref`: the DailyMealPlanAssignment id
 *   the backend materialised (older rows may carry a YYYY-MM-DD date).
 * - auto_message routes to Messages (no params needed beyond opening
 *   the thread surface).
 * - pdf / video need the `asset_id` (CoachMediaAsset id); tapping asks the
 *   backend for a grant-scoped signed URL (openPurchasedMedia).
 *
 * If a delivered drop cannot route, the row renders non-tappable. Master
 * plan rule 18 — never fabricate success when the operation can't complete.
 */
export function isTappableDelivered(drop: ScheduledDropView): boolean {
  if (drop.status !== 'fired') return false;
  switch (drop.asset_type) {
    case 'workout_program':
    case 'workout_plan':
      return typeof drop.materialised_ref === 'string' && drop.materialised_ref.length > 0;
    case 'meal_plan':
      return typeof drop.materialised_ref === 'string' && drop.materialised_ref.length > 0;
    case 'auto_message':
      return true; // routes to Messages list
    case 'pdf':
    case 'video':
      return typeof drop.asset_id === 'string' && drop.asset_id.length > 0;
    default:
      return false;
  }
}

/** The answer came and there is no list in it: the page says there is nothing yet (or that this list is not here). */
export const nothingListed = (r: PaymentsResult<ScheduledDropView[]>): boolean =>
  r.ok ? !r.data.some(buyerStatusOf) : r.reason === 'not_configured';

export function deliveredFallbackCaption(_asset_type: ScheduledDropAssetType): string {
  return 'Tap to open';
}

// The backend's meal_plan `materialised_ref` is a DailyMealPlanAssignment id.
// Older rows and fixtures carry a YYYY-MM-DD start date; keep routing those
// by date so neither shape ever lands on the wrong plan.
const MEAL_PLAN_DATE_REF = /^\d{4}-\d{2}-\d{2}$/;

// ─── Per-asset_type viewer routing ──────────────────────────────────────────

/**
 * The single source of truth for "where does tapping a delivered drop
 * take you?". Both DeliverablesScreen and PurchaseUnpackScreen call
 * this — extracting it keeps the two screens honestly identical and
 * removes the risk of drift.
 *
 * Caller is responsible for first checking `isTappableDelivered(drop)`;
 * this function is a no-op for non-tappable drops (defense-in-depth
 * against rule 18 — fabricated success).
 */
export function routeForDrop(
  drop: ScheduledDropView,
  navigation: NavigationProp<ParamListBase>,
): void {
  if (!isTappableDelivered(drop)) return;
  switch (drop.asset_type) {
    case 'workout_program':
    case 'workout_plan':
      if (drop.materialised_ref) {
        (
          navigation as unknown as {
            navigate: (n: string, p: { assignmentId: string }) => void;
          }
        ).navigate('WorkoutAssignmentDetail', {
          assignmentId: drop.materialised_ref,
        });
      }
      return;
    case 'meal_plan':
      if (drop.materialised_ref) {
        const params = MEAL_PLAN_DATE_REF.test(drop.materialised_ref)
          ? { date: drop.materialised_ref }
          : { assignmentId: drop.materialised_ref };
        navigation.navigate('ClientDailyMealPlan', params);
      }
      return;
    case 'auto_message': {
      // Messages lives on the Home stack — route through the parent
      // navigator the same way ClientPackagesScreen handles
      // "Message your coach".
      const parent = navigation.getParent?.();
      if (parent?.navigate) {
        (parent as unknown as {
          navigate: (n: string, p: { screen: string }) => void;
        }).navigate('Home', { screen: 'Messages' });
      } else {
        (
          navigation as unknown as { navigate: (n: string) => void }
        ).navigate('Messages');
      }
      return;
    }
    case 'pdf':
    case 'video':
      void openPurchasedMedia(drop.asset_id);
      return;
    default:
      return;
  }
}

// ─── DropRow component ──────────────────────────────────────────────────────

export interface DropRowProps {
  drop: ScheduledDropView;
  variant: BuyerStatus;
  onPress: (drop: ScheduledDropView) => void;
}

/** A word's width in the name's face, in ems and a little over (Inter 500). */
const ems = (word: string): number =>
  [...word].reduce((n, c) => n + (/[mwMW]/.test(c) ? 1 : /[fijlrtI]/.test(c) ? 0.4 : /[a-z]/.test(c) ? 0.63 : 0.78), 0);

/** So that no word of a name breaks inside: the day stands beside the name with room for both, else under it, and the name
 *  stops growing with the reader's text size where its longest word fills the line. */
function useNameFit(name: string, dated: boolean, arrow: boolean) {
  const { width, fontScale } = useWindowDimensions();
  const scale = fontScale || 1;
  const list = width - 2 * layout.gutter;
  const line = list - 36 - (arrow ? 32 : 0); // the mark and the arrow, each with its gap
  const shared = line - 12 - list * 0.38; // beside the day (unlockDay) and its gap
  const longest = Math.max(...name.split(/[ -]+/).map(ems)) * typography.bodyMd.fontSize;
  const beside = dated && width / scale >= 340 && longest * scale <= shared;
  return { beside, cap: Math.max(1, (beside ? shared : line) / longest) };
}

export function DropRow({ drop, variant, onPress }: DropRowProps) {
  const { semanticColors, tokens } = useTheme();
  const styles = React.useMemo(() => makeStyles(semanticColors, tokens), [semanticColors, tokens]);
  const tappable = variant === 'delivered' && isTappableDelivered(drop);
  const icon = ASSET_ICON[drop.asset_type] ?? 'cube-outline';
  const typeLabel = ASSET_LABEL[drop.asset_type] ?? 'Item';
  const title = drop.display_title?.trim() || typeLabel;
  const caption =
    variant === 'delivered'
      ? drop.fired_at
        ? formatDeliveredAt(drop.fired_at)
        : tappable ? deliveredFallbackCaption(drop.asset_type) : 'Delivered'
      : upcomingCaption(drop);

  const a11yLabel =
    variant === 'delivered'
      ? `${typeLabel}, ${title}. ${caption}.${tappable ? ' Tap to open.' : ''}`
      : `${typeLabel}, ${title}. ${caption}. Locked.`;

  // MOCK-C5 C_unlocks: the day a thing opens stands on the right in the coach's italic; a step that opens it is a
  // sentence, so it keeps its place under the title.
  // A lone last letter or figure ("weeks 1 to 4") never wraps onto a line of its own.
  const name = title.replace(/ (\S)$/, '\u00a0$1');
  const { beside, cap } = useNameFit(name, variant === 'upcoming' && !!drop.fire_at, tappable);
  const italic = useCoachItalic();
  const Inner = (
    <View style={styles.row}>
      <View style={styles.iconWrap}>
        <Ionicons
          name={variant === 'upcoming' ? 'lock-closed-outline' : icon}
          size={22}
          color={semanticColors.accentText}
        />
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowTypeLabel}>{typeLabel}</Text>
        <Text
          style={[
            styles.rowTitle,
            variant === 'upcoming' && styles.rowTitleLocked,
          ]}
          maxFontSizeMultiplier={cap}
        >
          {name}
        </Text>
        {drop.display_caption && variant === 'delivered' ? (
          <Text style={styles.rowDesc}>
            {drop.display_caption}
          </Text>
        ) : null}
        {beside ? null : <Text style={variant === 'upcoming' ? [styles.unlock, italic] : styles.rowMeta}>{caption}</Text>}
      </View>
      {beside ? <Text style={[styles.unlock, italic, styles.unlockDay]}>{caption}</Text> : null}
      {variant === 'delivered' && tappable ? (
        <Ionicons name="chevron-forward" size={20} color={semanticColors.textPrimary} />
      ) : null}
    </View>
  );

  if (tappable) {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        onPress={() => onPress(drop)}
        activeOpacity={0.7}
        testID={`drop-row-${drop.id}`}
        style={styles.rowTouchable}
      >
        {Inner}
      </TouchableOpacity>
    );
  }
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={a11yLabel}
      testID={`drop-row-${drop.id}`}
      style={styles.rowTouchable}
    >
      {Inner}
    </View>
  );
}

const makeStyles = (semanticColors: SemanticTokens, tokens: Tokens) => {
  const ink = edgeInk(semanticColors);
  return StyleSheet.create({
    rowTouchable: {
      minHeight: 44,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: semanticColors.border,
      paddingVertical: 14,
    },
    iconWrap: { width: 24, alignItems: 'center' },
    rowBody: { flex: 1, minWidth: 0 },
    rowTypeLabel: { ...tokens.typography.eyebrow, color: ink, marginBottom: 4 },
    rowTitle: { ...tokens.typography.bodyMd, lineHeight: 22, color: semanticColors.textPrimary },
    rowTitleLocked: { color: ink },
    rowDesc: { ...tokens.typography.bodySmall, color: ink, marginTop: 2 },
    rowMeta: { ...tokens.typography.bodySmall, color: ink, marginTop: 2, fontVariant: ['tabular-nums'] },
    unlock: { ...tokens.typography.h3, fontSize: 17, lineHeight: 22, letterSpacing: 0, color: ink, marginTop: 2 },
    unlockDay: { textAlign: 'right', maxWidth: '38%', marginTop: 0 },
  });
};

// Test surface — pure helpers exposed for unit tests.
export const __test = {
  buyerStatusOf,
  isTappableDelivered,
  formatUnlockAt,
  formatDeliveredAt,
  upcomingCaption,
  deliveredFallbackCaption,
};
