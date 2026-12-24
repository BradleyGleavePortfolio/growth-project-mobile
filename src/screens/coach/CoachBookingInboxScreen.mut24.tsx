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
 * sessions with Mark complete / Mark missed, so the client's Calendar stops
 * reading "Confirmed" for a session that already happened.
 *
 * COACH-CALENDAR-C-M (owner #DYN-E31): drawn as K5 Style C's C_requests. The
 * forest top names the page in every state (the phone's bar above it holds the
 * gear alone), and each request and session is one white card. The page has the
 * 24 pt gutter; the top steps out of it. Nothing here asks for a navigator.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  Alert,
  Keyboard,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { QuietError, QuietLoading } from '../../ui/states/QuietStates';
import {
  useAttachManualVideoLink,
  useCancelSession,
  useCompleteSession,
  useMarkNoShow,
} from '../../hooks/useScheduling';
import { useEndedSessionsByStatus, useUpcomingSessionsByStatus } from '../../hooks/useCalendar';
import type { CoachingSession, SchedulingSessionStatus } from '../../api/schedulingApi';
import { layout, radius, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { Loading, Masthead } from './meals/mealUi';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { calendarErrorMessage } from '../../calendar/schedulingErrors';
import { formatSessionSpan } from '../../calendar/calendarTime';
import { normalizeCallLinkInput, resolveCallLink } from '../../api/schedulingApi';
import { ButtonPair, ClientRound, LETTER_CAP, NothingThere, OutlineButton, SectionHead, ShowMore, WhiteCard, cardStyles } from './calendar/RequestCard';
import { RequestsSection } from './calendar/RequestsSection';

const REQUESTED: readonly SchedulingSessionStatus[] = ['requested'];
const CONFIRMED: readonly SchedulingSessionStatus[] = ['scheduled', 'pending_provider'];
const ENDED_OPEN: readonly SchedulingSessionStatus[] = ['scheduled'];

type Notice = { text: string; tone: 'ok' | 'error' };

/** What the stack passes; the page asks for no navigator, it only hears whether it is in front. */
type Props = { navigation?: { addListener: (event: 'focus' | 'blur', heard: () => void) => () => void } };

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
  // Where the page stood when an answer to a request was sent, and where that answer has brought it since: anywhere else the coach went.
  const path = useRef([0, 0]);
  const mark = useCallback(() => { path.current = [y.current, y.current]; }, []);
  /** Brings the answer whole on the screen, unless the coach has moved on: a box of this page is in use, or the page was scrolled. */
  const show = useCallback((place: View) => {
    const [high, low] = path.current;
    if (!body.current || inUse.current || y.current < high - 1 || y.current > low + 1) return;
    place.measureLayout(body.current, (_x, y0, _width, tall) => {
      const top = bodyTop.current + y0;
      const under = top + tall + spacing.xl - (y.current + height.current);
      const to = Math.min(top - spacing.xl, under > 0 ? y.current + under : y.current);
      if (height.current === 0 || to === y.current) return;
      path.current = [Math.min(high, to), Math.max(low, to)];
      scroll.current?.scrollTo({ y: to, animated: !reduced });
    });
  }, [reduced]);
  return { scroll, y, height, body, bodyTop, inUse, bring, mark, show };
}
type RowOverKeyboard = ReturnType<typeof useRowOverKeyboard>;

/** The page around every state: one scroll, the forest top first in it, forest above it on a pull down. */
function CalendarPage({ keyboard, children }: { keyboard: RowOverKeyboard; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const ground = { backgroundColor: sc.bgPrimary };
  return (
    <AndroidKeyboardSpace style={ground}><ScrollView
      ref={keyboard.scroll}
      style={ground}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      onScroll={(e) => { keyboard.y.current = e.nativeEvent.contentOffset.y; }}
      scrollEventThrottle={16}
      onLayout={(e) => {
        keyboard.height.current = e.nativeEvent.layout.height;
        keyboard.bring(); // Android has made room for the keyboard: there is a way to scroll now
      }}
      testID="coach-calendar"
    >
      <View style={[styles.pull, { backgroundColor: sc.surface.masthead }]} testID="coach-calendar-pull" />
      <Masthead underBar title="Calendar" />
      <View ref={keyboard.body} style={styles.body} onLayout={(e) => { keyboard.bodyTop.current = e.nativeEvent.layout.y; }}>{children}</View>
    </ScrollView></AndroidKeyboardSpace>
  );
}

/** One session: the client's first letter, what it is, when, a grey line, then what the coach can do. */
function SessionCard({ session, line, testID, children }: { session: CoachingSession; line: string; testID?: string; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const large = useWindowDimensions().fontScale > LETTER_CAP; // the words need the whole card then
  return (
    <WhiteCard testID={testID}>
      <View style={[cardStyles.who, large && cardStyles.whoLarge]}>
        <ClientRound session={session} />
        <View style={cardStyles.words}>
          <Text style={[cardStyles.semibold, { color: sc.textPrimary }]}>{session.title}</Text>
          {/* The day, then the hours under it, no dot between: on one line a phone leaves "PM" alone on the next. */}
          <Text style={[typography.h2, cardStyles.time, { color: sc.textPrimary }]}>{formatSessionSpan(session.start_at, session.end_at).replace(' \u00B7 ', '\n')}</Text>
          <Text style={[typography.bodySmall, cardStyles.grey]}>{line}</Text>
        </View>
      </View>
      {children}
    </WhiteCard>
  );
}

/**
 * Mark complete / Mark missed for one ended session. The result line lives
 * on the screen, because the card leaves the list once the outcome saves.
 */
function SessionOutcomeActions({ session, onNotice }: { session: CoachingSession; onNotice: (n: Notice) => void }) {
  const complete = useCompleteSession();
  const noShow = useMarkNoShow();
  const inFlight = useRef(false);
  const busy = complete.isPending || noShow.isPending;
  const who = session.client_name ?? 'your client';

  const onComplete = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    complete.mutate({ id: session.id }, {
      onSuccess: () => onNotice({ tone: 'ok', text: `Marked complete. ${session.title} shows as completed in Calendar for ${who}.` }),
      onError: (err) => onNotice({ tone: 'error', text: calendarErrorMessage(err, 'mark the session complete', 'coach', 'complete') }),
      onSettled: () => { inFlight.current = false; },
    });
  };
  const onMissed = () => {
    Alert.alert('Mark this session missed?', `Use this when ${who} did not join. Their Calendar will show the session as missed.`, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Mark missed', style: 'destructive', onPress: () => {
        if (inFlight.current) return;
        inFlight.current = true;
        noShow.mutate({ id: session.id, input: { expected_start_at: session.start_at } }, {
          onSuccess: () => onNotice({ tone: 'ok', text: `Marked missed. ${session.title} shows as missed in Calendar for ${who}.` }),
          onError: (err) => onNotice({ tone: 'error', text: calendarErrorMessage(err, 'mark the session missed', 'coach', 'no_show') }),
          onSettled: () => { inFlight.current = false; },
        });
      } },
    ]);
  };
  return (
    <ButtonPair
      left={{ label: 'Mark missed', accessibilityLabel: `Mark ${session.title} missed`, disabled: busy, onPress: onMissed, testID: `coach-no-show-${session.id}` }}
      right={{ label: 'Mark complete', accessibilityLabel: `Mark ${session.title} complete`, disabled: busy, onPress: onComplete, testID: `coach-complete-${session.id}` }}
    />
  );
}

