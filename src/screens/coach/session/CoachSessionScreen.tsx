/**
 * COACH-SESSION-C-M: one booked session on a page of its own for the coach (K5 Style C: C_session, C_cancelled): what, who and when in the
 * green top, the client's week, the facts with the call link, and in the foot the one thing to do now. A push, a notice or a link can open
 * any session, so every status has an answer.
 *
 * What a press was answered stands on the page at once and is read again behind it. Once the server has said that the session is not the
 * coach's to see, nothing the phone still holds of it is shown.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type LayoutChangeEvent, type ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { schedulingErrorStatus, type CoachingSession } from '../../../api/schedulingApi';
import { formatDayLabel, sessionHours, zoneWord } from '../../../calendar/calendarTime';
import { calendarErrorMessage } from '../../../calendar/schedulingErrors';
import { useBookingOptions } from '../../../hooks/useCalendar';
import { useMarkInWeeks, useMoveInWeeks } from '../../../hooks/useCoachCalendar';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useApproveSession, useDeclineSession, useSession } from '../../../hooks/useScheduling';
import { FROM_CALENDAR } from '../../../navigation/backToHome';
import { openInboxChat } from '../../../navigation/coachInbox';
import { useTheme } from '../../../theme/ThemeProvider';
import { gold, layout, spacing, typography, voiceFaces } from '../../../theme/tokens';
import { PrimaryButton, Screen, TextLink, useScreenAreaKeyboardOffset } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { placeOnPage } from '../../../ui/layout/keepInView';
import { QuietError } from '../../../ui/states/QuietStates';
import { firstNameOrNull, nameOrNull } from '../../../utils/userName';
import { SessionOutcomeActions, useAnswers } from '../CoachBookingInboxScreen';
import { ButtonPair, Facts, WhiteCard, cardStyles } from '../calendar/RequestCard';
import type { OutcomeNotice } from '../calendar/WeekPage';
import { clock, dated, dayAt, sameDay, spoken } from '../calendar/calendarWeek';
import { DOT, closedLine } from '../calendar/requestWords';
import type { CallPageParamList } from '../call-page/CallPageScreen';
import { DAY_NAMES } from '../client-detail/thisWeek';
import { useThisWeek, type ThisWeekRead } from '../client-detail/useThisWeek';
import { Loading, Masthead, Notice, mealStyles } from '../meals/mealUi';
import { Answer, useAloud } from './Answer';
import { CallLinkRow, type LinkDraft } from './CallLinkRow';
import { CancelSessionSheet } from './CancelSessionSheet';
import { MoveSession, canMove } from './MoveSession';
import { clientWords, dayAndClock, momentWords } from './timeChoice';

/** What the page takes of the navigation of either stack it stands in. */
type SessionNavigation = Parameters<typeof openInboxChat>[0] & {
  goBack(): void;
  popTo(page: 'CoachBookingInbox'): void;
  navigate(page: 'CallPage', params: CallPageParamList['CallPage']): void;
  addListener(event: 'focus' | 'blur', heard: () => void): () => void;
};
interface Props { route: { params?: { sessionId?: string } }; navigation: SessionNavigation }

const TICK = 30_000;
/** "Thu 1:00 PM" never breaks in two. */
const whole = (words: string) => words.replace(/ /g, '\u00A0');
/** A session whose call link is still being prepared is as confirmed as one that has it. */
const standing = (status: string) => (status === 'pending_provider' ? 'scheduled' : status);
const WORDS: Partial<Record<string, string>> = { requested: 'request closed', expired: 'request closed', declined: 'not accepted', completed: 'completed', no_show: 'missed' };

