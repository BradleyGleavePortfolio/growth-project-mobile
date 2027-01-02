/**
 * CalendarBookScreen — S-SCHED pick an open time and book (or move) a session.
 *
 * Slots come from the server (open-slots honours time off, booked sessions,
 * the appointment type length and the coach time zone). They are shown in
 * the client's time zone, with the coach's clock when it differs.
 *
 * Auto-approve types are confirmed instantly; others read "Requested,
 * waiting for your coach". One tap books once: the submit is locked while a
 * request is in flight. A slot taken by someone else a moment earlier
 * returns 409 and the list refreshes.
 *
 * `welcome: true` preselects the coach's welcome type from the persistent
 * server marker (my-coaches `welcome`, SessionType.is_welcome); the day-1
 * seed name is only a fallback for an older backend. When the welcome call
 * is already booked or done, the screen says so (and satisfies the tutorial
 * step) instead of offering a second booking.
 * No open times provides a refresh and a working coach-message action.
 *
 * BOOK-PICK-M: opened without a type (the week calendar's "Book a session")
 * the page is a choice first (CalendarBookChoice). A tap opens the times of
 * that type as the next page, so Back leads to the choice. One type only
 * opens at once. A type that is gone says so, with the choice under it. The
 * list is read again at each opening and each return to the page, so it never
 * says that nothing is open from an old list. A return reads the coaches again
 * too: they hold the welcome mark. A coach's welcome type, picked or the only
 * one, takes the welcome road below. The type a client sent stays on the page
 * until the answer is in, whatever the newest list says: one wish, one request.
 *
 * U-04-2: open times load 14 days at a time (the server's range cap). Show
 * later times / Show earlier times step through the coach's booking window
 * (booking_window_days on the open-slots reply); an older backend that does
 * not send it keeps the first 14 days only.
 *
 * The look is C4 Style C (BOOK-C-M; planning/MOCKUP3/C4/style-c, C_book,
 * C_confirm, C_booked): the forest masthead, the session type on a gold-edged
 * card, the days with their time buttons, the chosen time on a pinned sheet and
 * the full booked page. Paging, refresh, messages, device-calendar copies and
 * session-detail routes remain available. Missing links are facts, not promises.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, Pressable } from 'react-native';
import { CommonActions, usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import {
  resolveClientTimezone,
  schedulingErrorCode,
  schedulingErrorStatus,
  type CoachingSession,
  type SessionType,
} from '../../../api/schedulingApi';
import { OPEN_SLOTS_RANGE_DAYS, useBookableTypesOf, useMyCoaches, useOpenSlots } from '../../../hooks/useCalendar';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { useRequestSession, useRescheduleSession, useSession } from '../../../hooks/useScheduling';
import { bookAheadLine, changeRuleFor } from '../../../calendar/bookingRules';
import {
  coachTimeLabel,
  formatDayLabel,
  formatRange,
  formatTime,
  formatWhen,
  groupSlotsByDay,
  nowToMinuteIso,
  zoneAbbrev,
  type Slot,
} from '../../../calendar/calendarTime';
import { addSessionToPhoneCalendar, phoneCalendarResultMessage } from '../../../calendar/phoneCalendar';
import { bookingOutcomeUncertain, calendarErrorMessage, shouldRefreshSlots } from '../../../calendar/schedulingErrors';
import { emitTutorialSignal } from '../../../tutorial/tutorialEvents';
import type { CalendarStackParamList } from '../../../navigation/calendarRoutes';
import { spacing } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui';
import { StyleCLoadingLines } from '../../../ui/layout/StyleCPage';
import { CalendarBookChoice, TYPE_GONE } from './CalendarBookChoice';
import { useOpenMessages } from './CalendarHomeScreen';
import { coachWords } from './calendarUi';
import {
  BookedCard, CalendarPage, ConfirmSheet, DayAndTime, DayLine, FailedNote, FootNote, GoldCard, MastNote, NoteBox, PageText, QuietEmpty,
  SecondTapCover, SideAction, SmallLine, TypeCard, useTimeLook,
} from './calendarStyleC';
import { WEEK_COPY } from './calendarWeekCopy';
import { atStart } from '../../../utils/userName';

type Props = NativeStackScreenProps<CalendarStackParamList, 'CalendarBook'>;

export function bookingErrorMessage(err: unknown): string {
  return calendarErrorMessage(err, 'confirm the booking');
}

/** Repeated after every move: phone-calendar copies never update themselves. */
export const MOVED_PHONE_COPY_NOTE =
  'If you copied this session to your phone calendar, update that copy in your calendar app.';

