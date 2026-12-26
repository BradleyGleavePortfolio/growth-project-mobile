/**
 * COACH-REMOVES-ANY-M: "On Maya's plan now" in the client's file, Workouts: everything on the plan that is not finished,
 * whoever made it, as the server lists it (GET /coach/clients/:id/planned-workouts), each with Remove, and with Edit for
 * whoever may change the days. A server that has no such list, or refuses it to this coach, leaves the whole part out.
 */
import React, { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View, type ScrollView, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { programsApi, type PlannedProgram, type PlannedTarget, type PlannedWorkout, type PlannedWorkouts } from '../../../api/programsApi';
import { useOpenSupport } from '../../../components/ai/useOpenSupport';
import { useInvalidatePrograms } from '../../../hooks/usePrograms';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useTheme } from '../../../theme/ThemeProvider';
import { spacing } from '../../../theme/tokens';
import { errorStatus } from '../../../types/common';
import { placeOnPage } from '../../../ui/layout/keepInView';
import { QuietError } from '../../../ui/states/QuietStates';
import { dayStart, instantDay } from '../../../utils/workout/workoutDay';
import { SmallButton, plural } from '../programs/ProgramUi';
import { allLine, allText, programLine, programText, useTakeOff, workoutLine, workoutText, type TakeOff } from '../programs/takeOffPlan';

export interface ClientPlan {
  clientId: string;
  /** Today where the client is, by the week read; this phone's own day until that is known. */
  today?: string;
  /** Another number: the list is read again. */
  reload: number;
  /** Something left the plan. */
  onChanged: () => void;
  /** The file's scroll view, to bring an answer into sight. */
  page?: RefObject<ScrollView | null>;
  /** PLAN-DAY-DOORS-M: opens the client's own days for a program or for one workout. Left out, no row has Edit. */
  onEdit?: (at: PlanDoor) => void;
}
/** Where the page of the client's days opens. A program: its next open day, else the week of `day`, its last one. */
export type PlanDoor = { day: string; workoutId?: string; programId?: string };
/** `look`: the tab's own text styles, so the part reads as the rest of it. */
type Props = ClientPlan & { first: string; look: { heading: TextStyle; body: TextStyle; meta: TextStyle; rule: ViewStyle } };
interface Row extends TakeOff { name: string; lines: string[]; from: string; door: PlanDoor }

const FIRST_WORKOUTS = 5;
const FROM = new Map([['sign_up', 'From sign-up'], ['former_coach', 'From a former coach'], ['team', 'From your team']]);
const NUMBERS = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
/** The tabs of the file stay at its top, over what scrolls under them. */
const UNDER_TABS = 72;
const AIR = 12;
const FAR = 300 * 86_400_000;

/** A plain date in words; with its year only when it is so far from today that the words alone could mean two days. */
function dayWords(day: string, today: string, style: Intl.DateTimeFormatOptions): string {
  const [on, now] = [dayStart(day), dayStart(today)];
  const far = !!on && !!now && Math.abs(on.getTime() - now.getTime()) > FAR;
  return on?.toLocaleDateString('en-US', { ...style, day: 'numeric', ...(far ? { year: 'numeric' } : {}) }) ?? '';
}

/** The plan as it stands once these rows are gone, until the server's own answer is here. */
function without(plan: PlannedWorkouts, ids: string[]): PlannedWorkouts {
  const stays = ({ id }: { id: string }) => !ids.includes(id);
  const [programs, workouts] = [plan.programs.filter(stays), plan.single_workouts.filter(stays)];
  return {
    programs, single_workouts: workouts,
    single_workouts_total: plan.single_workouts_total - (plan.single_workouts.length - workouts.length),
    programs_on_same_days: programs.length < plan.programs.length ? 0 : plan.programs_on_same_days,
  };
}

/**
 * What a removal answers stands where the row was tapped. It is in sight there, but not when many rows went with it or when
 * it is longer than what it stands for: then the file moves just enough, once for each answer.
 */
