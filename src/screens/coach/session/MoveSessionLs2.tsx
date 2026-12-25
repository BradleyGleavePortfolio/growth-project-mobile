/**
 * COACH-SESSION-MOVE-M: a coach gives a session another time (sheet 42, drawing p6). It stands in the open row, in the place of the
 * call link and the buttons, and is gone with the row: the choice is kept nowhere.
 *
 * A move is sent once, with the start the coach was looking at, so that one the client has moved meanwhile is not moved again. When no
 * answer comes the session is read, never sent again: it has the new time, or it was not moved. What came of it is said over the
 * button here; a move that was taken is told by the page.
 */
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { schedulingApi, schedulingErrorCode, type CoachingSession, type OpenSlotsPayload } from '../../../api/schedulingApi';
import { formatWhen } from '../../../calendar/calendarTime';
import { bookingOutcomeUncertain, calendarErrorMessage } from '../../../calendar/schedulingErrors';
import { useRescheduleSession } from '../../../hooks/useScheduling';
import { useTheme } from '../../../theme/ThemeProvider';
import { spacing, typography } from '../../../theme/tokens';
import { PrimaryButton, TextLink } from '../../../ui/buttons/PrimaryButton';
import { firstNameOrNull } from '../../../utils/userName';
import { SecondTapCover } from '../../client/calendar/calendarStyleC';
import { cardStyles } from '../calendar/RequestCard';
import type { OutcomeNotice } from '../calendar/WeekPage';
import { TimeChoice } from './TimeChoice';
import { clockWords, longWords, momentWords, sameMoment } from './timeChoice';

/** What the server lets a coach move and has not begun; not a request, nor a session that waits for its call link. An older server says nothing of it. */
export const canMove = (s: CoachingSession) => s.status === 'scheduled' && s.reschedulable === true && Date.parse(s.start_at) > Date.now();

export interface MoveSessionProps {
  session: CoachingSession;
  /** An answer about this session is on its way. */
  busy: boolean;
  /** What was refused last, over the button; `live`: nobody else has read it aloud. */
  said?: string;
  live: boolean;
  quiet: () => void;
  onKeep: () => void;
  send: (call: () => Promise<unknown>, moved: OutcomeNotice, refusal: (err: unknown) => string) => void;
  onTouch: () => void;
  show: (part: View) => void;
}

/** A refusal in this part's own words. */
class Refused extends Error {}

