// Coach Command Center — Action Queue screen.
//
// Lists all pending coach alerts requiring action (missed check-ins,
// high churn risk, no message exchange, Build Week gates, bloodwork review).
// Sorted by created_at desc. Dismissed alerts are hidden.
//
// State machine:
//   loading → (data | error); loading is the shared skeleton and a failed
//   read is the calm LoadFailedNotice with Try again (QA-COACH-HOME-131).
//   Dismissing an alert: optimistic removal, rolled back on error.
//   Pull-to-refresh transitions loading → data/error.
//
// Data source: readOpenAlerts() + commandCenterApi.dismissAlert()
// Status: MOCKED until Phase 8 backend ships.

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  RefreshControl,
  Alert,
} from 'react-native';
import { colors, spacing, typography } from '../../../theme/tokens';
import { safetyGold } from '../../../theme/safetyGold';
import {
  commandCenterApi,
  ActionQueueItem,
  isPinnedAlert,
  isSafetyAlert,
  safetyQuote,
} from '../../../services/commandCenterApi';
import AlertRow from '../../../components/command-center/AlertRow';
import CommandCenterMockDataBanner from '../../../components/command-center/MockDataBanner';
import LoadFailedNotice from '../../../components/coach/LoadFailedNotice';
import SafetyChip from '../../../components/coach/SafetyChip';
import { SkeletonScreen } from '../../../ui/skeletons/Skeleton';
import RomanAdjustmentsSection from '../../../components/roman/adjust/RomanAdjustmentsSection';
import { readOpenAlerts } from './coachHomeSources';

type LoadState = 'loading' | 'refreshing' | 'data' | 'error';

interface Props {
  onSelectClient?: (userId: string, displayName: string) => void;
  /** A Roman safety alert card opens its detail screen (owner 57w). */
  onOpenSafetyAlert?: (item: ActionQueueItem) => void;
  /** A community safety alert opens where the coach can act (openCommunityAlert). */
  onOpenCommunityAlert?: (item: ActionQueueItem) => void;
}

