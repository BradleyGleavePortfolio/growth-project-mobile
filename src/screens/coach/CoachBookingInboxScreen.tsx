/**
 * CoachBookingInboxScreen — pending booking requests, with Confirm /
 * Decline actions.
 *
 * S-SCHED-3: requests and the agenda each come from the server's status
 * filter (`status=requested`, `status=scheduled,pending_provider`), paged
 * on (start_at, id), so a busy week never hides requests behind a fixed list
 * size. Confirm and Decline send the start time the coach is looking at; a
 * request the client moved meanwhile answers SESSION_MOVED and the inbox
 * refreshes instead of confirming a time the coach never saw.
 *
 * U-04-3: ended sessions still marked confirmed are listed under Past
 * sessions with Mark done / Mark missed, so the client's Calendar stops
 * reading "Confirmed" for a session that already happened.
 *
 * COACH-CALENDAR-C-M (owner #DYN-E31): drawn as K5 Style C's C_requests. The
 * forest top names the page in every state (the phone's bar above it holds the
 * gear alone), and each request and session is one white card. The page has the
 * 24 pt gutter; the top steps out of it. Nothing here asks for a navigator.
 *
 * COACH-WEEK-M: this file is the door of the Calendar tab. A server with the coach's calendar gives the week
 * (calendar/WeekPage.tsx, with this file's own actions); one without it (404), and an account that is not a coach
 * (403), gets the lists below, BookingInbox, as they were.
 *
 * COACH-CALENDAR-FIRST-M: until clients can book this coach, both have the first steps (CalendarFirstSteps.tsx) directly
 * under the green top, alone while there is no session of any kind.
 */

import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  ScrollView,
  Alert,
  Keyboard,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { QuietError, QuietLoading } from '../../ui/states/QuietStates';
