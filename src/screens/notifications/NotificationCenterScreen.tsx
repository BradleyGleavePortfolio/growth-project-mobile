// Phase 9 — NotificationCenterScreen (/notifications route).
//
// Global system-notification center. Distinct from the coach command-center
// inbox (Phase 8) — this screen covers all notification kinds (coach nudges,
// milestones, reminders, build-week gates, system alerts) for both client and
// coach roles.
//
// Features:
//   - Paginated list via infinite scroll (cursor-based)
//   - Pull-to-refresh
//   - Tap to mark read + deep-link routing to the appropriate screen
//   - "Mark all read" action
//   - Neutral empty state and notification preferences
//
// BELL-C-M (C4 Style C, C_inbox): the deep forest masthead of its neighbours (Home, You, Calendar) over the paper page,
// rows under italic day headings, a round tan icon tile and a gold-brown unread dot. The look only.

import React, { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  RefreshControl,
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { PrimaryButton, QuietTextButton, Screen } from '../../ui';
import { StyleCLoadingLines, StyleCMasthead, StyleCMastText, StyleCPaper, StyleCThumb, useStyleCScreen } from '../../ui/layout/StyleCPage';
import { MastheadBand, mast, useCoachItalic } from '../client/workouts/workoutStyleC';
import { GROUND, HEADLINE_MAX, LABEL_MAX, STACK_FROM } from './ground';
import { useTheme } from '../../theme/ThemeProvider';
import { colors as palette, gold, layout, radius, typography, withAlpha, type SemanticTokens } from '../../theme/tokens';
import type { IoniconName } from '../../types/common';
import {
  AppNotification,
  NotificationPage,
  fetchNotifications,
  fetchUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
} from '../../services/notificationsApi';
import { routeInAppNotification, routePushTap } from '../../services/pushTapRouter';
import { incomingLinkPath, isPublicLinkPath } from '../../navigation/incomingLinks';
import { featureFlags } from '../../config/featureFlags';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';

/** Whole calendar days on this phone's clock from the row's day to today (a 23 or 25 hour day still counts as one). */
function daysBack(iso: string, now: Date): number {
  const then = new Date(iso);
  return Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    - new Date(then.getFullYear(), then.getMonth(), then.getDate()).getTime()) / 86400000);
}

