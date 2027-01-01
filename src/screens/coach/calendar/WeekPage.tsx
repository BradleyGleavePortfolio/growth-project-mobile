/**
 * COACH-WEEK-M: the coach's week, behind the Calendar tab (K5 Style C, C_week): the forest top with its tabs, today's
 * timeline, the requests that wait, the rest of the week and the past sessions without an answer. Another week stands as
 * one card. What a session offers (call link, cancel, outcome) are the page's own parts, handed in by
 * CoachBookingInboxScreen.tsx, so that no file imports in a circle. It asks for no navigator: the page is drawn without
 * one in tests, and `navigation` is the prop of its stack.
 * COACH-DAY-M: the tab Day shows one day of the same read (DayPage.tsx); which day, and the way to it, stand here.
 * COACH-MONTH-M: the tab Month has a read of its own (MonthPage.tsx); what a press in it does stands here.
 */
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CoachingSession, SchedulingSessionStatus } from '../../../api/schedulingApi';
import { calendarErrorMessage } from '../../../calendar/schedulingErrors';
import { useOpenSupport } from '../../../components/ai/useOpenSupport';
import { useEndedSessionsByStatus, usePastSessions, useUpcomingSessionsByStatus } from '../../../hooks/useCalendar';
import { calendarUnavailable, useCoachCalendar, useMarkInWeeks, useMoveInWeeks } from '../../../hooks/useCoachCalendar';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { forestBar } from '../../../navigation/forestBar';
import { WeekStands } from '../../../navigation/weekStands';
import { layout, radius, spacing, typography, voiceFaces, colors, gold } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { PrimaryButton, TextLink } from '../../../ui/buttons/PrimaryButton';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { QuietError, isConnectionFailure } from '../../../ui/states/QuietStates';
import { firstNameOrNull } from '../../../utils/userName';
import { Loading, Notice as GoldNote, mealStyles } from '../meals/mealUi';
import { CalendarDays, CalendarTabs, CalendarTop, type TopRing } from './CalendarTop';
import { CalendarTimeline, LETTER, PressRow, drawn, type TimelineRow } from './CalendarTimeline';
import type { FirstSteps } from '../CalendarFirstSteps';
import { DayPage, DayTop, type Acts } from './DayPage';
import { Facts, ShowMore, WhiteCard, cardStyles, notRefreshed } from './RequestCard';
import { MonthPage, useShownMonth } from './MonthPage';
import { dayOf } from './calendarDay';
import { monthLine, monthName } from './calendarMonth';
import { DOT, requestsLine } from './requestWords';
import {
  byStart, clock, clockOn, dayAt, dayName, holds, mondayOf, namesOf, numbersLine, numbersOf, ofToday, ofWeek, place, count,
  ringLabel, ringParts, sameDay, shortDay, spoken, todayWords, waitingWords, weekDays, weekRange, weekWords, type Placed,
} from './calendarWeek';

const REQUESTED: readonly SchedulingSessionStatus[] = ['requested'];
const CONFIRMED: readonly SchedulingSessionStatus[] = ['scheduled', 'pending_provider'];
const ENDED_OPEN: readonly SchedulingSessionStatus[] = ['scheduled'];
const TICK = 30_000;
const FURTHEST = 52; // weeks either way
/** `from` lies beyond the edge when the month opened that week: from there the way back is free, and none leads further. */
const inReach = (monday: Date, today: Date, from: Date) => Math.abs(+monday - +today) <= Math.max(+dayAt(today, FURTHEST * 7 + 1) - +today, Math.abs(+from - +today));
/** Ended and without its outcome; the server takes none for pending_provider. */
const unmarked = (p: Placed) => p.is === 'mark' && p.s.status === 'scheduled';
/** A press on it opens its call link and its buttons, or its outcome. */
const offers = (p: Placed) => p.is === 'coming' || p.is === 'now' || unmarked(p);
const GONE = 'No longer at this time.'; // true for a session that was cancelled and for one that was moved
const DAY = 54; // "Wed 28" in a row of the week card

/** What the page takes of its stack's navigation prop; without it the page draws the same and has no arrows. */
export interface CalendarNavigation {
  addListener(event: 'focus' | 'blur', heard: () => void): () => void;
  setOptions?(options: { headerLeft?: () => React.ReactNode }): void;
  getState?(): { routes: { name: string }[] } | undefined;
  navigate?(page: 'CoachAvailabilityEditor' | 'CoachAppointmentTypes' | 'CoachBookingOptions', params?: { coachId: string }): void;
  navigate?(page: 'CoachSession', params: { sessionId: string }): void;
}
/**
 * The answer to an outcome, to Cancel session, to Move session or to Save call link; `status` is what the server made of the session, absent
 * when it refused, moved it or only took a link. `moved`: the session at its new time; `aloud`: said instead of `text`.
 */
export interface OutcomeNotice { text: string; tone: 'ok' | 'error'; status?: 'completed' | 'no_show' | 'canceled'; moved?: CoachingSession; aloud?: string }
/** The last answer to each session, when it came, and what was pressed: the row's outcome, Save or Cancel session in its box, or a card under Past sessions. */
type Said = Record<string, { s: CoachingSession; n: OutcomeNotice; by: 'row' | 'link' | 'card'; at: number }>;