import {
  useAttachManualVideoLink,
  useCancelSession,
  useCompleteSession,
  useMarkNoShow,
} from '../../hooks/useScheduling';
import { useEndedSessionsByStatus, useUpcomingSessionsByStatus } from '../../hooks/useCalendar';
import type { CoachingSession, SchedulingSessionStatus } from '../../api/schedulingApi';
import { layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { Loading, Masthead, mealStyles } from './meals/mealUi';
import { useFirstSteps } from './CalendarFirstSteps';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { calendarErrorMessage } from '../../calendar/schedulingErrors';
import { formatSessionSpan, formatWhen } from '../../calendar/calendarTime';
import { normalizeCallLinkInput, resolveCallLink } from '../../api/schedulingApi';
import { WeekPage, useShownWeek, type CalendarNavigation, type OutcomeNotice, type ShownWeek } from './calendar/WeekPage';
import { ButtonPair, ClientRound, Facts, LETTER_CAP, NothingThere, OutlineButton, SectionHead, ShowMore, WhiteCard, cardStyles } from './calendar/RequestCard';
import { RequestsSection } from './calendar/RequestsSection';
import { DOT, whenLine } from './calendar/requestWords';
import { MoveSession, canMove } from './session/MoveSession';

const REQUESTED: readonly SchedulingSessionStatus[] = ['requested'];
const CONFIRMED: readonly SchedulingSessionStatus[] = ['scheduled', 'pending_provider'];
const CHEVRON = 20;
const ENDED_OPEN: readonly SchedulingSessionStatus[] = ['scheduled'];

/**
 * With the keyboard up the phone brings the box in use over it, but not the button under that box. This brings the
 * whole row: the box with Save, and the answer to Save once there is one. `inUse` is null while no box here is.
 */
function useRowOverKeyboard() {
  const reduced = useReducedMotion();
  const scroll = useRef<ScrollView>(null);
  const y = useRef(0);
  const height = useRef(0);
  const body = useRef<View>(null);
  const bodyTop = useRef(0);
  const inUse = useRef<View | null>(null);
  const pinned = useRef(0); // how high the part is that stays when the page scrolls (COACH-DAY-M)
  const drafts = useRef<Record<string, string>>({}); // a half typed link, by session: it outlives its row while the page stands
  // COACH-SESSION-MOVE-M: the session a new time is picked for, in its open row. All the room goes to it, so nothing is pinned; and once
  // the coach has touched it the page follows it no more, for each part of it that grows (calendar, wheels, words) comes into sight by itself.
  const [picking, setPicking] = useState<string | null>(null);
  const still = useRef(false);
  const pick = useCallback((id: string | null) => { still.current = false; setPicking(id); }, []);
  const bring = useCallback(() => {
    const keyboardTop = inUse.current ? Keyboard.metrics()?.screenY : undefined;
    if (keyboardTop === undefined) return;
    inUse.current?.measure((_x, _y, _width, height, _pageX, pageY) => {
      const under = pageY + height + spacing.md - keyboardTop;
      if (under > 0) scroll.current?.scrollTo({ y: y.current + under, animated: !reduced });
    });
  }, [reduced]);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', bring);
    return () => shown.remove();
  }, [bring]);
  const dragged = useRef(false); // by the coach, since an answer to a request was sent
  /** Brings that answer whole on the screen, unless the coach has moved on: a box of this page is in use, or the page was dragged. `opened`: a row the coach just pressed, always; 'middle': the page opens with it no lower than its middle, at once. */
  const show = useCallback((place: View, opened: boolean | 'middle' = false) => {
    if (!body.current || (!opened && (inUse.current || dragged.current))) return;
    place.measureLayout(body.current, (_x, y0, _width, tall) => {
      const top = bodyTop.current + y0;
      const under = top + tall + spacing.xl - (y.current + height.current);
      const to = opened === 'middle' ? Math.max(0, top - height.current / 2) : Math.min(top - spacing.xl - (picking ? 0 : pinned.current), under > 0 ? y.current + under : y.current);
      if (height.current > 0 && to !== y.current) scroll.current?.scrollTo({ y: to, animated: opened !== 'middle' && !reduced });
    });
  }, [reduced, picking]);
  const toTop = useCallback(() => { scroll.current?.scrollTo({ y: 0, animated: false }); y.current = 0; }, []); // the phone says so only later
  return { scroll, y, height, body, bodyTop, inUse, pinned, dragged, drafts, picking, pick, still, bring, show, toTop };
}
type RowOverKeyboard = ReturnType<typeof useRowOverKeyboard>;

