import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, ThemeColors } from '../../../theme/ThemeProvider';
import { QuietError, QuietLoading } from '../../../ui/states/QuietStates';
import { cardOf } from './styles';
import type { WeekSummary } from './types';

const NO_FOOD = 'No food logged';

export function WeeklySummaryTab({
  summaries,
  days,
  expandedWeeks,
  onToggleWeek,
  loading = false,
  error = null,
  onRetry,
}: {
  summaries: WeekSummary[];
  days: number;
  expandedWeeks: Set<string>;
  onToggleWeek: (weekStart: string) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  const { colors } = useTheme();
  const wsStyles = useMemo(() => makeWsStyles(colors), [colors]);
  if (loading) return <QuietLoading label="Loading weekly summary" testID="client-weekly-loading" />;
  if (error) return <QuietError message={error} onRetry={onRetry} testID="client-weekly-error" />;
  if (summaries.length === 0) {
    return (
      <View style={wsStyles.empty}>
        <Ionicons name="stats-chart-outline" size={40} color={colors.textMuted} />
        <Text style={wsStyles.emptyText}>No data in the last {days} days</Text>
      </View>
    );
  }

  return (
    <View style={wsStyles.container}>
      <Text style={wsStyles.header}>Week-by-Week Summary — Last {days} Days</Text>
      {summaries.map((week) => {
        const isExpanded = expandedWeeks.has(week.weekStart);
        const notShared = week.foodShared === false;
        const noFood = week.foodLogged === false && !notShared;
        return (
          <TouchableOpacity
            key={week.weekStart}
            style={wsStyles.card}
            onPress={() => onToggleWeek(week.weekStart)}
            activeOpacity={0.85}
          >
            {/* Card Header */}
            <View style={wsStyles.cardHeader}>
              <View style={wsStyles.cardHeaderLeft}>
                <Text style={wsStyles.weekLabel}>{week.weekLabel}</Text>
                <View style={wsStyles.pillRow}>
                  {week.workoutCount > 0 && (
                    <View style={wsStyles.pill}>
                      <Ionicons name="barbell" size={12} color={colors.primary} />
                      <Text style={wsStyles.pillText}>{week.workoutCount} workout{week.workoutCount !== 1 ? 's' : ''}</Text>
                    </View>
                  )}
                  {week.latestWeight !== null && (
                    <View style={wsStyles.pill}>
                      <Ionicons name="scale" size={12} color={colors.primary} />
                      <Text style={wsStyles.pillText}>{week.latestWeight} lb</Text>
                    </View>
                  )}
                </View>
              </View>
              <Ionicons
                name={isExpanded ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.textMuted}
              />
            </View>

            {/* Quick stats row (always visible) */}
            <View style={wsStyles.statsRow}>
              {noFood ? (
                <View style={[wsStyles.statBox, wsStyles.statBoxNoFood]}>
                  <Text style={wsStyles.noFood}>{NO_FOOD}</Text>
                </View>
              ) : (
                <>
                  <View style={wsStyles.statBox}>
                    <Text style={wsStyles.statValue}>{notShared ? '—' : Math.round(week.totalCalories).toLocaleString('en-US')}</Text>
                    <Text style={wsStyles.statLabel}>kcal eaten</Text>
                  </View>
                  <View style={[wsStyles.statBox, wsStyles.statBoxMiddle]}>
                    <Text style={wsStyles.statValue}>{notShared ? '—' : `${Math.round(week.totalProtein).toLocaleString('en-US')}g`}</Text>
                    <Text style={wsStyles.statLabel}>protein</Text>
                  </View>
                </>
              )}
              <View style={wsStyles.statBox}>
                <Text style={wsStyles.statValue}>
                  {week.totalWeightMoved > 0 ? Math.round(week.totalWeightMoved).toLocaleString('en-US') : '—'}
                </Text>
                <Text style={wsStyles.statLabel}>Volume (lb)</Text>
              </View>
            </View>

            {/* Expanded detail */}
            {isExpanded && (
              <View style={wsStyles.expandedSection}>
                <View style={wsStyles.divider} />
                <View style={wsStyles.detailRow}>
                  <Ionicons name="restaurant-outline" size={14} color={colors.primary} />
                  <Text style={wsStyles.detailLabel}>Total Calories</Text>
                  <Text style={wsStyles.detailValue}>{noFood ? NO_FOOD : notShared ? '—' : `${Math.round(week.totalCalories).toLocaleString('en-US')} kcal`}</Text>
                </View>
                {noFood ? null : (
                  <View style={wsStyles.detailRow}>
                    <Ionicons name="nutrition-outline" size={14} color={colors.primary} />
                    <Text style={wsStyles.detailLabel}>Total Protein</Text>
                    <Text style={wsStyles.detailValue}>{notShared ? '—' : `${Math.round(week.totalProtein).toLocaleString('en-US')}g`}</Text>
                  </View>
                )}
                <View style={wsStyles.detailRow}>
                  <Ionicons name="barbell-outline" size={14} color={colors.primary} />
                  <Text style={wsStyles.detailLabel}>Workouts</Text>
                  <Text style={wsStyles.detailValue}>{week.workoutCount}</Text>
                </View>
                <View style={wsStyles.detailRow}>
                  <Ionicons name="trending-up-outline" size={14} color={colors.primary} />
                  <Text style={wsStyles.detailLabel}>Weight Moved</Text>
                  <Text style={wsStyles.detailValue}>
                    {week.totalWeightMoved > 0 ? `${Math.round(week.totalWeightMoved).toLocaleString('en-US')} lb` : 'N/A'}
                  </Text>
                </View>
                <View style={wsStyles.detailRow}>
                  <Ionicons name="scale-outline" size={14} color={colors.primary} />
                  <Text style={wsStyles.detailLabel}>Weight Logged</Text>
                  <Text style={wsStyles.detailValue}>
                    {week.latestWeight !== null ? `${week.latestWeight} lb` : 'Not logged'}
                  </Text>
                </View>
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export const makeWsStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: {
    paddingTop: 4,
    paddingBottom: 24,
  },
  header: {
    fontFamily: 'CormorantGaramond_500Medium',
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontWeight: '500',
    color: colors.textPrimary,
    marginBottom: 14,
  },
  empty: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 12,
  },
  emptyText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
  },
  card: {
    ...cardOf(colors),
    padding: 16,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardHeaderLeft: {
    flex: 1,
    gap: 4,
  },
  weekLabel: {
    fontFamily: 'CormorantGaramond_500Medium',
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: 0.4,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  pillRow: {
    flexDirection: 'row',
    columnGap: 12,
    rowGap: 4,
    flexWrap: 'wrap',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: colors.textSecondary,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statBox: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  statBoxMiddle: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  // As wide as the two boxes of food it stands for.
  statBoxNoFood: { flex: 2, justifyContent: 'center' },
  noFood: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: colors.textSecondary, textAlign: 'center' },
  statValue: {
    fontFamily: 'CormorantGaramond_500Medium',
    fontSize: 22,
    lineHeight: 27,
    letterSpacing: 0.4,
    fontWeight: '500',
    color: colors.primary,
  },
  statLabel: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 4,
    textAlign: 'center',
  },
  expandedSection: {
    marginTop: 12,
    gap: 8,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginBottom: 8,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailLabel: {
    flex: 1,
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: colors.textSecondary,
  },
  detailValue: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    fontWeight: '500',
    color: colors.textPrimary,
  },

  });
