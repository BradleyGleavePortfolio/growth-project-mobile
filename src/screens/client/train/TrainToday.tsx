/**
 * C1-TRAIN-TAB (agent 159): plan C1 Style C v2, PR 3 (planning/MOCKUP3/C1 index.md section 9, index-v2.md
 * section 10), behind `featureFlags.clientTrainV2` (off in every build). The top of the Train tab:
 *   - `TrainMasthead`: the week on deep forest (light status bar), the SegmentedRing (one segment per workout
 *     the coach set this week) and the DayMark strip, Monday first. The tab's own header sits on it.
 *   - `TrainDay`, in the ctx#88 section 8.A order (#TRAIN-START-TOP: Train to the workout is one tap): the
 *     overline, today's workout name, Start workout, the coach's note on the scheme's cream card (the first coach note in its rows),
 *     the rows for a run (RUN-LOG-M), the details line, then its lettered blocks (rows next to each other in one superset share a letter).
 * A coachless client keeps every logging route and reads "Your plan" with no coach voice (NOLOCK-R).
 * Reads only GET /assignments/me, the signed-in client's own rows; no write. TRAIN-TAB-2 (agent 160) reads three more of
 * its fields (backend main, C1V2-C1): the coach's day note (`client_note`) leads the note card; a changed row reads
 * "Changed by Sam · 3 sets, was 4" on the cream card with the coach's reason (coachChanges, changeLine); a skipped day
 * (`skipped_at`) is never offered with Start and reads missed on the strip, as on the coach's This week.
 * "Week 3, day 2" still waits for `program_week` and `program_day`, which are not on main.
 * WORKOUT-REFUSAL-M: a workout the server refused with a reason shows first under the header (RefusedWorkoutCard); it
 * reads the tab's assignments (`rows`, GET /assignments/me) for the unit of each plan row, so a timed one reads "sec".
 * MISSED-DAY-CARD-M (frame C2_missed): under the masthead, the missed-day card (MissedDayCard) for the latest open missed
 * day this week; the day below it never repeats that workout; a missed day's letter on the strip is struck through.
 * TRAIN-DONE: large stands only what is of today (dayPlan). Today's workout done: its name, what was done, a way to look at it.
 * No workout today: "Nothing planned today". In both the next one is a quiet row that opens its page, where it can be started
 * early. Of two on one day the second leads, with the first over it as done.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CormorantGaramond_400Regular_Italic } from '@expo-google-fonts/cormorant-garamond/400Regular_Italic';
import { useFonts } from '@expo-google-fonts/cormorant-garamond/useFonts';
import type { AssignmentExercise, ClientWorkoutAssignmentWithPlan } from '../../../api/workoutBuilderApi';
import { useStatusBarBand } from '../../../components/StatusBarBand';
import { PhysicianStart } from '../../../components/workout/PhysicianStart';
import RefusedWorkoutCard from '../../../components/workout/RefusedWorkoutCard';
import { useMyCoaches } from '../../../hooks/useCalendar';
import type { PhysicianOk } from '../../../hooks/usePhysicianOk';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, schemeCard, typography } from '../../../theme/tokens';
import { PrimaryButton, QuietTextButton, useScreenInsets } from '../../../ui';
import { QuietRow } from '../../../ui/rows/QuietRow';
import { DayLetter, DayMark, SegmentedRing, type DayState } from '../../../ui/charts/StyleCMarks';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { addDays } from '../../../utils/date';
import { isReadyNote, noteForClient } from '../../../utils/coach/exerciseNote';
import { prettifyExerciseName } from '../../../utils/workout/buildActiveWorkout';
import { clientLine, clientRoundsLine, clientStartedLine, clientTakenOutLine, restWords, type NameOf, type Words } from '../../../utils/workout/changeLine';
import type { CoachChanges } from '../../../utils/workout/coachChanges';
import { assignmentDay, dayInWords, dayStart } from '../../../utils/workout/workoutDay';
import { isTimedRow, timeText } from '../../../utils/workout/exerciseUnit';
import { isMissedThisWeek, weekStartOf } from '../../../utils/workout/missedDay';
import { dayPlan } from '../../../utils/workout/nextAssignment';
import { assignmentPlanName } from '../../../utils/workout/assignmentPrescription';
import { drawnPlanName } from '../../../utils/workout/planDisplayName';
import { doneLine, workoutWeek, type WorkoutWeek } from '../../coach/client-detail/thisWeek';
import { DAY_LABELS } from '../habits/constants';
import { CoachNoteCard, noteCardStyles } from './CoachNoteCard';
import { MissedDayCard } from './MissedDayCard';
import { useWorkoutStart, type StartWait } from './useWorkoutStart';
import { firstNameOrNull } from '../../../utils/userName';

/** C1 wording IDs (index.md section 10). New ones wait for the owner (PR "Wording needed"); the rest are today's. */
export const TRAIN_COPY = {
  week: 'This week', // C1-C-06; the ring and its line are thisWeek's doneLine, "{n} of {total} done" (C1-C-08)
  day: { done: 'done', planned: 'planned', missed: 'missed', rest: 'rest day', today: 'Today' } as Record<DayState, string>, // C1-C-02 to 05, C1-S-33
  today: 'Today', // C1-S-33
  exercises: (n: number) => `${n} ${n === 1 ? 'exercise' : 'exercises'}`, // C1-S-34 (the singular is today's)
  minutes: (m: number) => `about ${m} min`, // C1-S-35
  superset: 'Superset', // C1-S-12
  rounds: (n: number) => `${n} ${n === 1 ? 'round' : 'rounds'}`, // C1-S-13
  nothing: 'Nothing planned yet.', // C1-C-43
  whenPlan: (coach: string) => `When ${coach} sends a plan, each day shows here with what to lift and why.`, // C1-C-44
  yourCoach: 'your coach', // C1-C-44 before the coach's name has loaded
  // WORKOUT-STATES-M (C2_first): the coach's card on a coached client's first day (WS-W1; before the name loads, WS-W1b).
  firstPlan: (coach: string | null) => `${coach ?? 'Your coach'} is building your first plan. You can log a session of your own at any time.`,
  loading: "Loading today's workout", // C1-S-46
  yourPlan: 'Your plan', // today's (You tab section)
  start: 'Start workout', // EX-01, today's
  resume: 'Resume workout', // today's
  names: 'Loading exercise names', // today's
  failed: 'This workout did not load.', // today's
  noneRead: 'Could not load your workouts.', // the words of Your workouts (ListState)
  retry: 'Try again', // today's
  adjusted: 'Updated by your coach', // today's (WorkoutAssignmentDetail); kept for a change saved without its sets before
  adjustedToday: (coach: string | null) => `${coach ?? 'Your coach'} adjusted today's workout.`, // C1-S-36
  // TRAIN-DONE (new): "Done · 21 sets · 32 min", each part only when it is known.
  doneLine: (sets: number, minutes: number) => ['Done', ...(sets ? [`${sets} ${sets === 1 ? 'set' : 'sets'}`] : []), ...(minutes ? [`${minutes} min`] : [])].join(' · '),
  see: 'See the workout',
  restDay: 'Nothing planned today',
  next: (day: string, name: string) => `Next: ${day}, ${name}`,
  second: (done: number) => (done === 1 ? 'Second workout today' : 'One more workout today'),
};
const c = TRAIN_COPY;
const CAP = 1.3;