export default function CoachSessionScreen({ route, navigation }: Props): React.ReactElement {
  const id = route.params?.sessionId;
  const read = useSession(id);
  const { refetch, status, data: session } = read;
  const [inView, setInView] = useState(true);
  useEffect(() => {
    let left = false;
    const stop = [
      navigation.addListener('blur', () => { left = true; setInView(false); }),
      navigation.addListener('focus', () => { setInView(true); if (left && id) void refetch(); left = false; }),
    ];
    return () => stop.forEach((off) => off());
  }, [navigation, refetch, id]);

  // Known at the first answer, not only when the phone has asked three times; and it holds until a read brings the session.
  const why = read.failureReason ?? read.error;
  const no = !id ? 'This link is incomplete. Open Calendar to find your session.'
    : [403, 404].includes(schedulingErrorStatus(why) ?? 0) ? calendarErrorMessage(why, 'load this session', 'coach') : null;
  const [gone, setGone] = useState(no);
  if (no ? no !== gone : gone && status === 'success') setGone(no);

  if (session && !no && !gone) return <SessionPage key={session.id} session={session} navigation={navigation} inView={inView} refetch={refetch} />;
  return (
    <Screen edges={['bottom']} contentStyle={s.content} testID="coach-session">
      <Masthead title={<View style={s.pale} />} onBack={() => navigation.goBack()} />
      {gone ? (
        <WhiteCard testID="session-gone">
          <Text accessibilityLiveRegion="polite" style={[typography.body, cardStyles.grey]}>{gone}</Text>
          <PrimaryButton wrap label="Open calendar" onPress={() => navigation.popTo('CoachBookingInbox')} />
        </WhiteCard>
      ) : status === 'error' ? (
        <WhiteCard testID="session-failed"><QuietError layout="inline" message={calendarErrorMessage(read.error, 'load this session', 'coach')} onRetry={() => void refetch()} /></WhiteCard>
      ) : <Loading label="Loading this session" />}
    </Screen>
  );
}

/** Brings a part of the page into sight, whole where it fits: over the keyboard while one is up, and again when it has come. */
function useInSight() {
  const page = useRef<ScrollView>(null);
  const [y, high] = [useRef(0), useRef(0)];
  const inUse = useRef<View | null>(null);
  const offset = useScreenAreaKeyboardOffset();
  const reduced = useReducedMotion();
  const show = useCallback((part: View | null) => {
    const at = placeOnPage(page.current, part);
    if (!at || !high.current) return;
    const keys = Platform.OS === 'ios' ? Keyboard.metrics()?.screenY : undefined; // Android has made the page shorter by then
    const end = y.current + Math.min(high.current, (keys ?? Infinity) - offset);
    const to = Math.max(0, Math.min(at.top - spacing.md, y.current + Math.max(0, at.top + at.height + spacing.md - end)));
    if (to !== y.current) page.current?.scrollTo({ y: to, animated: !reduced });
  }, [high, offset, reduced, y]);
  const again = useCallback(() => { if (inUse.current) show(inUse.current); }, [show]);
  useEffect(() => { const came = Keyboard.addListener('keyboardDidShow', again); return () => came.remove(); }, [again]);
  const area = useMemo(() => ({
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { y.current = e.nativeEvent.contentOffset.y; },
    onLayout: (e: LayoutChangeEvent) => { high.current = e.nativeEvent.layout.height; again(); },
  }), [again, high, y]);
  const use = useCallback((part: View | null) => { inUse.current = part; again(); }, [again]);
  return { page, area, show, use };
}