/** Past 24 hours the days are calendar days, so a row never says "Yesterday" under an older heading. */
function relativeTime(iso: string): string {
  const now = new Date();
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = daysBack(iso, now);
  return days === 1 ? 'Yesterday' : days < 7 ? `${days}d ago`
    : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/**
 * The day heading over a row (C_inbox): coach Home's three (RN3-29), then the month for anything a week old or more.
 * A row the server sent without a readable time carries 1970 (createdAtOf), so it gets no heading.
 */
function dayGroup(iso: string, now: Date): string {
  if (new Date(iso).getTime() === 0) return '';
  const days = daysBack(iso, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Earlier this week';
  return new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/** The line drawing in the row's tile: what the row opens, else its kind. Decorative; the row's words say it. */
const SCREEN_MARKS: Readonly<Record<string, IoniconName>> = {
  CalendarSession: 'calendar-outline', CoachBookingInbox: 'calendar-outline', WorkoutMain: 'barbell-outline',
  Messages: 'chatbubble-outline', Community: 'people-outline', UpdateCard: 'card-outline', Membership: 'card-outline', ClientPackages: 'card-outline',
  Deliverables: 'bag-outline', ClientConsultation: 'document-text-outline', CoachBrief: 'document-text-outline',
  CoachSafetyAlert: 'warning-outline',
};
const KIND_MARKS: Readonly<Record<AppNotification['kind'], IoniconName>> = {
  coach: 'person-outline', milestone: 'flag-outline', check_in: 'checkmark-circle-outline', message: 'chatbubble-outline',
  build_week: 'lock-open-outline', reminder: 'time-outline', tip: 'bulb-outline', system: 'notifications-outline',
};
const markFor =(n: AppNotification): IoniconName =>
  (n.actionScreen !== undefined && Object.prototype.hasOwnProperty.call(SCREEN_MARKS, n.actionScreen)
    ? SCREEN_MARKS[n.actionScreen] : KIND_MARKS[n.kind]) ?? 'notifications-outline';

// ─── Deep-link routing table ──────────────────────────────────────────────────
// Maps notification.actionScreen to a navigate() call. Keep in sync with
// README.md#deep-link-routing-table.
//
// S-SCHED-2: rows route through the push router's role-aware, allow-listed
// table first (a client booking row opens Calendar > session, a coach row
// opens the booking inbox, flag-off destinations land here). Only when the
// app navigator is not ready does the screen fall back to a direct navigate.

type NavWithNavigate = Pick<NavigationProp<ParamListBase>, 'navigate'>;

/**
 * LINK1 (B-LSNOTIFY5-M898-LINK1): does a tap on this row go somewhere? One answer for the
 * row's enabled state, role and hint, read the way routeNotification and routePushTap
 * follow a row: an unreadable link goes nowhere; with no specific screen (or only the inbox
 * fallback) a readable link that is not a sign-in page is the destination; otherwise the
 * screen name is.
 */
export function notificationOpens(notification: AppNotification): boolean {
  const { actionScreen, deepLink } = notification;
  if (deepLink !== undefined) {
    const path = incomingLinkPath(deepLink);
    if (path === null) return false;
    if (!actionScreen || actionScreen === 'NotificationCenter') return !isPublicLinkPath(path);
  }
  return actionScreen !== undefined;
}

export function routeNotification(
  notification: AppNotification,
  nav: NavWithNavigate,
): void {
  const screen = notification.actionScreen;
  if (notification.deepLink !== undefined) {
    routePushTap(screen, notification.actionParams, undefined, notification.deepLink);
    return;
  }
  if (!screen) return;
  if (routeInAppNotification(screen, notification.actionParams)) return;
  if (screen === 'AIGuide') {
    nav.navigate('MoreTab', { screen: featureFlags.romanChat ? 'RomanChat' : 'MoreIndex', initial: false });
    return;
  }
  // Param types are enforced by the navigator param lists. actionScreen values
  // come from a constrained server enum, not user input.
  nav.navigate(screen, notification.actionParams);
}

// ─── State machine ────────────────────────────────────────────────────────────

interface State {
  notifications: AppNotification[];
  nextCursor: string | null;
  isLoadingFirst: boolean;
  isLoadingMore: boolean;
  isRefreshing: boolean;
  error: string | null;
  unreadCount: number;
}

type Action =
  | { type: 'LOAD_FIRST_START' }
  | { type: 'LOAD_FIRST_SUCCESS'; payload: NotificationPage; unreadCount: number }
  | { type: 'LOAD_FIRST_ERROR'; error: string }
  | { type: 'LOAD_MORE_START' }
  | { type: 'LOAD_MORE_SUCCESS'; payload: NotificationPage }
  | { type: 'LOAD_MORE_ERROR' }
  | { type: 'REFRESH_START' }
  | { type: 'REFRESH_SUCCESS'; payload: NotificationPage; unreadCount: number }
  | { type: 'MARK_READ'; id: string }
  | { type: 'MARK_ALL_READ' }
  | { type: 'BLOCK_CHANGED' };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'LOAD_FIRST_START':
      return { ...state, isLoadingFirst: true, error: null };
    case 'LOAD_FIRST_SUCCESS':
      return {
        ...state,
        isLoadingFirst: false,
        notifications: action.payload.items,
        nextCursor: action.payload.nextCursor,
        unreadCount: action.unreadCount,
      };
    case 'LOAD_FIRST_ERROR':
      return { ...state, isLoadingFirst: false, error: action.error };
    case 'LOAD_MORE_START':
      return { ...state, isLoadingMore: true, error: null };
    case 'LOAD_MORE_ERROR':
      return { ...state, isLoadingMore: false, error: 'Could not load more notifications.' };
    case 'LOAD_MORE_SUCCESS':
      return {
        ...state,
        isLoadingMore: false,
        notifications: [...state.notifications, ...action.payload.items],
        nextCursor: action.payload.nextCursor,
      };
    case 'REFRESH_START':
      return { ...state, isRefreshing: true, error: null };
    case 'REFRESH_SUCCESS':
      return {
        ...state,
        isRefreshing: false,
        notifications: action.payload.items,
        nextCursor: action.payload.nextCursor,
        unreadCount: action.unreadCount,
      };
    case 'MARK_READ':
      return {
        ...state,
        notifications: state.notifications.map((n) =>
          n.id === action.id ? { ...n, read: true } : n,
        ),
        unreadCount: Math.max(0, state.unreadCount - (state.notifications.find((n) => n.id === action.id && !n.read) ? 1 : 0)),
      };
    case 'MARK_ALL_READ':
      return {
        ...state,
        notifications: state.notifications.map((n) => ({ ...n, read: true })),
        unreadCount: 0,
      };
    case 'BLOCK_CHANGED':
      // B-LSNOTIFY4-B1171-1: drop every loaded row (and its words) at once; the fresh read decides what stays.
      return { ...INITIAL_STATE, isLoadingFirst: true };
    default:
      return state;
  }
}

const INITIAL_STATE: State = {
  notifications: [],
  nextCursor: null,
  isLoadingFirst: false,
  isLoadingMore: false,
  isRefreshing: false,
  error: null,
  unreadCount: 0,
};

// ─── Screen ───────────────────────────────────────────────────────────────────

/** A text action on the masthead: light and underlined, 44 pt. Its size stops at 1.5 so the list keeps its room. */
function MastLink({ label, hint, onPress, end }: { label: string; hint?: string; onPress: () => void; end?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} hitSlop={8}
      style={({ pressed }) => [mastLink.target, end && mastLink.end, pressed && mastLink.pressed]}>
      <Text maxFontSizeMultiplier={1.5} style={mastLink.text}>{label}</Text>
    </Pressable>
  );
}