function initialLinkText(raw: string | null | undefined): string {
  const link = resolveCallLink(raw);
  if (!link) return '';
  return link.kind === 'phone' ? link.display : link.url;
}

function CoachSessionActions({ session, keyboard }: { session: CoachingSession; keyboard: RowOverKeyboard }) {
  const { semanticColors: sc } = useTheme();
  const all = useRef<View>(null);
  const row = useRef<View>(null);
  const attach = useAttachManualVideoLink();
  const cancel = useCancelSession();
  const [link, setLink] = useState(initialLinkText(session.video_url));
  const [message, setMessage] = useState<string | null>(null);
  const inFlight = useRef(false);
  const busy = attach.isPending || cancel.isPending;

  const save = () => {
    if (inFlight.current) return;
    const parsed = normalizeCallLinkInput(link);
    if (!parsed.ok) {
      setMessage(parsed.message);
      return;
    }
    const url = parsed.url;
    inFlight.current = true;
    attach.mutate({ id: session.id, input: { video_url: url } }, {
      onSuccess: () =>
        setMessage(
          url.startsWith('tel:')
            ? 'Phone number saved. Your client can call it from their session.'
            : 'Call link saved. Your client can open it from their session.',
        ),
      onError: (err) => setMessage(calendarErrorMessage(err, 'save the call link', 'coach', 'save_link')),
      onSettled: () => { inFlight.current = false; },
    });
  };
  const onCancel = () => {
    Alert.alert('Cancel this session?', 'Your client will be told. Calendar copies must be removed in the calendar app.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel session', style: 'destructive', onPress: () => {
        if (inFlight.current) return;
        inFlight.current = true;
        cancel.mutate({ id: session.id, input: { expected_start_at: session.start_at } }, {
          onSuccess: () => setMessage('Session cancelled in TGP.'),
          onError: (err) => setMessage(calendarErrorMessage(err, 'cancel the session', 'coach', 'cancel')),
          onSettled: () => { inFlight.current = false; },
        });
      } },
    ]);
  };
  return (
    <View ref={all} style={styles.stack}>
      <View ref={row} style={styles.stack}>
        <TextInput
          value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} keyboardType="url"
          accessibilityLabel={`Call link or phone number for ${session.title}`} placeholder="https://your-call-link or +1 425 555 0100"
          placeholderTextColor={sc.textMuted} maxLength={2000}
          onFocus={() => { keyboard.inUse.current = row.current; keyboard.bring(); }}
          onBlur={() => { keyboard.inUse.current = null; }}
          style={[styles.linkInput, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgPrimary }]}
          testID={`coach-call-link-${session.id}`}
        />
        <PrimaryButton label="Save call link" accessibilityLabel={`Save call link for ${session.title}`} disabled={busy} onPress={save} testID={`coach-save-link-${session.id}`} />
      </View>
      <OutlineButton label="Cancel session" accessibilityLabel={`Cancel ${session.title}`} disabled={busy} onPress={onCancel} testID={`coach-cancel-session-${session.id}`} />
      {message ? (
        <Text accessibilityLiveRegion="polite" style={[typography.bodySmall, cardStyles.grey]} onLayout={() => {
          if (!keyboard.inUse.current) return;
          keyboard.inUse.current = all.current;
          keyboard.bring();
        }}>{message}</Text>
      ) : null}
    </View>
  );
}