/** The week that stands: which one, its read, and the clock, which ticks while the page is in view. */
export function useShownWeek(navigation?: CalendarNavigation) {
  const [now, setNow] = useState(() => new Date());
  const [picked, setPicked] = useState<Date | null>(null); // null: the week that holds now, also after Sunday's midnight
  const [inView, setInView] = useState(true);
  const [gone, setGone] = useState(false);
  const [failed, setFailed] = useState<{ week: number; error: unknown } | null>(null);
  const thisMonday = mondayOf(now);
  const monday = picked ?? thisMonday;
  const read = useCoachCalendar(monday, !gone);
  const { data, error, isError, refetch } = read;
  if (!gone && calendarUnavailable(error)) setGone(true); // for as long as the page lives
  // A read that starts again without a saved week forgets why the last one failed. The card stays until there is a week.
  if (isError && !data && failed?.error !== error) setFailed({ week: +monday, error });
  // A week opened for a session of the month is read at once, however short ago it was read: the month may know more than the week in hand.
  const [visits, setVisits] = useState(0);
  useEffect(() => { if (visits) void refetch({ cancelRefetch: false }); }, [visits, refetch]);

  useEffect(() => {
    if (gone || !inView) return undefined;
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, TICK);
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') tick(); });
    return () => { clearInterval(timer); app.remove(); };
  }, [gone, inView]);
  useEffect(() => {
    if (gone || !navigation) return undefined;
    const back = navigation.addListener('focus', () => { setInView(true); setNow(new Date()); });
    const away = navigation.addListener('blur', () => setInView(false));
    return () => { back(); away(); };
  }, [gone, navigation]);

  return {
    gone, now, inView, monday, data, error, isError, refetch, isFetching: read.isFetching, readAt: read.dataUpdatedAt,
    failure: !data && failed?.week === +monday ? failed.error : null,
    isThis: +monday === +thisMonday,
    /** Whole weeks forward or back; 0 is this week again. */
    go: useCallback((weeks: number) => setPicked((at) => {
      const today = mondayOf(new Date());
      const to = weeks ? dayAt(at ?? today, weeks * 7) : today;
      return !inReach(to, today, at ?? today) ? at : +to === +today ? null : to;
    }), []),
    /** The week that holds this day, read anew. */
    open: useCallback((d: Date) => { setPicked(+mondayOf(d) === +mondayOf(new Date()) ? null : mondayOf(d)); setVisits((n) => n + 1); }, []),
  };
}
export type ShownWeek = ReturnType<typeof useShownWeek>;

/** The words of a tab's arrows; `end`: the one that leads no further. */
type Arrows = readonly [earlier: string, later: string, back: string, end?: number];
const MONTH = ['Previous month', 'Next month', 'Today'] as const;
const ARROWS: Record<Exclude<Tab, 'month'> | 'month-1' | 'month0' | 'month1', Arrows | null> = {
  day: ['Previous day', 'Next day', 'Today'], week: ['Previous week', 'Next week', 'This week'], 'month-1': [...MONTH, -1], month0: MONTH, month1: [...MONTH, 1], requests: null,
};
/** Earlier (-1) and later (1), and back to now (0), at the left of the bar, in the words of the tab that stands. */
function useArrows(navigation: CalendarNavigation | undefined, words: (typeof ARROWS)[keyof typeof ARROWS], go: (by: number) => void, isThis: boolean) {
  const { width, fontScale } = useWindowDimensions();
  const sign = width < 360 || fontScale > 1.3; // the bar holds six things: here the word has no room
  // Pushed onto another page (the old tab layout) the bar has Back at that place.
  const [first] = useState(() => navigation?.getState?.()?.routes[0]?.name === 'CoachBookingInbox');
  useLayoutEffect(() => {
    if (!navigation?.setOptions || !first || !words) return undefined;
    const [earlier, later, back, end] = words;
    const to = (by: number) => () => { void HapticService.selection(); go(by); };
    const arrow = (label: string, name: 'chevron-back' | 'chevron-forward', by: number) => (
      <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={by === end || undefined} onPress={to(by)} style={({ pressed }) => [styles.arrow, by === end && styles.still, pressed && mealStyles.pressed]}>
        <Ionicons name={name} size={24} color={forestBar.headerTintColor} />
      </Pressable>
    );
    navigation.setOptions({ headerLeft: () => (
      <View style={styles.arrows}>
        {arrow(earlier, 'chevron-back', -1)}
        {arrow(later, 'chevron-forward', 1)}
        {isThis ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel={back} onPress={to(0)} style={({ pressed }) => [sign ? styles.arrow : [mealStyles.tab, styles.back], pressed && mealStyles.pressed]}>
            {sign ? <Ionicons name="today-outline" size={22} color={forestBar.headerTintColor} />
              : <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[typography.bodyMd, { color: forestBar.headerTintColor }]}>{back}</Text>}
          </Pressable>
        )}
      </View>
    ) });
    return () => navigation.setOptions?.({ headerLeft: undefined });
  }, [navigation, first, words, isThis, go, sign]);
}