export default function NotificationCenterScreen() {
  const { semanticColors: sc, colorScheme } = useTheme();
  const { fontScale } = useWindowDimensions();
  const styles = useMemo(() => makeStyles(sc, colorScheme === 'dark'), [sc, colorScheme]);
  const italic = useCoachItalic();
  const page = useStyleCScreen();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const loadingMoreRef = useRef(false);

  // Initial load
  const loadFirst = useCallback(async () => {
    dispatch({ type: 'LOAD_FIRST_START' });
    try {
      const [page, count] = await Promise.all([
        fetchNotifications(null, 25),
        fetchUnreadCount(),
      ]);
      dispatch({ type: 'LOAD_FIRST_SUCCESS', payload: page, unreadCount: count });
    } catch {
      dispatch({ type: 'LOAD_FIRST_ERROR', error: 'Could not load notifications. Check the connection, then try again.' });
    }
  }, []);

  useEffect(() => {
    loadFirst();
  }, [loadFirst]);

  // B-LSNOTIFY4-B1171-1: this screen stays mounted under Messages -> ContactView. A block or unblock
  // anywhere clears the loaded rows and reads the list again, so a blocked person's words never linger.
  const blocked = useBlockedUsersStore((st) => st.blocked);
  const seenBlocked = useRef(blocked);
  useEffect(() => {
    if (seenBlocked.current === blocked) return;
    seenBlocked.current = blocked;
    dispatch({ type: 'BLOCK_CHANGED' });
    void loadFirst();
  }, [blocked, loadFirst]);

  // Infinite scroll — load next page
  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || !state.nextCursor || state.isLoadingMore) return;
    loadingMoreRef.current = true;
    dispatch({ type: 'LOAD_MORE_START' });
    try {
      const page = await fetchNotifications(state.nextCursor, 25);
      dispatch({ type: 'LOAD_MORE_SUCCESS', payload: page });
    } catch {
      dispatch({ type: 'LOAD_MORE_ERROR' });
    } finally {
      loadingMoreRef.current = false;
    }
  }, [state.nextCursor, state.isLoadingMore]);

  // Pull-to-refresh
  const onRefresh = useCallback(async () => {
    dispatch({ type: 'REFRESH_START' });
    try {
      const [page, count] = await Promise.all([
        fetchNotifications(null, 25),
        fetchUnreadCount(),
      ]);
      dispatch({ type: 'REFRESH_SUCCESS', payload: page, unreadCount: count });
    } catch {
      dispatch({ type: 'REFRESH_SUCCESS', payload: { items: state.notifications, nextCursor: null }, unreadCount: state.unreadCount });
    }
  }, [state.notifications, state.unreadCount]);

  // Tap — mark read + route
  const handlePress = useCallback(
    async (notification: AppNotification) => {
      if (!notification.read) {
        dispatch({ type: 'MARK_READ', id: notification.id });
        try {
          await markNotificationRead(notification.id);
        } catch {
          // Revert is omitted — the optimistic update is acceptable here.
        }
      }
      routeNotification(notification, navigation);
    },
    [navigation],
  );

  // Mark all read
  const handleMarkAllRead = useCallback(async () => {
    dispatch({ type: 'MARK_ALL_READ' });
    try {
      await markAllNotificationsRead();
    } catch {
      // Silent — the optimistic mark is still useful.
    }
  }, []);

  // The first row of each day carries its heading, so paging, the row order and the list itself stay as they are.
  const headings = useMemo(() => {
    const now = new Date();
    const first = new Map<string, string>();
    let last: string | null = null;
    for (const n of state.notifications) {
      const group = dayGroup(n.createdAt, now);
      if (group !== last) first.set(n.id, group);
      last = group;
    }
    return first;
  }, [state.notifications]);

  // At the largest text sizes the time takes its own line, so a title never breaks inside a word beside it.
  const stacked = fontScale >= STACK_FROM;
  const renderItem = useCallback(
    ({ item }: { item: AppNotification }) => {
      const opens = notificationOpens(item);
      const heading = headings.get(item.id);
      return (
        <>
        {heading ? (
          <View style={styles.dayRow}>
            <Text accessibilityRole="header" style={[styles.day, italic]}>{heading}</Text>
            <View style={styles.dayRule} />
          </View>
        ) : null}
        <HapticPressable intent="light" onPress={() => handlePress(item)} style={styles.row}
          disabled={item.read && !opens}
          accessibilityRole={item.read && !opens ? 'text' : 'button'}
          accessibilityLabel={`${item.read ? '' : 'Unread. '}${item.title}${item.body ? `. ${item.body}` : ''}`}
          accessibilityHint={opens ? 'Open notification' : item.read ? undefined : 'Mark as read'}>
          <View style={styles.tile} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Ionicons name={markFor(item)} size={18} color={sc.accentText} />
          </View>
          <View style={styles.rowContent}>
            <View style={[styles.rowTitleLine, stacked && styles.rowTitleStacked]}>
              <View style={[styles.rowTitleWords, !stacked && styles.fill]}>
                {!item.read && (
                  <View style={[styles.dotBox, { height: ROW_LINE * Math.min(fontScale, LABEL_MAX) }]}>
                    <View style={styles.unreadDot} accessibilityLabel="Unread" />
                  </View>
                )}
                <Text maxFontSizeMultiplier={LABEL_MAX} style={[styles.rowTitle, !item.read && styles.rowTitleUnread]}>{item.title}</Text>
              </View>
              <Text style={styles.rowTime}>{relativeTime(item.createdAt)}</Text>
            </View>
            {item.body ? <Text style={styles.rowBody}>{item.body}</Text> : null}
          </View>
        </HapticPressable>
        </>
      );
    },
    [handlePress, styles, headings, italic, stacked, fontScale, sc],
  );

  // A failed load says what happened and offers a quiet retry in place.
  const ListFooter = state.isLoadingMore ? (
    <ActivityIndicator
      color={sc.accent}
      style={styles.loadingMore}
      accessibilityLabel="Loading more notifications"
    />
  ) : state.error && state.notifications.length > 0 ? (
    <View style={styles.inlineError} accessibilityLiveRegion="polite">
      <Text style={styles.noticeText}>{state.error}</Text>
      <QuietTextButton label="Try again" onPress={() => { void loadMore(); }} testID="notification-more-retry" />
    </View>
  ) : null;

  const ListEmpty = !state.isLoadingFirst ? (
    <View style={styles.emptyContainer} accessibilityLiveRegion="polite">
      <View style={styles.emptyWords}>
        {state.error ? <Ionicons name="alert-circle-outline" size={36} color={sc.accentText} accessibilityElementsHidden importantForAccessibility="no" />
          : <StyleCThumb icon="notifications-outline" size={96} />}
        <Text maxFontSizeMultiplier={HEADLINE_MAX} style={[styles.emptyTitle, !state.error && italic]}>{state.error ?? 'No notifications.'}</Text>
        {state.error ? null : <Text style={styles.emptyBody}>Coach notes, reminders and milestones arrive here.</Text>}
      </View>
      {state.error ? (
        <PrimaryButton label="Try again" haptic={false} onPress={() => { void loadFirst(); }} testID="notification-retry" />
      ) : null}
    </View>
  ) : null;

  return (
    <Screen
      edges={['top']}
      scroll={false}
      testID="notification-center"
      style={styles.ground}
      contentStyle={page.contentStyle}
    >
      <MastheadBand color={GROUND} />
      <StyleCMasthead
        ownBand
        compact
        title="Notifications"
        onBack={() => navigation.goBack()}
        backLabel="Go back"
        trailing={state.unreadCount > 0 ? (
          <MastLink end label="Mark all read" hint="Marks every notification as read" onPress={() => { void handleMarkAllRead(); }} />
        ) : undefined}
      >
        <View style={styles.unreadRow}>
          <StyleCMastText kind="muted" style={styles.unreadLine}>
            {state.unreadCount > 0
              ? `${state.unreadCount} unread notification${state.unreadCount !== 1 ? 's' : ''}`
              : 'Nothing unread'}
          </StyleCMastText>
          <MastLink label="Notification preferences" onPress={() => navigation.navigate('NotificationPreferences')} />
        </View>
      </StyleCMasthead>

      <StyleCPaper>
        {state.isLoadingFirst && <View style={styles.loading}><StyleCLoadingLines rows={7} lead="ring" /></View>}

        {!state.isLoadingFirst && (
          <FlatList
            testID="notification-list"
            data={state.notifications}
            renderItem={renderItem}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            onEndReached={loadMore}
            onEndReachedThreshold={0.3}
            ListFooterComponent={ListFooter}
            ListEmptyComponent={ListEmpty}
            refreshControl={
              <RefreshControl
                testID="notification-refresh"
                refreshing={state.isRefreshing}
                onRefresh={onRefresh}
                tintColor={sc.accent}
                colors={[sc.accent]}
              />
            }
          />
        )}
      </StyleCPaper>
    </Screen>
  );
}

