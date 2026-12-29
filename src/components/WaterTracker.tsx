import React from 'react';
import { View, StyleSheet } from 'react-native';
import { DEFAULT_SETTINGS, useSettings } from '../hooks/useSettings';
import { useTheme } from '../theme/useTheme';
import { layout, radius, typography } from '../theme/tokens';
import { QuietOverline } from '../ui/sections/QuietSection';
import { QuietText as Text } from '../ui/progress/QuietBar';
import HapticPressable from './HapticPressable';
import type { ShownWaterEntry } from '../utils/log/queuedDay';

export interface WaterTrackerProps {
  currentOz: number;
  targetOz?: number;
  onAdd: (oz: number) => void;
  // OFFLINE-WATER-WEIGHT-M: a glass saved offline carries `offline` (waiting or refused) and its line.
  entries?: ShownWaterEntry[];
  onRemove?: (entry: ShownWaterEntry) => void;
  removingId?: string | null;
  /** FOOD-C2-MATCH-M: on a sheet of its own (log/day/WaterRow) the card has no line over it. */
  onSheet?: boolean;
}

const WATER_AMOUNTS = [8, 12, 16];
const METRIC_WATER_AMOUNTS = [250, 350, 500];
const ML_PER_OZ = 29.5735;

/** The day's water in the client's own unit, for this card and the Food day's one row of it (log/day/WaterRow). */
export function useWaterNumbers(currentOz: number, targetOzProp?: number) {
  const { settings } = useSettings();
  const targetOz = targetOzProp ?? settings.waterGoalOz;
  const metric = settings.unit === 'kg';
  return {
    metric,
    targetOz,
    isStarterGoal: targetOzProp == null && targetOz === DEFAULT_SETTINGS.waterGoalOz,
    unit: metric ? 'ml' : 'oz',
    spokenUnit: metric ? 'milliliters' : 'ounces',
    current: metric ? Math.round(currentOz * ML_PER_OZ) : currentOz,
    target: metric ? Math.round(targetOz * ML_PER_OZ) : targetOz,
    amounts: metric ? METRIC_WATER_AMOUNTS : WATER_AMOUNTS,
    toOz: (amount: number) => (metric ? amount / ML_PER_OZ : amount),
  };
}

/** An amount on its button, "+ 16 oz" on one line, the same on this card and in the row (FOOD-DAY-ONE-M). */
export const waterAddLabel = (amount: number, unit: string) => `+\u00A0${amount}\u00A0${unit}`;

/** OFFLINE-WATER-WEIGHT-M: the line a glass that is not on the server carries (MealSectionCard's), in the client's unit. */
export function waterOfflineLine(offline: ShownWaterEntry['offline'], ml: number, metric: boolean): string | null {
  if (!offline) return null;
  if (offline === 'refused') return "Couldn't log water";
  return `Saved offline. ${metric ? `${ml} ml` : `${Math.round(ml / ML_PER_OZ)} oz`} of water will sync when you reconnect.`;
}