export type TrainState = 'loading' | 'failed' | 'ready';
/** `resume`: the saved workout, with the exercises it began with. `logDay`: the missed day it is logged for. */
export type StartParams = { routineId?: string; routineName: string; exercises: string; assignmentId?: string; logDay?: string; resume?: boolean };
type Row = Pick<ClientWorkoutAssignmentWithPlan, 'scheduled_for' | 'completed_at' | 'skipped_at'>;
/** GET /assignments/me: the coach's day note and the day the client skipped are on the shared type (C1V2-C1, backend main). */
export type TrainWorkout = ClientWorkoutAssignmentWithPlan;

const DAY = 86_400_000;
// The day it was assigned for: a calendar date, never moved west (utils/workout/workoutDay).
const dayOf = (a: Row) => assignmentDay(a);
const firstName = (name?: string) => firstNameOrNull(name); // NAME-FALLBACK-M: never a coach's address
/** The day above the workout's name, on Train and on its own page: "Today", or "Thu, Oct 15"; '' when it cannot be read. */
export const dayTitle = (a: Row, today: string): string => (dayOf(a) === today
  ? c.today
  : dayStart(dayOf(a))?.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) ?? '');
/** The first name of one of the client's coaches; null for one who is not among them (a former coach), or with no coach. */
export const coachFirstName = (coaches: ReadonlyArray<{ coach_id: string; name?: string }> | undefined, id: string) =>
  firstName(coaches?.find((x) => x.coach_id === id)?.name);
