/**
 * CalendarSessionScreen — S-SCHED one session for the client.
 *
 * Status, time (client zone, coach clock when different), Join when a real
 * video link exists (Call when the coach gave a phone number, S-SCHED-3), the coach's recap when present, Add to my calendar,
 * Reschedule and Cancel. Cancel asks once and explains manual calendar-copy
 * removal. Booking action notifications can route to this registered screen.
 * The look is C4 Style C (BOOK-C-M; planning/MOCKUP3/C4/style-c, C_session,
 * C_join, C_missed): coach, title and status on the forest masthead, then the
 * time, the coach's recap and the icon rows on the paper.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { resolveCallLink, resolveClientTimezone, type CallLink, type CoachingSession } from '../../../api/schedulingApi';
import { useMyCoaches } from '../../../hooks/useCalendar';
import { useCancelSession, useSession } from '../../../hooks/useScheduling';
import { changesLockedLine, lockHours } from '../../../calendar/bookingRules';
import { coachTimeLabel, formatDayLabel, formatRange, formatWhen } from '../../../calendar/calendarTime';
import { addSessionToPhoneCalendar, phoneCalendarResultMessage } from '../../../calendar/phoneCalendar';
import { calendarErrorMessage } from '../../../calendar/schedulingErrors';
import type { CalendarStackParamList } from '../../../navigation/calendarRoutes';
import { PrimaryButton } from '../../../ui';
import { StyleCLoadingLines } from '../../../ui/layout/StyleCPage';
import { coachWords, sessionLength, statusLabel, useOpenMessages } from './calendarUi';
import {
  ActionRow, CalendarPage, DayAndTime, FailedNote, GoldCard, MastStatus, NoteBox, PageText, PartHead, QuietEmpty, SmallLine,
} from './calendarStyleC';
import { WEEK_COPY } from './calendarWeekCopy';
import { atStart } from '../../../utils/userName';

type Props = NativeStackScreenProps<CalendarStackParamList, 'CalendarSession'>;

const LIVE_STATUSES = new Set(['requested', 'scheduled', 'pending_provider']);
/** Join opens 15 minutes before the start and stays until the end. */
const JOIN_EARLY_MS = 15 * 60 * 1000;

export function canJoin(s: CoachingSession, now: number = Date.now()): boolean {
  if (s.status !== 'scheduled') return false;
  if (!resolveCallLink(s.video_url)) return false;
  const start = new Date(s.start_at).getTime();
  const end = new Date(s.end_at).getTime();
  return now >= start - JOIN_EARLY_MS && now <= end;
}

export function canChange(s: CoachingSession, now: number = Date.now()): boolean {
  if (!LIVE_STATUSES.has(s.status)) return false;
  if (s.cancellable !== undefined) return s.cancellable;
  // Older backend without server flags: keep the conservative 24-hour lock.
  return new Date(s.start_at).getTime() - now > 24 * 60 * 60 * 1000;
}

/** Server rule first (S-SCHED-2 `reschedulable`), else the cancel rule. */
export function canReschedule(s: CoachingSession, now: number = Date.now()): boolean {
  if (s.reschedulable !== undefined) return s.reschedulable && canChange(s, now);
  return canChange(s, now) && (s.status === 'requested' || s.status === 'scheduled');
}

/**
 * Open the call. A phone number goes to the dialer. A device that cannot
 * place calls (tablet, simulator) rejects the dialer link; the client then
 * gets the number and a next step instead of a silent failure. (No
 * canOpenURL pre-check: on iOS it needs a declared query scheme.)
 */
export async function openCallLink(link: CallLink, coachName: string): Promise<string | null> {
  if (link.kind === 'phone') {
    try {
      await Linking.openURL(link.url);
      return null;
    } catch {
      return `This device could not start the call. Call ${link.display} from a phone, or message ${coachName}.`;
    }
  }
  try {
    await Linking.openURL(link.url);
    return null;
  } catch (err) {
    return calendarErrorMessage(err, 'open the call link');
  }
}

/** Calm, specific call-link line for the client, or null when not needed. */
export function clientLinkLine(s: CoachingSession, _coachName: string, hasLink: boolean): string | null {
  // pending_provider already reads "call link is being prepared".
  if (s.status !== 'scheduled' && s.status !== 'requested') return null;
  return hasLink ? null : 'Call link not added yet.';
}

