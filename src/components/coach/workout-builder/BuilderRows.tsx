/**
 * BUILDER-ROWS-M: the workout at a glance (K3 C_day). Every exercise is a closed row between hairlines, in the letters,
 * numbers and words of the client's page; exercises that belong together are one block. A tap opens that exercise.
 * BUILDER-ORDER-M: a block is held by the six dots at its end and drawn to its place; behind "Reorder" it has arrows instead.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GestureDetector } from 'react-native-gesture-handler';
import HapticPressable from '../../HapticPressable';
import { TRAIN_COPY } from '../../../screens/client/train/TrainToday';
import { useCoachItalic, wsc } from '../../../screens/client/workouts/workoutStyleC';
import { useReduceMotion } from '../../../screens/client/wearables/components/useReduceMotion';
import type { DraftExerciseRow } from '../../../screens/coach/CoachWorkoutBuilderScreen';
import { blocksIn, type Way } from '../../../screens/coach/client-plan/planDraft';
import { letterAt } from '../../../screens/coach/client-plan/planWeek';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, shadows, spacing, typography, type SemanticTokens } from '../../../theme/tokens';
import { isBodyWeightExercise, readsBW } from '../../../utils/workout/bodyWeight';
import { restSpoken, restWords, setsWords, weightWords } from '../../../utils/workout/changeLine';
import { exerciseById } from '../../../utils/workout/exerciseSearch';
import { blockId } from './blockOrder';
import CoachExerciseName from './CoachExerciseName';
import { useNames, type FoundNames } from './foundNames';
import { DOTS_TOP, useBlockDrag, type PageRoom } from './useBlockDrag';

/** "5 exercises · about 55 min". Without minutes only the count. */
export const workoutLine = (count: number, minutes: string): string =>
  [TRAIN_COPY.exercises(count), parseInt(minutes, 10) > 0 ? TRAIN_COPY.minutes(parseInt(minutes, 10)) : null].filter(Boolean).join(' \u00b7 ');

/** "185 lb", or "body weight" where the client reads that; null: no load is known. */
export function loadWords({ exercise_external_id: id, weight_lbs }: DraftExerciseRow) {
  if (readsBW(isBodyWeightExercise(exerciseById(id) ?? {}), weight_lbs)) return { shown: 'body weight', spoken: 'body weight' };
  return weight_lbs ? weightWords(weight_lbs) : null;
}

interface Shared {
  names: FoundNames;
  off: boolean; // no row opens and none is moved
  dim: boolean; // and it looks so
  arrows: boolean; // "Reorder": two arrows in the place of the six dots, and a tap on a row does nothing
  fresh: string | null; // the superset that was linked just now: its line draws itself
  onOpen: (clientId: string) => void;
  onMove: (clientId: string, way: Way) => void; // inside its superset
}
type Styles = ReturnType<typeof makeStyles>;
type Drag = ReturnType<typeof useBlockDrag>;
const LAID_MS = 100;
const say = (name: string, at: number, of: number) => AccessibilityInfo.announceForAccessibility(`${name}, ${at + 1} of ${of}`);

export default function BuilderRows({ rows, page, onHold, onPlace, ...shared }: Shared & {
  rows: DraftExerciseRow[];
  page: PageRoom;
  onHold: (held: boolean) => void; // the page does not scroll by itself while a block is held
  onPlace: (clientId: string, to: number) => boolean;
}) {
  const { semanticColors: sc } = useTheme();
  const s = useMemo(() => makeStyles(sc), [sc]);
  const blocks = blocksIn(rows);
  const drag = useBlockDrag({ ids: blocks.map(blockId), off: shared.off || shared.arrows, page, onHold, onPlace });
  // A new superset is brought into sight, once the phone has said how high it is; the page that linked it still slides away over it.
  const { fresh } = shared;
  const bring = useRef<() => void>(() => undefined);
  bring.current = () => { const one = blocks.find((b) => b[0].superset_group_id === fresh); if (one) drag.show(blockId(one)); };
  useEffect(() => {
    if (!fresh) return undefined;
    const laid = setTimeout(() => bring.current(), LAID_MS);
    return () => clearTimeout(laid);
  }, [fresh]);
  let at = 0;
  return (
    <View testID="builder-rows" style={shared.dim && s.dim}>
      {blocks.map((block) => {
        const from = at;
        at += block.length;
        return <Block key={blockId(block)} {...shared} id={blockId(block)} block={block} from={from} many={blocks.length} drag={drag} s={s} />;
      })}
    </View>
  );
}