export default function WaterTracker({
  currentOz,
  targetOz: goal,
  onAdd,
  entries = [],
  onRemove,
  removingId = null,
  onSheet = false,
}: WaterTrackerProps) {
  const { semanticColors: sc } = useTheme();
  const styles = makeStyles(sc);
  const { metric, targetOz, isStarterGoal, unit, spokenUnit, current, target, amounts, toOz } = useWaterNumbers(currentOz, goal);
  const progress = Math.min(currentOz / targetOz, 1);
  const glasses = Math.floor(currentOz / 8);
  const glassSize = metric ? `about ${Math.round(8 * ML_PER_OZ)} ml` : '8 oz';
  // Day reads round to ounces in the store; converted ml totals are approximate.
  const progressText = `${metric ? 'About ' : ''}${current} of ${target} ${spokenUnit}${isStarterGoal ? ', starter goal' : ''}`;

  return (
    <View style={[styles.card, onSheet && styles.onSheet]} testID="water-section">
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">Water</Text>
        <Text style={styles.total}>
          {metric ? '≈ ' : ''}{current} / {target} {unit}
        </Text>
      </View>
      {isStarterGoal && <Text style={styles.goalLabel}>Starter goal</Text>}

      <View
        style={styles.progressTrack}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Water progress"
        accessibilityValue={{ min: 0, max: target, now: current, text: progressText }}
      >
        <View
          style={[styles.progressFill, { width: `${progress * 100}%` }]}
        />
      </View>

      <View style={styles.buttonRow}>
        {amounts.map((amount) => (
          // HapticPressable wraps its Pressable in an Animated.View, so the
          // equal-width cell lives on this View.
          <View key={amount} style={styles.addCell}>
            <HapticPressable
              intent="light"
              style={styles.addButton}
              onPress={() => onAdd(toOz(amount))}
              disabled={removingId !== null}
              accessibilityRole="button"
              accessibilityLabel={`Add ${amount} ${spokenUnit} of water`}
            >
              <Text style={styles.addButtonText}>{waterAddLabel(amount, unit)}</Text>
            </HapticPressable>
          </View>
        ))}
      </View>

      <Text style={styles.glasses}>
        {glasses === 1 ? `1 glass (${glassSize})` : `${glasses} glasses (${glassSize} each)`}
      </Text>
      {entries.length > 0 && onRemove ? (
        <View style={styles.entries}>
          <QuietOverline>Logged water</QuietOverline>
          {entries.map((entry, index) => {
            const amount = metric ? `${entry.amount_ml} ml` : `≈ ${Math.round(entry.amount_ml / ML_PER_OZ * 10) / 10} oz`;
            const offlineMark = waterOfflineLine(entry.offline, entry.amount_ml, metric);
            return (
              <View key={entry.id} style={styles.entryRow}>
                <View style={[styles.entryText, offlineMark ? styles.entryTextOffline : null]}>
                  <Text style={styles.entryAmount}>{amount}</Text>
                  {offlineMark ? <Text style={styles.offlineLine} testID={`water-offline-${entry.id}`}>{offlineMark}</Text> : null}
                </View>
                <HapticPressable
                  disableAnimation
                  intent="warning"
                  style={styles.removeButton}
                  onPress={() => onRemove(entry)}
                  disabled={removingId !== null}
                  accessibilityLabel={`Remove water entry ${index + 1}, ${amount}${offlineMark ? `. ${entry.offline === 'refused' ? offlineMark : 'Saved offline'}` : ''}`}
                  accessibilityState={{ disabled: removingId !== null, busy: removingId === entry.id }}
                  testID={`remove-water-${entry.id}`}
                >
                  <Text style={styles.removeLabel}>{removingId === entry.id ? 'Removing…' : 'Remove'}</Text>
                </HapticPressable>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (sc: ReturnType<typeof useTheme>['semanticColors']) => StyleSheet.create({
  card: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: sc.border,
    paddingTop: layout.sectionPadY,
    gap: 14,
  },
  onSheet: { borderTopWidth: 0, paddingTop: 12 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 12,
  },
  title: {
    ...typography.h2,
    color: sc.textPrimary,
  },
  total: {
    fontSize: 13,
    lineHeight: 19,
    color: sc.textMuted,
    fontVariant: ['tabular-nums'],
  },
  goalLabel: {
    fontSize: 13,
    lineHeight: 19,
    color: sc.textMuted,
    marginTop: -10,
  },
  progressTrack: {
    height: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: sc.border,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: sc.accent,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  addCell: { flex: 1 },
  addButton: {
    minHeight: layout.touchMin,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.chip,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: sc.border,
    backgroundColor: sc.bgSurface,
  },
  addButtonText: {
    fontSize: 14,
    fontFamily: typography.bodyMd.fontFamily,
    color: sc.accent,
    fontVariant: ['tabular-nums'],
  },
  glasses: {
    fontSize: 13,
    lineHeight: 19,
    color: sc.textMuted,
    fontVariant: ['tabular-nums'],
  },
  entries: {
    marginTop: 6,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  // OFFLINE-WATER-WEIGHT-M: the amount and, for a glass saved offline, its line under it (MealSectionCard's foodMacros).
  entryText: { flex: 1 },
  entryTextOffline: { paddingVertical: 10, paddingRight: 12 },
  offlineLine: {
    fontSize: 13,
    lineHeight: 19,
    color: sc.textMuted,
    marginTop: 2,
  },
  entryAmount: {
    fontSize: 15,
    color: sc.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  removeButton: {
    minHeight: layout.touchMin,
    minWidth: layout.touchMin,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  removeLabel: {
    fontSize: 13,
    color: sc.textMuted,
  },
});
