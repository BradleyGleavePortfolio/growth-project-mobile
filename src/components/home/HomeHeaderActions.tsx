/**
 * HomeHeaderActions — top-of-Home row with the things a client must always
 * be able to reach in one tap:
 *
 *   - With a coach: "Message <coach first name>" (falls back to "Message
 *     your coach") → HomeStack `Messages`, with the unread count.
 *   - A notification bell with the unread badge → HomeStack `NotificationCenter`
 *     (the old headerRight bell never rendered because the Home stack is
 *     headerShown:false).
 *   - When Roman chat is enabled, a compact avatar → HomeStack `RomanChat`.
 *
 * B25 (owner, 10-08): a client with no coach was told "Message your coach".
 * Coachless clients get everything except direct coaching, so there is no
 * coach action at all: the leading slot becomes "Ask Roman" (avatar and
 * label, same RomanChat destination, no second avatar) when Roman chat is
 * on, and stays empty otherwise.
 *
 * `layout="rings"` (UI-1 rings Home): a coachless client sees Roman locked
 * ("Opens with a coach") instead of "Ask Roman" (139-15). The tap opens Roman's
 * existing lock screen (Join a coach), never a chat (owner 10-17: no dead tap).
 * A coached client's Roman avatar moves to "Ask Roman" under Roman's line. The row stands on Home's forest masthead
 * there (HOME-C-M), so its words, marks and counts are the on-forest cream, each count beside its own mark (UI-1).
 *
 * The coach name comes from `GET /v1/clients/me/coach` (same endpoint as
 * CoachIntroductionBanner); any failure keeps the generic label.
 *
 * C3B-S2 (MOCK-C3 Style B, `featureFlags.c3StyleB`): with Roman chat on, the
 * coach entry, the Roman avatar and "Ask Roman" all open the Messages list
 * (HomeStack `MessagesInbox`), where the coach and Roman sit side by side.
 * Flag off, or Roman chat off, every entry keeps its own destination.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import api from '../../services/api';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useClientUnreadCount } from '../../hooks/useClientUnreadCount';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import { useTourLeavesClosedChat } from '../tutorial/useTourLeavesClosedChat';
import NotificationBadge from '../NotificationBadge';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, typography } from '../../theme/tokens';
import { logger } from '../../utils/logger';
import { featureFlags } from '../../config/featureFlags';
import RomanAvatar from '../roman/RomanAvatar';
import { firstNameOrNull } from '../../utils/userName';

/** "Message" and the coach's first name; a coach saved as an address is no name (NAME-FALLBACK-M, FIX-1092-1 c). */
export function messageCoachLabel(coachName?: string | null): string {
  const first = typeof coachName === 'string' ? firstNameOrNull(coachName) : null;
  return first ? `Message ${first}` : 'Message your coach';
}

/** Roman's face, dimmed, with an ink lock badge: Roman opens with a coach (139-15). */
export function LockedRomanAvatar({ size = 28, onGreen }: { size?: number; /** The green it stands on. */ onGreen?: string }) {
  const { semanticColors: sc } = useTheme();
  const [badge, ground] = onGreen ? [sc.textOnAccent, onGreen] : [sc.textPrimary, sc.bgPrimary];
  return (
    <View style={{ width: size, height: size }} testID="roman-locked-avatar">
      <View style={styles.dimmed}><RomanAvatar size={size} /></View>
      <View style={[styles.lock, { backgroundColor: badge, borderColor: ground }]}>
        <Ionicons name="lock-closed" size={10} color={ground} />
      </View>
    </View>
  );
}