/** The coach the tab's own lines name: hers by coach_id, else the first of her coaches (TrainDay and the first day's link). */
export const trainCoachName = (coaches: ReadonlyArray<{ coach_id: string; name?: string }> | undefined, coachId?: string | null) =>
  firstName((coaches?.find((x) => x.coach_id === coachId) ?? coaches?.[0])?.name);

/** The ring and strip, Monday to Sunday around `today`; a skipped day reads missed (the coach's This week rule). */
export function trainWeek(rows: ReadonlyArray<Row>, today: string): WorkoutWeek {
  const week_start = weekStartOf(today);
  const end = new Date(Date.parse(week_start) + 6 * DAY).toISOString().slice(0, 10);
  const assignments = rows.map((a) => ({ day: dayOf(a), completed_at: a.completed_at, skipped_at: a.skipped_at }));
  return workoutWeek({ week_start, today, assignments: assignments.filter((a) => a.day >= week_start && a.day <= end) });
}

/** The open workout Train's day leads with (dayPlan): today's, never the next day's. */
export const featuredWorkout = <T extends Row>(rows: ReadonlyArray<T>, today: string): T | null => dayPlan(rows, today).lead;

/** A saved workout, as GET /workouts sends it: what is read of it here. */
export interface SavedWorkout {
  duration_minutes?: number | null;
  exercises?: ReadonlyArray<{ sets_completed?: number | null; plan_assignment_id?: string | null }> | null;
}
/** What was done of a finished workout: from the saved one that names it, else from its finish. */
function doneWords(a: TrainWorkout, saved: ReadonlyArray<SavedWorkout>): string {
  const workout = saved.find((w) => w.exercises?.some((e) => e.plan_assignment_id === a.id));
  const finish = (a.completion_payload as { exercises?: Array<{ sets?: Array<{ status?: string }> }> } | null | undefined)?.exercises;
  const sets = workout?.exercises ? workout.exercises.reduce((n, e) => n + (e.sets_completed ?? 0), 0)
    : Array.isArray(finish) ? finish.flatMap((e) => e?.sets ?? []).filter((s) => s?.status === 'completed').length : 0;
  return c.doneLine(sets, workout?.duration_minutes ?? a.done_minutes ?? 0);
}
const nameOfDay = (a: TrainWorkout) => drawnPlanName(assignmentPlanName(a)?.trim() || 'Workout', 'train');

export interface Block { letter: string; rows: AssignmentExercise[] }
/** A, B, C in plan order; rows next to each other with the same `superset_group_id` share one letter. */
export function blocksOf(rows: ReadonlyArray<AssignmentExercise>): Block[] {
  const out: Block[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && r.superset_group_id && last.rows[0].superset_group_id === r.superset_group_id) last.rows.push(r);
    else out.push({ letter: out.length < 26 ? String.fromCharCode(65 + out.length) : String(out.length + 1), rows: [r] });
  }
  return out;
}

/** The rounds of a superset: its highest set count, on Train and on the workout's page. */
export const roundsOf = (rows: ReadonlyArray<{ sets: number }>) => Math.max(...rows.map((r) => r.sets));

const blockLine = (b: Block, { marks }: CoachChanges) => {
  const r = b.rows[0];
  if (b.rows.length > 1) return `${c.superset} · ${c.rounds(roundsOf(b.rows))}`;
  // TIMED-SETS-M: a timed row reads "1 × 20 min"; a reps row as before. A rest shows only where the coach changed it.
  const rest = marks.get(r.order)?.was?.rest_seconds !== undefined ? ` · ${restWords(r.rest_seconds)}` : '';
  return `${r.sets} × ${isTimedRow(r) ? timeText(r.reps_or_duration_seconds) : r.reps_or_duration_seconds}${r.weight_lbs ? ` · ${r.weight_lbs} lb` : ''}${rest}`;
};

