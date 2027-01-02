// Coach Command Center — Inbox screen.
//
// Coach-specific message threading. Shows all client threads sorted by
// last_message_at desc. Unread threads are distinguished by a bold name
// and an unread count badge.
//
// SCOPE NOTE: This inbox is /coach/command-center/inbox — coach-scoped
// message threads only. The Phase 9 global notification center is a separate
// surface (system notifications) and lives at a different route. No conflict.
//
// State machine:
//   loading → (data | error); loading is the shared skeleton and a failed
//   read is the calm LoadFailedNotice with Try again (QA-COACH-HOME-131).
//   Pull-to-refresh transitions loading → data/error.
//
// Data source: commandCenterApi.getInbox()
// Status: MOCKED until Phase 8 backend ships.

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { colors, spacing, typography } from '../../../theme/tokens';
import {
  commandCenterApi,
  InboxThread,
} from '../../../services/commandCenterApi';
import MessagePreviewRow from '../../../components/command-center/MessagePreviewRow';
import CommandCenterMockDataBanner from '../../../components/command-center/MockDataBanner';
import LoadFailedNotice from '../../../components/coach/LoadFailedNotice';
import { SkeletonScreen } from '../../../ui/skeletons/Skeleton';

type LoadState = 'loading' | 'refreshing' | 'data' | 'error';

interface Props {
  /** Navigate to the full message thread with a client. */
  onOpenThread?: (clientId: string, clientName: string) => void;
}

export default function InboxScreen({ onOpenThread }: Props) {
  const [state, setState] = useState<LoadState>('loading');
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);

  const load = useCallback(async (isRefresh = false) => {
    setState(isRefresh ? 'refreshing' : 'loading');
    try {
      const res = await commandCenterApi.getInbox();
      setThreads(res.data.threads);
      setTotalUnread(res.data.total_unread);
      setState('data');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => { load(false); }, [load]);

  if (state === 'loading') {
    return (
      <View style={styles.container} testID="command-center-inbox">
        <SkeletonScreen testID="command-center-inbox-loading" />
      </View>
    );
  }

  if (state === 'error' && threads.length === 0) {
    return (
      <View style={styles.centred} testID="command-center-inbox">
        <LoadFailedNotice
          message="The inbox could not load."
          onRetry={() => load(false)}
          testID="command-center-inbox-error"
        />
      </View>
    );
  }

  return (
    <View style={styles.container} testID="command-center-inbox">
      <CommandCenterMockDataBanner />
      <FlatList
        data={threads}
        keyExtractor={(item) => item.thread_id}
        contentContainerStyle={
          threads.length === 0 ? styles.emptyContent : styles.listContent
        }
        refreshControl={
          <RefreshControl
            refreshing={state === 'refreshing'}
            onRefresh={() => load(true)}
            tintColor={colors.forest}
          />
        }
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <Text style={styles.heading}>Inbox</Text>
            {totalUnread > 0 ? (
              <Text style={styles.subheading}>
                {totalUnread} unread {totalUnread === 1 ? 'message' : 'messages'}
              </Text>
            ) : (
              <Text style={styles.subheading}>All messages read</Text>
            )}
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyWrapper}>
            <Text style={styles.emptyTitle}>No messages</Text>
            <Text style={styles.emptyBody}>
              Client messages will appear here once your first client sends a
              message.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <MessagePreviewRow
            clientId={item.client_id}
            clientName={item.client_name}
            preview={item.last_message_preview}
            lastMessageAt={item.last_message_at}
            unreadCount={item.unread_count}
            isCoachTurn={item.is_coach_turn}
            onPress={() => onOpenThread?.(item.client_id, item.client_name)}
            testID="command-center-inbox-row"
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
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