export default function ActionQueueScreen({ onSelectClient, onOpenSafetyAlert, onOpenCommunityAlert }: Props) {
  const [state, setState] = useState<LoadState>('loading');
  const [items, setItems] = useState<ActionQueueItem[]>([]);
  const [totalPending, setTotalPending] = useState(0);
  // Pull-to-refresh also reloads Roman's workout suggestions.
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async (isRefresh = false) => {
    setState(isRefresh ? 'refreshing' : 'loading');
    try {
      const open = (await readOpenAlerts()).filter((i) => i.dismissed_at === null);
      setItems(open);
      setTotalPending(open.length);
      setState('data');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => { load(false); }, [load]);

  const handleDismiss = useCallback(
    async (alertId: string, clientName: string) => {
      // Optimistic removal
      setItems((prev) => prev.filter((i) => i.alert_id !== alertId));
      setTotalPending((prev) => Math.max(0, prev - 1));
      try {
        await commandCenterApi.dismissAlert(alertId);
      } catch {
        // Roll back optimistic removal and show error
        load(false);
        Alert.alert(
          'Could not dismiss alert',
          `The alert for ${clientName} could not be dismissed. Please try again.`,
          [{ text: 'OK' }],
        );
      }
    },
    [load],
  );

  if (state === 'loading') {
    return (
      <View style={styles.container} testID="command-center-action-queue">
        <SkeletonScreen testID="command-center-action-queue-loading" />
      </View>
    );
  }

  if (state === 'error' && items.length === 0) {
    return (
      <View style={styles.centred} testID="command-center-action-queue">
        <LoadFailedNotice
          message="The action queue could not load."
          onRetry={() => load(false)}
          testID="command-center-action-queue-error"
        />
      </View>
    );
  }

  return (
    <View style={styles.container} testID="command-center-action-queue">
      <CommandCenterMockDataBanner />
      <FlatList
        data={items}
        keyExtractor={(item) => item.alert_id}
        contentContainerStyle={
          items.length === 0 ? styles.emptyContent : styles.listContent
        }
        refreshControl={
          <RefreshControl
            refreshing={state === 'refreshing'}
            onRefresh={() => {
              setRefreshKey((k) => k + 1);
              load(true);
            }}
            tintColor={colors.forest}
          />
        }
        ListHeaderComponent={
          <View>
          <RomanAdjustmentsSection refreshKey={refreshKey} />
          <View style={styles.listHeader}>
            <Text style={styles.heading}>Action Queue</Text>
            {totalPending > 0 ? (
              <Text style={styles.subheading}>
                {totalPending} {totalPending === 1 ? 'action' : 'actions'} waiting
              </Text>
            ) : null}
          </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyWrapper}>
            <Text style={styles.emptyTitle}>No pending actions</Text>
            <Text style={styles.emptyBody}>
              Alerts for missed check-ins, high churn risk, and Build Week gates
              will appear here.
            </Text>
          </View>
        }
        renderItem={({ item }) =>
          isPinnedAlert(item) ? (
            // Owner 57w / 57x: one card style for every safety alert. The
            // client's own words stay out of analytics capture, and a crisis
            // alert never shows them (#ROMAN-CRISIS-ALERT). Line 1 shows in
            // full at any text size (57w).
            <View ph-no-capture>
              <AlertRow
                clientName={item.client_name}
                message={item.message}
                messageLines={0}
                quote={isSafetyAlert(item) ? safetyQuote(item.alert_type, item.quote) : null}
                // A community alert has no page that names the person: their full name stays on the card.
                hideClientName={isSafetyAlert(item)}
                titleLines={0}
                tag={<SafetyChip style={styles.safetyTag} />}
                onPress={() => (isSafetyAlert(item) ? onOpenSafetyAlert : onOpenCommunityAlert)?.(item)}
                onDismiss={() => handleDismiss(item.alert_id, item.client_name)}
                testID="command-center-safety-alert-row"
                style={styles.safetyRow}
              />
            </View>
          ) : (
            <AlertRow
              clientName={item.client_name}
              message={item.message}
              onPress={() => onSelectClient?.(item.client_id, item.client_name)}
              onDismiss={() => handleDismiss(item.alert_id, item.client_name)}
              testID="command-center-action-queue-row"
            />
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // SAFETY-GOLD-M (owner #197-E3): a safety alert card wears safety gold, not the camel edge on cream.
  // GOAL-937-M (owner #197-E3, contrast.py:94): the deep-gold edge 2 pt on all four sides, as drawn; borderLeftWidth
  // too, so AlertRow's 3 pt left rule does not win, and borderLeftColor kept (AlertRow sets camel inline).
  safetyRow: {
    backgroundColor: safetyGold.card,
    borderWidth: 2,
    borderLeftWidth: 2,
    borderColor: safetyGold.edge,
    borderLeftColor: safetyGold.edge,
  },
  safetyTag: { marginTop: 10 }, // contrast.py:68: the tag 10 under the words
  container: {
    flex: 1,
    backgroundColor: colors.bone,
  },
  centred: {
    flex: 1,
    backgroundColor: colors.bone,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing['2xl'],
  },
  emptyContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
  },
  listHeader: {
    paddingTop: spacing.xl,
    marginBottom: spacing.xl,
  },
  heading: {
    ...typography.h1,
    color: colors.ink,
    marginBottom: spacing.xs,
  },
  subheading: {
    ...typography.body,
    color: colors.charcoal,
  },
  emptyWrapper: {
    alignItems: 'center',
    paddingVertical: spacing['2xl'],
  },
  emptyTitle: {
    ...typography.h3,
    color: colors.ink,
    marginBottom: spacing.md,
  },
  emptyBody: {
    ...typography.body,
    color: colors.graphite,
    textAlign: 'center',
  },
});