/** The words on one changed exercise; a set count saved without the one before it keeps today's line. Null: not changed. */
export function rowChange(r: AssignmentExercise, { marks }: CoachChanges, coach: string | null, nameOf: NameOf): Words | null {
  const mark = marks.get(r.order);
  return mark ? clientLine(r, mark, coach, nameOf) ?? { shown: c.adjusted, spoken: c.adjusted } : null;
}
/** Train draws a superset as one block, so it has one line: its rounds, or its one swap; anything else says only whose change. */
function blockChange({ rows }: Block, changes: CoachChanges, coach: string | null, nameOf: NameOf): Words | null {
  const changed = rows.filter((r) => changes.marks.has(r.order));
  if (rows.length === 1 || !changed.length) return rowChange(rows[0], changes, coach, nameOf);
  const marks = changed.map((r) => changes.marks.get(r.order));
  const bare = marks.findIndex((m) => !m?.added && !m?.was);
  if (bare >= 0) return rowChange(changed[bare], changes, coach, nameOf);
  const other = marks.some((m) => m?.added || (m?.was?.exercise_external_id ?? m?.was?.reps_or_duration_seconds ?? m?.was?.unit) !== undefined);
  const before = roundsOf(rows.map((r) => ({ sets: changes.marks.get(r.order)?.was?.sets ?? r.sets })));
  const now = roundsOf(rows);
  if (!other && before !== now) return clientRoundsLine(now, before, coach);
  // The weight and the note of an exercise go with it when it is swapped.
  const { exercise_external_id, weight_lbs, notes, ...more } = marks[0]?.was ?? {};
  const swapAlone = changed.length === 1 && exercise_external_id !== undefined && !Object.keys(more).length;
  return clientLine(changed[0], { was: swapAlone ? { exercise_external_id } : { notes: null } }, coach, nameOf);
}