function InSight({ page, style, children }: { page: Props['page']; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const [box, seen] = [useRef<View>(null), useRef(false)];
  const still = useReducedMotion();
  const show = () => {
    if (seen.current) return;
    seen.current = true;
    // The ref of a scroll view is the native view itself; React Native's types say less.
    (page?.current as unknown as View | null)?.measureInWindow((_x, top, _w, room) => box.current?.measureInWindow((_bx, y, _bw, tall) => {
      const place = placeOnPage(page?.current ?? null, box.current);
      const over = y - top - UNDER_TABS;
      const move = over < 0 ? over : Math.max(0, Math.min(over, y + tall + AIR - (top + room)));
      if (place && move !== 0) page?.current?.scrollTo({ y: Math.max(0, place.top - (y - top) + move), animated: !still });
    }));
  };
  return <View ref={box} testID="client-plan-now-answer" accessibilityLiveRegion="polite" onLayout={show} style={style}>{children}</View>;
}

export function ClientPlanNow(props: Props) {
  const { clientId, reload, first, look } = props;
  const [plan, setPlan] = useState<PlannedWorkouts | null>(null);
  const [read, setRead] = useState<'loading' | 'ok' | 'failed' | 'absent'>('loading');
  const [readFor, setReadFor] = useState(reload); // the number the list on the page was read for
  const newest = useRef(0); // an older answer that comes in late is not drawn
  const load = useCallback(async () => {
    const mine = ++newest.current;
    setRead('loading');
    try {
      const answer = await programsApi.plannedWorkouts(clientId);
      if (!Array.isArray(answer?.programs) || !Array.isArray(answer.single_workouts)) throw new Error('not a plan');
      if (mine !== newest.current) return;
      setPlan(answer);
      setReadFor(reload);
      setRead('ok');
    } catch (err) {
      if (mine !== newest.current) return;
      const refused = [403, 404].includes(errorStatus(err) ?? 0);
      if (refused) setPlan(null);
      setRead(refused ? 'absent' : 'failed');
    }
  }, [clientId, reload]);
  useEffect(() => {
    void load();
    return () => { newest.current += 1; };
  }, [load]);

  if (read === 'absent') return null;
  const failed = read === 'failed' ? <QuietError layout="inline" message="The plan did not load." onRetry={() => void load()} /> : null;
  return (
    <View testID="client-plan-now" style={[look.rule, { paddingBottom: plan ? 0 : spacing.xl, marginBottom: spacing.xl }]}>
      {plan ? (
        <>
          <Text accessibilityRole="header" style={[look.heading, { marginBottom: spacing.sm }]}>{`On ${first}'s plan now`}</Text>
          {failed}
          <PlanRows {...props} plan={plan} readFor={readFor} onGone={(ids) => { setPlan((now) => now && without(now, ids)); void load(); }} />
        </>
      ) : failed ?? <Text style={look.body}>{`Loading ${first}'s plan`}</Text>}
    </View>
  );
}

function PlanRows({ clientId, reload, first, today: clientDay, look, page, onChanged, onEdit, plan, readFor, onGone }: Props & { plan: PlannedWorkouts; readFor: number; onGone: (ids: string[]) => void }) {
  const { semanticColors: sc } = useTheme();
  const invalidatePrograms = useInvalidatePrograms();
  const support = useOpenSupport();
  const [all, setAll] = useState(false);
  const { answer, ask } = useTakeOff(({ ids }) => {
    onGone(ids);
    onChanged();
    void invalidatePrograms();
  });
  // What went is said until the list is read for a later number: the same program may be on the plan again by then.
  const [came, setCame] = useState({ answer, reload });
  if (came.answer !== answer) setCame({ answer, reload });
  useEffect(() => {
    if (Platform.OS === 'ios' && answer && answer.is !== 'running') AccessibilityInfo.announceForAccessibility(answer.line);
  }, [answer]);
  const today = clientDay || instantDay(new Date());
  const { programs, single_workouts: workouts, single_workouts_total: total, programs_on_same_days: together } = plan;

  /** What every removal here shares: who is asked for, the title, and the request with its target as it is now. */
  const off = (id: string, ids: string[], at: number, what: string, target: PlannedTarget) => ({
    id, ids, at, title: `Remove ${what} from ${first}'s plan?`, send: (key: string) => programsApi.removePlanned(clientId, target, key),
  });
  const gone = (what: string) => `${what} is off ${first}'s plan.`;
  const program = (p: PlannedProgram, at: number): Row => {
    const days = [...new Set([p.first_on, p.last_on])].map((d) => dayWords(d, today, { month: 'short' }));
    const missed = p.missed === 0 ? '' : p.left === 1 ? ', missed' : `, ${p.missed} of them missed`;
    const counts = p.done === null ? `${p.left} left` : `${p.done} of ${plural(p.workouts, 'workout', 'workouts')} done, ${p.left} left${missed}`;
    return {
      ...off(p.id, [p.id], at, p.name, { program_id: p.id }), name: p.name, lines: [days.join(' to '), counts], from: p.from, door: { programId: p.id, day: p.first_on },
      text: programText(first, p.left, p.done, p.missed > 0 ? 'missed' : ''), line: (sent) => programLine(gone(p.name), sent),
    };
  };
  const workout = (w: PlannedWorkout, at: number): Row => {
    const day = dayWords(w.planned_on, today, { weekday: 'long', month: 'long' });
    const past = w.planned_on < today;
    return {
      ...off(w.id, [w.id], at, w.name, { workout_ids: [w.id] }), name: w.name, lines: [past ? `Was planned for ${day}` : day], from: w.from, door: { day: w.planned_on, workoutId: w.id },
      text: workoutText(first, `It ${past ? 'was' : 'is'} planned for ${day}.`), line: (sent) => workoutLine(first, gone(w.name), sent),
    };
  };
  const everyWorkout = (): TakeOff => {
    const ids = workouts.map(({ id }) => id);
    return {
      ...off('all', ids, programs.length, `${ids.length} single workouts`, { workout_ids: ids }),
      text: allText(first), line: (sent) => allLine(first, ids.length, sent),
    };
  };
  const rows = [
    ...programs.map(program),
    ...(all ? workouts : workouts.slice(0, FIRST_WORKOUTS)).map((w, i) => workout(w, programs.length + i)),
  ];

  const row = { borderTopWidth: StyleSheet.hairlineWidth, borderColor: sc.border, paddingVertical: spacing.lg };
  const name = [look.body, { color: sc.textPrimary }];
  /** The line of its own for the buttons of a row; the answer of a removal that failed stands over it. */
  const buttons = (what: TakeOff, label: string, hint: string, edit?: { spoken: string; onPress: () => void }) => {
    const mine = answer?.what.id === what.id ? answer : null;
    const failed = mine?.is === 'failed' ? mine : null;
    const help = failed?.support && support ? [{ label: 'Contact support', onPress: () => { support(); } }] : [];
    return (
      <>
        {failed ? <InSight page={page}><QuietError layout="inline" message={failed.line} onRetry={failed.again ?? undefined} actions={help} /></InSight> : null}
        {failed?.again && !edit ? null : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.sm }}>
            {edit ? <SmallButton {...edit} label="Edit" disabled={answer?.is === 'running'} /> : null}
            {failed?.again ? null : (
              <SmallButton
                tone="danger" label={mine?.is === 'running' ? 'Removing' : label} disabled={answer?.is === 'running'}
                accessibilityHint={hint} onPress={() => ask(what)}
              />
            )}
          </View>
        )}
      </>
    );
  };
  const done = answer?.is === 'done' && readFor <= came.reload ? answer : null;
  const doneAt = done ? Math.min(done.what.at, rows.length) : -1;
  const line = done ? <InSight page={page} style={row}><Text style={name}>{done.line}</Text></InSight> : null;

  return (
    <>
      {together >= 2 ? <Text style={[look.meta, { marginBottom: spacing.md }]}>{`${NUMBERS[together] ?? together} programs have workouts on the same days.`}</Text> : null}
      {rows.map((r, i) => (
        <React.Fragment key={r.id}>
          {doneAt === i ? line : null}
          <View style={row}>
            <Text style={name}>{r.name}</Text>
            {[...r.lines, FROM.get(r.from)].map((words) => (words ? <Text key={words} style={look.meta}>{words}</Text> : null))}
            {buttons(r, 'Remove', `Takes ${r.name} off ${first}'s plan`, onEdit && { spoken: `Edit ${r.name}`, onPress: () => onEdit(r.door) })}
          </View>
        </React.Fragment>
      ))}
      {doneAt === rows.length ? line : null}
      {programs.length + total === 0 ? <Text style={[look.body, { paddingBottom: spacing.xl }]}>Nothing planned right now.</Text> : null}
      {workouts.length > FIRST_WORKOUTS ? (
        <View style={row}>
          {all ? (
            <>
              {total > workouts.length ? <Text style={look.meta}>{`Showing ${workouts.length} of ${total}`}</Text> : null}
              {buttons(everyWorkout(), total > workouts.length ? `Remove these ${workouts.length}` : `Remove all ${total}`, `Takes ${workouts.length} single workouts off ${first}'s plan`)}
            </>
          ) : (
            <SmallButton label={total > workouts.length ? `Show ${workouts.length} of ${total}` : `Show all ${total}`} onPress={() => setAll(true)} />
          )}
        </View>
      ) : null}
    </>
  );
}