type Tab = 'day' | 'week' | 'month' | 'requests';
type Read = ReturnType<typeof useUpcomingSessionsByStatus>;
const rowsOf = (q: Read) => (q.data?.pages ?? []).flat();
const empty = (q: Read) => q.isSuccess && !rowsOf(q).length;

export interface WeekPageProps {
  week: ShownWeek;
  navigation?: CalendarNavigation;
  /** The page around it: the forest top, pulling down, its body, and what stays under the bar when the top scrolls away. */
  page: (top: React.ReactNode, onPull: () => Promise<unknown>, body: React.ReactNode, pinned?: React.ReactNode) => React.ReactElement;
  toTop: () => void;
  /** Brings an opened block into sight; the `answer` to an outcome only while the coach has not dragged the page on since the press; 'middle': where a day opens. */
  show: (block: View, answer?: boolean | 'middle') => void;
  /** Today's own parts: call link and cancel; the outcome as two buttons, or as the one word "Mark done" after `lead`; the card. */
  linkActions: (s: CoachingSession, onAnswer: (n: OutcomeNotice) => void, refused?: string) => React.ReactNode;
  outcomeActions: (s: CoachingSession, onNotice: (n: OutcomeNotice) => void, lead?: string) => React.ReactNode;
  /** Whether an answer to this session is on its way. */
  onTheWay: (id: string) => boolean;
  endedCard: (s: CoachingSession, children: React.ReactNode) => React.ReactNode;
  requests: (requests: Read, onRefresh: () => void, inView: boolean, fresh: boolean) => React.ReactNode;
  /** COACH-CALENDAR-FIRST-M: whether clients can book this coach, and the three first steps while they cannot, directly under the green top. */
  firstSteps: FirstSteps;
}