export default function CalendarSessionScreen({ route, navigation }: Props) {
  const sessionId = route.params?.sessionId;
  const q = useSession(sessionId);
  const coaches = useMyCoaches();
  const cancel = useCancelSession();
  const openMessages = useOpenMessages();
  const [msg, setMsg] = useState<string | null>(null);
  const cancelling = useRef(false);
  const clientTz = resolveClientTimezone();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  if (!sessionId) {
    return (
      <CalendarPage
        testID="calendar-session"
        title="This link is incomplete"
        footer={<PrimaryButton wrap label="Open calendar" onPress={() => navigation.popTo('CalendarHome')} testID="calendar-session-open-home" />}
      >
        <View testID="calendar-session-incomplete-link"><QuietEmpty icon="calendar-outline" text="Open Calendar to find your session." /></View>
      </CalendarPage>
    );
  }
  if (q.isLoading) {
    return (
      <CalendarPage testID="calendar-session" title="" bones>
        <View testID="calendar-session-loading"><StyleCLoadingLines rows={4} label="Loading this session" /></View>
      </CalendarPage>
    );
  }
  if (!q.data) {
    // C_error: the page's name, what failed, and Try again as the one filled button.
    return (
      <CalendarPage
        testID="calendar-session"
        title={WEEK_COPY['C4-S-01']}
        footer={<PrimaryButton wrap label={WEEK_COPY['C1-S-47']} icon="refresh" onPress={() => void q.refetch()} disabled={q.isRefetching} testID="calendar-session-missing-retry" />}
      >
        <FailedNote message={calendarErrorMessage(q.error, 'load this session')} testID="calendar-session-missing" />
      </CalendarPage>
    );
  }

  const s = q.data;
  const coach = coaches.data?.find((c) => c.coach_id === s.coach_id);
  const coachName = coachWords(coach?.name, s.coach_name);
  const coachClock = coachTimeLabel(s.start_at, coach?.timezone, clientTz);
  const link = resolveCallLink(s.video_url);
  const changeable = canChange(s, now);
  const movable = canReschedule(s, now);
  const live = LIVE_STATUSES.has(s.status) && new Date(s.end_at).getTime() > Date.now();
  const linkLine = live ? clientLinkLine(s, coachName, !!link) : null;

  const onCancel = () => {
    if (cancelling.current) return;
    Alert.alert('Cancel this session?', `${atStart(coachName)} will be told.`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel session',
        style: 'destructive',
        onPress: () => {
          if (cancelling.current) return;
          cancelling.current = true;
          cancel.mutate(
            { id: s.id },
            {
              onSuccess: () => {
                setMsg('Cancelled in TGP. If you copied this session to your phone calendar, remove that copy in your calendar app.');
              },
              onError: (err) => { setMsg(calendarErrorMessage(err, 'cancel the session')); void q.refetch(); },
              onSettled: () => {
                cancelling.current = false;
              },
            },
          );
        },
      },
    ]);
  };

  const onAdd = async () => {
    const r = await addSessionToPhoneCalendar(s, coachName);
    setMsg(phoneCalendarResultMessage(r));
  };

  const joinable = canJoin(s, now) && !!link;
  const start = new Date(s.start_at);
  // COACH-SESSION-MOVE-M: a coach's move is told until the session begins, or until the client moves it again.
  const movedFrom = live && start.getTime() > now && s.moved_by_role === 'coach' && Date.parse(s.moved_from_start_at ?? '') ? s.moved_from_start_at : null;
  const locksAt = lockHours(s.start_at, s.change_locked_at); // the coach's number of hours; whether it is locked says the server
  const when = (
    <>
      <DayAndTime day={formatDayLabel(start)} time={formatRange(s.start_at, s.end_at)} timeTestID="calendar-time-hero" />
      {coachClock ? <SmallLine text={coachClock} /> : null}
      <SmallLine text={sessionLength(s)} />
      {s.status === 'scheduled' && link && !canJoin(s, now) && live ? (
        <SmallLine
          icon={link.kind === 'phone' ? 'call-outline' : 'videocam-outline'}
          text={
            link.kind === 'phone'
              ? `This is a phone call on ${link.display}. Call opens 15 minutes before the start.`
              : 'Join opens 15 minutes before the start.'
          }
          testID="calendar-join-later"
        />
      ) : null}
      {linkLine ? <SmallLine icon="videocam-outline" text={linkLine} testID="calendar-session-link-pending" /> : null}
    </>
  );

  return (
    <CalendarPage
      testID="calendar-session"
      eyebrow={`With ${coachName}`}
      title={s.title}
      under={<MastStatus text={statusLabel(s.status)} confirmed={s.status === 'scheduled'} testID="calendar-session-status" />}
      footer={joinable && link ? (
        <PrimaryButton wrap
          label={link.kind === 'phone' ? `Call ${link.display}` : 'Join'}
          icon={link.kind === 'phone' ? 'call-outline' : 'videocam-outline'}
          onPress={() => void openCallLink(link, coachName).then((m) => { if (m) setMsg(m); })}
          accessibilityHint={link.kind === 'phone' ? 'Opens your phone app to call your coach' : 'Opens the video call'}
          testID="calendar-join"
        />
      ) : undefined}
    >
      {movedFrom ? (
        <NoteBox testID="calendar-moved">
          <SmallLine strong icon="sync-outline" text={`${atStart(coachName)} moved this session`} />
          <SmallLine text={`It was ${formatWhen(movedFrom)}.`} />
          <SmallLine text={`If the new time does not suit you, ${changeable && movable ? 'reschedule or message' : 'message'} ${coachName}.`} />
        </NoteBox>
      ) : null}
      <PartHead text="When" first />
      {joinable ? <GoldCard testID="calendar-when-card">{when}</GoldCard> : when}

      {/* COACH-SESSION-C-M: what the coach wrote while cancelling. A cancel from this page sends no reason, and 'client_moved' is the server's own mark. */}
      {s.status === 'canceled' && s.end_reason?.trim() && s.end_reason !== 'client_moved' ? (
        <>
          <PartHead text={`Note from ${coachName}`} />
          <GoldCard><PageText testID="calendar-note">{s.end_reason.trim()}</PageText></GoldCard>
        </>
      ) : null}

      {s.client_recap_md ? (
        <>
          <PartHead text={`Recap from ${coachName}`} />
          <GoldCard><PageText testID="calendar-recap">{s.client_recap_md}</PageText></GoldCard>
        </>
      ) : null}

      <PartHead text="This session" />
      {msg ? <NoteBox><SmallLine icon="information-circle-outline" text={msg} testID="calendar-session-msg" /></NoteBox> : null}
      {live && !changeable ? (
        <NoteBox>
          <SmallLine
            icon="lock-closed-outline"
            text={
              start.getTime() <= now || locksAt === null
                ? 'This session has started, so it can no longer be changed here. Message your coach if you need help.'
                : `${changesLockedLine(locksAt)} Message your coach if you need help changing this session.`
            }
          />
        </NoteBox>
      ) : null}
      {live && s.status === 'scheduled' ? (
        <ActionRow icon="calendar-outline" label="Add to calendar" onPress={() => void onAdd()} accessibilityHint="Saves a copy to your phone calendar" testID="calendar-add-phone" />
      ) : null}
      {changeable && movable ? (
        <ActionRow
          icon="sync-outline"
          label="Reschedule"
          onPress={() =>
            navigation.navigate('CalendarBook', {
              coachId: s.coach_id,
              sessionTypeId: s.session_type_id ?? undefined,
              rescheduleSessionId: s.id,
            })
          }
          testID="calendar-reschedule"
        />
      ) : null}
      {s.status === 'expired' ? (
        <ActionRow
          icon="time-outline"
          label="Pick another time"
          onPress={() =>
            navigation.navigate('CalendarBook', { coachId: s.coach_id, sessionTypeId: s.session_type_id ?? undefined })
          }
          testID="calendar-expired-rebook"
        />
      ) : null}
      <ActionRow icon="chatbox-outline" label="Message your coach" onPress={openMessages} testID="calendar-session-message" />
      {changeable ? (
        <ActionRow
          icon="close-circle-outline"
          label={cancel.isPending ? 'Cancelling session' : 'Cancel session'}
          onPress={cancel.isPending ? () => undefined : onCancel}
          chevron={false}
          testID="calendar-cancel"
        />
      ) : null}
    </CalendarPage>
  );
}