function SessionPage({ session: is, navigation, inView, refetch }: { session: CoachingSession; navigation: SessionNavigation; inView: boolean; refetch: () => Promise<unknown> }) {
  const { semanticColors: sc } = useTheme();
  const client = useQueryClient();
  const { page, area, show, use } = useInSight();
  const [now, setNow] = useState(() => new Date());
  // The last answer, until the page is left or the session it was said of (`of`) stands otherwise.
  const [last, setSaid] = useState<(OutcomeNotice & { of: string }) | null>(null);
  const said = last?.of === standing(is.status) ? last : null;
  const [link, setLink] = useState<LinkDraft>({ open: false });
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [byMe, setByMe] = useState(false); // cancelled here, just now: the server does not say who did
  const answers = useAnswers(() => setSaid(null));
  const approve = useApproveSession();
  const decline = useDeclineSession();
  const markInWeeks = useMarkInWeeks();
  const moveInWeeks = useMoveInWeeks();
  useEffect(() => {
    if (!inView) { setSaid(null); setLink((d) => ({ ...d, said: undefined })); return undefined; }
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), TICK);
    return () => clearInterval(timer);
  }, [inView]);

  const [start, end] = [new Date(is.start_at), new Date(is.end_at)];
  const live = is.status === 'scheduled' || is.status === 'pending_provider';
  const confirmed = live && end > now;
  const asks = is.status === 'requested' && start > now && !closedLine(is, +now);
  const cancelled = is.status === 'canceled';
  const moving = picking && canMove(is);
  const busy = answers.onTheWay(is.id);
  const [name, first, clientId] = [nameOrNull(is.client_name), firstNameOrNull(is.client_name), is.client_id];
  const [who, atStart] = [first ?? 'your client', first ?? 'Your client'];
  const [day, hours] = [formatDayLabel(start), sessionHours(is.start_at, is.end_at)];
  const theirs = clientWords(is.start_at, is.client_time_zone, first ?? undefined);
  const told = cancelled && byMe ? `${atStart} was told and can book a new time in Calendar.${start > now ? ` ${dayAndClock(is.start_at, now)} is free again.` : ''}` : null;
  const before = !!clientId && (asks || confirmed || !!told);
  const week = useThisWeek(clientId ?? '', before, inView);
  const near = (asks || confirmed) && end > now && start < dayAt(now, 2); // today or tomorrow: the page before the call opens from here
  const notice = useBookingOptions(confirmed).data?.cancel_notice_hours;
  useAloud(moving ? said?.text : told);

  /** What the server just said of it stands on the page before the read behind it has come. */
  const put = (change: Partial<CoachingSession>) => {
    client.setQueryData<CoachingSession>(['scheduling', 'sessions', is.id], (was) => (was ? { ...was, ...change } : was));
    if (change.status) markInWeeks(is.id, change.status);
  };
  const hear = (n: OutcomeNotice) => {
    if (n.status) put({ status: n.status });
    if (n.moved) { put(n.moved); moveInWeeks(n.moved); setPicking(false); }
    setSaid({ ...n, of: standing(client.getQueryData<CoachingSession>(['scheduling', 'sessions', is.id])?.status ?? is.status) });
    void (n.tone === 'error' ? HapticService.error() : HapticService.success());
    if (n.tone === 'error') void refetch();
  };
  const answer = (yes: boolean) => answers.send(is.id,
    () => (yes ? approve.mutateAsync({ id: is.id, expectedStartAt: is.start_at }) : decline.mutateAsync({ id: is.id, input: { expected_start_at: is.start_at } }))
      .then(({ status }) => put({ status })),
    { tone: 'ok', text: yes ? `Confirmed. ${is.title} is now in your Calendar and in ${who}'s.` : `Declined. ${atStart} sees the request as not accepted and can pick another time.` },
    (err) => calendarErrorMessage(err, yes ? 'confirm the request' : 'decline the request', 'coach', yes ? 'approve' : 'decline'), hear);
  const onCancelled = ({ ended_at, end_reason }: CoachingSession) => {
    put({ status: 'canceled', ended_at: ended_at ?? new Date().toISOString(), end_reason });
    void client.invalidateQueries({ queryKey: ['scheduling', 'sessions'] });
    setByMe(true);
    setAsking(false);
    void HapticService.success();
  };
  const message = () => { if (clientId) openInboxChat(navigation, clientId, name ?? 'Your client'); };

  const kind = is.session_type?.name?.trim() || is.title;
  const ended = is.ended_at ? new Date(is.ended_at) : null;
  const line = cancelled ? [`Cancelled${told ? ' by you' : ''}`, ended && `${sameDay(ended, now) ? 'today' : `${dated(ended)},`} ${clock(ended)}`]
    : [kind, asks ? 'requested' : live ? (confirmed ? 'confirmed' : 'ended') : WORDS[is.status]];
  const top = (
    <>
      <Facts line={line.filter(Boolean).join(DOT)} letter={9.4} style={[s.eyebrow, { color: confirmed ? sc.data.leaf : sc.textOnMastheadMuted }]} testID="session-line" />
      <Text accessibilityRole="header" numberOfLines={2} style={[mealStyles.title, { color: sc.textOnAccent }]} testID="session-client">{name ?? 'Your client'}</Text>
      <Facts line={`${day}${DOT}${hours}`} letter={8.6} style={[typography.body, cancelled && s.struck, { color: sc.textOnAccent }]}
        accessibilityLabel={cancelled ? spoken(`was ${day}`, hours) : undefined} testID="session-when" />
      {theirs ? <Text style={[typography.bodySmall, { color: sc.textOnMastheadMuted }]} testID="session-their-time">{`${theirs}, ${zoneWord(start, is.client_time_zone!)}`}</Text> : null}
    </>
  );
  const chat = clientId ? (
    <Pressable accessibilityRole="button" accessibilityLabel={`Message ${who}`} onPress={message} hitSlop={8} style={({ pressed }) => [s.chat, pressed && mealStyles.pressed]} testID="session-chat">
      <Ionicons name="chatbox-outline" size={24} color={sc.textOnAccent} />
    </Pressable>
  ) : undefined;

  const from = is.moved_from_start_at && ['coach', 'client'].includes(is.moved_by_role ?? '') ? is.moved_from_start_at : null;
  const until = confirmed && notice !== undefined ? new Date(+start - notice * 3_600_000) : null;
  const facts = asks || confirmed ? [
    from && (['moved', 'arrow-forward', `Moved by ${is.moved_by_role === 'coach' ? 'you' : who} from ${whole(momentWords(from, now))}`] as const),
    until && until > now && (['until', 'time-outline', `${atStart} can change it until ${whole(momentWords(until, now))}`] as const),
  ].filter((f) => !!f) : [];

  const foot = asks ? (
    <ButtonPair left={{ label: 'Decline', accessibilityLabel: `Decline ${first ? `${first}'s` : 'this'} request`, disabled: busy, onPress: () => answer(false), testID: `coach-decline-${is.id}` }}
      right={{ label: 'Confirm', accessibilityLabel: `Confirm ${first ? `${first}'s` : 'this'} request`, disabled: busy, onPress: () => answer(true), testID: `coach-approve-${is.id}` }} />
  ) : confirmed ? (canMove(is) ? <PrimaryButton wrap label="Move session" disabled={busy} onPress={() => { Keyboard.dismiss(); use(null); setSaid(null); setPicking(true); }} testID={`coach-move-session-${is.id}`} /> : null)
    : is.status === 'scheduled' ? <SessionOutcomeActions session={is} answers={answers} onNotice={hear} />
      : clientId ? <PrimaryButton wrap label={`Message ${who}`} onPress={message} /> : null;

  return (
    <Screen edges={['bottom']} keyboardAware={false} scrollClearsKeyboard scrollRef={page} scrollArea={area} contentStyle={s.content} testID="coach-session"
      footer={!moving && (said || foot) ? <>{said ? <Answer words={said.text} aloud={said.aloud} testID="session-said" /> : null}{foot}</> : undefined}>
      <Masthead title={top} onBack={() => navigation.goBack()} trailing={chat} />
      {moving ? (
        <WhiteCard>
          <MoveSession session={is} busy={busy} said={said?.text} live quiet={() => setSaid(null)} onKeep={() => { setSaid(null); setPicking(false); }}
            send={(call, moved, refusal) => answers.send(is.id, call, moved, refusal, hear)} onTouch={() => undefined} show={show} />
        </WhiteCard>
      ) : (
        <>
          {told ? <View testID="session-told"><Notice icon="information-circle-outline">{told}</Notice></View> : null}
          {before ? <BeforeTheCall read={week.read} file={first ? `${first}'s file` : "your client's file"} onCall={near ? () => navigation.navigate('CallPage', { clientId, clientName: name ?? 'Your client' }) : undefined} onOpen={() => navigation.getParent?.()?.navigate('ClientsStack',
            { screen: 'ClientDetail', params: { clientId, clientName: name ?? 'Your client', ...FROM_CALENDAR }, initial: false })} /> : null}
          {confirmed || facts.length ? (
            <WhiteCard style={s.rows}>
              {facts.map(([key, icon, words], i) => (
                <View key={key} style={[s.fact, i > 0 && [s.line, { borderTopColor: sc.border }]]} testID={`session-${key}`}>
                  <Ionicons name={icon} size={20} style={cardStyles.grey} />
                  <Text style={[typography.body, mealStyles.fill, { color: sc.textPrimary }]}>{words}</Text>
                </View>
              ))}
              {confirmed ? <CallLinkRow session={is} answers={answers} draft={link} onDraft={setLink} line={facts.length > 0} onUse={use} show={show} onRefused={() => void refetch()}
                onSaved={({ video_url, meeting_link_status, status }) => put({ video_url, meeting_link_status, status })} /> : null}
            </WhiteCard>
          ) : null}
          {confirmed ? <TextLink label="Cancel session" underline={false} labelStyle={[s.semibold, !busy && s.gold]} disabled={busy} onPress={() => { Keyboard.dismiss(); setAsking(true); }} testID={`coach-cancel-session-${is.id}`} /> : null}
        </>
      )}
      {asking ? <CancelSessionSheet session={is} visible={inView} onKeep={() => setAsking(false)} onRead={put} onCancelled={onCancelled} /> : null}
    </Screen>
  );
}

/**
 * What the client did this week: a line only for what the client shares; no line, or no answer, no card. The card opens the client's file;
 * with a session today or tomorrow, and a server that has it, the page before the call (CALL-PAGE), and its last line says so.
 */
function BeforeTheCall({ read, file, onOpen, onCall }: { read: ThisWeekRead; file: string; onOpen: () => void; onCall?: () => void }) {
  const { semanticColors: sc } = useTheme();
  const call = read.kind === 'ok' && read.callPage ? onCall : undefined;
  if (read.kind === 'error' || (read.kind === 'ok' && !call && !read.shares.workouts && !read.shares.food)) return null;
  const head = <Text style={[s.eyebrow, s.head, cardStyles.grey]}>Before the call</Text>;
  if (read.kind === 'loading') {
    const pale = [s.ghost, { backgroundColor: sc.border }];
    return <View testID="session-before"><WhiteCard style={s.rows}>{head}<View style={pale} /><View style={pale} /></WhiteCard></View>;
  }
  const { done, total, missed } = read.week;
  const rows = [
    read.shares.workouts && ['Workouts', total ? `${done} of ${total}${missed === null ? '' : `${DOT}missed ${DAY_NAMES[missed]}`}` : 'Nothing planned this week'],
    read.shares.food && ['Food', `Logged ${read.food.logged} of 7 days`],
  ].filter((row): row is string[] => !!row);
  const says = rows.map(([what, words]) => `${what.toLowerCase()} ${words.charAt(0).toLowerCase()}${words.slice(1)}`);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Before the call: ${says.length ? `${spoken(...says)}. ` : ''}Opens ${call ? 'your notes and the numbers' : file}.`} onPress={call ?? onOpen} style={({ pressed }) => pressed && mealStyles.pressed} testID="session-before">
      <WhiteCard style={s.rows}>
        {head}
        {rows.map(([what, words], i) => (
          <View key={what} style={[s.week, i > 0 && [s.line, { borderTopColor: sc.border }]]}>
            <Text style={[typography.body, { color: sc.textPrimary }]}>{what}</Text>
            <Text style={[typography.body, { color: sc.textPrimary }]}>{words}</Text>
          </View>
        ))}
        {call ? (
          <View style={[s.week, s.door, rows.length > 0 && [s.line, { borderTopColor: sc.border }]]} testID="session-call-page">
            <Text style={[typography.body, mealStyles.fill, s.semibold, { color: sc.accentText }]}>Your notes and the numbers</Text>
            <Ionicons name="chevron-forward" size={20} color={sc.textMuted} />
          </View>
        ) : null}
      </WhiteCard>
    </Pressable>
  );
}

const s = StyleSheet.create({
  content: { gap: 14, paddingBottom: spacing.xl },
  pale: { height: 88 }, // the room of the words that come
  eyebrow: { ...typography.eyebrow, letterSpacing: 1, lineHeight: 16, fontFamily: voiceFaces.semibold, fontWeight: '600' },
  struck: { textDecorationLine: 'line-through' },
  chat: { width: layout.touchMin, height: layout.touchMin, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  rows: { gap: 0, paddingVertical: spacing.xs },
  head: { marginTop: spacing.md },
  line: { borderTopWidth: StyleSheet.hairlineWidth },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingVertical: spacing.sm },
  week: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md, minHeight: layout.touchMin, paddingVertical: spacing.sm },
  door: { flexWrap: 'nowrap' },
  ghost: { height: 12, borderRadius: 6, marginTop: spacing.lg, opacity: 0.5 },
  semibold: { fontFamily: voiceFaces.semibold, fontWeight: '600' },
  gold: { color: gold[800] },
});