/** One normal exercise, or a whole superset: it is held, drawn and moved as one. */
function Block({ id, block, from, many, drag, s, ...shared }: Shared & { id: string; block: DraftExerciseRow[]; from: number; many: number; drag: Drag; s: Styles }) {
  const { names, arrows, fresh, onMove } = shared;
  const name = useNames(names, block);
  const place = drag.order.indexOf(id);
  const together = block.length > 1;
  const off = shared.off || drag.over !== null; // nothing opens under a held block, nor by the finger that lets it go
  const move = (way: Way) => {
    const to = place + (way === 'up' ? -1 : 1);
    if (to < 0 || to >= many) return say(name, place, many);
    if (!shared.off && drag.place(id, to)) say(name, to, many);
  };
  const sign = arrows
    ? <Arrows name={name} at={place} of={many} test={together ? 'whole' : `${from}`} off={shared.off} onMove={move} s={s} />
    : <Dots id={id} name={name} off={shared.off} drag={drag} onMove={move} s={s} />;
  const letter = letterAt(place);
  const row = (one: DraftExerciseRow, i: number) => <Row key={one.clientId} {...shared} off={off || arrows} row={one} at={from + i} letter={letter} inner={together} s={s} />;
  return (
    <Animated.View testID={`block-${id}`} onLayout={(e) => drag.measure(id, e.nativeEvent.layout.height)}
      style={[s.block, drag.over === id && s.held, { transform: [{ translateY: drag.slideOf(id) }] }]}>
      <View style={s.line}>{together ? <Together rows={block} letter={letter} name={name} arrows={arrows} s={s} /> : row(block[0], 0)}{sign}</View>
      {together ? (
        <View>
          <Bond key={block[0].superset_group_id} id={block[0].superset_group_id} fresh={fresh} s={s} />
          {block.map((one, i) => (
            <View key={one.clientId} style={s.line}>
              {row(one, i)}
              {arrows ? <OwnArrows names={names} row={one} at={i} of={block.length} test={`${from + i}`} off={shared.off} onMove={(way) => onMove(one.clientId, way)} s={s} /> : null}
            </View>
          ))}
        </View>
      ) : null}
    </Animated.View>
  );
}

/** The drawn handle. A screen reader moves the block with its two actions. */
function Dots({ id, name, off, drag, onMove, s }: { id: string; name: string; off: boolean; drag: Drag; onMove: (way: Way) => void; s: Styles }) {
  const three = <View style={s.dots}><View style={s.dot} /><View style={s.dot} /><View style={s.dot} /></View>;
  return (
    <GestureDetector gesture={drag.gestureOf(id)}>
      <View testID={`dots-${id}`} collapsable={false} accessible accessibilityLabel={`Reorder ${name}`} accessibilityState={{ disabled: off }}
        accessibilityActions={ACTIONS} onAccessibilityAction={(e) => onMove(e.nativeEvent.actionName === 'up' ? 'up' : 'down')} style={[s.sign, s.six, s.laid]}>
        {three}{three}
      </View>
    </GestureDetector>
  );
}
const ACTIONS = [{ name: 'up', label: 'Move up' }, { name: 'down', label: 'Move down' }];

interface ArrowsProps { name: string; at: number; of: number; test: string; off: boolean; onMove: (way: Way) => void; s: Styles }
function Arrows({ name, at, of, test, off, onMove, s }: ArrowsProps) {
  const { width, fontScale } = useWindowDimensions();
  const arrow = (way: Way, far: boolean) => (
    <HapticPressable testID={`move-${way}-${test}`} accessibilityRole="button" accessibilityLabel={`Move ${way} ${name}`} accessibilityState={{ disabled: off || far }} disabled={off || far}
      onPress={() => onMove(way)} style={[s.sign, far && s.far]}>
      <Ionicons name={`arrow-${way}`} size={22} color={s.arrow.color} />
    </HapticPressable>
  );
  // With large words one stands over the other: a name keeps the room for its longest word.
  return <View style={[s.arrows, width / fontScale < 220 && s.stacked]}>{arrow('up', at === 0)}{arrow('down', at === of - 1)}</View>;
}
/** Those of one exercise in a superset: it moves inside it. */
function OwnArrows({ names, row, onMove, ...more }: Omit<ArrowsProps, 'name'> & { names: FoundNames; row: DraftExerciseRow }) {
  const name = useNames(names, [row]);
  return <Arrows {...more} name={name} onMove={(way) => { onMove(way); say(name, more.at + (way === 'up' ? -1 : 1), more.of); }} />;
}

/** The line that holds a superset together. It draws itself once, when the page that linked it has slid away. */
function Bond({ id, fresh, s }: { id: string | null; fresh: string | null; s: Styles }) {
  const draws = !useReduceMotion() && id === fresh;
  const grown = useRef(new Animated.Value(draws ? 0 : 1)).current;
  useEffect(() => {
    if (!draws) return grown.setValue(1);
    const drawing = Animated.timing(grown, { toValue: 1, delay: 400, duration: 200, useNativeDriver: false });
    drawing.start();
    return () => drawing.stop();
  }, [draws, grown]);
  return <Animated.View testID={`line-${id}`} pointerEvents="none" style={[s.bond, { transform: [{ scaleY: grown }] }]} />;
}

export const Letter = ({ letter, s }: { letter: string; s: Styles }) => <View style={s.mark}><Text maxFontSizeMultiplier={1.3} style={s.letter}>{letter}</Text></View>;