/** The answers to sessions that are on their way: one at a time for each. The page hears them, so each is told, also when the row that sent it has gone. */
export function useAnswers(onSend?: () => void) {
  const ids = useRef(new Set<string>());
  const here = useRef(true);
  const [, draw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  return {
    onTheWay: (id: string) => ids.current.has(id),
    send: (id: string, call: () => Promise<unknown>, taken: OutcomeNotice, refusal: (err: unknown) => string, tell: (n: OutcomeNotice) => void) => {
      if (ids.current.has(id)) return;
      ids.current.add(id);
      draw();
      onSend?.();
      void call().then(() => taken, (err: unknown): OutcomeNotice => ({ tone: 'error', text: refusal(err) }))
        .then((n) => { ids.current.delete(id); if (here.current) { draw(); tell(n); } });
    },
  };
}
export type Answers = ReturnType<typeof useAnswers>;

/**
 * The page around every state: one scroll, the forest top first in it, forest above it on a pull down. `pinned` stays
 * under the bar when the top has scrolled away, but not while a keyboard is up or a new time is picked: the room goes to that.
 */
function CalendarPage({ keyboard, top, pinned, onPull, children }: { keyboard: RowOverKeyboard; top?: React.ReactNode; pinned?: React.ReactNode; onPull?: () => Promise<unknown>; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const [pulled, setPulled] = useState(false);
  const [typing, setTyping] = useState(false);
  const { pinned: high } = keyboard;
  const pins = !!pinned;
  useEffect(() => {
    if (!pins) return undefined;
    const heard = ([['keyboardDidShow', true], ['keyboardDidHide', false]] as const).map(([event, up]) => Keyboard.addListener(event, () => setTyping(up)));
    return () => { heard.forEach((h) => h.remove()); setTyping(false); high.current = 0; };
  }, [pins, high]);
  const ground = { backgroundColor: sc.bgPrimary };
  return (
    <AndroidKeyboardSpace style={ground}><ScrollView
      ref={keyboard.scroll}
      style={ground}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      onScroll={(e) => { keyboard.y.current = e.nativeEvent.contentOffset.y; }}
      onScrollBeginDrag={() => { keyboard.dragged.current = true; }}
      scrollEventThrottle={16}
      stickyHeaderIndices={pins && !typing ? (keyboard.picking ? [] : [2]) : undefined} // []: with undefined a browser builds the open row anew, and the moving is gone
      onLayout={(e) => {
        keyboard.height.current = e.nativeEvent.layout.height;
        keyboard.bring(); // Android has made room for the keyboard: there is a way to scroll now
      }}
      refreshControl={onPull ? (
        <RefreshControl refreshing={pulled} tintColor={sc.textOnAccent} onRefresh={() => { setPulled(true); void onPull().finally(() => setPulled(false)); }} />
      ) : undefined}
      testID="coach-calendar"
    >
      <View style={[styles.pull, { backgroundColor: sc.surface.masthead }]} testID="coach-calendar-pull" />
      {top ?? <Masthead underBar title="Calendar" />}
      {pins ? <View style={[styles.pinned, { backgroundColor: sc.surface.masthead }]} onLayout={(e) => { high.current = e.nativeEvent.layout.height; }} testID="calendar-pinned">{pinned}</View> : null}
      <View ref={keyboard.body} style={styles.body} onLayout={(e) => { keyboard.bodyTop.current = e.nativeEvent.layout.y; }}>{children}</View>
    </ScrollView></AndroidKeyboardSpace>
  );
}

/** One session: the client's first letter, what it is, when, a grey line, then what the coach can do; with `onOpen` the whole card is one button to its page. */
function SessionCard({ session, line, when, testID, onOpen, children }: { session: CoachingSession; line: string; when?: string | null; testID?: string; onOpen?: () => void; children?: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const large = useWindowDimensions().fontScale > LETTER_CAP; // the words need the whole card then
  const beside = 2 * spacing.lg + (large ? 0 : cardStyles.round.width + spacing.md) + (onOpen ? CHEVRON + spacing.md : 0);
  const who = (
    <View style={[cardStyles.who, !!onOpen && mealStyles.fill, large && cardStyles.whoLarge]}>
      <ClientRound session={session} />
      <View style={[cardStyles.words, !!onOpen && !large && cardStyles.beside]}>
        <Text style={[cardStyles.semibold, { color: sc.textPrimary }]}>{session.title}</Text>
        {/* The day, then the hours under it, no dot between: on one line a phone leaves "PM" alone on the next. */}
        <Facts line={when ?? formatSessionSpan(session.start_at, session.end_at).replace(' \u00B7 ', '\n')} letter={11.4} beside={beside} style={[typography.h2, cardStyles.time, { color: sc.textPrimary }]} />
        <Facts line={line} letter={7.3} beside={beside} style={[typography.bodySmall, cardStyles.grey]} />
      </View>
    </View>
  );
  if (!onOpen) return <WhiteCard testID={testID}>{who}{children}</WhiteCard>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${session.title}. ${formatWhen(session.start_at)}. ${line}`} onPress={onOpen} style={({ pressed }) => pressed && mealStyles.pressed} testID={testID}>
      <WhiteCard style={styles.door}>
        {who}
        <Ionicons name="chevron-forward" size={CHEVRON} color={sc.textMuted} />
      </WhiteCard>
    </Pressable>
  );
}

/**
 * Mark done / Mark missed for one ended session. The result line lives
 * on the screen, because the card leaves the list once the outcome saves.
 * `lead` given: only Mark done, as a word beside the line of its row, after `lead` (COACH-WEEK-M).
 */
export function SessionOutcomeActions({ session, answers, onNotice, lead }: { session: CoachingSession; answers: Answers; onNotice: (n: OutcomeNotice) => void; lead?: string }) {
  const word = lead !== undefined;
  const { semanticColors: sc } = useTheme();
  const complete = useCompleteSession();
  const noShow = useMarkNoShow();
  const busy = answers.onTheWay(session.id);
  const who = session.client_name ?? 'your client';

  const onComplete = () => {
    if (word && !answers.onTheWay(session.id)) void HapticService.mediumImpact();
    answers.send(session.id, () => complete.mutateAsync({ id: session.id }),
      { tone: 'ok', status: 'completed', text: `Marked done. ${session.title} shows as completed in Calendar for ${who}.` },
      (err) => calendarErrorMessage(err, 'mark the session done', 'coach', 'complete'), onNotice);
  };
  const onMissed = () => {
    Alert.alert('Mark this session missed?', `Use this when ${who} did not join. Their Calendar will show the session as missed.`, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Mark missed', style: 'destructive', onPress: () => {
        answers.send(session.id, () => noShow.mutateAsync({ id: session.id, input: { expected_start_at: session.start_at } }),
          { tone: 'ok', status: 'no_show', text: `Marked missed. ${session.title} shows as missed in Calendar for ${who}.` },
          (err) => calendarErrorMessage(err, 'mark the session missed', 'coach', 'no_show'), onNotice);
      } },
    ]);
  };
  const done = { accessibilityLabel: `Mark ${session.title} done`, disabled: busy, testID: `coach-complete-${session.id}` };
  if (word) {
    return (
      <Pressable {...done} accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} onPress={onComplete}
        style={({ pressed }) => [styles.word, (busy || pressed) && styles.wordPressed]}>
        <Text style={[typography.bodySmall, styles.wordText, { color: sc.accentText }]}>{lead ? <Text style={cardStyles.grey}>{lead}</Text> : null}Mark done</Text>
      </Pressable>
    );
  }
  return (
    <ButtonPair
      left={{ label: 'Mark missed', accessibilityLabel: `Mark ${session.title} missed`, disabled: busy, onPress: onMissed, testID: `coach-no-show-${session.id}` }}
      right={{ ...done, label: 'Mark done', onPress: onComplete }}
    />
  );
}

export function initialLinkText(raw: string | null | undefined): string {
  const link = resolveCallLink(raw);
  if (!link) return '';
  return link.kind === 'phone' ? link.display : link.url;
}

/** `onAnswer`: the page hears the answers to Save, Move session and Cancel session and keeps a refusal, `refused` is what it kept; without it the row says all itself. */
function CoachSessionActions({ session, keyboard, answers, onAnswer, refused, inView = true }: { session: CoachingSession; keyboard: RowOverKeyboard; answers: Answers;
  onAnswer?: (n: OutcomeNotice) => void; refused?: string; inView?: boolean }) {
  const { semanticColors: sc } = useTheme();
  const all = useRef<View>(null);
  const row = useRef<View>(null);
  const attach = useAttachManualVideoLink();
  const cancel = useCancelSession();
  const [link, setLink] = useState(keyboard.drafts.current[session.id] ?? initialLinkText(session.video_url));
  const [message, setMessage] = useState<string | null>(null);
  const busy = answers.onTheWay(session.id);
  const inUse = useRef(false); // a box that goes away while it is in use says nothing of it
  useEffect(() => () => { if (inUse.current) keyboard.inUse.current = null; }, [keyboard.inUse]);
  useEffect(() => { if (!inView) setMessage(null); }, [inView]);
  const { pick, still } = keyboard;
  // Move session was pressed: also in the row this one takes the place of, when the session stands at another day of the week by now.
  const [asked, setAsked] = useState(keyboard.picking === session.id);
  const moving = asked && canMove(session);
  useEffect(() => {
    if (!moving) return undefined;
    pick(session.id);
    return () => pick(null);
  }, [moving, pick, session.id]);

  /** A link that was taken is said here; what the page keeps or shows is not said twice. */
  const hear = (n: OutcomeNotice) => { setMessage(onAnswer && (n.status || n.moved || n.tone === 'error') ? null : n.text); if (n.moved) setAsked(false); onAnswer?.(n); };
  const quiet = () => { if (message ?? refused) { setMessage(null); onAnswer?.({ tone: 'ok', text: '' }); } };
  /** The moving in the place of the link and the buttons, or they in its place. A half typed link is kept. */
  const turn = (to: boolean) => {
    if (inUse.current) { inUse.current = false; keyboard.inUse.current = null; }
    Keyboard.dismiss();
    quiet();
    pick(to ? session.id : null);
    setAsked(to);
  };
  const save = () => {
    const parsed = normalizeCallLinkInput(link);
    if (!parsed.ok) {
      setMessage(parsed.message);
      return;
    }
    const url = parsed.url;
    answers.send(session.id, () => attach.mutateAsync({ id: session.id, input: { video_url: url } }),
      { tone: 'ok', text: url.startsWith('tel:') ? 'Phone number saved. Your client can call it from their session.' : 'Call link saved. Your client can open it from their session.' },
      (err) => calendarErrorMessage(err, 'save the call link', 'coach', 'save_link'),
      // Closed meanwhile, the box opens with what was typed: the week in hand may not have the link yet.
      (n) => { if (n.tone === 'ok' && all.current) delete keyboard.drafts.current[session.id]; hear(n); });
  };
  const onCancel = () => {
    Alert.alert('Cancel this session?', 'Your client will be told. Calendar copies must be removed in the calendar app.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel session', style: 'destructive', onPress: () => {
        answers.send(session.id, () => cancel.mutateAsync({ id: session.id, input: { expected_start_at: session.start_at } }),
          { tone: 'ok', status: 'canceled', text: 'Session cancelled in TGP.' },
          (err) => calendarErrorMessage(err, 'cancel the session', 'coach', 'cancel'), hear);
      } },
    ]);
  };
  if (moving) {
    return (
      <MoveSession session={session} busy={busy} said={message ?? refused} live={message !== null} quiet={quiet} onKeep={() => turn(false)}
        send={(call, moved, refusal) => answers.send(session.id, call, moved, refusal, hear)}
        onTouch={() => { still.current = true; }} show={(part) => keyboard.show(part, true)} />
    );
  }
  return (
    <View ref={all} style={styles.stack}>
      <View ref={row} style={styles.stack}>
        <TextInput
          value={link} onChangeText={(text) => { keyboard.drafts.current[session.id] = text; setLink(text); }} autoCapitalize="none" autoCorrect={false} keyboardType="url"
          accessibilityLabel={`Call link or phone number for ${session.title}`} placeholder="https://your-call-link or +1 425 555 0100"
          placeholderTextColor={sc.textMuted} maxLength={2000}
          onFocus={() => { inUse.current = true; keyboard.inUse.current = row.current; keyboard.bring(); }}
          onBlur={() => { inUse.current = false; keyboard.inUse.current = null; }}
          style={[styles.linkInput, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgPrimary }]}
          testID={`coach-call-link-${session.id}`}
        />
        <PrimaryButton label="Save call link" accessibilityLabel={`Save call link for ${session.title}`} disabled={busy} onPress={save} testID={`coach-save-link-${session.id}`} />
      </View>
      {canMove(session) ? <OutlineButton label="Move session" accessibilityLabel={`Move ${session.title}`} disabled={busy} onPress={() => turn(true)} testID={`coach-move-session-${session.id}`} /> : null}
      <OutlineButton label="Cancel session" accessibilityLabel={`Cancel ${session.title}`} disabled={busy} onPress={onCancel} testID={`coach-cancel-session-${session.id}`} />
      {message ?? refused ? (
        // What the page heard, it has read aloud.
        <Text accessibilityLiveRegion={message ? 'polite' : 'none'} style={[typography.bodySmall, cardStyles.grey]} onLayout={() => {
          if (!keyboard.inUse.current) return;
          keyboard.inUse.current = all.current;
          keyboard.bring();
        }}>{message ?? refused}</Text>
      ) : null}
    </View>
  );
}

/** The door of the Calendar tab. The page asks for no navigator: `navigation` comes from its stack, the tests draw it without one. */
export default function CoachBookingInboxScreen({ navigation }: { navigation?: CalendarNavigation }) {
  const week = useShownWeek(navigation);
  return week.gone ? <BookingInbox navigation={navigation} /> : <CoachWeek week={week} navigation={navigation} />;
}

/** The coach's week with this page's own parts in it. */
function CoachWeek({ week, navigation }: { week: ShownWeek; navigation?: CalendarNavigation }) {
  const keyboard = useRowOverKeyboard();
  const answers = useAnswers(() => { keyboard.dragged.current = false; });
  const firstSteps = useFirstSteps(navigation);
  return (
    <WeekPage
      week={week} navigation={navigation} firstSteps={firstSteps} toTop={keyboard.toTop} onTheWay={answers.onTheWay}
      show={(block, how) => { if (!Keyboard.metrics() && !keyboard.still.current && !(how === true && keyboard.dragged.current)) keyboard.show(block, how === 'middle' ? how : true); }} // with the keyboard up the box in use goes first (bring)
      page={(top, onPull, body, pinned) => <CalendarPage keyboard={keyboard} top={top} pinned={pinned} onPull={onPull}>{body}</CalendarPage>}
      linkActions={(s, onAnswer, refused) => <CoachSessionActions key={s.id} session={s} keyboard={keyboard} answers={answers} onAnswer={onAnswer} refused={refused} inView={week.inView} />}
      outcomeActions={(s, onNotice, lead) => <SessionOutcomeActions session={s} answers={answers} onNotice={onNotice} lead={lead} />}
      endedCard={(s, children) => ( // day and start on one line, how long it was under it
        <SessionCard session={s} when={whenLine(s.start_at, Date.now())} line={`${Math.round((+new Date(s.end_at) - +new Date(s.start_at)) / 60_000)} min${DOT}${endedLine(s)}`} testID={`coach-ended-${s.id}`}>{children}</SessionCard>
      )}
      requests={(requests, onRefresh, inView, fresh) => (
        <RequestsSection requests={requests} onRefresh={onRefresh} heading={false} inView={inView} fresh={fresh}
          onSend={() => { keyboard.dragged.current = false; }} onAnswer={inView ? keyboard.show : undefined} />
      )}
    />
  );
}

const endedLine = (s: CoachingSession) => (s.client_name ? `Client: ${s.client_name}` : 'Client not named on this session');

/** The lists over all days: the whole tab for a server without the coach's calendar, and for who is not a coach. */
function BookingInbox({ navigation }: { navigation?: CalendarNavigation }) {
  const { colors, semanticColors: sc } = useTheme();
  const keyboard = useRowOverKeyboard();
  const requestsQ = useUpcomingSessionsByStatus(REQUESTED);
  const agendaQ = useUpcomingSessionsByStatus(CONFIRMED);
  const endedQ = useEndedSessionsByStatus(ENDED_OPEN);
  // Once: a list that could not be read counts as loading at every new read, and the page would throw the answers away.
  const isLoading = requestsQ.isLoading || (agendaQ.isLoading && agendaQ.errorUpdateCount === 0);
  const { isError, error } = requestsQ;
  const { refetch: readRequests } = requestsQ;
  const { refetch: readAgenda } = agendaQ;
  const { refetch: readEnded } = endedQ;
  const { block: firstSteps, mayCome, read: readSteps } = useFirstSteps(navigation);
  const refetch = useCallback(() => Promise.all([readRequests(), readAgenda(), readEnded(), readSteps()]), [readRequests, readAgenda, readEnded, readSteps]);
  // The tab stays mounted: out of view it lets the answers go, and it reads again when it comes back.
  const [inView, setInView] = useState(true);
  const [fresh, setFresh] = useState(true); // false from then until that read is over
  const [lists, setLists] = useState(false); // on this visit there was something in them: they stay, with every answer
  useEffect(() => {
    let left = false;
    const stop = [
      navigation?.addListener('blur', () => { left = true; setInView(false); setLists(false); }),
      navigation?.addListener('focus', () => {
        setInView(true);
        if (left) { setFresh(false); void refetch().finally(() => setFresh(true)); }
        left = false;
      }),
    ];
    return () => stop.forEach((off) => off?.());
  }, [navigation, refetch]);
  const [outcome, setOutcome] = useState<OutcomeNotice | null>(null);
  const answers = useAnswers();
  // Server-filtered pages; the status check stays as a guard for an older
  // backend that ignores the filter.
  const confirmed = useMemo<CoachingSession[]>(
    () =>
      (agendaQ.data?.pages ?? []).flat().filter(
        (s) => s.status === 'scheduled' || s.status === 'pending_provider',
      ),
    [agendaQ.data],
  );
  // Server-filtered (scope=past, status=scheduled); the end-time check keeps
  // an older backend that ignores the filter from listing upcoming sessions.
  const ended = useMemo<CoachingSession[]>(
    () =>
      (endedQ.data?.pages ?? []).flat().filter(
        (s) => s.status === 'scheduled' && Date.parse(s.end_at) <= Date.now(),
      ),
    [endedQ.data],
  );

  // The first steps stand alone while no list has a session or a failed read, and no empty card is drawn before them that then goes.
  const some = [requestsQ, agendaQ, endedQ].some((q) => q.isError || q.data?.pages.some((page) => page.length));
  if (some && inView && !lists) setLists(true);
  const alone = !some && !lists;

  if (isLoading || (alone && mayCome)) {
    return <CalendarPage keyboard={keyboard}><Loading label="Loading" /></CalendarPage>;
  }

  // QA-COACH-STATES-131: one calm error (words, forest Try again text action).
  const failed = isError ? (
    <WhiteCard>
      <QuietError
        layout="inline"
        message={calendarErrorMessage(error, 'load booking requests', 'coach')}
        onRetry={() => void refetch()}
        retrying={requestsQ.isFetching}
        testID="coach-requests-error"
      />
    </WhiteCard>
  ) : null;
  // What was read stays on the page, with every answer in its place. A later read that fails says so under the requests:
  // no card moves, neither then nor when a read works again.
  if (failed && !requestsQ.data) return <CalendarPage keyboard={keyboard}>{firstSteps}{failed}</CalendarPage>;
  if (firstSteps && alone) return <CalendarPage keyboard={keyboard}>{firstSteps}</CalendarPage>;

  const toneOf = (n: OutcomeNotice) => ({ color: n.tone === 'error' ? colors.error : sc.textPrimary });
  return (
    <CalendarPage keyboard={keyboard}>
      {firstSteps}
      <RequestsSection
        requests={requestsQ}
        onRefresh={() => void refetch()}
        heading
        inView={inView}
        fresh={fresh && requestsQ.isFetchedAfterMount}
        onSend={() => { keyboard.dragged.current = false; }}
        onAnswer={keyboard.show}
      />
      {failed}

      <SectionHead title="Upcoming sessions" />
      {agendaQ.isError ? (
        <WhiteCard>
          <QuietError
            layout="inline"
            message={calendarErrorMessage(agendaQ.error, 'load upcoming sessions', 'coach')}
            onRetry={() => void agendaQ.refetch()}
            retrying={agendaQ.isFetching}
            testID="coach-agenda-error"
          />
        </WhiteCard>
      ) : agendaQ.isLoading ? (
        <WhiteCard><QuietLoading label="Loading" rows={2} testID="coach-agenda-loading" /></WhiteCard>
      ) : confirmed.length === 0 ? (
        <NothingThere testID="coach-agenda-empty">No confirmed sessions coming up.</NothingThere>
      ) : (
        confirmed.map((s) => (navigation?.navigate ? (
          <SessionCard key={s.id} session={s} line={agendaLine(s, true)} testID={`coach-agenda-${s.id}`} onOpen={() => navigation.navigate?.('CoachSession', { sessionId: s.id })} />
        ) : (
          <SessionCard key={s.id} session={s} line={agendaLine(s)} testID={`coach-agenda-${s.id}`}>
            <CoachSessionActions session={s} keyboard={keyboard} answers={answers} />
          </SessionCard>
        )))
      )}
      {agendaQ.hasNextPage ? (
        <ShowMore label="Show more upcoming sessions" disabled={agendaQ.isFetchingNextPage} onPress={() => void agendaQ.fetchNextPage()} testID="coach-agenda-more" />
      ) : null}

      <SectionHead title="Past sessions" />
      <Text style={[typography.bodySmall, cardStyles.grey]}>
        {"Sessions that have ended. Record whether each one happened so your client's Calendar shows how it went."}
      </Text>
      {outcome ? (
        <Text accessibilityLiveRegion="polite" style={[typography.body, toneOf(outcome)]} testID="coach-outcome-message">
          {outcome.text}
        </Text>
      ) : null}
      {endedQ.isLoading ? (
        <WhiteCard><QuietLoading label="Loading past sessions" rows={2} testID="coach-ended-loading" /></WhiteCard>
      ) : endedQ.isError ? (
        <WhiteCard>
          <QuietError
            layout="inline"
            message={calendarErrorMessage(endedQ.error, 'load past sessions', 'coach')}
            onRetry={() => void endedQ.refetch()}
            retrying={endedQ.isFetching}
            testID="coach-ended-error"
          />
        </WhiteCard>
      ) : ended.length === 0 ? (
        <NothingThere testID="coach-ended-empty">No past sessions waiting for an outcome.</NothingThere>
      ) : (
        ended.map((s) => (
          <SessionCard key={s.id} session={s} line={endedLine(s)} testID={`coach-ended-${s.id}`}>
            <SessionOutcomeActions session={s} answers={answers} onNotice={setOutcome} />
          </SessionCard>
        ))
      )}
      {endedQ.hasNextPage ? (
        <ShowMore label="Show more past sessions" disabled={endedQ.isFetchingNextPage} onPress={() => void endedQ.fetchNextPage()} testID="coach-ended-more" />
      ) : null}
    </CalendarPage>
  );
}

/** Coach agenda status line; a missing call link is a clear next action. `door`: the link is added on the session's own page. */
export function agendaLine(s: CoachingSession, door = false): string {
  const who = s.client_name ? ` with ${s.client_name}` : '';
  const link = resolveCallLink(s.video_url);
  if (s.meeting_link_status === 'pending' || (s.meeting_link_status === undefined && !link)) {
    return `Confirmed${who}. No call link yet. ${door ? 'Open the session to add a call link or phone number.' : 'Add a call link or phone number below so your client can join.'}`;
  }
  if (s.status === 'pending_provider') return `Confirmed${who}. Call link is being prepared.`;
  if (link?.kind === 'phone') return `Confirmed${who}. Phone call on ${link.display}.`;
  return `Confirmed${who}. Call link ready.`;
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  pinned: { marginHorizontal: -layout.gutter, paddingHorizontal: layout.gutter, paddingBottom: 10, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  body: { paddingTop: spacing.lg, gap: spacing.md },
  stack: { gap: 10 },
  door: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  word: { minHeight: layout.touchMin, marginVertical: -11, justifyContent: 'center' }, // 44 to the finger, one line of 22 to the row
  wordPressed: { opacity: 0.5 },
  wordText: { fontFamily: voiceFaces.semibold, fontWeight: '600' },
  linkInput: { minHeight: layout.touchMin, borderWidth: 1, borderRadius: radius.input, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, ...typography.bodySmall }, // the whole hint fits at 390 and 375
});