/** The deep-forest week above the page. `children`: the tab's own header (title and icons), drawn light. */
export function TrainMasthead({ rows, today, state, own = [], children }: {
  rows: ReadonlyArray<Row>; today: string; state: TrainState; children?: React.ReactNode;
  /** OWN-WORKOUT-M: the days with a workout of the client's own. One has the same tick where the coach set nothing. */
  own?: readonly string[];
}) {
  const sc = useTheme().semanticColors;
  const insets = useScreenInsets();
  useStatusBarBand(sc.surface.masthead);
  const week = useMemo(() => {
    const coached = trainWeek(rows, today);
    const ticked = (date: string) => own.includes(date) && !rows.some((a) => dayOf(a) === date);
    return { ...coached, days: coached.days.map((mark, d) => (ticked(addDays(weekStartOf(today), d)) ? 'done' : mark)) };
  }, [rows, today, own]);
  const light = { color: sc.textOnAccent };
  const muted = { color: sc.textOnMastheadMuted };
  const bar = { backgroundColor: sc.surface.forestBand };
  const line = doneLine(week);
  return (
    <View testID="train-masthead" style={[s.mast, { backgroundColor: sc.surface.masthead, paddingTop: insets.top + layout.statusBarGap }]}>
      {children}
      <RefusedWorkoutCard assignments={rows} />
      {state === 'loading' ? (
        <View style={s.pad} testID="train-masthead-loading" accessible accessibilityLabel={c.loading}>
          <View style={s.row}>
            <View style={[s.flex, s.gap]}><View style={[s.line, bar, { width: '45%' }]} /><View style={[s.line, bar, { width: '60%' }]} /></View>
            <View style={[s.ringSkel, bar]} />
          </View>
          <View style={s.strip}>{DAY_LABELS.map((_, d) => <View key={d} style={[s.daySkel, bar]} />)}</View>
        </View>
      ) : state === 'failed' ? null : (
        <View style={s.pad} testID="train-week">
          <View style={s.row}>
            <View style={s.flex}>
              <Text maxFontSizeMultiplier={CAP} style={[typography.eyebrow, muted]}>{c.week}</Text>
              {week.total > 0 ? <Text maxFontSizeMultiplier={CAP} style={[typography.bodyMd, light]}>{line}</Text> : null}
            </View>
            {week.total > 0 ? (
              <SegmentedRing onDark size={88} segments={week.segments} label={line} testID="train-week-ring">
                <Text maxFontSizeMultiplier={1.15} style={[typography.h3, light, s.tabular]}>{`${week.done}/${week.total}`}</Text>
              </SegmentedRing>
            ) : null}
          </View>
          <View style={s.strip}>
            {week.days.map((mark, d) => (
              <View key={d} style={s.day}>
                <DayLetter onDark letter={DAY_LABELS[d]} state={mark} />
                <DayMark onDark state={mark} day={week.dates[d]} label={`${week.dates[d]}, ${c.day[mark]}`} testID={`train-day-${d}`} />
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

/**
 * The tab's header alone with the flag off; on the masthead with it on (so no status-bar change when off), and under it,
 * once the week is read, the missed-day card (MISSED-DAY-CARD-M). `tip`, Roman's card, opens in view: right under the header.
 */
export function TrainHead({ on, reading, wait, userId, physician, tip, children, ...rest }: Omit<React.ComponentProps<typeof TrainMasthead>, 'rows'> & {
  on: boolean; rows: ReadonlyArray<TrainWorkout>; reading?: boolean; wait?: StartWait; userId?: string; physician?: PhysicianOk; tip?: React.ReactNode;
}) {
  if (!on) return <>{children}<RefusedWorkoutCard assignments={rest.rows} />{tip}</>;
  return (
    <>
      <TrainMasthead {...rest}>{children}</TrainMasthead>
      {tip}
      {rest.state === 'ready' ? <MissedDayCard rows={rest.rows} today={rest.today} reading={reading} wait={wait} userId={userId} physician={physician} /> : null}
    </>
  );
}

/**
 * Under the masthead: today's workout, Start workout, the coach's note, the details, the blocks. With it done, or with none
 * today, what is done and the next one (TRAIN-DONE). With no workout ever set, a calm empty line (the tab's own workout stays
 * the one forest action below it); with every workout done on other days, nothing.
 * MISSED-DAY-CARD-M: a missed day this week is the card's (featuredWorkout falls back to it only when nothing is open today
 * or later), so the day shows nothing rather than the same workout twice.
 */
export function TrainDay({ workout: featured, rows, saved = [], reading, wait, physician, hasAny, state, noneRead = false, coachless, coachId, userId, onStart, onOpen, onRetry, today, runs = null }: {
  workout: TrainWorkout | null; rows?: ReadonlyArray<TrainWorkout>; reading?: boolean; wait?: StartWait; physician?: PhysicianOk; hasAny: boolean; state: TrainState; coachless: boolean;
  coachId?: string | null; userId?: string; onStart: (params: StartParams) => void; onRetry: () => unknown; today: string;
  /** `failed`, and the rest of the tab was not read either: this is the one line of the page (NO-SIGNAL-WORKOUT). */
  noneRead?: boolean;
  /** The client's saved workouts, and the page of one workout of the coach's. */
  saved?: ReadonlyArray<SavedWorkout>; onOpen?: (assignmentId: string) => void;
  /** RUN-LOG-M: the rows for a run, as drawn: under Start and the coach's note, over the exercises; on every other day after it. */
  runs?: React.ReactNode;
}) {
  const { workout, plan, names, nameOf: known, loading: namesLoading, waiting, off, resume, start } = useWorkoutStart(
    featured && isMissedThisWeek(featured, today) ? null : featured,
    { rows: rows ?? (featured ? [featured] : []), reading, wait, userId, open: onStart },
  );
  const sc = useTheme().semanticColors;
  const ink = { color: sc.textPrimary };
  const muted = { color: sc.textMuted };
  const [italic] = useFonts({ CormorantGaramond_400Regular_Italic });
  const coaches = useMyCoaches(!coachless && !!userId).data;
  // The empty line names the client's coach; a note is signed only by the coach who wrote it (a note
  // kept from a former coach shows unsigned, never under the current coach's name).
  const coachName = coachless ? null : trainCoachName(coaches, coachId);
  const coach = (id: string) => (coachless ? null : coachFirstName(coaches, id));
  const nameOf = (id: string) => names[id] || prettifyExerciseName(id) || 'Exercise';
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try { await onRetry(); } finally { setRetrying(false); }
  };

  const withRuns = (day: React.ReactNode) => <>{day}{runs}</>;
  if (state === 'loading') {
    return withRuns(
      <View style={s.body} testID="train-day-loading" accessible accessibilityLabel={c.loading}>
        <View style={[s.line, s.overSkel, { backgroundColor: sc.border }]} />
        <View style={[s.line, s.titleSkel, { backgroundColor: sc.border }]} />
        {/* No words: nobody knows yet whether there is a workout to start. */}
        <View style={[s.startWrap, s.startSkel, { backgroundColor: sc.border }]} testID="train-start-loading" />
        <View style={[s.cardSkel, { backgroundColor: sc.border }]} />
        {[0, 1, 2].map((i) => <View key={i} style={[s.rowSkel, { borderTopColor: sc.border }]}><View style={[s.line, { width: '50%', backgroundColor: sc.border }]} /></View>)}
      </View>
    );
  }
  if (state === 'failed') {
    return withRuns(
      <View style={s.body} testID="train-day-failed" accessibilityRole="alert">
        <Text style={[typography.body, ink]}>{noneRead ? c.noneRead : c.failed}</Text>
        <QuietTextButton label={c.retry} onPress={() => void retry()} disabled={retrying} testID="train-retry" />
      </View>
    );
  }
  const { done, next } = dayPlan(rows, today);
  if ((!workout || !plan) && (done.length > 0 || next)) {
    return withRuns(
      <View style={s.body} testID={done.length ? 'train-done' : 'train-rest'}>
        {done.length ? done.map((a, i) => (
          <View key={a.id} style={i > 0 && s.another}>
            {i > 0 && dayOf(a) === dayOf(done[i - 1]) ? null : <Text maxFontSizeMultiplier={CAP} style={[typography.eyebrow, muted, s.over]}>{dayTitle(a, today)}</Text>}
            <Text accessibilityRole="header" style={[typography.h1, ink]}>{nameOfDay(a)}</Text>
            <View style={s.doneRow}>
              <Ionicons name="checkmark-circle" size={22} color={sc.accentText} accessibilityElementsHidden importantForAccessibility="no" />
              <Text style={[typography.body, ink, s.tabular, s.flex]} testID="train-done-line">{doneWords(a, saved)}</Text>
            </View>
            <QuietTextButton label={c.see} onPress={() => onOpen?.(a.id)} style={s.see} testID="train-see" />
          </View>
        )) : (
          <>
            <Text maxFontSizeMultiplier={CAP} style={[typography.eyebrow, muted, s.over]}>{c.today}</Text>
            <Text accessibilityRole="header" style={[typography.h1, ink]}>{c.restDay}</Text>
          </>
        )}
        {next ? (
          <QuietRow label={c.next(dayInWords(dayOf(next), today), nameOfDay(next))} onPress={() => onOpen?.(next.id)} style={[s.next, { borderTopColor: sc.border }]} testID="train-next" />
        ) : null}
      </View>
    );
  }
  if (!workout || !plan) {
    if (hasAny) return withRuns(null);
    const first = c.firstPlan(coachName);
    return withRuns(
      <View style={s.body} testID="train-day-empty">
        {coachless || !coachId ? null : (
          <View style={[s.card, schemeCard]} testID="train-first-card" accessible accessibilityLabel={first}>
            {coachName ? (
              <View style={[s.avatar, { backgroundColor: sc.surface.masthead }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Text maxFontSizeMultiplier={1.15} style={[typography.h3, { color: sc.textOnAccent }]}>{coachName.charAt(0).toUpperCase()}</Text>
              </View>
            ) : null}
            <View style={s.flex}><Text style={[s.note, italic && s.italic, ink]}>{first}</Text></View>
          </View>
        )}
        {coachless ? <Text maxFontSizeMultiplier={CAP} style={[typography.eyebrow, muted, s.over]}>{c.yourPlan}</Text> : null}
        <Text accessibilityRole="header" style={[typography.h1, ink]}>{c.nothing}</Text>
        {coachless ? null : <Text style={[typography.body, ink, s.lede]}>{c.whenPlan(coachName ?? c.yourCoach)}</Text>}
      </View>
    );
  }

  const { changes, changedSince } = plan;
  const by = coach(changes.by);
  // The day's note first; before the coach writes one, the first coach note in its rows (plan C1 section 8). None while the
  // exercises are not the newest: it may speak of those. A note of a ready program is nobody's letter: when the coach wrote none,
  // the first one stands in the row of its exercise (CLIENT-MENDS-M).
  const dayNote = workout.client_note?.trim();
  const mark = (e?: AssignmentExercise) => (e ? changes.marks.get(e.order) : undefined);
  const notes = coachless || changedSince ? [] : plan.exercises.filter((e) => noteForClient(e.notes));
  const noted = notes.find((e) => !isReadyNote(e.notes) || mark(e)?.added || mark(e)?.was?.notes !== undefined);
  const note = coachless || changedSince ? undefined : dayNote || noteForClient(noted?.notes);
  const ready = note ? undefined : notes[0];
  const edited = mark(noted);
  const writer = dayNote ? changes.noteBy : edited?.added || edited?.was?.notes !== undefined ? changes.by : workout.assigned_by_coach_id;
  const takenOut = clientTakenOutLine(changes.removed, by, known, plan.exercises.map((e) => e.exercise_external_id));
  const minutes = plan.durationMinutes ? ` · ${c.minutes(plan.durationMinutes)}` : '';
  // The day's own that are done: not a missed day that was caught up today.
  const before = dayOf(workout) === today ? done.filter((a) => dayOf(a) >= today) : [];
  return (
    <View style={s.body} testID="train-day">
      {before.map((a) => (
        <Pressable
          key={a.id} accessibilityRole="button" accessibilityLabel={`${nameOfDay(a)}, ${doneWords(a, saved)}`} onPress={() => onOpen?.(a.id)}
          style={({ pressed }) => [s.before, { borderBottomColor: sc.border }, pressed && s.pressed]} testID="train-before"
        >
          <Ionicons name="checkmark-circle" size={22} color={sc.accentText} />
          <View style={s.flex}>
            <Text style={[typography.h4, ink]}>{nameOfDay(a)}</Text>
            <Text style={[typography.bodySmall, muted, s.tabular]}>{doneWords(a, saved)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={sc.textMuted} />
        </Pressable>
      ))}
      <Text maxFontSizeMultiplier={CAP} style={[typography.eyebrow, muted, s.over]}>{before.length ? c.second(before.length) : dayTitle(workout, today)}</Text>
      <Text accessibilityRole="header" style={[typography.h1, ink]}>{drawnPlanName(plan.name, 'train')}</Text>
      <View style={s.startWrap}>
        <PhysicianStart physician={physician} starts={!resume} on="train">
          {(quiet) => (
            <PrimaryButton
              label={namesLoading ? c.names : resume ? c.resume : c.start} onPress={() => { if (start()) void HapticService.mediumImpact(); }}
              loading={namesLoading || waiting} disabled={off} haptic={false} tone={quiet ? 'outline' : 'forest'}
              accessibilityHint={`Opens ${drawnPlanName(plan.name, 'train')} as a live workout`} testID="train-start"
            />
          )}
        </PhysicianStart>
      </View>
      {changedSince ? <Text style={[typography.bodySmall, ink, s.since]} testID="train-changed-since">{clientStartedLine(by)}</Text> : null}
      {runs ? <View style={s.runs}>{runs}</View> : null}
      {dayOf(workout) === today && (changes.marks.size > 0 || changes.removed.length > 0) ? (
        <Text style={[typography.h4, ink, s.lead]} testID="train-adjusted-lead">{c.adjustedToday(by)}</Text>
      ) : null}
      {note ? <CoachNoteCard note={note} author={coach(writer)} /> : null}
      <Text style={[typography.bodySmall, muted, s.tabular, s.meta]} testID="train-details">{`${c.exercises(plan.exercises.length)}${minutes}`}</Text>
      {blocksOf(plan.exercises).map((b) => {
        const changed = blockChange(b, changes, by, known);
        const reason = b.rows.map((r) => changes.marks.get(r.order)?.reason).find(Boolean);
        const noted = !!ready && b.rows.includes(ready);
        return (
          <View key={b.letter} style={[s.block, noted && s.noted, { borderTopColor: sc.border }]} accessible testID={`train-block-${b.letter}`}>
            <View style={[s.letter, { borderColor: sc.data.moss }]}>
              <Text maxFontSizeMultiplier={1.15} style={[typography.h3, ink]}>{b.letter}</Text>
            </View>
            <View style={[s.flex, changed && [s.changed, schemeCard]]}>
              <Text style={[typography.h4, ink]}>{b.rows.map((r) => nameOf(r.exercise_external_id)).join(' + ')}</Text>
              <Text style={[typography.bodySmall, muted, s.tabular]}>{blockLine(b, changes)}</Text>
              {/* Tabular figures make the hyphen of a name as wide as a figure: "Push - up". */}
              {changed ? (
                <Text style={[typography.bodySmall, s.mark, !changed.shown.includes('-') && s.tabular, { color: sc.accentText }]} accessibilityLabel={changed.spoken}
                  testID={`train-block-${b.letter}-adjusted`}>
                  {changed.shown}
                </Text>
              ) : null}
              {noted ? <Text style={[typography.bodySmall, ink, s.rowNote]}>{noteForClient(ready?.notes)}</Text> : null}
              {reason ? <Text style={[typography.h3, italic && s.italic, ink, s.reason]} testID={`train-block-${b.letter}-reason`}>{reason}</Text> : null}
            </View>
          </View>
        );
      })}
      {takenOut ? <Text style={[typography.bodySmall, ink, s.out, { borderTopColor: sc.border }]} testID="train-taken-out">{takenOut}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  ...noteCardStyles,
  mast: { borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet, paddingBottom: 24, marginBottom: 24 },
  pad: { paddingHorizontal: layout.gutter },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  gap: { gap: 10 },
  strip: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  day: { alignItems: 'center', gap: 6, minWidth: 40 },
  tabular: { fontVariant: ['tabular-nums'] },
  line: { height: 14, borderRadius: radius.control },
  ringSkel: { width: 88, height: 88, borderRadius: radius.pill },
  daySkel: { width: 36, height: 36, borderRadius: radius.pill, marginTop: 20 },
  body: { marginHorizontal: layout.gutter, marginBottom: 24 },
  over: { marginBottom: 8 },
  lede: { marginTop: 8 },
  startWrap: { marginTop: 16, marginBottom: 20 },
  startSkel: { height: layout.buttonHeight, borderRadius: radius.button },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  see: { marginTop: 4, marginLeft: -4 },
  another: { marginTop: 24 },
  next: { marginTop: 20, borderTopWidth: StyleSheet.hairlineWidth },
  before: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: layout.rowMinHeight, paddingBottom: 14, marginBottom: 20, borderBottomWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
  /** The rows bring their own gutter and their own air over them. */
  runs: { marginHorizontal: -layout.gutter, marginTop: -16 },
  meta: { marginBottom: 12 },
  lead: { marginBottom: 12 },
  since: { marginBottom: 16 },
  out: { paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth },
  changed: { borderLeftWidth: 3, borderTopRightRadius: radius.card, borderBottomRightRadius: radius.card, paddingVertical: 10, paddingHorizontal: 14 },
  mark: { fontFamily: 'Inter_600SemiBold', marginTop: 2 },
  reason: { marginTop: 6 },
  rowNote: { marginTop: 4 },
  noted: { alignItems: 'flex-start' }, // the letter stays beside the name, not beside the note
  block: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: layout.rowMinHeight, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  letter: { width: 32, height: 32, borderRadius: radius.control, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  overSkel: { width: '30%', marginBottom: 8 },
  titleSkel: { width: '55%', height: 28, marginVertical: 6 },
  cardSkel: { height: 120, borderRadius: radius.card, marginBottom: 16 },
  rowSkel: { minHeight: layout.rowMinHeight, justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth },
});
