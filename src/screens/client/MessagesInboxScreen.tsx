/**
 * Messages list (C3B-S2, MOCK-C3 Style B slice 2): the client's two conversations, the coach and Roman. Home's coach
 * entry and Roman shortcut open it while Style B is on (components/home/HomeHeaderActions); it is reachable from
 * nowhere else.
 *
 * Coached: a forest card for the coach (name, unread count, last message) opens the thread; a cream card for Roman
 * (messages left today, GET /me/roman/usage) opens Roman's chat; the line under it opens Your conversations with Roman,
 * which states the safety exception in full. No coach: the coach card offers Join a coach and Contact support, the
 * Roman card says Roman works with a coach (with the app's crisis line), and the client's old Roman chats stay one tap
 * away. Each read fails on its own and only hides its part (the last good value stays); every card still opens.
 * FR-880 (owner 10-23, "Dissapear"): while the coach chat is closed (I blocked my coach, or the server's inbox leaves
 * the coach row out: it does while either person blocks; with messaging v2 off the thread read's closed header says it,
 * FR-880R2) the coach card leaves the list, with no name and no unread; an unblock reads again and the card comes back.
 * Cards slide up 250 ms on the decel curve; with Reduce Motion they fade in 150 ms and nothing moves.
 * D10-BUILD-CLOSE (C3 Style B, B_coachless): with no coach the old-chats row leads with how many chats are kept, from the
 * client's own Roman history list (useRomanHistory, an existing route); the Roman portrait shows in grey. The coached
 * Roman card keeps "Ask Roman anything." (FIX-935R1: the owner moved quoting Roman's latest answer to v1.1).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, PixelRatio, Pressable, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import api from '../../services/api';
import { messagingV2Api, type InboxThread } from '../../api/messagingV2Api';
import { inboxLine } from '../../components/messaging/threadV2';
import { COMMUNITY_REPORT_CRISIS_LINE } from '../../api/communitySafetyApi';
import { featureFlags } from '../../config/featureFlags';
import { useFeatureFlags } from '../../hooks/useFeatureFlags';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useEntitlement } from '../../entitlements/EntitlementProvider';
import { JOIN_A_COACH, ROMAN_LOCK_BODY, ROMAN_LOCK_TITLE, useClientNeedsCoach } from '../../components/coachless/JoinCoachState';
import { useOpenSupport } from '../../components/ai/useOpenSupport';
import RomanAvatar from '../../components/roman/RomanAvatar';
// The same canonical portrait in grey (assets/roman/neutral-grey*.png, made from neutral*.png, pinned beside it).
// Metro bundles an image only through a static require (as romanAvatarAssets does).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const ROMAN_GREY = require('../../../assets/roman/neutral-grey.png') as ImageSourcePropType;
import { ROMAN_COMPOSER_PLACEHOLDER } from '../../components/roman/romanVoice';
import { ROMAN_CHATS_COPY } from '../settings/romanChatsCopy';
import { romanChatsApi, ROMAN_CHATS_MAX_LIMIT, type RomanChatsApi } from '../../api/romanChatsApi';
import { bindingIsCurrent, captureAccountBinding, type AccountBinding } from '../../services/accountBinding';
import { Headline, Screen, ScreenTopBar } from '../../ui';
import { Skeleton } from '../../ui/skeletons/Skeleton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useTheme } from '../../theme/ThemeProvider';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { readCoachChatClosed, useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { firstNameOrNull } from '../../utils/userName';
import { colors as palette, gold, layout, motion, radius, typography } from '../../theme/tokens';

const ROMAN_WEARABLE_BODY = 'Wearable insights come from Roman too, so they start when you join a coach.';

interface CoachRow {
  id: string | null;
  name: string | null;
  unread: number;
  preview: string | null;
  /** The server's inbox left the coach row out or marked it closed (b#1141: it leaves it out while either person
   * blocks; a coached client's open chat always has its row, even before the first message). */
  gone: boolean;
}