export function bookedMessage(session: CoachingSession, coachName: string, moved: boolean): string {
  const copyNote = moved ? ` ${MOVED_PHONE_COPY_NOTE}` : '';
  if (session.status === 'requested') {
    return `Requested, waiting for your coach. Check Calendar for ${coachName}'s response.${copyNote}`;
  }
  if (session.status === 'pending_provider') return `Your time is reserved. The call link is being prepared. Open Calendar to check its status.${copyNote}`;
  const base = moved ? `Moved. ${atStart(coachName)} has the new time.` : `Booked. ${atStart(coachName)} will see it in the booking inbox.`;
  const linkNote = session.meeting_link_status === 'pending' ? ' Call link not added yet.' : '';
  return `${base}${linkNote}${copyNote}`;
}

/**
 * S-SCHED-3 (C-325-4 / backend C-634-4): moving a confirmed session of a type
 * that needs approval sends it back as a request and gives up the current
 * time. Say so before the client picks a new time.
 */
export function moveNeedsApprovalWarning(
  moving: CoachingSession | undefined,
  autoApprove: boolean | undefined,
  coachName: string,
): string | null {
  if (!moving || moving.status !== 'scheduled') return null;
  const needsApproval = autoApprove === false || moving.session_type?.auto_approve === false;
  if (!needsApproval) return null;
  return `This session is confirmed. Moving it sends the new time to ${coachName} for approval and gives up your current time. If ${coachName} declines, you will need to pick another time.`;
}

const typeRefused = (err: unknown) => schedulingErrorCode(err) === 'SESSION_TYPE_UNAVAILABLE';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A return to the page this soon after the last one reads nothing again (a tab tapped to and fro). */
const RETURN_GAP_MS = 2000;

/**
 * U-04-2: which 14-day page of open times is showing, whether the coach's
 * booking window reaches past it, and a plain label for its dates.
 */
export function openTimesPage(
  baseIso: string,
  page: number,
  windowDays: number | undefined,
  tz: string,
): { fromIso: string; hasEarlier: boolean; hasLater: boolean; rangeLabel: string } {
  const base = Date.parse(baseIso);
  const from = base + page * OPEN_SLOTS_RANGE_DAYS * DAY_MS;
  const pageEnd = from + OPEN_SLOTS_RANGE_DAYS * DAY_MS;
  const windowEnd = typeof windowDays === 'number' && windowDays > 0 ? base + windowDays * DAY_MS : pageEnd;
  const last = Math.max(from, Math.min(pageEnd, windowEnd) - 60_000);
  return {
    fromIso: new Date(from).toISOString(),
    hasEarlier: page > 0,
    hasLater: windowEnd > pageEnd,
    rangeLabel: `${formatDayLabel(new Date(from), tz)} to ${formatDayLabel(new Date(last), tz)}`,
  };
}

/** "two weeks", or the coach's shorter booking window ("7 days"). */
export function firstPageSpan(windowDays: number | undefined): string {
  if (typeof windowDays !== 'number' || windowDays >= OPEN_SLOTS_RANGE_DAYS) return 'two weeks';
  return `${windowDays} day${windowDays === 1 ? '' : 's'}`;
}

/** Welcome type for a coach: server marker first, day-1 seed name as fallback. */
export function pickWelcomeType<T extends { id: string; name: string; is_welcome?: boolean }>(
  list: readonly T[],
  markerTypeId: string | null | undefined,
): T | null {
  return (
    (markerTypeId ? list.find((t) => t.id === markerTypeId) : undefined) ??
    list.find((t) => t.is_welcome === true) ??
    list.find((t) => t.name === 'Quick initialization') ??
    null
  );
}