/** Over the exercises of a superset: its letter, their names, its rounds. */
export function Together({ rows, letter, name, arrows, s }: { rows: DraftExerciseRow[]; letter: string; name: string; arrows: boolean; s: Styles }) {
  const rounds = TRAIN_COPY.rounds(Math.max(...rows.map((r) => r.sets)));
  return (
    <View accessible accessibilityLabel={[letter, name, TRAIN_COPY.superset, rounds].join(', ')} style={[s.row, s.words, !arrows && s.under]}>
      <Letter letter={letter} s={s} />
      <View style={s.words}>
        <Text style={s.name}>{name}</Text>
        <Text style={s.numbers}>{`${TRAIN_COPY.superset} \u00b7 ${rounds}`}</Text>
      </View>
    </View>
  );
}

function Row({ row, at, letter, inner, names, off, arrows, onOpen, s }: Pick<Shared, 'names' | 'off' | 'arrows' | 'onOpen'> & { row: DraftExerciseRow; at: number; letter: string; inner: boolean; s: Styles }) {
  const italic = useCoachItalic();
  const name = useNames(names, [row]);
  const sets = setsWords(row);
  const load = loadWords(row);
  const note = row.notes?.trim();
  // "4 by 5", and "rest 2 minutes 30": the last word is left out where the minutes say it.
  const said = [letter, name, sets.spoken.replace(/ sets? of /, ' by '), load?.spoken, restSpoken(row.rest_seconds).replace(/(minutes? \d+) seconds?$/, '$1')];
  return (
    <HapticPressable testID={`row-${at}-header`} accessibilityRole="button" accessibilityLabel={`${said.filter(Boolean).join(', ')}${note ? `. ${note}` : ''}`}
      disabled={off} onPress={() => onOpen(row.clientId)} containerStyle={s.words} style={[s.row, s.tap, !inner && !arrows && s.under]}>
      {inner ? <View style={s.indent} /> : <Letter letter={letter} s={s} />}
      <View style={s.words}>
        <CoachExerciseName testID={`row-${at}-name`} id={row.exercise_external_id} fallback={names.get(row.exercise_external_id) ?? row.display_name} onName={names.set}
          style={inner ? s.innerName : s.name} />
        <Text testID={`row-${at}-numbers`} style={s.numbers}>
          <Text style={s.sets}>{sets.shown}</Text>
          {`${load ? ` \u00b7 ${load.shown}` : ''} \u00b7 ${restWords(row.rest_seconds)}`}
        </Text>
        {note ? <Text testID={`row-${at}-words`} numberOfLines={3} style={[s.note, italic]}>{note}</Text> : null}
      </View>
    </HapticPressable>
  );
}

/** The rows of Roman's draft stand in the same letters, names and numbers (RomanDraftRows). */
export const makeStyles = (sc: SemanticTokens) => StyleSheet.create({
  dim: { opacity: 0.5 },
  block: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: wsc.letterGap, paddingVertical: spacing.md },
  tap: { minHeight: layout.touchMin },
  indent: { width: wsc.letterChip },
  mark: {
    minWidth: wsc.letterChip, minHeight: wsc.letterChip, alignItems: 'center', justifyContent: 'center',
    borderWidth: wsc.letterLine, borderColor: sc.data.moss, borderRadius: radius.control,
  },
  letter: { ...typography.h3, fontSize: 18, lineHeight: 23, letterSpacing: 0, color: sc.textPrimary, fontVariant: ['lining-nums'] },
  words: { flex: 1, minWidth: 0 },
  name: { ...typography.h4, color: sc.textPrimary },
  innerName: { ...typography.bodySmall, fontFamily: 'Inter_600SemiBold', color: sc.textPrimary },
  numbers: { ...typography.bodySmall, color: sc.textMuted, fontVariant: ['tabular-nums'] },
  sets: { fontFamily: 'Inter_600SemiBold', color: sc.textPrimary },
  note: { ...typography.body, fontFamily: typography.h1.fontFamily, fontSize: 19, color: sc.textPrimary },
  line: { flexDirection: 'row', alignItems: 'flex-start' },
  // The six dots stand as drawn, on the middle of the letter and under the three dots of the green top; the margin stays free.
  sign: { width: layout.touchMin, height: layout.touchMin, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 1 },
  six: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 3, marginTop: DOTS_TOP, paddingRight: 8.5 },
  // They lie on the row, which opens on its whole width; its words end before them.
  laid: { position: 'absolute', top: 0, right: 0 },
  under: { paddingRight: layout.touchMin },
  dots: { gap: 3 },
  dot: { width: 2, height: 2, borderRadius: 1, backgroundColor: sc.textMuted },
  arrows: { flexDirection: 'row', marginTop: DOTS_TOP },
  stacked: { flexDirection: 'column' },
  arrow: { color: sc.accentText },
  far: { opacity: 0.4 },
  held: { ...shadows.md, zIndex: 1, backgroundColor: sc.bgPrimary, borderRadius: radius.card, borderTopColor: sc.bgPrimary, marginHorizontal: -spacing.md, paddingHorizontal: spacing.md },
  bond: { position: 'absolute', left: (wsc.letterChip - wsc.letterLine) / 2, top: 0, bottom: spacing.md, width: wsc.letterLine, backgroundColor: sc.data.moss, transformOrigin: 'top' },
});