/** The thread's last line, by CoachInboxV2's inboxPreview rules (the server already hides a blocked sender's). */
export function previewOf(t: InboxThread | undefined): string | null {
  if (!t) return null;
  if (t.blocked_by_me) return 'Blocked';
  const m = t.last_message;
  if (!m) return 'No messages yet';
  return m.is_mine ? `You: ${inboxLine(m)}` : inboxLine(m);
}

/** Roman messages left today, or null when the answer is missing or malformed (an older backend: no line). */
export function romanLeft(d: unknown): number | null {
  const u = d as { used?: { messages?: unknown }; limits?: { messages?: unknown } } | null;
  const used = u?.used?.messages;
  const limit = u?.limits?.messages;
  return typeof used === 'number' && typeof limit === 'number' && limit > 0 ? Math.max(0, Math.floor(limit - used)) : null;
}

/**
 * How many Roman chats the client keeps, for the no-coach old-chats row (GET /roman/sessions only: no chat is opened and
 * no Roman message text is read). Read on focus, bound to the signed-in account (A-331-4): an answer that lands after a
 * sign-out or account switch is dropped and nothing from it is shown. A failed read keeps the last good count of the
 * same sign-in. `count` is set only when the whole list fits one page (no guessed total).
 */
export function useRomanHistory(enabled: boolean, chats: RomanChatsApi = romanChatsApi) {
  const [state, setState] = useState<{ binding: AccountBinding; count: number | null } | null>(null);
  useFocusEffect(useCallback(() => {
    if (!enabled) return undefined;
    let live = true;
    void (async () => {
      const binding = await captureAccountBinding();
      if (!live) return;
      if (!binding) { setState(null); return; }
      const page = await chats.list(binding, { limit: ROMAN_CHATS_MAX_LIMIT });
      if (!live) return;
      if (!bindingIsCurrent(binding)) { setState(null); return; } // that sign-in has ended: drop what it read
      if (!page.ok) {
        if (page.failure.reason === 'account_changed' || page.failure.reason === 'signed_out') setState(null);
        return;
      }
      setState({ binding, count: page.value.nextCursor === null ? page.value.sessions.length : null });
    })();
    return () => { live = false; };
  }, [enabled, chats]));
  const current = state && bindingIsCurrent(state.binding) ? state : null;
  return { count: current?.count ?? null };
}

const ok = <T,>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : undefined);

