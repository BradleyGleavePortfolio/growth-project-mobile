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
 *
 * COACH-CALENDAR-FIRST-M: until clients can book this coach, the first steps (CalendarFirstSteps.tsx) stand directly
 * under the green top, in place of the three empty cards when no list has a session.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  Alert,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PrimaryButton, TextLink } from '../../ui/buttons/PrimaryButton';
import { QuietError, QuietLoading } from '../../ui/states/QuietStates';
import {
  useApproveSession,
  useDeclineSession,
  useAttachManualVideoLink,
  useCancelSession,
  useCompleteSession,
  useMarkNoShow,
} from '../../hooks/useScheduling';
import { useEndedSessionsByStatus, useUpcomingSessionsByStatus } from '../../hooks/useCalendar';
import type { CoachingSession, SchedulingSessionStatus } from '../../api/schedulingApi';
import { colors as palette, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { nameOrNull } from '../../utils/userName';
import { Loading, Masthead } from './meals/mealUi';
import { CalendarFirstSteps, useFirstSteps, type FirstStepsNavigation } from './CalendarFirstSteps';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { calendarErrorMessage } from '../../calendar/schedulingErrors';
import { formatSessionSpan } from '../../calendar/calendarTime';
import { normalizeCallLinkInput, resolveCallLink } from '../../api/schedulingApi';

const REQUESTED: readonly SchedulingSessionStatus[] = ['requested'];
const CONFIRMED: readonly SchedulingSessionStatus[] = ['scheduled', 'pending_provider'];
const ENDED_OPEN: readonly SchedulingSessionStatus[] = ['scheduled'];

type Notice = { text: string; tone: 'ok' | 'error' };

/**
 * With the keyboard up the phone brings the box in use over it, but not the button under that box. This brings the
 * whole row: the box with Save, and the answer to Save once there is one. `inUse` is null while no box here is.
 */
function useRowOverKeyboard() {
  const reduced = useReducedMotion();
  const scroll = useRef<ScrollView>(null);
  const y = useRef(0);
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
  return { scroll, y, inUse, bring };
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
      onLayout={keyboard.bring} // Android has made room for the keyboard: there is a way to scroll now
      testID="coach-calendar"
    >
      <View style={[styles.pull, { backgroundColor: sc.surface.masthead }]} testID="coach-calendar-pull" />
      <Masthead underBar title="Calendar" />
      <View style={styles.body}>{children}</View>
    </ScrollView></AndroidKeyboardSpace>
  );
}

function SectionHead({ title, first = false }: { title: string; first?: boolean }) {
  const { semanticColors: sc } = useTheme();
  return <Text accessibilityRole="header" style={[typography.h2, !first && styles.nextHead, { color: sc.textPrimary }]}>{title}</Text>;
}

function WhiteCard({ children, testID }: { children: React.ReactNode; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  return <View style={[styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]} testID={testID}>{children}</View>;
}

const NothingThere = ({ children, testID }: { children: string; testID?: string }) => (
  <WhiteCard><Text style={[typography.body, styles.grey]} testID={testID}>{children}</Text></WhiteCard>
);

/** One request or session: the client's first letter, what it is, when, a grey line, then what the coach can do. */
function SessionCard({ session, line, testID, children }: { session: CoachingSession; line: string; testID?: string; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const large = useWindowDimensions().fontScale > LETTER_CAP; // the words need the whole card then
  const letter = Array.from(nameOrNull(session.client_name) ?? '')[0]?.toUpperCase();
  return (
    <WhiteCard testID={testID}>
      <View style={[styles.who, large && styles.whoLarge]}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.round, { backgroundColor: sc.surface.sage }]} testID={`coach-who-${session.id}`}>
          {letter ? <Text maxFontSizeMultiplier={LETTER_CAP} style={[styles.semibold, { color: sc.accentText }]}>{letter}</Text>
            : <Ionicons name="person-outline" size={20} color={sc.accentText} />}
        </View>
        <View style={styles.words}>
          <Text style={[styles.semibold, { color: sc.textPrimary }]}>{session.title}</Text>
          {/* The day, then the hours under it: on one line a phone leaves "PM" alone on the next. */}
          <Text style={[typography.h2, styles.time, { color: sc.textPrimary }]}>{formatSessionSpan(session.start_at, session.end_at).replace(' \u00B7 ', '\u00A0\u00B7\n')}</Text>
          <Text style={[typography.bodySmall, styles.grey]}>{line}</Text>
        </View>
      </View>
      {children}
    </WhiteCard>
  );
}

