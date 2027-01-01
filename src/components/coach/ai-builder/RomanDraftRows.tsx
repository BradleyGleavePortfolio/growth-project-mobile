/**
 * ASK-ROMAN-BESIDE-M (style C): the workout with Roman's draft in it, row by row. What Roman adds or changes lies on leafWash with
 * a moss line at the left and a cross at the right; what the coach takes out turns white again. The coach's own rows stand between
 * them and rest: nothing is opened or moved while a draft waits, and nothing here is saved.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { AiBuilderChange } from '../../../api/aiBuilderApi';
import { useCoachItalic } from '../../../screens/client/workouts/workoutStyleC';
import type { DraftExerciseRow } from '../../../screens/coach/CoachWorkoutBuilderScreen';
import { blocksIn } from '../../../screens/coach/client-plan/planDraft';
import { letterAt } from '../../../screens/coach/client-plan/planWeek';
import { useTheme } from '../../../theme/ThemeProvider';
import { forestPop, layout, spacing, typography, voiceShades } from '../../../theme/tokens';
import { restSpoken, restWords, setsWords, type NameOf } from '../../../utils/workout/changeLine';
import { exerciseById } from '../../../utils/workout/exerciseSearch';
import { typeWord } from '../workout-builder/BuilderMenu';
import { Letter, loadWords, makeStyles as rowStyles, Together } from '../workout-builder/BuilderRows';
import CoachExerciseName from '../workout-builder/CoachExerciseName';
import { ownName, type FoundNames } from '../workout-builder/foundNames';
import { contextLine, DRAFT_WORDS, droppedLine, UNNAMED_CHANGE } from './aiBuilderCopy';
import { rowWith, wasWords, type DraftLine, type PlacedDraft } from './romanDraft';
import type { AiBuilderController } from './useAiBuilder';

/** A row that comes in: from pale and a little low to its place. */
const COMES = { damping: 18, stiffness: 220, mass: 1, useNativeDriver: true } as const;
const minutesWord = (m: number) => `${m} min`;