/** Reads on focus and every 30 s while the list is open; a failed read keeps the last good value. */
function useInbox(coached: boolean) {
  const v2 = useFeatureFlags().flags.messaging_core_v2;
  const blocked = useBlockedUsersStore((st) => st.blocked); // a block or unblock reads the list again
  // FR-880R4 (Sol B1, agent 174 draft): the shared gate on my signed-in coach (saved block list, refused send, thread
  // read), so a cold offline list whose reads give no coach id still never shows a coach I blocked.
  const coachId = useCurrentUser()?.coach_id;
  const shared = useCoachChatClosed(coached ? coachId : null);
  const [coach, setCoach] = useState<CoachRow | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  useFocusEffect(useCallback(() => {
    if (!coached) return undefined;
    let live = true;
    const read = () => {
      void Promise.allSettled([
        api.get<{ id?: unknown; name?: unknown }>('/v1/clients/me/coach'),
        api.get<{ total?: unknown }>('/messages/unread-count'),
        v2 ? messagingV2Api.getClientInbox() : Promise.reject(new Error('messaging v2 off')),
        // FR-880R2 (Sol B2): with messaging v2 off the thread read says it (`x-conversation-closed`, either person's block).
        v2 ? null : readCoachChatClosed(),
      ]).then(([who, count, inbox, legacy]) => {
        if (!live) return;
        const name = ok(who)?.data?.name;
        const id = ok(who)?.data?.id;
        const total = Number(ok(count)?.data?.total);
        const thread = ok(inbox);
        const legacyClosed = ok(legacy);
        setCoach((prev) => ({
          id: typeof id === 'string' && id ? id : (thread?.items[0]?.coach_id ?? prev?.id ?? null),
          name: typeof name === 'string' && name.trim() ? name.trim() : (prev?.name ?? null),
          unread: count.status === 'fulfilled' ? (Number.isFinite(total) && total > 0 ? Math.floor(total) : 0) : (prev?.unread ?? 0),
          preview: thread ? previewOf(thread.items[0]) : (prev?.preview ?? null),
          gone: thread
            ? !thread.items[0] || thread.items[0].closed === true || thread.items[0].blocked_by_me
            : typeof legacyClosed === 'boolean' ? legacyClosed : (prev?.gone ?? false),
        }));
      });
      if (featureFlags.romanChat) {
        void api.get<unknown>('/me/roman/usage').then((r) => { if (live) setLeft((prev) => romanLeft(r?.data) ?? prev); }, () => undefined);
      }
    };
    read();
    const id = setInterval(read, 30000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [coached, v2, blocked]));
  // My own block hides the card at once; the server's answer covers theirs (and mine, from the next read).
  const closed = !!coach && (coach.gone || shared.closed || (!!coach.id && blocked.some((b) => b.id === coach.id)));
  return { coach, left, closed };
}

/** One card: slides up 250 ms (decel), or fades in 150 ms under Reduce Motion. */
function Rise({ index, children }: { index: number; children: React.ReactNode }): React.ReactElement {
  const reduce = useReducedMotion();
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    // Runs again if the setting is read after mount: the 150 ms fade replaces the rise (nothing has moved yet).
    Animated.timing(enter, {
      toValue: 1,
      duration: reduce ? 150 : 250,
      delay: reduce ? 0 : index * 60,
      easing: Easing.bezier(...motion.easing.decel),
      useNativeDriver: true,
    }).start();
  }, [enter, index, reduce]);
  const lift = reduce ? 0 : enter.interpolate({ inputRange: [0, 1], outputRange: [16, 0] });
  return <Animated.View testID={`inbox-rise-${index}`} style={{ opacity: enter, transform: [{ translateY: lift }] }}>{children}</Animated.View>;
}