type ButtonProps = { label: string; accessibilityLabel?: string; onPress: () => void; disabled?: boolean; testID?: string };

function OutlineButton({ label, accessibilityLabel = label, onPress, disabled = false, testID, style }: ButtonProps & { style?: object }) {
  const { semanticColors: sc } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} testID={testID}
      style={({ pressed }) => [styles.outline, { borderColor: sc.border, opacity: pressed ? 0.6 : 1 }, style]}>
      <Text maxFontSizeMultiplier={LETTER_CAP} style={[typography.bodyMd, styles.outlineWord, { color: disabled ? sc.textOnDisabled : sc.textPrimary }]}>{label}</Text>
    </Pressable>
  );
}

/** Two buttons, equally wide and high; one under the other when the longer word would not fit in half the card. */
function ButtonPair({ left, right }: { left: ButtonProps; right: ButtonProps }) {
  const scale = Math.min(useWindowDimensions().fontScale, LETTER_CAP);
  const half = [styles.half, { flexBasis: Math.max(left.label.length, right.label.length) * PER_LETTER * scale + 2 * spacing.sm }];
  return (
    <View style={styles.pair}>
      <OutlineButton {...left} style={half} />
      <PrimaryButton {...right} style={half} />
    </View>
  );
}

const ShowMore = (props: ButtonProps) => <OutlineButton {...props} style={styles.more} />;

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
        <Text accessibilityLiveRegion="polite" style={[typography.bodySmall, styles.grey]} onLayout={() => {
          if (!keyboard.inUse.current) return;
          keyboard.inUse.current = all.current;
          keyboard.bring();
        }}>{message}</Text>
      ) : null}
    </View>
  );
}