export default function HomeHeaderActions({ layout = 'classic', ground }: { layout?: 'classic' | 'rings'; /** 'rings': the green it stands on. */ ground?: string } = {}) {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const currentUser = useCurrentUser();
  const unreadCount = useClientUnreadCount();
  const [coachName, setCoachName] = useState<string | null>(null);
  const coachId = (currentUser as { coach_id?: string | null } | null)?.coach_id ?? null;

  useEffect(() => {
    if (!coachId) {
      setCoachName(null);
      return undefined;
    }
    let mounted = true;
    api
      .get<{ name?: string }>('/v1/clients/me/coach')
      .then((res) => {
        if (mounted && typeof res?.data?.name === 'string') setCoachName(res.data.name);
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [coachId]);

  // Unread coach messages on the message entry (AUDIT-03-125 U2): without it a
  // client on Home had no sign the coach replied. GET /messages/unread-count
  // is live in production; refreshed on Home focus, foreground and every 30 s.
  const [unreadMessages, setUnreadMessages] = useState(0);
  const refreshUnreadMessages = useCallback(() => {
    if (!coachId) {
      setUnreadMessages(0);
      return;
    }
    api
      .get<{ total?: number }>('/messages/unread-count')
      .then((res) => {
        const n = Number(res?.data?.total ?? 0);
        setUnreadMessages(Number.isFinite(n) && n > 0 ? n : 0);
      })
      .catch((error: unknown) => logger.warn('homeHeader.unread-messages', { error: String(error) }));
  }, [coachId]);
  useFocusEffect(refreshUnreadMessages);
  // FR-880: a block or unblock reads the count again at once (a blocked pair counts 0), not on the next 30 s tick.
  const blocked = useBlockedUsersStore((st) => st.blocked);
  const seenBlocked = useRef(blocked);
  useEffect(() => {
    if (seenBlocked.current === blocked) return;
    seenBlocked.current = blocked;
    refreshUnreadMessages();
  }, [blocked, refreshUnreadMessages]);
  useEffect(() => {
    const id = setInterval(refreshUnreadMessages, 30000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshUnreadMessages();
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [refreshUnreadMessages]);

  const label = messageCoachLabel(coachName);
  const messageLabel =
    unreadMessages > 0 ? `${label}, ${unreadMessages > 99 ? '99+' : unreadMessages} unread` : label;
  const bellLabel =
    unreadCount > 0
      ? `Notifications, ${unreadCount > 99 ? '99+' : unreadCount} unread`
      : 'Notifications';

  const toList = featureFlags.c3StyleB && featureFlags.romanChat;
  const openMessages = () => navigation.navigate(toList ? 'MessagesInbox' : 'Messages');
  const openRoman = () => navigation.navigate(toList ? 'MessagesInbox' : 'RomanChat');
  const hasCoach = !!coachId;
  // FR-880R2 (owner 10-23 "Dissapear"): while the coaching chat is closed (either person's block) Home offers no
  // "Message {coach}"; the slot stays empty (Roman's door stays) and the button comes back on unblock.
  // FR-880R3 (Opus C2): the slot also stays empty until the answer is known (saved blocks + first read), as SpaceTree.
  const coachChat = useCoachChatClosed(coachId);
  // useCurrentUser reads the cache asynchronously (first render is null): choose
  // coach or Roman only once the user is known, so a coached client never sees
  // "Ask Roman" flash first (U1 on m#618).
  const userKnown = currentUser !== null;

  const rings = layout === 'rings';
  useTourLeavesClosedChat(rings && hasCoach && coachChat.closed); // the older Home's own slot does it there (TutorialHomeSlot)
  const ink = rings ? sc.textOnAccent : sc.textPrimary;

  return (
    <View style={[styles.row, rings && styles.ringsRow]}>
      {hasCoach && (coachChat.closed || !coachChat.known) ? (
        <View style={styles.message} testID="home-leading-empty" />
      ) : hasCoach ? (
        <Pressable
          onPress={openMessages}
          accessibilityRole="button"
          accessibilityLabel={messageLabel}
          testID="home-message-coach"
          style={({ pressed }) => [
            styles.message,
            { opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={24} color={ink} />
          <Text style={[rings ? typography.bodyMd : typography.bodySmall, styles.messageText, { color: ink }]}>
            {label}
          </Text>
          {rings ? (unreadMessages > 0 ? <View style={[styles.count, { width: unreadMessages > 99 ? 22 : 12 }]}><NotificationBadge count={unreadMessages} onForest /></View> : null)
            : <NotificationBadge count={unreadMessages} />}
        </Pressable>
      ) : userKnown && rings && featureFlags.romanChat ? (
        <Pressable onPress={openRoman} accessibilityRole="button" accessibilityLabel="Roman. Opens with a coach"
          testID="home-roman-locked-header" style={({ pressed }) => [styles.message, { opacity: pressed ? 0.85 : 1 }]}>
          <LockedRomanAvatar onGreen={ground} />
          <View style={styles.lockedText}>
            <Text style={[typography.bodyMd, styles.lockedName, { color: ink }]}>Roman</Text>
            <Text style={[typography.bodySmall, { color: sc.textOnMastheadMuted }]}>Opens with a coach</Text>
          </View>
        </Pressable>
      ) : userKnown && featureFlags.romanChat ? (
        <Pressable
          onPress={openRoman}
          accessibilityRole="button"
          accessibilityLabel="Chat with Roman"
          testID="home-roman-chat"
          style={({ pressed }) => [styles.message, { opacity: pressed ? 0.85 : 1 }]}
        >
          <RomanAvatar crop="neutral" size={32} testID="home-roman-avatar" />
          <Text style={[typography.bodySmall, styles.messageText, { color: sc.textPrimary }]}>Ask Roman</Text>
        </Pressable>
      ) : (
        <View style={styles.message} testID="home-leading-empty" />
      )}
      {/* Rings layout: Roman's door is "Ask Roman" under Roman's line, not the header. */}
      {hasCoach && featureFlags.romanChat && !rings ? (
        <Pressable
          onPress={openRoman}
          accessibilityRole="button"
          accessibilityLabel="Chat with Roman"
          testID="home-roman-chat"
          style={[styles.bell, styles.besideBell]}
        >
          <RomanAvatar crop="neutral" size={32} testID="home-roman-avatar" />
        </Pressable>
      ) : null}
      <Pressable
        onPress={() => navigation.navigate('NotificationCenter')}
        accessibilityRole="button"
        accessibilityLabel={bellLabel}
        testID="home-notification-bell"
        hitSlop={8}
        style={styles.bell}
      >
        <Ionicons name="notifications-outline" size={24} color={ink} />
        {rings ? <View style={[styles.bellCount, unreadCount > 99 && styles.bellCountWide]} pointerEvents="none"><NotificationBadge count={unreadCount} onForest /></View> : <NotificationBadge count={unreadCount} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  message: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    minHeight: 44,
    flexShrink: 1,
    marginRight: 12,
    position: 'relative',
  },
  messageText: { marginLeft: 8, flexShrink: 1 },
  ringsRow: { marginBottom: 20 },
  // NotificationBadge draws itself 4 above and 6 right of its parent's corner (18 wide, 28 for 99+): so it starts 8 pt after the name...
  // Both boxes are rows: in a column a phone gives the badge no more room than the box is wide, and its digits turn to dots.
  count: { flexDirection: 'row', height: 10, marginLeft: 8, marginRight: 6 },
  // ...and on the bell's own shoulder; 99+ stands further out, so the bell still shows.
  bellCount: { flexDirection: 'row', position: 'absolute', top: 9, right: 12, width: 1, height: 1 },
  bellCountWide: { top: 6, right: 1 },
  lockedText: { marginLeft: 12, flexShrink: 1 },
  lockedName: { lineHeight: 22 },
  // Paler, as drawn: the lock badge says the rest.
  dimmed: { opacity: 0.8 },
  lock: {
    position: 'absolute', right: -5, bottom: -5, width: 18, height: 18, borderRadius: radius.chip, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  bell: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  // FR-880R3 (Opus C1): Roman sits beside the bell (clear of its 8 pt hitSlop), so he stays put when the button leaves.
  besideBell: { marginLeft: 'auto', marginRight: 8 },
});