const ROW_LINE = 22;

const mastLink = StyleSheet.create({
  target: { minHeight: layout.touchMin, justifyContent: 'center', alignSelf: 'flex-start' },
  end: { alignSelf: 'center', marginRight: 10 },
  pressed: { opacity: 0.6 },
  text: { ...typography.bodyMd, fontSize: 14, lineHeight: 20, letterSpacing: 0, color: mast.ink, textDecorationLine: 'underline' },
});

const makeStyles = (sc: SemanticTokens, dark: boolean) => {
  // Body and small grey text on light ground is graphite (owner #168-13); a dark scheme keeps the theme's.
  const small = dark ? sc.textMuted : palette.graphite;
  return StyleSheet.create({
    ground: { backgroundColor: GROUND },
    fill: { flex: 1 },
    // One line where both fit; at 320 pt or with larger text the link takes the next one. Its 44 pt target reaches into
    // the space over the gold rule, so the masthead is no taller for it.
    unreadRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12,
      marginBottom: -10 },
    unreadLine: { marginTop: 0, fontVariant: ['tabular-nums'] },
    dayRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 18, paddingBottom: 2 },
    day: { ...typography.h3, letterSpacing: 0, color: small, flexShrink: 1 },
    dayRule: { flex: 1, minWidth: 24, height: StyleSheet.hairlineWidth, backgroundColor: sc.border },
    row: { minHeight: layout.rowMinHeight, flexDirection: 'row', gap: 12, paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: sc.border },
    // C_inbox: a 36 pt round tan tile with the kind's line drawing in forest.
    tile: { width: 36, height: 36, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center',
      backgroundColor: withAlpha(gold[500], 0.12) },
    rowContent: { flex: 1, minWidth: 0, gap: 2 },
    rowTitleLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    rowTitleStacked: { flexDirection: 'column', gap: 0 },
    rowTitleWords: { flexDirection: 'row', gap: 6 },
    rowTitle: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', fontWeight: '500', fontSize: 15, lineHeight: ROW_LINE,
      letterSpacing: 0, color: sc.textPrimary, flexShrink: 1 },
    rowTitleUnread: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
    rowBody: { ...typography.bodySmall, fontSize: 14, lineHeight: 20, letterSpacing: 0, color: small },
    rowTime: { ...typography.bodySmall, fontSize: 12, lineHeight: ROW_LINE, letterSpacing: 0, color: small, fontVariant: ['tabular-nums'] },
    dotBox: { justifyContent: 'center' },
    // gold 700, as StyleCThumb's line: 4:1 on the page, past the 3:1 a mark needs.
    unreadDot: { width: 8, height: 8, borderRadius: radius.chip, backgroundColor: gold[700] },
    loading: { paddingHorizontal: layout.gutter, paddingTop: 12 },
    listContent: { paddingHorizontal: layout.gutter, paddingBottom: 40, flexGrow: 1 },
    loadingMore: { paddingVertical: 20 },
    inlineError: { marginTop: 16, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, borderRadius: radius.card,
      borderLeftWidth: 3, borderLeftColor: sc.accent, backgroundColor: sc.bgSurface },
    noticeText: { ...typography.bodySmall, color: small },
    emptyContainer: { flex: 1, paddingTop: 24 },
    emptyWords: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingBottom: 24 },
    emptyTitle: { ...typography.h2, letterSpacing: 0, textAlign: 'center', color: sc.textPrimary },
    emptyBody: { ...typography.body, letterSpacing: 0, textAlign: 'center', color: small },
  });
};