export default function CoachBookingInboxScreen({ navigation }: { navigation?: FirstStepsNavigation }) {
  const { colors, semanticColors: sc } = useTheme();
  const keyboard = useRowOverKeyboard();
  const requestsQ = useUpcomingSessionsByStatus(REQUESTED);
  const agendaQ = useUpcomingSessionsByStatus(CONFIRMED);
  const endedQ = useEndedSessionsByStatus(ENDED_OPEN);
  const isLoading = requestsQ.isLoading || agendaQ.isLoading;
  const isError = requestsQ.isError;
  const error = requestsQ.error;
  const refetch = async () => {
    await Promise.all([requestsQ.refetch(), agendaQ.refetch(), endedQ.refetch()]);
  };
  const approve = useApproveSession();
  const decline = useDeclineSession();
  const [message, setMessage] = useState<Notice | null>(null);
  const [outcome, setOutcome] = useState<Notice | null>(null);
  const inFlight = useRef(false);
  const actOnRequest = (s: CoachingSession, confirm: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setMessage(null);
    const handlers = {
      onSuccess: () => {
        setMessage({
          tone: 'ok',
          text: confirm
            ? `Confirmed. ${s.title} is now under Upcoming sessions and in your client's Calendar.`
            : `Declined. Your client sees the request as not accepted and can pick another time.`,
        });
      },
      onError: (err: unknown) => {
        setMessage({
          tone: 'error',
          text: calendarErrorMessage(
            err,
            confirm ? 'confirm the request' : 'decline the request',
            'coach',
            confirm ? 'approve' : 'decline',
          ),
        });
        void refetch();
      },
      onSettled: () => { inFlight.current = false; },
    };
    // The start time on this card: a request moved since is refused, not confirmed.
    if (confirm) approve.mutate({ id: s.id, expectedStartAt: s.start_at }, handlers);
    else decline.mutate({ id: s.id, input: { expected_start_at: s.start_at } }, handlers);
  };

  // Server-filtered pages; the status check stays as a guard for an older
  // backend that ignores the filter.
  const pending = useMemo<CoachingSession[]>(
    () => (requestsQ.data?.pages ?? []).flat().filter((s) => s.status === 'requested'),
    [requestsQ.data],
  );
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

  const { steps, waiting } = useFirstSteps(navigation);
  const first = steps ? <CalendarFirstSteps {...steps} /> : null;
  // No session of any kind, and nothing to say in the lists: no failed read, no answer to a press.
  const nothing = !pending.length && !confirmed.length && !ended.length && !isError && !agendaQ.isError && !endedQ.isError && !message && !outcome;

  // Empty cards that the first steps would take away again are not drawn first.
  if (isLoading || (nothing && waiting)) {
    return <CalendarPage keyboard={keyboard}><Loading label="Loading" /></CalendarPage>;
  }

  // QA-COACH-STATES-131: one calm error (words, forest Try again text action).
  if (isError) {
    return (
      <CalendarPage keyboard={keyboard}>
        {first}
        <WhiteCard>
          <QuietError
            layout="inline"
            message={calendarErrorMessage(error, 'load booking requests', 'coach')}
            onRetry={() => void refetch()}
            retrying={requestsQ.isFetching}
            testID="coach-requests-error"
          />
        </WhiteCard>
      </CalendarPage>
    );
  }

  if (first && nothing) return <CalendarPage keyboard={keyboard}>{first}</CalendarPage>;

  const toneOf = (n: Notice) => ({ color: n.tone === 'error' ? colors.error : sc.textPrimary });
  return (
    <CalendarPage keyboard={keyboard}>
      {first}
      <View style={[styles.firstHead, first && styles.nextHead]}>
        <SectionHead first title="Pending requests" />
        <TextLink label="Refresh sessions" tone="accent" underline={false} onPress={() => void refetch()} style={styles.refresh} />
      </View>
      {message ? <Text accessibilityLiveRegion="polite" style={[typography.body, toneOf(message)]} testID="coach-request-message">{message.text}</Text> : null}
      {pending.length === 0 ? <NothingThere>No pending requests.</NothingThere> : null}
      {pending.map((s) => {
        const busy =
          (approve.isPending && approve.variables?.id === s.id) ||
          (decline.isPending && decline.variables?.id === s.id);
        return (
          <SessionCard key={s.id} session={s} line={s.client_name ? `Client: ${s.client_name}` : 'Client not named on this request'}>
            <ButtonPair
              left={{ label: 'Decline', accessibilityLabel: `Decline session ${s.title}`, disabled: busy, onPress: () => actOnRequest(s, false) }}
              right={{ label: 'Confirm', accessibilityLabel: `Confirm session ${s.title}`, disabled: busy, onPress: () => actOnRequest(s, true) }}
            />
          </SessionCard>
        );
      })}
      {requestsQ.hasNextPage ? (
        <ShowMore label="Show more requests" disabled={requestsQ.isFetchingNextPage} onPress={() => void requestsQ.fetchNextPage()} testID="coach-requests-more" />
      ) : null}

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
      <Text style={[typography.bodySmall, styles.grey]}>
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

const LETTER_CAP = 1.6; // how far the words on a button (PrimaryButton's own) and the letter in the round grow
const PER_LETTER = 9; // pt at 100 percent: none of the words on these pairs is wider than this times its letters

const styles = StyleSheet.create({
  container: { paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  body: { paddingTop: spacing.lg, gap: spacing.md },
  firstHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  nextHead: { marginTop: spacing.xl },
  refresh: { marginHorizontal: -spacing.xs, flexShrink: 1 }, // the word itself ends on the gutter
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.lg, gap: spacing.lg },
  who: { flexDirection: 'row', gap: spacing.md },
  whoLarge: { flexDirection: 'column' },
  round: { width: 40, height: 40, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  words: { flexShrink: 1, gap: 2 },
  semibold: { ...typography.bodyMd, fontFamily: voiceFaces.semibold, fontWeight: '600' },
  time: { fontVariant: ['lining-nums'] },
  grey: { color: palette.graphite },
  stack: { gap: 10 },
  linkInput: { minHeight: layout.touchMin, borderWidth: 1, borderRadius: radius.input, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, ...typography.bodySmall }, // the whole hint fits at 390 and 375
  outline: { minHeight: layout.buttonHeight, borderWidth: 1, borderRadius: radius.button, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  outlineWord: { textAlign: 'center', lineHeight: 22 }, // PrimaryButton's: the two stay equally high at every text size
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { flexGrow: 1, paddingHorizontal: spacing.sm },
  more: { minHeight: 48 },
});