export function WeekPage({ week, navigation, page, toTop, show, linkActions, outcomeActions, onTheWay, endedCard, requests, firstSteps }: WeekPageProps) {
  const { colors: c } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const user = useCurrentUser();
  const isThere = useContext(WeekStands);
  useLayoutEffect(() => { isThere(true); return () => isThere(false); }, [isThere]);
  const [tab, setTab] = useState<Tab>('week');
  const [chosen, setChosen] = useState<Date | null>(null); // the day of the tab Day; null: today, also after midnight
  const [asked, setAsked] = useState(false); // once seen, the requests stay mounted: an answer under way still says how it ended
  const [lined, setLined] = useState(false); // on this visit to the tab the line under its title stood: it keeps its room, so no card moves
  const { now, inView, monday, data, isThis, failure } = week;
  const month = useShownMonth(now, tab === 'month' && inView);
  if (month.gone && tab === 'month') setTab('week'); // a server without the month
  const requestsQ = useUpcomingSessionsByStatus(REQUESTED);
  const endedQ = useEndedSessionsByStatus(ENDED_OPEN);
  const list = useMemo(() => place(data?.sessions ?? [], now), [data, now]);
  const waiting = useMemo(() => place(rowsOf(requestsQ), now).filter((p) => p.is === 'request'), [requestsQ.data, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const inWeek = ofWeek(list, monday);
  // The first week: only when the app knows that there never was a session.
  const maybeFirst = isThis && !!data && !list.length && empty(requestsQ);
  const confirmedQ = useUpcomingSessionsByStatus(CONFIRMED, maybeFirst);
  const pastQ = usePastSessions(maybeFirst);
  const first = maybeFirst && empty(confirmedQ) && empty(pastQ);
  // Until that and whether clients can book is known an empty week claims nothing: the pale ring holds the place, so that the page does not jump twice.
  const unsure = isThis && !!data && !list.length && (requestsQ.isPending || (maybeFirst && (confirmedQ.isPending || pastQ.isPending)) || (first && firstSteps.waiting));

  // A PRESS ON A SESSION, in one place: the row opens under itself, one at a time. `answer`: it was cancelled or moved here, and
  // the row stays where it stood to say so; `moved`: the start it was moved to, and where the page shows that one, its row there says so.
  // `visit`: it was pressed in the month, which knows less of it than its week.
  // COACH-SESSION-C-M: in the app a press opens the session's own page ; only where no stack stands around this page the row opens.
  const toSession = navigation?.navigate && ((p: Placed) => navigation.navigate?.('CoachSession', { sessionId: p.s.id }));
  const [open, setOpen] = useState<{ p: Placed; at: number; answer?: string; moved?: number; visit?: boolean } | null>(null);
  const seek = useRef<string | null>(null); // the session pressed in the month, until its row has been brought into sight
  const press = (p: Placed) => { seek.current = null; setOpen((row) => (row && !row.moved && row.p.s.id === p.s.id ? null : { p, at: Date.now() })); }; // a moved row that shows as a button stands closed
  // That answer goes for good once a new week in hand has the session at another time, or no more: it was moved again, by either side, or
  // cancelled. Of a time in another week it knows nothing. Only as the week changes: the answer comes before the week in hand has it.
  useLayoutEffect(() => {
    setOpen((row) => {
      if (!row?.moved) return row;
      const there = list.find((p) => p.s.id === row.p.s.id);
      return (there ? +there.start === row.moved : row.moved < +monday || row.moved >= +dayAt(monday, 7)) ? row : null;
    });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Heard here and kept until the page is out of view, so no refusal is lost when the coach has moved on in the page.
  const [said, setSaid] = useState<Said>({});
  const news = useRef(false); // an answer came while this tab and this week stand: only then it brings itself into sight
  const bring: WeekPageProps['show'] = (block, answer) => { if (answer !== true || news.current) show(block, answer); };
  const mark = useMarkInWeeks();
  const moveInWeeks = useMoveInWeeks();
  const heard = (s: CoachingSession, n: OutcomeNotice, by: Said[string]['by']) => {
    // A link that was taken is told in its own box alone, a move where the session stands; what was refused before it is over.
    if (!n.status && n.tone === 'ok') setSaid(({ [s.id]: _over, ...rest }) => rest);
    else setSaid((all) => ({ ...all, [s.id]: { s, n, by, at: Date.now() } }));
    if (!n.status && !n.moved && n.tone === 'ok') return;
    AccessibilityInfo.announceForAccessibility(n.aloud ?? n.text);
    news.current = true;
    if (n.tone === 'error') { void HapticService.error(); return; }
    void HapticService.success();
    if (n.status) mark(s.id, n.status);
    if (n.moved) moveInWeeks(n.moved);
    setOpen((row) => (row?.p.s.id === s.id ? null : row));
  };

  /** The page from its top, with nothing open. */
  const anew = useCallback(() => { setOpen(null); news.current = false; seek.current = null; toTop(); }, [toTop]);
  const leave = () => { anew(); setLined(false); };
  const change = (to: Tab) => { leave(); setTab(to); if (to === 'requests') setAsked(true); };
  const { go } = week;
  const travel = useCallback((weeks: number) => { anew(); go(weeks); }, [go, anew]);
  // The day chosen last while its week stands, else today, else that Monday.
  const day = chosen && +mondayOf(chosen) === +monday ? chosen : isThis ? dayAt(now) : monday;
  const at = +day;
  const toDay = (to: Date) => { if (tab === 'day' && +to === at) return; setChosen(sameDay(to, now) ? null : to); change('day'); };
  /** A day on or back, over the end of a week too; 0: today. */
  const step = useCallback((by: number) => {
    const [from, today] = [new Date(at), new Date()];
    const to = dayAt(by ? from : today, by);
    const turns = +mondayOf(to) !== +mondayOf(from);
    if (turns && !inReach(mondayOf(to), mondayOf(today), mondayOf(from))) return;
    setChosen(sameDay(to, today) ? null : to);
    if (turns) travel(by);
    else anew();
  }, [at, travel, anew]);
  const { turn: turnMonth } = month;
  const turn = useCallback((months: number) => { toTop(); turnMonth(months); }, [turnMonth, toTop]);
  useArrows(navigation, ARROWS[tab === 'month' ? `month${month.end}` as const : tab], { day: step, week: travel, month: turn, requests: travel }[tab], tab === 'day' ? sameDay(day, now) : tab === 'month' ? month.isThis : isThis);
  const readAll = () => Promise.all([week.refetch(), requestsQ.refetch(), endedQ.refetch(), firstSteps.read(first), tab === 'month' ? month.refetch({ cancelRefetch: false }) : null]); // back in view the month has begun to read by itself
  // Day shows one day alone: there a session that was moved to another day has gone as well. On Week its row moves.
  const stands = (p: Placed) => p.s.id === open?.p.s.id && (tab === 'week' || +p.start === +open.p.start || sameDay(p.start, day));
  // A session pressed in the month stands in its week as the month has it, with nothing to press, until the week in hand holds it (`lacks`).
  // Once a read that ended after the press has it, it is as one that was pressed here.
  const found = open?.visit ? list.find(stands) : undefined;
  if (open && found && week.readAt >= open.at) setOpen(offers(found) ? { p: found, at: open.at } : null);
  const lacks = !!open?.visit && !!data && !found;
  // The tab stays mounted: back in view it reads again. `fresh` is false from the moment it is left until that read is over.
  const away = useRef(false);
  const [fresh, setFresh] = useState(true);
  useEffect(() => {
    // Out of view the answers go; a row that stands open stays, for a half typed link.
    if (!inView) { away.current = true; setFresh(false); setLined(false); setSaid({}); setOpen((row) => (row?.answer ? null : row)); }
    if (!inView || !away.current) return undefined;
    let here = true;
    void readAll().finally(() => { if (here) setFresh(true); });
    return () => { here = false; };
  }, [inView]); // eslint-disable-line react-hooks/exhaustive-deps

  const known = !!requestsQ.data && !requestsQ.isError;
  const more = known && requestsQ.hasNextPage;
  const tabs = (
    <CalendarTabs value={tab} onChange={change}
      tabs={[['day', 'Day'], ['week', 'Week'], ...(month.gone ? [] : [['month', 'Month'] as [Tab, string]]), ['requests', known && waiting.length ? `Requests ${waiting.length}${more ? '+' : ''}` : 'Requests']]} />
  );
  const answering = asked ? (
    <View style={[styles.section, tab !== 'requests' && styles.away]}>
      {requestsQ.data ? requests(requestsQ, () => void readAll(), inView && tab === 'requests', fresh && requestsQ.isFetchedAfterMount)
        : requestsQ.isError ? null : <Loading label="Loading" />}
      <Failed read={requestsQ} task="load booking requests" testID="coach-requests-error" />
    </View>
  ) : null;
  if (tab === 'requests') {
    const line = requestsLine(waiting.map((p) => p.s), !!requestsQ.hasNextPage, +now) ?? (lined ? ' ' : null);
    if (line && inView && !lined) setLined(true);
    return page(<CalendarTop title="Requests" sub={line && requestsQ.isRefetchError ? notRefreshed(line) : line}>{tabs}</CalendarTop>, readAll, <>{answering}</>);
  }
  if (tab === 'month') {
    // A PRESS ON A SESSION OF THE MONTH, in one place: the tab Week on its week, with its row in sight, open when that offers something. That
    // tab shows this week from today on, so one of the days before stands on the tab Day.
    const visit = (p: Placed) => {
      const before = p.is !== 'now' && p.start < dayAt(now) && +mondayOf(p.start) === +mondayOf(now);
      if (before) setChosen(dayAt(p.start));
      change(before ? 'day' : 'week');
      week.open(p.start);
      seek.current = p.s.id;
      setOpen({ p, at: Date.now(), visit: true });
    };
    const name = monthName(month.first, now);
    const note = month.data ? month.isError ? isConnectionFailure(month.error) ? (
      <GoldNote icon="cloud-offline-outline">{`You\u2019re offline. This is your month as of ${clockOn(new Date(month.readAt), now)}.`}</GoldNote>
    ) : <Failed read={month} task="load your month" testID="calendar-stale" /> : null
      : month.failure ? <WeekFailed title="Your month did not load." error={month.failure} onRetry={() => void month.refetch()} retrying={month.isFetching} /> : <Loading label="Loading your month" />;
    return page(( // as wide for every month as the longest one with its year: the grid under it never moves
      <CalendarTop title={name} letter={252 / name.length} sub={month.data ? monthLine(month.days) : ' '}>{tabs}</CalendarTop>
    ), readAll, (
      <>
        {answering}
        <MonthPage month={month} now={now} note={note} failed={!month.data && !!month.failure} waiting={waiting} onSession={toSession ?? visit} onRequest={() => change('requests')} show={show} />
      </>
    ));
  }

  const days = weekDays(data ? inWeek : null, monday, now);
  const pinned = tab === 'day' ? <><CalendarDays days={days} chosen={day} onDay={toDay} />{tabs}</> : undefined;
  const numbers = numbersOf(inWeek);
  const range = weekRange(monday);
  const name = firstNameOrNull(user?.name, user?.email);
  const ring: TopRing | null = first ? { segments: ['missed'], label: 'No sessions yet', small: firstSteps.bookable ? 'Your first booking lands here' : 'No sessions yet' }
    : numbers.all ? {
      segments: ringParts(numbers), label: ringLabel(numbers, isThis ? 'This week' : range), big: String(numbers.come || numbers.done),
      small: numbers.come ? 'to come' : 'done', event: `calendar ${+monday}`,
    } : null;
  const top = (
    <CalendarTop title={name ? `${name}\u2019s week` : 'Your week'} line={numbersLine(numbers)} ring={failure ? null : !data || unsure ? 'waiting' : ring}
      sub={data && !unsure ? `${range}${DOT}${numbers.all ? count(numbers.all, 'session') : first ? 'no sessions yet' : 'no sessions'}` : range}
      days={days} onDay={toDay}>{tabs}</CalendarTop>
  );
  if (!data) {
    return page(pinned ? <DayTop day={day} facts={null} /> : top, readAll, <>{answering}{failure ? <WeekFailed error={failure} onRetry={() => void week.refetch()} retrying={week.isFetching} /> : <Loading label="Loading your week" />}</>, pinned);
  }

  // A row that stands open, or says that it was cancelled or moved, stays when a new answer leaves its session out. `out`: cancelled
  // or moved away here, or gone, which only a read that ended after the press can tell. It is not next, not counted, and has no clock.
  const kept = open && !list.some(stands) ? place([open.p.s], now) : [];
  const stood = open?.moved && !kept.length ? null : open; // moved to a time that is shown as well: it stands there
  const out = stood && (stood.answer || (kept.length && week.readAt >= stood.at && !onTheWay(stood.p.s.id))) ? stood.p.s.id : null;
  const rows = [...list, ...kept.map((p): Placed => (out ? { ...p, is: 'coming' } : p))].sort(byStart);
  const today = isThis ? ofToday(rows, now) : [];
  const card = isThis ? rows.filter((p) => p.start >= dayAt(now, 1) && p.start < dayAt(monday, 7)) : ofWeek(rows, monday);
  const nameOf = namesOf(rows);
  /** What a press does, what stands under the row, and its second button. */
  const acts = (p: Placed, lead = ''): Acts => {
    const { id } = p.s;
    const bare = lacks && open?.p.s.id === id;
    const row = stood?.p.s.id === id && !bare ? stood : null;
    const over = unmarked(p) && !bare;
    // A row opened with its call link keeps it, also when the session ends or goes meanwhile: a half typed link is not lost.
    const link = row ? row.p.is === 'coming' || row.p.is === 'now' : !over;
    const mine = row && (row.answer || link || over) ? row : null; // one opened for its outcome closes once that is recorded
    const opens = !bare && (offers(p) || !!mine);
    const here = !stood && open?.p.s.id === id && +p.start === open.moved ? open.answer : null; // its new place, once the week in hand has it there: the row says from where, this under it where to
    const why = said[id] && !said[id].n.status ? said[id] : null;
    const box = !mine || mine.answer ? null : link ? linkActions(p.s, (n) => {
      heard(p.s, n, 'link');
      if (n.status || n.moved) setOpen((other) => other ?? { p, at: 0, answer: n.text, moved: n.moved && Date.parse(n.moved.start_at) }); // the row stays where it stood to say so
    }, why?.by === 'link' ? why.n.text : undefined) : outcomeActions(p.s, (n) => heard(p.s, n, 'row'));
    // What was refused in the box is said in it. Under the row a refusal stands only while the session still waits for its
    // answer: not once it has its outcome, or has gone.
    const under = why && id !== out && p.is !== 'done' && p.is !== 'missed' && !(box && link && why.by === 'link') ? why.n.text : null;
    return {
      label: '', testID: `calendar-row-${id}`, answer: mine?.answer ?? (id === out ? GONE : undefined), refused: why?.at,
      // The row pressed in the month comes into sight when it first stands here, and once more with what it opens.
      onStand: (whole) => { if (seek.current === id) { show(whole); if (!box && !bare) seek.current = null; } },
      onGrow: (block, whole) => {
        const sought = seek.current === id;
        if (sought) seek.current = null;
        bring(((here || sought) && whole) || block, !mine);
      },
      onPress: mine?.answer ? undefined : p.is === 'request' ? () => change('requests') : toSession ? () => toSession(p) : opens ? () => press(p) : undefined,
      expanded: !toSession && opens && !mine?.answer ? !!mine : undefined,
      action: over && !(mine && !link) ? outcomeActions(p.s, (n) => heard(p.s, n, 'row'), lead) : null,
      below: under || box || here ? (
        <View style={styles.below}>
          {under ? <Text style={[typography.bodySmall, { color: c.error }]} testID="calendar-refused">{under}</Text> : null}
          {box ? <WhiteCard testID="calendar-open">{box}</WhiteCard> : null}
          {here ? <Text style={[typography.bodySmall, cardStyles.grey]}>{here}</Text> : null}
        </View>
      ) : null,
    };
  };
  const nextId = today.find((p) => p.is === 'coming' && p.s.id !== out)?.s.id;
  const busyNow = today.some((p) => p.is === 'now' && p.s.id !== out);
  // A read that failed over a week in hand says so over it, on both tabs.
  const stale = week.isError ? isConnectionFailure(week.error) ? (
    <GoldNote icon="cloud-offline-outline">
      {`You\u2019re offline. This is your week as of ${clockOn(new Date(week.readAt), now)}. Moves, cancels and answers wait until you\u2019re back online.`}
    </GoldNote>
  ) : <Failed read={week} task="load your week" testID="calendar-stale" /> : null;
  if (pinned) {
    const d = dayOf(data, rows, day, now, out);
    const forest = today.find((p) => p.is === 'now' && p.s.id !== out)?.s.id ?? nextId;
    return page(<DayTop day={day} facts={d.facts} />, readAll, (
      <>
        {answering}
        {stale}
        <DayPage d={d} now={now} next={nextId} forest={forest} out={out} nameOf={nameOf} acts={acts} show={bring} />
      </>
    ), pinned);
  }
  const timeline: TimelineRow[] = today.map((p) => {
    const { answer, refused: _at, ...act } = acts(p, width / fontScale < 185 ? '' : DOT.trimStart()); // under that "Mark done" stands on a line of its own
    const words = todayWords(p, nameOf(p.s), p.s.id === nextId, now);
    return {
      ...act, id: p.s.id, time: clock(p.start), title: words.title, moved: answer ? null : words.moved, line: answer ?? words.line, label: answer ? spoken(words.title, answer) : words.label,
      mark: p.is === 'request' ? 'request' : p.is === 'missed' ? 'missed' : p.is === 'done' || p.is === 'mark' ? 'check'
        : (p.is === 'now' && p.s.id !== out) || (!busyNow && p.s.id === nextId) ? 'next' : 'later',
    };
  });

  // The first steps stand alone while there is nothing else to say: no empty Today under them, and none before them that then goes.
  const alone = isThis && (!!firstSteps.block || firstSteps.mayCome) && !rows.length && !waiting.length && !requestsQ.isError && !endedQ.isError && !rowsOf(endedQ).length && !Object.keys(said).length;
  return page(top, readAll, (
    <>
      {answering}
      {isThis ? firstSteps.block : null}
      {stale}
      {alone ? (firstSteps.block ? null : <Loading label="Loading your week" />) : isThis ? (
        <>
          <View style={styles.heads}>
            <Eyebrow>{`Today${width / fontScale < 165 ? '\n' : DOT}${dayName(now)}`}</Eyebrow>
            <Facts line={holds(today.filter((p) => p.s.id !== out))} letter={6.6} style={[typography.bodySmall, cardStyles.grey]} />
          </View>
          {timeline.length ? <CalendarTimeline rows={timeline} testID="calendar-today" />
            : <Text style={[typography.body, cardStyles.grey]}>No sessions today.</Text>}
          {requestsQ.isError ? <Failed read={requestsQ} task="load booking requests" testID="coach-requests-error" /> : waiting.length ? <WaitingCard words={waitingWords(waiting, !!more, nameOf, now)} onPress={() => change('requests')} /> : null}
          {card.length ? <Eyebrow>Rest of the week</Eyebrow> : null}
        </>
      ) : card.length ? null : <Text style={[typography.body, cardStyles.grey]}>{`No sessions from ${range}.`}</Text>}
      {card.length ? <WeekCard list={card} acts={acts} nameOf={nameOf} now={now} /> : null}
      {isThis ? (
        <PastSessions read={endedQ} shown={today} said={said} now={now} card={endedCard} show={bring}
          actions={(s) => outcomeActions(s, (n) => heard(s, n, 'card'))} />
      ) : null}
    </>
  ));
}

const FAILED = ['Your week didn\u2019t load.', 'Your sessions are safe. Try again in a moment.'] as const;

const Eyebrow = ({ children }: { children: string }) => <Text accessibilityRole="header" style={[typography.eyebrow, styles.eyebrow, cardStyles.grey]}>{children}</Text>;

/** One calm line with Try again where a read of this page failed. */
function Failed({ read, task, testID }: { read: Pick<Read, 'isError' | 'error' | 'isFetching'> & { refetch: () => Promise<unknown> }; task: string; testID: string }) {
  if (!read.isError) return null;
  return (
    <WhiteCard>
      <QuietError layout="inline" message={calendarErrorMessage(read.error, task, 'coach')} onRetry={() => void read.refetch()} retrying={read.isFetching} testID={testID} />
    </WhiteCard>
  );
}

/** One white card, a row per session and request; the day stands at the first row of each day. */
function WeekCard({ list, acts, nameOf, now }: { list: Placed[]; acts: (p: Placed) => Acts;
  nameOf: (s: CoachingSession) => string; now: Date }) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  // Under 250 pt a row (as words measure at 100 percent) day and time stand over the words, not beside them.
  const stacked = (width - 2 * (layout.gutter + spacing.lg)) / fontScale < 250;
  const beside = 2 * spacing.lg + (stacked ? 0 : (DAY + 66) * fontScale + 2 * spacing.sm); // "10:00 AM" in the serif is 66 wide
  return (
    <View style={[mealStyles.card, styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]} testID="calendar-week-card">
      {list.map((p, i) => {
        const { answer, action, refused: _at, ...act } = acts(p);
        const words = weekWords(p, nameOf(p.s), now);
        const line = answer ?? words.line;
        const day = <Text style={[typography.bodySmall, styles.clock, cardStyles.grey, stacked ? null : { width: DAY * fontScale }]}>
          {i && sameDay(list[i - 1].start, p.start) ? '' : `${shortDay(p.start)} ${p.start.getDate()}`}</Text>;
        const title = <Facts line={words.title} letter={LETTER} beside={beside} style={[typography.body, styles.clock, { color: p.is === 'request' ? sc.data.peakInk : sc.textPrimary }]} />;
        const time = <Text style={[typography.h3, styles.time, { color: sc.textPrimary }]}>{clock(p.start)}</Text>;
        const end = p.is === 'done' ? 'Done' : p.is === 'missed' ? 'Missed' : null;
        return (
          <View key={p.s.id} style={[styles.weekRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: sc.border }]}>
            <PressRow {...act} label={answer ? spoken(words.title, answer) : words.label} style={stacked ? styles.stacked : styles.columns}>
              {stacked ? <View {...drawn} style={styles.over}>{day}{time}</View> : <View {...drawn}>{day}</View>}
              <View {...drawn} style={stacked ? null : styles.words}>
                {title}
                {line ? <Facts line={line} letter={6.3} beside={beside} style={[typography.bodySmall, cardStyles.grey]} /> : null}
              </View>
              <View pointerEvents="box-none" style={stacked ? null : styles.end}>
                {stacked ? null : <View {...drawn}>{time}</View>}
                {end && !answer ? <View {...drawn}><Text style={[typography.bodySmall, cardStyles.grey]}>{end}</Text></View> : null}
                {action}
              </View>
            </PressRow>
          </View>
        );
      })}
    </View>
  );
}

/** How many wait, on pale gold: one button that opens the requests. */
function WaitingCard({ words: [lead, closes], onPress }: { words: [string, string | null]; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={closes ? `${lead} ${closes}`.replace(/\u00A0/g, ' ') : lead} onPress={onPress} testID="calendar-waiting"
      style={({ pressed }) => [mealStyles.notice, styles.waiting, { backgroundColor: colors.warningBg, borderColor: gold[200] }, pressed && mealStyles.pressed]}>
      <Ionicons name="time-outline" size={20} color={colors.warningInk} />
      <Text style={[typography.bodySmall, mealStyles.fill, { color: colors.ink }]}>
        <Text style={{ fontFamily: voiceFaces.semibold }}>{lead}</Text>{closes ? ` ${closes}` : null}
      </Text>
      <Ionicons name="chevron-forward" size={18} color={colors.warningInk} />
    </Pressable>
  );
}

/** Words that come under the button that was pressed: brought into sight when they stand there, and when they grow. */
function Answer({ show, children }: { show: WeekPageProps['show']; children: React.ReactNode }) {
  const box = useRef<View>(null);
  return <View ref={box} onLayout={() => { if (box.current) show(box.current, true); }}>{children}</View>;
}

/** Every ended session without an answer that is not in today's timeline. One that was answered or refused here stays, with the words in its card. */
function PastSessions({ read, shown, said, now, card, show, actions }: { read: Read; shown: Placed[]; said: Said; now: Date; card: WeekPageProps['endedCard']; show: WeekPageProps['show'];
  actions: (s: CoachingSession) => React.ReactNode }) {
  const { colors: c, semanticColors: sc } = useTheme();
  const open = rowsOf(read).filter((s) => s.status === 'scheduled' && +new Date(s.end_at) <= +now && !shown.some((p) => p.s.id === s.id));
  const kept = Object.values(said).filter(({ s, by }) => by === 'card' && !open.some((o) => o.id === s.id)).map(({ s }) => s);
  const list = [...open, ...kept].sort((a, b) => +new Date(b.start_at) - +new Date(a.start_at));
  if (!list.length && !read.isError) return null;
  return (
    <>
      <Eyebrow>Past sessions</Eyebrow>
      <Text style={[typography.bodySmall, cardStyles.grey]}>
        {"Sessions that have ended. Record whether each one happened so your client's Calendar shows how it went."}
      </Text>
      <Failed read={read} task="load past sessions" testID="coach-ended-error" />
      {list.map((s) => {
        const n = said[s.id]?.n;
        return (
          <React.Fragment key={s.id}>
            {card(s, (
              <>
                {n?.status || kept.includes(s) ? null : actions(s)}
                {n ? <Answer show={show}><Text style={[typography.bodySmall, { color: n.tone === 'error' ? c.error : sc.textPrimary }]} testID="coach-outcome-message">{n.text}</Text></Answer> : null}
              </>
            ))}
          </React.Fragment>
        );
      })}
      {read.hasNextPage ? <ShowMore label="Show more past sessions" disabled={read.isFetchingNextPage} onPress={() => void read.fetchNextPage()} testID="coach-ended-more" /> : null}
    </>
  );
}

/** C_error. Not LoadFailed of mealUi.tsx: that one asks for a navigator. */
function WeekFailed({ title = FAILED[0], error, onRetry, retrying }: { title?: string; error: unknown; onRetry: () => void; retrying: boolean }) {
  const { semanticColors: sc } = useTheme();
  const support = useOpenSupport();
  useEffect(() => { void HapticService.error(); }, []);
  return (
    <View accessibilityRole="alert" style={[mealStyles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]} testID="calendar-failed">
      <Text style={[mealStyles.cardTitle, { color: sc.textPrimary }]}>{title}</Text>
      <Text style={[typography.body, cardStyles.grey]}>{isConnectionFailure(error) ? 'Your sessions are safe. Check your connection and try again.' : FAILED[1]}</Text>
      <PrimaryButton label="Try again" icon="refresh" onPress={onRetry} loading={retrying} />
      {support ? <TextLink label="Contact support" tone="accent" underline={false} onPress={() => { support(); }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  arrows: { flexDirection: 'row', alignItems: 'center', marginLeft: -spacing.sm },
  arrow: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  still: { opacity: 0.35 },
  back: { justifyContent: 'center', paddingHorizontal: spacing.xs },
  heads: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md },
  eyebrow: { fontFamily: voiceFaces.semibold, letterSpacing: 1.1, lineHeight: 22 },
  section: { gap: spacing.md },
  away: { display: 'none' },
  below: { paddingBottom: spacing.lg, gap: spacing.sm },
  card: { padding: 0, gap: 0 },
  weekRow: { paddingHorizontal: spacing.lg },
  columns: { flexDirection: 'row', gap: spacing.sm, minHeight: 56, paddingVertical: spacing.lg },
  stacked: { paddingVertical: spacing.md },
  over: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.sm }, // the hour goes under the day where both have no room
  words: { flex: 1 },
  end: { alignItems: 'flex-end' },
  clock: { lineHeight: 24 },
  time: { fontSize: 17, lineHeight: 24, letterSpacing: 0, fontVariant: ['lining-nums'] },
  waiting: { alignItems: 'center', borderRadius: radius.card, marginTop: spacing.xs },
});