export default function CalendarBookScreen({ route, navigation }: Props) {
  const timeLook = useTimeLook();
  const params: CalendarStackParamList['CalendarBook'] = route.params ?? {};
  const openMessages = useOpenMessages();
  const clientTz = resolveClientTimezone();

  const { height, fontScale } = useWindowDimensions();
  const coaches = useMyCoaches();
  const moving = useSession(params.rescheduleSessionId);
  // The welcome call and a move know what they are for. Any other visit may have to choose, and with no coach named it
  // chooses from every coach's sessions: never the first coach's in silence.
  const choosing = !params.welcome && !params.rescheduleSessionId;
  const namedCoachId = params.coachId ?? moving.data?.coach_id ?? (choosing ? undefined : coaches.data?.[0]?.coach_id);
  const types = useBookableTypesOf(namedCoachId ? [namedCoachId] : (coaches.data ?? []).map((c) => c.coach_id));
  // Read at the opening by the hook, and again at each return: another tab, the next page, the background.
  const [openedAt] = useState(() => Date.now());
  const returnedAt = useRef(0);
  useRefreshOnOpen(() => {
    if (Math.abs(Date.now() - returnedAt.current) < RETURN_GAP_MS) return;
    returnedAt.current = Date.now();
    void types.refetch();
    // The welcome mark lies here: a call booked, asked for, cancelled or had since.
    void coaches.refetch({ cancelRefetch: false });
  });

  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(null);
  const [refusedTypeId, setRefusedTypeId] = useState<string | null>(null);
  const [refusedAt, setRefusedAt] = useState(0);
  // A type the server refused is offered again once a list read after that holds it: the coach opened it again.
  const offered = useMemo(
    () => (types.data ?? []).filter((t) => !t.archived_at && (t.id !== refusedTypeId || types.readAt > refusedAt)),
    [types.data, types.readAt, refusedTypeId, refusedAt],
  );
  // The type of a request that is on its way, had no answer or was booked: the page keeps it. A refusal lets it go.
  const [sentType, setSentType] = useState<SessionType | null>(null);
  // One type only opens at once. Decided once, on a list read now: a list saved yesterday may be short, and a later
  // read must not swap the page under a finger. Undefined until then; null when there is a choice.
  const [onlyTypeId, setOnlyTypeId] = useState<string | null | undefined>(undefined);
  if (choosing && !params.sessionTypeId && onlyTypeId === undefined && offered.length > 0 && !types.isFetching && !types.isError) {
    setOnlyTypeId(offered.length === 1 ? offered[0].id : null);
  }
  const askedTypeId = params.sessionTypeId ?? onlyTypeId;
  const markedTypeId = coaches.data?.find((c) => c.coach_id === namedCoachId)?.welcome?.session_type_id;
  const type = useMemo(() => {
    if (sentType) return sentType;
    // The server marks the welcome type; renamed offerings stay bookable by
    // explicit selection instead of inferring a welcome call by length.
    if (params.welcome && !selectedTypeId) return pickWelcomeType(offered, markedTypeId);
    const id = selectedTypeId ?? askedTypeId ?? moving.data?.session_type_id ?? undefined;
    return offered.find((t) => t.id === id) ?? null;
  }, [offered, params.welcome, askedTypeId, moving.data?.session_type_id, selectedTypeId, markedTypeId, sentType]);
  // A list read since this page opened, with something in it, stays on the page while it is read again and when that fails.
  const standing = offered.length > 0 && types.readAt >= openedAt;
  const coachId = namedCoachId ?? type?.coach_id;
  const coach = coaches.data?.find((c) => c.coach_id === coachId);
  const coachName = coachWords(coach?.name);
  const welcomeInfo = coach?.welcome ?? null;
  // Picked or the only one, a type with the server's mark is the welcome call (the type's own mark is the newer of the two),
  // until the client has had that call: then it is booked like any other, it may be all the coach offers.
  const hadWelcome = !!welcomeInfo?.completed_at && !welcomeInfo.active_session_id;
  const welcome = !!params.welcome || (choosing && !!type && !hadWelcome && (type.is_welcome ?? type.id === welcomeInfo?.session_type_id));
  // Welcome heading and tutorial signal follow the type actually booked: a
  // regular type picked from the welcome fallback is not a welcome call.
  const bookingWelcome = welcome && !!type && pickWelcomeType([type], welcomeInfo?.session_type_id) !== null;

  // Persistent marker: the welcome call is already booked (upcoming) or done.
  const welcomeDone =
    welcome && !params.rescheduleSessionId && !selectedTypeId && !!welcomeInfo &&
    (!!welcomeInfo.active_session_id || !!welcomeInfo.completed_at);
  useEffect(() => {
    if (welcomeDone) emitTutorialSignal('welcome_call_booked');
  }, [welcomeDone]);

  const [baseIso] = useState(() => nowToMinuteIso());
  const [page, setPage] = useState(0);
  // The window is the same on every page; keep the last one the server sent.
  const [windowDays, setWindowDays] = useState<number | undefined>(undefined);
  const paging = openTimesPage(baseIso, page, windowDays, clientTz);
  const slotsQ = useOpenSlots(coachId, type, paging.fromIso);
  const sentWindow = slotsQ.data?.booking_window_days;
  useEffect(() => {
    if (typeof sentWindow === 'number') setWindowDays(sentWindow);
  }, [sentWindow]);
  const days = useMemo(() => {
    const own = moving.data;
    const slots = (slotsQ.data?.slots ?? []).filter((s) => !own || s.start_at !== own.start_at);
    return groupSlotsByDay(slots, clientTz);
  }, [slotsQ.data, clientTz, moving.data]);

  const [picked, setPicked] = useState<Slot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<CoachingSession | null>(null);
  const [verifyBooking, setVerifyBooking] = useState(false);
  const [phoneMsg, setPhoneMsg] = useState<string | null>(null);
  const inFlight = useRef(false);
  const request = useRequestSession();
  const reschedule = useRescheduleSession();
  const busy = request.isPending || reschedule.isPending;

  // The coach closed this type a moment ago and the server refuses it before the saved list knows: it is gone here too,
  // and the lists are read again so the choice is a true one. A refusal counts once: one of the open times here, unless
  // the type was sent (the answer to that comes first), and one of the request itself in submit.
  const refuse = (t: SessionType, at: number) => {
    setRefusedTypeId(t.id);
    setRefusedAt(at);
    setPicked(null);
    setError(null);
  };
  if (choosing && type && !sentType && typeRefused(slotsQ.error) && slotsQ.errorUpdatedAt > refusedAt) refuse(type, slotsQ.errorUpdatedAt);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (refusedTypeId) void queryClient.invalidateQueries({ queryKey: ['scheduling', 'sessionTypes'] });
  }, [refusedTypeId, queryClient]);
  // Its saved times and their error go at each refusal: opened again, the type loads like any other.
  useEffect(() => {
    if (refusedAt) queryClient.removeQueries({ queryKey: ['scheduling', 'openSlots'], type: 'inactive', predicate: (q) => q.queryKey[3] === refusedTypeId });
  }, [refusedAt, refusedTypeId, queryClient]);
  // Its own page, so Back leads to the choice. A second quick tap finds the choice no longer in front.
  const openTimes = (t: SessionType) => {
    if (navigation.isFocused()) navigation.push('CalendarBook', { coachId: t.coach_id, sessionTypeId: t.id, fromChoice: true });
  };
  // The choice leaves the stack, and nothing else does (a push may lie over this page): Back leads to the page before it.
  const dropChoice = () => {
    if (!params.fromChoice) return;
    navigation.dispatch((state) => {
      const routes = state.routes.filter((r) => r.name !== 'CalendarBook' || r.key === route.key);
      return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
    });
  };
  // Back while the request is on its way: it may be booked, so Back leads to the Calendar, never to a new choice.
  usePreventRemove(busy && !!params.fromChoice, ({ data }) => {
    dropChoice();
    navigation.dispatch(data.action);
  });

  const submit = () => {
    if (!picked || !type || !coachId || inFlight.current || verifyBooking || busy) return;
    if (Date.parse(picked.start_at) < Date.now() + 5 * 60_000) {
      setPicked(null);
      setError('That time is too close or has passed. Refresh open times and choose a later time.');
      void slotsQ.refetch();
      return;
    }
    // A refetch may invalidate a previously selected slot or appointment.
    if (!slotsQ.data?.slots.some((s) => s.start_at === picked.start_at && s.end_at === picked.end_at)) {
      setPicked(null);
      setError('That time is no longer in the open times. Refresh and choose another time.');
      return;
    }
    inFlight.current = true;
    setSentType(type);
    setError(null);
    const onSuccess = (s: CoachingSession) => {
      setDone(s);
      if (bookingWelcome) emitTutorialSignal('welcome_call_booked');
      dropChoice();
    };
    const onError = (err: unknown) => {
      setError(bookingErrorMessage(err));
      if (bookingOutcomeUncertain(err)) {
        setVerifyBooking(true);
        dropChoice();
      } else {
        setSentType(null);
        if (choosing && typeRefused(err)) refuse(type, Date.now());
      }
      if (shouldRefreshSlots(err) || schedulingErrorStatus(err) === 409) {
        setPicked(null);
        void slotsQ.refetch();
      }
    };
    const onSettled = () => {
      inFlight.current = false;
    };
    if (params.rescheduleSessionId) {
      reschedule.mutate(
        {
          id: params.rescheduleSessionId,
          input: { start_at: picked.start_at, end_at: picked.end_at, client_timezone: clientTz },
        },
        { onSuccess, onError, onSettled },
      );
    } else {
      request.mutate(
        {
          coach_id: coachId,
          session_type_id: type.id,
          title: type.name,
          start_at: picked.start_at,
          end_at: picked.end_at,
        },
        { onSuccess, onError, onSettled },
      );
    }
  };

  const goToPage = (next: number) => {
    setPicked(null);
    setError(null);
    setPage(Math.max(0, next));
  };
  const pageButtons = (
    <>
      {paging.hasLater ? (
        <SideAction label="Show later times" onPress={() => goToPage(page + 1)} disabled={busy} testID="calendar-later-times" />
      ) : null}
      {paging.hasEarlier ? (
        <SideAction label="Show earlier times" onPress={() => goToPage(page - 1)} disabled={busy} testID="calendar-earlier-times" />
      ) : null}
    </>
  );

  const addToPhone = async (s: CoachingSession) => {
    const r = await addSessionToPhoneCalendar(s, coachName);
    setPhoneMsg(phoneCalendarResultMessage(r));
  };

  // C_book's title; a move and the welcome call keep saying what they are.
  const heading = bookingWelcome ? `Book your welcome call with ${coachName}` : params.rescheduleSessionId ? 'Reschedule' : WEEK_COPY['C4-S-09'];
  // With two coaches the page of times says whose they are.
  const eyebrow = choosing && !bookingWelcome && coach && (coaches.data?.length ?? 0) > 1 ? `With ${coachName}` : undefined;
  const coachClockAt = (iso: string) => coachTimeLabel(iso, slotsQ.data?.timezone ?? coach?.timezone, clientTz);

  if (done) {
    const coachClock = coachClockAt(done.start_at);
    return (
      <CalendarPage
        key="done"
        testID="calendar-book"
        title={done.status === 'requested' ? 'Requested' : params.rescheduleSessionId ? 'Moved' : 'Booked'}
        ring={done.status === 'requested' ? 'time-outline' : 'checkmark'}
        footer={(
          <>
            {phoneMsg ? <FootNote text={phoneMsg} testID="calendar-phone-msg" /> : null}
            {done.status === 'scheduled' ? <SideAction label="Add to phone calendar" icon="calendar-outline" onPress={() => void addToPhone(done)} testID="calendar-add-phone" /> : null}
            <PrimaryButton wrap
              label="Done"
              // The session takes the place of this page, or Back would lead here again and Done to the session.
              onPress={() => navigation.popTo('CalendarSession', { sessionId: done.id })}
              testID="calendar-book-finish"
            />
          </>
        )}
      >
        <View testID="calendar-book-done" style={styles.block}>
          <BookedCard
            time={formatRange(done.start_at, done.end_at, clientTz)}
            title={done.title}
            day={formatDayLabel(new Date(done.start_at), clientTz)}
            coachClock={coachClock}
            words={type?.description}
          />
          <PageText>{bookedMessage(done, coachName, !!params.rescheduleSessionId)}</PageText>
        </View>
      </CalendarPage>
    );
  }

  if (welcomeDone && welcomeInfo) {
    const upcomingId = welcomeInfo.active_session_id;
    const startAt = welcomeInfo.active_session_start_at;
    return (
      <CalendarPage
        testID="calendar-book"
        title={`Welcome call with ${coachName}`}
        footer={(
          <>
            {upcomingId ? (
              <PrimaryButton wrap
                label="Open the session"
                onPress={() => navigation.navigate('CalendarSession', { sessionId: upcomingId })}
                testID="calendar-welcome-open"
              />
            ) : null}
            <SideAction label="See Calendar" onPress={() => navigation.popTo('CalendarHome')} testID="calendar-welcome-home" />
          </>
        )}
      >
        <View testID="calendar-welcome-done">
          <GoldCard>
            <PageText>
              {upcomingId && startAt
                ? welcomeInfo.active_session_status === 'requested'
                  ? `You asked for ${formatWhen(startAt, clientTz)}. Waiting for ${coachName} to confirm.`
                  : `It is booked for ${formatWhen(startAt, clientTz)}.`
                : `You have had your welcome call with ${coachName}. Book other sessions from Calendar.`}
            </PageText>
          </GoldCard>
        </View>
      </CalendarPage>
    );
  }

  const deciding = !type && !standing && types.isFetching;
  const loading = coaches.isLoading || types.isLoading || deciding || (!!params.rescheduleSessionId && moving.isLoading) || (!!type && slotsQ.isLoading);
  if (loading) {
    return (
      <CalendarPage testID="calendar-book" eyebrow={eyebrow} title={heading} bones={!!params.welcome}>
        <StyleCLoadingLines rows={4} />
        <SmallLine text="Loading open times." />
      </CalendarPage>
    );
  }

  // The times of a type that was sent stay when they cannot be read again: what counts now is the answer.
  const offline = (coaches.isError && !coaches.data) || (types.isError && !type && !standing) || (slotsQ.isError && !(sentType && slotsQ.data)) || moving.isError;
  if (offline) {
    return (
      <CalendarPage
        testID="calendar-book"
        eyebrow={eyebrow}
        title={heading}
        footer={(
          <>
            <PrimaryButton wrap label="Refresh open times" icon="refresh" onPress={() => {
              void coaches.refetch();
              void types.refetch();
              if (type) void slotsQ.refetch();
              if (params.rescheduleSessionId) void moving.refetch();
            }} />
            <SideAction kind="link" label="Message your coach" onPress={openMessages} />
          </>
        )}
      >
        <FailedNote
          message={calendarErrorMessage(coaches.error ?? types.error ?? slotsQ.error ?? moving.error, 'load open times')}
          testID="calendar-book-offline"
        />
      </CalendarPage>
    );
  }

  if (choosing && !type) {
    return (
      <CalendarBookChoice
        offered={offered}
        coaches={coaches.data ?? []}
        gone={!!askedTypeId}
        onPick={openTimes}
        onMessage={openMessages}
        onCalendar={() => navigation.popTo('CalendarHome')}
      />
    );
  }

  const noTimes = !type || days.length === 0;
  if (noTimes) {
    return (
      <CalendarPage
        testID="calendar-book"
        eyebrow={eyebrow}
        title={(params.welcome && !type) || bookingWelcome ? `Welcome call with ${coachName}` : type ? heading : 'Book a time'}
      >
        <View testID="calendar-book-fallback" style={styles.block}>
          {type ? <TypeCard title={type.name} words={type.description} chosen /> : null}
          <QuietEmpty
            icon="calendar-outline"
            text={!type
              ? params.welcome
                ? `${atStart(coachName)} has not opened welcome calls yet. You can see other times in Calendar, or ask in your conversation.`
                : TYPE_GONE
              : page > 0
                ? `There are no open times from ${paging.rangeLabel}. ${atStart(coachName)} can suggest one in your conversation.`
                : `There are no open times in the next ${firstPageSpan(windowDays)}. ${paging.hasLater ? 'Show later times to look further ahead, or ask' : 'Ask'} ${coachName} to suggest one in your conversation.`}
          />
          {type ? pageButtons : null}
          {!type && params.welcome ? (types.data ?? []).filter((t) => !t.archived_at).map((t) => (
            <TypeCard key={t.id} title={`${t.name}, ${t.duration_minutes} minutes`} words={t.description} onPress={() => { setSelectedTypeId(t.id); setPicked(null); }} />
          )) : null}
          {type ? <SideAction label="Refresh open times" onPress={() => void slotsQ.refetch()} /> : null}
          <PrimaryButton wrap label="Message your coach" icon="chatbox-outline" onPress={openMessages} testID="calendar-fallback-message" />
          <SideAction kind="link" label="See Calendar" onPress={() => navigation.popTo('CalendarHome')} testID="calendar-fallback-home" />
        </View>
      </CalendarPage>
    );
  }

  const moveWarning = params.rescheduleSessionId ? moveNeedsApprovalWarning(moving.data, type.auto_approve, coachName) : null;
  const pickedCoachClock = picked ? coachClockAt(picked.start_at) : null;
  // The coach's own rules, in the words of the coach's page Your hours.
  const bookAhead = params.rescheduleSessionId ? null : bookAheadLine(slotsQ.data);
  const changeRule = picked ? changeRuleFor(picked.start_at, slotsQ.data?.cancel_notice_hours, Date.now()) : null;
  const changeLine = changeRule ? <SmallLine icon="information-circle-outline" text={changeRule} testID="calendar-change-rule" /> : null;
  // Over the button, as drawn, where the sheet (60 percent of the window) holds both; else under it, and under the answer to it.
  const lineOver = !error && !verifyBooking && fontScale <= height / 490;
  return (
    <CalendarPage
      testID="calendar-book"
      eyebrow={eyebrow}
      title={heading}
      under={paging.hasLater || paging.hasEarlier ? (
        <MastNote text={`Showing open times from ${paging.rangeLabel}.`} testID="calendar-times-range" />
      ) : null}
      footer={picked || error || verifyBooking ? (
        <ConfirmSheet testID={picked ? 'calendar-confirm' : undefined}>
          {picked ? (
            <View style={styles.block}>
              <View>
                <DayAndTime day={formatDayLabel(new Date(picked.start_at), clientTz)} time={formatRange(picked.start_at, picked.end_at, clientTz)} cap={1.3} />
                {pickedCoachClock ? <SmallLine text={pickedCoachClock} cap={1.6} /> : null}
              </View>
              {lineOver ? changeLine : null}
              <PrimaryButton wrap
                label={`${params.rescheduleSessionId ? 'Move to' : type.auto_approve ? 'Book' : 'Request'} ${formatTime(new Date(picked.start_at), clientTz)}`}
                onPress={submit}
                loading={busy}
                disabled={verifyBooking}
                testID="calendar-submit"
              />
              <SecondTapCover />
            </View>
          ) : null}
          {error ? <SmallLine icon="information-circle-outline" text={error} testID="calendar-book-error" /> : null}
          {verifyBooking ? (
            <SideAction kind="link" label="Check Calendar before booking again" onPress={() => navigation.popTo('CalendarHome')} testID="calendar-verify-booking" />
          ) : null}
          {lineOver ? null : changeLine}
        </ConfirmSheet>
      ) : undefined}
    >
      <TypeCard
        title={type.name}
        note={`${type.duration_minutes} minutes. ${type.auto_approve ? 'Confirmed right away.' : `${atStart(coachName)} confirms each request.`} Times are in your time zone.`}
        words={type.description}
        chosen
        testID="calendar-type-card"
      />
      {bookAhead ? <SmallLine text={bookAhead} testID="calendar-book-ahead" /> : null}
      {moveWarning ? <NoteBox><SmallLine icon="information-circle-outline" text={moveWarning} testID="calendar-move-approval-warning" /></NoteBox> : null}
      {days.map((d) => (
        <View key={d.key}>
          <DayLine label={d.label} />
          <View style={styles.slotWrap}>
            {d.slots.map((s) => {
              const sel = picked?.start_at === s.start_at;
              const look = timeLook(sel);
              const coachClock = coachClockAt(s.start_at);
              const clock = formatTime(new Date(s.start_at), clientTz);
              const repeatedClock = d.slots.some((other) => other.start_at !== s.start_at && formatTime(new Date(other.start_at), clientTz) === clock);
              return (
                <Pressable
                  key={s.start_at}
                  onPress={() => {
                    setPicked(s);
                    setError(null);
                  }}
                  disabled={busy || verifyBooking}
                  accessibilityRole="button"
                  accessibilityState={{ selected: sel }}
                  accessibilityLabel={`${d.label}, ${formatTime(new Date(s.start_at), clientTz)} ${zoneAbbrev(new Date(s.start_at), clientTz)}${coachClock ? `, ${coachClock}` : ''}`}
                  style={look.box}
                  testID={`calendar-slot-${s.start_at}`}
                >
                  <Text style={look.text}>
                    {repeatedClock ? `${clock} ${zoneAbbrev(new Date(s.start_at), clientTz)}` : clock}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <View style={[styles.block, styles.after]}>
        {pageButtons}
        <SideAction kind="link" label="Refresh open times" onPress={() => { setPicked(null); void slotsQ.refetch(); }} disabled={busy} />
      </View>
    </CalendarPage>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.md },
  after: { marginTop: spacing.xl },
  slotWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