/** What the rows need of Roman's answer: of the builder's one workout, or of one day of a week (ROMAN-WEEK). */
export type DraftShown = Pick<AiBuilderController, 'proposal' | 'phase' | 'shown' | 'full' | 'kept' | 'isIn' | 'toggle'>;
interface Props {
  ai: DraftShown;
  draft: PlacedDraft;
  names: FoundNames;
  plan: { name: string; type: string; minutes: number | null }; // the coach's own, to say what a new one takes the place of
  clientFirst?: string;
}
export default function RomanDraftRows({ ai, draft, names, plan, clientFirst }: Props) {
  const { semanticColors: sc } = useTheme();
  const s = useMemo(() => rowStyles(sc), [sc]);
  const p = ai.proposal;
  if (!p) return null;
  const there = new Set(p.changes.slice(0, ai.shown).map((c) => c.change_id));
  const next = p.changes[ai.shown]?.change_id;
  const nameOf: NameOf = (id) => names.get(id) ?? exerciseById(id)?.name;
  const { isIn } = ai;
  const off = ai.phase === 'applying';
  const side = (c: AiBuilderChange, name: string, whole: boolean) => <Side key={c.change_id} change={c} name={name} whole={whole} isIn={isIn(c.change_id) || !there.has(c.change_id)} off={off || !there.has(c.change_id)} onPress={() => ai.toggle(c.change_id)} />;
  // An added row that has not come yet: the next one is pale, the ones after it are not drawn.
  const drawn = draft.lines.filter((l) => l.own || there.has(l.key) || l.key === next).map((line) => {
    const row = rowWith(line, isIn);
    return { line, row, superset_group_id: row.superset_group_id };
  });
  const nameRow = (r: DraftExerciseRow) => names.get(r.exercise_external_id) ?? (r.display_name !== r.exercise_external_id ? r.display_name : exerciseById(r.exercise_external_id)?.name ?? ownName(r.exercise_external_id));
  const rowOf = (line: DraftLine, row: DraftExerciseRow, letter: string | null, inner: boolean) => (
    <DraftRow key={line.key} line={{ ...line, changes: line.changes.filter((c) => there.has(c.change_id) || (!line.own && c.change_id === next)) }} row={row} name={nameRow(row)} letter={letter} inner={inner}
      pale={!line.own && !there.has(line.key)} names={names} nameOf={nameOf} isIn={isIn} side={side} s={s} />
  );
  return (
    <View testID="ai-builder-review">
      {draft.over.filter((c) => there.has(c.change_id)).map((c) => (
        <OverLine key={c.change_id} change={c} isIn={isIn(c.change_id)} wanted={!!ai.kept[c.change_id]} order={draft.orders[c.change_id] ?? null} plan={plan} nameOf={(id) => nameOf(id) ?? ownName(id)} side={side} />
      ))}
      {blocksIn(drawn).map((block, i) => (
        <View key={block[0].line.key}>
          {block.length > 1 ? <Together rows={block.map((b) => b.row)} letter={letterAt(i)} name={block.map((b) => nameRow(b.row)).join(' + ')} arrows={false} s={s} /> : null}
          {block.map((b) => rowOf(b.line, b.row, block.length > 1 ? null : letterAt(i), block.length > 1))}
        </View>
      ))}
      {draft.under.filter((l) => there.has(l.key)).map((l) => rowOf(l, rowWith(l, isIn), null, false))}
      {ai.full ? (
        <View style={st.quiet}>
          {p.context_used.length ? <Text style={[st.small, { color: sc.textMuted }]}>{contextLine(p.context_used, clientFirst)}</Text> : null}
          {p.changes.length ? <Text style={[st.small, { color: sc.textMuted }]}>{p.summary}</Text> : null}
          {p.dropped.length ? <Text style={[st.small, { color: sc.textMuted }]}>{droppedLine(p.dropped.length, p.dropped[0]?.reason ?? null)}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

type SideOf = (c: AiBuilderChange, name: string, whole: boolean) => React.ReactElement;
/** The cross of one change, or the way back. `whole`: the change is the exercise itself, which Roman adds. */
function Side({ change, name, whole, isIn, off, onPress }: { change: AiBuilderChange; name: string; whole: boolean; isIn: boolean; off: boolean; onPress: () => void }) {
  const back = whole ? 'Put back' : 'Use change';
  const label = isIn ? (whole ? `Take out ${name}` : `Take out this change: ${name}`) : `${back}${whole ? ' ' : ': '}${name}`;
  return (
    <Pressable testID={`ai-keep-${change.change_id}`} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={onPress}
      style={({ pressed }) => [isIn ? st.cross : st.back, !isIn && whole && st.beside, pressed && st.pressed]}>
      {isIn ? <Ionicons name="close-outline" size={24} color={forestPop.forest} /> : <Text style={st.backWord}>{back}</Text>}
    </Pressable>
  );
}

interface RowProps {
  line: DraftLine; row: DraftExerciseRow; name: string; letter: string | null; inner: boolean; pale: boolean;
  names: FoundNames; nameOf: NameOf; isIn: (id: string) => boolean; side: SideOf; s: ReturnType<typeof rowStyles>;
}
function DraftRow({ line, row, name, letter, inner, pale, names, nameOf, isIn, side, s }: RowProps) {
  const italic = useCoachItalic();
  const [open, setOpen] = useState(false); // why Roman does this
  const come = useRef(new Animated.Value(pale ? 0 : 1)).current;
  useEffect(() => { if (!pale) Animated.spring(come, { ...COMES, toValue: 1 }).start(); }, [come, pale]);
  const [first] = line.changes;
  const whole = !line.own;
  const out = whole && !pale && !isIn(first.change_id); // an addition the coach does not want: struck through, its other changes go with it
  const changes = out ? [first] : line.changes;
  const gone = changes.some((c) => c.kind === 'removed' && isIn(c.change_id));
  const wash = pale || changes.some((c) => isIn(c.change_id));
  const sets = row.sets > 0 ? setsWords(row) : null;
  const load = loadWords(row);
  const note = row.notes?.trim();
  /** One change in words: what it was, or what it would be where two stand on one row and this one is out. */
  const words = (c: AiBuilderChange) => {
    if (c.kind === 'removed') return isIn(c.change_id) || changes.length > 1 ? { shown: DRAFT_WORDS.takesOut, spoken: DRAFT_WORDS.takesOut } : null;
    if (c.kind === 'added') return null;
    if (isIn(c.change_id)) return wasWords(c, nameOf);
    if (changes.length === 1) return null;
    const would = wasWords({ ...c, before: c.after, after: c.before }, nameOf);
    return { shown: would.shown.replace(/^was /, ''), spoken: would.spoken.replace(/^was /, '') };
  };
  const alone = changes.length === 1 || whole; // its button stands at the right of the row; else each has a line of its own
  const own = alone ? changes.slice(1) : changes;
  const top = alone && changes[0] ? words(changes[0]) : null;
  const warnings = changes.filter((c) => isIn(c.change_id)).flatMap((c) => c.warnings);
  const said = [letter, name, sets?.spoken.replace(/ sets? of /, ' by '), sets && load?.spoken, sets && restSpoken(row.rest_seconds), top?.spoken, note].filter(Boolean).join(', ');
  const heard = [said, out || (changes.length > 0 && !wash) ? 'Not applied' : null, ...warnings.map((w) => `Warning: ${w}`), ...changes.map((c) => c.reason)].filter(Boolean).map((t) => t?.replace(/\.$/, '')).join('. ');
  const motion = { opacity: come.interpolate({ inputRange: [0, 1], outputRange: [0.42, 1], extrapolate: 'clamp' }), transform: [{ translateY: come.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] };
  return (
    <Animated.View testID={first ? `ai-change-${first.change_id}` : `row-of-${line.key}`} style={[st.band, wash && st.wash, whole && motion]}
      importantForAccessibility={pale ? 'no-hide-descendants' : undefined} accessibilityElementsHidden={pale}>
      <View style={[st.line, wash ? st.washLine : { backgroundColor: s.block.borderTopColor }]} />
      {wash ? <View style={st.moss} /> : null}
      <View style={[st.across, out && st.middle]}>
        <Pressable accessible accessibilityLabel={`${heard}.`} disabled={!changes.length || pale} onPress={() => setOpen(!open)} style={({ pressed }) => [s.row, s.words, pressed && st.pressed]}>
          {letter === null ? (inner ? <View style={s.indent} /> : null) : <View style={out && st.faint}><Letter letter={letter} s={s} /></View>}
          <View style={s.words}>
            <CoachExerciseName id={row.exercise_external_id} fallback={names.get(row.exercise_external_id) ?? row.display_name} onName={names.set} style={[inner ? s.innerName : s.name, (out || gone) && st.struck]} />
            {out || !sets ? null : (
              <Text style={s.numbers}><Text style={s.sets}>{sets.shown}</Text>{`${load ? ` \u00b7 ${load.shown}` : ''} \u00b7 ${restWords(row.rest_seconds)}`}</Text>
            )}
            {note && !out ? <Text numberOfLines={3} style={[s.note, italic]}>{note}</Text> : null}
            {top?.shown ? <Text style={s.numbers}>{top.shown}</Text> : null}
            {out ? null : warnings.map((w) => <Text key={w} accessibilityRole="alert" style={[st.small, st.warning, { color: s.name.color }]}>{`Warning: ${w}`}</Text>)}
            {open ? changes.map((c) => <Text key={c.change_id} testID={`ai-reason-${c.change_id}`} style={[s.note, st.why, italic]}>{c.reason}</Text>) : null}
          </View>
        </Pressable>
        {alone && changes[0] ? side(changes[0], name, whole) : null}
      </View>
      {own.map((c) => (
        <View key={c.change_id} style={st.own}><Text style={[s.numbers, s.words]}>{words(c)?.shown ?? ''}</Text>{side(c, name, false)}</View>
      ))}
    </Animated.View>
  );
}

/** A new name, new minutes or a new order: one line over the rows, new and old. Not wanted, it shows the coach's own again. */
function OverLine({ change: c, isIn, wanted, order, plan, nameOf, side }: {
  change: AiBuilderChange; isIn: boolean; wanted: boolean; order: PlacedDraft['orders'][string]; plan: Props['plan']; nameOf: (id: string) => string; side: SideOf;
}) {
  const { semanticColors: sc } = useTheme();
  const { name, type, duration_estimate_minutes: minutes } = c.op;
  const list = (ids: string[]) => ids.map(nameOf).join(', ');
  const parts: [string, string, string][] = c.kind === 'moved'
    ? [[UNNAMED_CHANGE.moved, order ? list(order.now) : c.reason, order ? list(order.was) : '']]
    : [
      ...(name ? [['New name', name, plan.name] as [string, string, string]] : []),
      ...(minutes ? [['New minutes', minutesWord(minutes), plan.minutes ? minutesWord(plan.minutes) : ''] as [string, string, string]] : []),
      ...(type && type !== plan.type ? [['New type', typeWord(type as never), typeWord(plan.type as never)] as [string, string, string]] : []),
    ];
  if (!parts.length) parts.push([UNNAMED_CHANGE.meta, c.reason, '']);
  const waits = wanted && !isIn; // only a new order: it holds with all the others alone
  const lines = parts.map(([head, now, was]) => ({ head, now: isIn || !was ? now : was, was: isIn ? was : '' }));
  return (
    <View testID={`ai-change-${c.change_id}`} style={[st.band, isIn && st.wash]}>
      <View style={[st.line, isIn ? st.washLine : { backgroundColor: sc.border }]} />
      {isIn ? <View style={st.moss} /> : null}
      <View style={st.across}>
        <View accessible accessibilityLabel={`${lines.map((l) => [l.head, l.now, l.was && `was ${l.was}`].filter(Boolean).join(', ')).join('. ')}. ${waits ? DRAFT_WORDS.needsAll : c.reason}`} style={st.over}>
          {lines.map((l) => (
            <View key={l.head}>
              <Text style={[st.small, { color: sc.textMuted }]}>{l.head}</Text>
              <Text style={[typography.bodyMd, { color: sc.textPrimary }]}>{l.now}</Text>
              {l.was ? <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{`was ${l.was}`}</Text> : null}
            </View>
          ))}
          {waits ? <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{DRAFT_WORDS.needsAll}</Text> : null}
        </View>
        {waits ? null : side(c, parts.map(([head]) => head).join(', '), false)}
      </View>
    </View>
  );
}

/** While Roman chooses: three rows to come, under the coach's own. */
export function RomanWaitingRows() {
  return (
    <View testID="ai-waiting-rows" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[1, 0.7, 0.4].map((opacity) => (
        <View key={opacity} style={[st.waiting, { opacity }]}><View style={st.box} /><View style={st.bars}><View style={st.bar} /><View style={[st.bar, st.shorter]} /></View></View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  band: { marginHorizontal: -layout.gutter, paddingHorizontal: layout.gutter },
  wash: { backgroundColor: voiceShades.leafWash },
  // Between two rows: from edge to edge on the wash, inside the gutters on white.
  line: { position: 'absolute', top: 0, left: layout.gutter, right: layout.gutter, height: StyleSheet.hairlineWidth },
  washLine: { left: 0, right: 0, backgroundColor: forestPop.sageLine },
  moss: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: forestPop.moss },
  across: { flexDirection: 'row', alignItems: 'flex-start' },
  middle: { alignItems: 'center' },
  faint: { opacity: 0.45 },
  struck: { textDecorationLine: 'line-through', color: forestPop.n700 },
  cross: { width: layout.touchMin, height: layout.touchMin, marginTop: 5, marginRight: -spacing.md, alignItems: 'center', justifyContent: 'center' },
  back: { minWidth: layout.touchMin, minHeight: layout.touchMin, marginTop: 5, paddingLeft: spacing.sm, alignItems: 'flex-end', justifyContent: 'center' },
  beside: { marginTop: 0 }, // its row is one line, and it stands in the middle of that
  backWord: { ...typography.bodySmall, fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: forestPop.forest },
  own: { flexDirection: 'row', alignItems: 'center', minHeight: layout.touchMin, marginTop: -spacing.sm, paddingLeft: 42 },
  warning: { borderLeftWidth: 3, borderLeftColor: forestPop.forest, paddingLeft: spacing.sm, marginTop: spacing.xs },
  why: { fontSize: 18, marginTop: 2 },
  over: { flex: 1, minWidth: 0, gap: spacing.xs, paddingVertical: spacing.md },
  small: { ...typography.bodySmall, fontSize: 13 },
  quiet: { gap: spacing.xs, marginTop: spacing.lg },
  pressed: { opacity: 0.6 },
  waiting: { flexDirection: 'row', gap: 14, paddingVertical: spacing.lg },
  box: { width: 28, height: 28, borderRadius: 6, borderWidth: 1.5, borderColor: forestPop.sageLine },
  bars: { flex: 1, gap: spacing.sm, justifyContent: 'center' },
  bar: { height: 12, width: '58%', borderRadius: 6, backgroundColor: forestPop.sage },
  shorter: { width: '34%' },
});