export default function CoachBookingInboxScreen({ navigation }: Props) {
  const { colors, semanticColors: sc } = useTheme();
  const keyboard = useRowOverKeyboard();
  const requestsQ = useUpcomingSessionsByStatus(REQUESTED);
  const agendaQ = useUpcomingSessionsByStatus(CONFIRMED);
  const endedQ = useEndedSessionsByStatus(ENDED_OPEN);
  const isLoading = requestsQ.isLoading || agendaQ.isLoading;
  const { isError, error } = requestsQ;
  const { refetch: readRequests } = requestsQ;
  const { refetch: readAgenda } = agendaQ;
  const { refetch: readEnded } = endedQ;
  const refetch = useCallback(() => Promise.all([readRequests(), readAgenda(), readEnded()]), [readRequests, readAgenda, readEnded]);
  // The tab stays mounted: out of view it lets the answers go, and it reads again when it comes back.
  const [inView, setInView] = useState(true);
  const [fresh, setFresh] = useState(true); // false from then until that read is over
  useEffect(() => {
    let left = false;
    const stop = [
      navigation?.addListener('blur', () => { left = true; setInView(false); }),
      navigation?.addListener('focus', () => {
        setInView(true);
        if (true) { setFresh(false); void refetch().finally(() => setFresh(true)); }
        left = false;
      }),
    ];
    return () => stop.forEach((off) => off?.());
  }, [navigation, refetch]);
  // Which list stood there when the coach pressed "Refresh sessions": a failure of that read answers the press.
  const [asked, setAsked] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<Notice | null>(null);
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

  if (isLoading) {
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
  // What was read stays on the page, with every answer in its place. A later read that fails says so: over the
  // requests, beside the press, when the coach asked for it; else under them, so no card moves.
  if (failed && !requestsQ.data) return <CalendarPage keyboard={keyboard}>{failed}</CalendarPage>;

  const over = asked !== null && asked === requestsQ.dataUpdatedAt; // read only after a press: a page that reads it draws anew at every read
  const toneOf = (n: Notice) => ({ color: n.tone === 'error' ? colors.error : sc.textPrimary });
  return (
    <CalendarPage keyboard={keyboard}>
      {over ? failed : null}
      <RequestsSection
        requests={requestsQ}
        onRefresh={(pressed) => { setAsked(pressed ? requestsQ.dataUpdatedAt : null); void refetch(); }}
        heading
        inView={inView}
        fresh={fresh}
        onSend={keyboard.mark}
        onAnswer={keyboard.show}
      />
      {over ? null : failed}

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
      ) : confirmed.length === 0 ? (
        <NothingThere testID="coach-agenda-empty">No confirmed sessions coming up.</NothingThere>
      ) : (
        confirmed.map((s) => (
          <SessionCard key={s.id} session={s} line={agendaLine(s)} testID={`coach-agenda-${s.id}`}>
            <CoachSessionActions session={s} keyboard={keyboard} />
          </SessionCard>
        ))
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
          <SessionCard key={s.id} session={s} line={s.client_name ? `Client: ${s.client_name}` : 'Client not named on this session'} testID={`coach-ended-${s.id}`}>
            <SessionOutcomeActions session={s} onNotice={setOutcome} />
          </SessionCard>
        ))
      )}
      {endedQ.hasNextPage ? (
        <ShowMore label="Show more past sessions" disabled={endedQ.isFetchingNextPage} onPress={() => void endedQ.fetchNextPage()} testID="coach-ended-more" />
      ) : null}
    </CalendarPage>
  );
}

/** Coach agenda status line; a missing call link is a clear next action. */
export function agendaLine(s: CoachingSession): string {
  const who = s.client_name ? ` with ${s.client_name}` : '';
  const link = resolveCallLink(s.video_url);
  if (s.meeting_link_status === 'pending' || (s.meeting_link_status === undefined && !link)) {
    return `Confirmed${who}. No call link yet. Add a call link or phone number below so your client can join.`;
  }
  if (s.status === 'pending_provider') return `Confirmed${who}. Call link is being prepared.`;
  if (link?.kind === 'phone') return `Confirmed${who}. Phone call on ${link.display}.`;
  return `Confirmed${who}. Call link ready.`;
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  body: { paddingTop: spacing.lg, gap: spacing.md },
  stack: { gap: 10 },
  linkInput: { minHeight: layout.touchMin, borderWidth: 1, borderRadius: radius.input, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, ...typography.bodySmall }, // the whole hint fits at 390 and 375
});