export function MoveSession({ session: given, busy, said, live, quiet, onKeep, send, onTouch, show }: MoveSessionProps): React.ReactElement {
  const queryClient = useQueryClient();
  const move = useRescheduleSession();
  // The client moved it: on Day, or to another week, the row in hand does not follow, so the new time is the one that was read.
  const [read, setRead] = useState<{ was: string; at: Pick<CoachingSession, 'start_at' | 'end_at'> } | null>(null);
  const session = read?.was === given.start_at ? { ...given, ...read.at } : given;
  const [pick, setPick] = useState<{ start: string; listed: boolean } | null>(null);
  const [taken, setTaken] = useState<string>();
  const [unsure, setUnsure] = useState(false); // no answer came, and the session could not be read
  const [touches, setTouches] = useState(0);
  const foot = useRef<View>(null);

  const long = Date.parse(session.end_at) - Date.parse(session.start_at);
  const minutes = Math.round(long / 60_000);
  const type = session.session_type;
  const who = firstNameOrNull(session.client_name) ?? 'Your client';
  const wish = pick && !sameMoment(pick.start, taken) && !sameMoment(pick.start, session.start_at) ? pick.start : null;

  const choose = (start: string) => {
    quiet();
    setUnsure(false);
    if (sameMoment(start, taken)) setTaken(undefined); // once more: it may be free by now, else its words come again
    const lists = queryClient.getQueriesData<OpenSlotsPayload>({ queryKey: ['scheduling', 'openSlots', session.coach_id] });
    setPick({ start, listed: lists.some(([, list]) => list?.slots.some((t) => sameMoment(t.start_at, start))) });
  };

  /** `look`: sends nothing, only reads whether the move before it was taken. */
  const go = (start: string, listed: boolean, look = false) => {
    const input = { start_at: new Date(start).toISOString(), end_at: new Date(Date.parse(start) + long).toISOString(), expected_start_at: session.start_at };
    const readWeek = () => void queryClient.invalidateQueries({ queryKey: ['scheduling', 'sessions'] });
    const call = async () => {
      let movedAway = false;
      if (look || !look) {
        try { await move.mutateAsync({ id: session.id, input }); return; } catch (err) {
          const code = schedulingErrorCode(err);
          movedAway = code === 'SESSION_MOVED';
          if (code === 'SLOT_TAKEN') setTaken(start);
          if (!movedAway && !bookingOutcomeUncertain(err)) {
            readWeek();
            throw code === 'SLOT_TAKEN' ? new Refused(listed ? `${clockWords(start)} was just taken. Pick a different time.` : 'Another session is there. Pick a different time.') : err;
          }
        }
      }
      const now = await schedulingApi.getSession(session.id).catch(() => null);
      if (now || movedAway) readWeek();
      if (now && sameMoment(now.start_at, start)) return; // the move was taken, only its answer was lost
      setUnsure(!now && !movedAway);
      if (now && !sameMoment(now.start_at, session.start_at)) movedAway = true;
      if (!movedAway) throw new Refused(now ? 'It was not moved. Try again.' : 'The connection dropped. Reconnect to see whether it was moved.');
      if (now) setRead({ was: given.start_at, at: { start_at: now.start_at, end_at: now.end_at } });
      setPick(null);
      throw new Refused(`${now?.moved_by_role === 'coach' ? 'This session was moved' : `${who} moved this session`} a moment ago. Look at the new time${now && now.status !== 'scheduled' ? '' : ', then choose again'}.`);
    };
    send(call, {
      tone: 'ok', text: `Moved to ${longWords(start)}.`, aloud: `Moved to ${formatWhen(start)}.`,
      moved: { ...session, start_at: input.start_at, end_at: input.end_at, moved_from_start_at: session.start_at, moved_by_role: 'coach' },
    }, (err) => (err instanceof Refused ? err.message : calendarErrorMessage(err, 'move the session', 'coach', 'move')));
  };
  const label = unsure ? 'Try again' : wish ? `Move to ${momentWords(wish)}` : 'Pick a time';
  const press = () => { onTouch(); if (pick && (wish || unsure)) go(pick.start, pick.listed, unsure); };

  return (
    <View style={styles.all} onTouchStart={onTouch} testID={`coach-move-${session.id}`}>
      <Text style={[typography.bodySmall, cardStyles.grey]}>{`Now ${momentWords(session.start_at).replace(/^(\w+) /, '$1, ')}`}</Text>
      <View onTouchEnd={() => setTouches((n) => n + 1)}>
        <TimeChoice coachId={session.coach_id} kind={{ id: type && !type.archived && type.duration_minutes === minutes ? type.id : '', duration_minutes: minutes }}
          value={pick?.start ?? null} onChange={choose} leaveOut={session.start_at} taken={taken} />
      </View>
      <View ref={foot} collapsable={false} style={styles.foot} testID="move-foot">
        {said ? <Said words={said} live={live} onCome={() => { if (foot.current) show(foot.current); }} /> : null}
        <View>
          <PrimaryButton label={label.replace(/ (?=[AP]M$)/, '\u00A0')} accessibilityLabel={label} wrap={3} disabled={!wish && !unsure} loading={busy} onPress={press} testID={`coach-move-send-${session.id}`} />
          {/* A tap up there may bring this button under the finger: Done takes the wheels away, a chosen time the words over the button. */}
          {touches ? <SecondTapCover key={touches} /> : null}
        </View>
        <Text style={[typography.bodySmall, cardStyles.grey, styles.centred]}>{`${who} will be told.`}</Text>
        <TextLink label={`Keep it at ${clockWords(session.start_at)}`} tone="accent" underline={false} labelStyle={styles.semibold} disabled={busy} onPress={onKeep} testID={`coach-move-keep-${session.id}`} />
      </View>
      <SecondTapCover />
    </View>
  );
}

/** The words over the button, brought into sight once, as they come. */
function Said({ words, live, onCome }: { words: string; live: boolean; onCome: () => void }) {
  const { semanticColors: sc } = useTheme();
  const came = useRef(false);
  return (
    <Text accessibilityLiveRegion={live ? 'polite' : 'none'} style={[typography.bodySmall, { color: sc.textPrimary }]} testID="move-said"
      onLayout={() => { if (!came.current) onCome(); came.current = true; }}>{words}</Text>
  );
}

const styles = StyleSheet.create({
  all: { gap: spacing.md },
  foot: { gap: spacing.sm },
  centred: { textAlign: 'center' },
  semibold: { fontFamily: typography.micro.fontFamily, fontWeight: '600' },
});