export default function MessagesInboxScreen({ navigation }: { navigation: NavigationProp<ParamListBase> }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const { width } = useWindowDimensions();
  // PLAN H1 as ruled, moved to 320 by operator ruling (2) (LO-982R3 B1): 32 pt only where window width / text size is at
  // least 320, so a 6.3 em one-word first name stays whole at 390 and 393 pt with xxLarge text; 320 pt at 100% keeps 32.
  const coachNameStyle = width / PixelRatio.getFontScale() >= 320 ? s.coachName : s.title;
  const needsCoach = useClientNeedsCoach();
  const { coach, left, closed } = useInbox(!needsCoach);
  const { messageCoach } = useEntitlement();
  const openSupport = useOpenSupport();
  const roman = featureFlags.romanChat;
  const history = useRomanHistory(roman && needsCoach);
  const chatCount = history.count !== null && history.count > 0 ? history.count : null;
  const tap = (go: () => void) => () => {
    void HapticService.selection();
    go();
  };
  const openChats = tap(() => navigation.navigate('MoreTab', { screen: 'RomanConversations', initial: false }));

  let body: React.ReactNode;
  if (needsCoach) {
    body = (
      <>
        <Rise index={0}>
          <View style={[s.card, s.hero, { backgroundColor: sc.accent }]} testID="inbox-coach">
            <Text style={[s.over, { color: gold[200] }]}>Your coach</Text>
            <Text accessibilityRole="header" style={[s.heroTitle, { color: sc.textOnAccent }]}>No coach connected</Text>
            <Text style={[s.coachlessBody, { color: sc.textOnAccent }]}>Messages open once you join a coach. Need help finding one? Contact support.</Text>
            <View style={s.actions}>
              <Pressable onPress={tap(messageCoach)} accessibilityRole="button" accessibilityLabel={JOIN_A_COACH} testID="inbox-join" style={({ pressed }) => [s.action, { backgroundColor: sc.textOnAccent }, pressed && s.pressed]}>
                <Text style={[s.actionText, { color: sc.accent }]}>{JOIN_A_COACH}</Text>
              </Pressable>
              {openSupport ? (
                <Pressable onPress={tap(openSupport)} accessibilityRole="button" accessibilityLabel={ROMAN_CHATS_COPY.contactSupport} testID="inbox-support" style={({ pressed }) => [s.action, s.outline, { borderColor: sc.textOnMastheadMuted }, pressed && s.pressed]}>
                  <Text style={[s.actionText, { color: sc.textOnAccent }]}>{ROMAN_CHATS_COPY.contactSupport}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </Rise>
        {roman ? (
          <Rise index={1}>
            <View style={[s.card, { backgroundColor: palette.cream }]} testID="inbox-roman">
              <View style={s.top}>
                <View style={[s.ringed, s.dim, { borderColor: palette.stone }]} testID="inbox-roman-grey"><RomanAvatar crop="neutral" size={52} source={ROMAN_GREY} testID="inbox-roman-grey-face" /></View>
                <View style={s.who}>
                  <Text style={[s.over, { color: sc.textMuted }]}>Your assistant</Text>
                  <Text style={[s.lockTitle, { color: sc.textPrimary }]} testID="inbox-roman-lock-title">{ROMAN_LOCK_TITLE}</Text>
                </View>
              </View>
              <Text style={[s.lockBody, { color: palette.charcoal }]}>{ROMAN_LOCK_BODY} {ROMAN_WEARABLE_BODY}</Text>
              <Text style={[s.small, s.crisis, { color: sc.textMuted, borderLeftColor: sc.textPrimary }]} testID="inbox-crisis">{COMMUNITY_REPORT_CRISIS_LINE}</Text>
            </View>
          </Rise>
        ) : null}
        <Rise index={2}>
          <Pressable onPress={openChats} accessibilityRole="button" accessibilityLabel={`${ROMAN_CHATS_COPY.entryLabel}${chatCount !== null ? `, ${chatCount}` : ''}`} accessibilityHint={ROMAN_CHATS_COPY.entryHint} testID="inbox-chats" style={({ pressed }) => [s.card, s.row, { backgroundColor: palette.cream }, pressed && s.pressed]}>
            {chatCount !== null ? <Text style={[s.rowCount, { color: sc.textPrimary }]} testID="inbox-chats-count">{chatCount > 99 ? '99+' : chatCount}</Text> : null}
            <Text style={[s.rowText, { color: sc.textPrimary }]}>{ROMAN_CHATS_COPY.entryLabel}</Text>
            <Ionicons name="chevron-forward" size={20} color={sc.textPrimary} />
          </Pressable>
        </Rise>
      </>
    );
  } else if (!coach) {
    body = (
      <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading your messages" testID="inbox-loading" style={s.list}>
        <Skeleton width="100%" height={168} borderRadius={radius.sheet} />
        {roman ? <Skeleton width="100%" height={152} borderRadius={radius.card} /> : null}
      </View>
    );
  } else {
    // First name, as Home's "Message Sam"; none while closed. CLIENT-NAME-M: none for a coach saved under an email
    // address (userName.ts), so the card's own no-name words show.
    const first = closed ? null : firstNameOrNull(coach.name);
    const unread = coach.unread > 99 ? '99+' : String(coach.unread);
    const coachLabel = `${first ? `${first}, your coach` : 'Your coach'}${coach.unread > 0 ? `, ${unread} unread` : ''}${coach.preview ? `. ${coach.preview}` : ''}`;
    const privacy = `${first ?? 'Your coach'} never sees this chat, with one safety exception.`;
    body = (
      <>
        {closed ? null : (
          <Rise index={0}>
            <Pressable onPress={tap(() => navigation.navigate('Messages'))} accessibilityRole="button" accessibilityLabel={coachLabel} testID="inbox-coach" style={({ pressed }) => [s.card, s.hero, { backgroundColor: sc.accent }, pressed && s.pressed]}>
              <View style={[s.top, s.wrapTop]}>
                <View style={[s.top, s.coachWho]}>
                  <View style={[s.mono, { backgroundColor: sc.textOnAccent }]}>
                    {first ? <Text style={[s.monoText, { color: sc.accent }]}>{first.charAt(0).toUpperCase()}</Text>
                      : <Ionicons name="person-outline" size={24} color={sc.accent} />}
                  </View>
                  <View style={s.coachWho}>
                    <Text style={[s.over, { color: gold[200] }]}>Your coach</Text>
                    <Text style={[coachNameStyle, { color: sc.textOnAccent }]}>{first ?? 'Message your coach'}</Text>
                  </View>
                </View>
                {coach.unread > 0 ? (
                  <View style={[s.unread, { borderColor: palette.romanAccent }]} testID="inbox-unread">
                    <Text style={[s.unreadText, { color: sc.textOnAccent }]}>{unread}</Text>
                  </View>
                ) : null}
              </View>
              {coach.preview ? <Text style={[s.preview, { color: sc.textOnAccent }]} testID="inbox-preview">{coach.preview}</Text> : null}
            </Pressable>
          </Rise>
        )}
        {roman ? (
          <>
            <Rise index={1}>
              <Pressable onPress={tap(() => navigation.navigate('MoreTab', { screen: 'RomanChat', initial: false }))} accessibilityRole="button" accessibilityLabel={`Roman, your assistant${left !== null ? `, ${left} left today` : ''}`} testID="inbox-roman" style={({ pressed }) => [s.card, { backgroundColor: palette.cream }, pressed && s.pressed]}>
                <View style={[s.top, s.wrapTop]}>
                  <View style={[s.ringed, { borderColor: palette.romanAccent }]}><RomanAvatar crop="neutral" size={52} /></View>
                  <View style={[s.who, s.whoMin]}>
                    <Text style={[s.over, { color: sc.textMuted }]}>Your assistant</Text>
                    <Text style={[s.title, { color: sc.textPrimary }]}>Roman</Text>
                  </View>
                  {left !== null ? (
                    <View style={s.left} testID="inbox-left">
                      <Text style={[s.count, { color: sc.textPrimary }]}>{left}</Text>
                      <Text style={[s.small, { color: sc.textMuted }]}>left today</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[s.body, { color: sc.textPrimary }]} testID="inbox-roman-line">{ROMAN_COMPOSER_PLACEHOLDER}</Text>
              </Pressable>
            </Rise>
            <Rise index={2}>
              <Pressable onPress={openChats} accessibilityRole="button" accessibilityLabel={privacy} accessibilityHint={ROMAN_CHATS_COPY.entryHint} testID="inbox-privacy" style={({ pressed }) => [s.privacy, pressed && s.pressed]}>
                <Ionicons name="shield-outline" size={16} color={sc.textMuted} />
                <Text style={[s.small, s.shrink, { color: sc.textMuted }]}>{privacy}</Text>
              </Pressable>
            </Rise>
          </>
        ) : null}
      </>
    );
  }

  return (
    <Screen edges={['top']} header={<ScreenTopBar onBack={() => navigation.goBack()} testID="inbox-top" />} testID="messages-inbox">
      <Headline level="h1" style={s.heading}>Messages</Headline>
      <View style={s.list}>{body}</View>
    </Screen>
  );
}

const s = StyleSheet.create({
  heading: { marginTop: 8, marginBottom: 16 },
  list: { gap: 12 },
  // C3 Style B: 18 pt inside every card, as drawn (was 20), so the drawn lines keep their breaks at 390 pt.
  card: { borderRadius: radius.card, padding: 18, gap: 12 },
  hero: { borderRadius: radius.sheet, paddingBottom: 16, gap: 0 },
  pressed: { opacity: 0.85 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  who: { flex: 1, gap: 0 },
  // The coach's monogram-and-name row and its name column: they may shrink and never grow. The phone (Yoga) gives a lone
  // grow-and-shrink child a basis of 0, so the row would never wrap, and stretches a growing child to the whole row, so
  // the ring would always wrap. With neither, the ring moves under the name only when the name needs the room.
  coachWho: { flexShrink: 1, flexBasis: 'auto' },
  shrink: { flexShrink: 1 },
  over: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', lineHeight: 14.3, letterSpacing: 1.6 },
  heroTitle: { ...typography.h1, fontFamily: 'CormorantGaramond_500Medium', fontWeight: '500', letterSpacing: 0, marginTop: 4 },
  title: { ...typography.h2, fontFamily: 'CormorantGaramond_500Medium', fontWeight: '500', letterSpacing: 0 },
  coachName: { ...typography.h1, fontFamily: 'CormorantGaramond_500Medium', fontWeight: '500', letterSpacing: 0 },
  coachlessBody: { ...typography.body, fontSize: 15, lineHeight: 22.5, letterSpacing: 0, marginTop: 10 },
  // B_coachless: "Roman works with a coach" in the drawn face (Cormorant Medium 22, tracking 0), one line at 390 pt.
  lockTitle: { ...typography.h3, fontSize: 22, lineHeight: 28, letterSpacing: 0 },
  mono: { width: 48, height: 48, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  monoText: { ...typography.h2 },
  ringed: { borderWidth: 2, borderRadius: radius.chip, padding: 2 },
  // B_coachless: Roman waits for a coach, so his portrait is grey and faded (the drawing's grayscale at 75%).
  dim: { opacity: 0.75 },
  // A badge, not a tap target: the drawn 44 pt ring wraps below a long name when needed.
  unread: { minWidth: 44, minHeight: 44, borderWidth: 2, borderRadius: radius.chip, paddingHorizontal: 6, marginLeft: 'auto', alignItems: 'center', justifyContent: 'center' },
  unreadText: { ...typography.h3, fontSize: 24, lineHeight: 30, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  preview: { ...typography.body, fontSize: 17, lineHeight: 26, marginTop: 6 },
  left: { alignItems: 'flex-end', marginLeft: 'auto' },
  // Large text at 320 pt: "36 left today" moves under the name instead of splitting "Your assistant" mid-word.
  wrapTop: { flexWrap: 'wrap', rowGap: 4 },
  whoMin: { minWidth: 128 },
  count: { ...typography.h1, fontVariant: ['lining-nums', 'tabular-nums'] },
  body: { ...typography.body },
  lockBody: { ...typography.bodySmall, lineHeight: 20 },
  small: { ...typography.bodySmall },
  crisis: { borderLeftWidth: 2, paddingLeft: 12 },
  // B_coachless: 10 pt apart and no side padding, as drawn, so "Contact support" keeps one line at 360 pt.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  action: { flexGrow: 1, flexBasis: 128, minHeight: 48, borderRadius: radius.button, paddingHorizontal: 0, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  outline: { borderWidth: 1 },
  // Semibold as drawn (B_coachless): "Join a coach" and "Contact support" on one line each at 390 pt.
  actionText: { ...typography.bodyMd, fontFamily: 'Inter_600SemiBold', fontWeight: '600', textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: layout.rowMinHeight, paddingVertical: 12 },
  rowCount: { ...typography.h1, fontVariant: ['lining-nums', 'tabular-nums'], marginRight: 12 },
  rowText: { ...typography.body, flex: 1 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: layout.touchMin, paddingHorizontal: 4, justifyContent: 'center' },
});
