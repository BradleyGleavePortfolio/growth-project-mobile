/**
 * BUILDER-ROWS-M: the workout at a glance (K3 C_day). Every exercise is a closed row between hairlines, in the letters,
 * numbers and words of the client's page; exercises that belong together are one block. A tap opens that exercise.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../HapticPressable';
import { TRAIN_COPY } from '../../../screens/client/train/TrainToday';
import { useCoachItalic, wsc } from '../../../screens/client/workouts/workoutStyleC';
import type { DraftExerciseRow } from '../../../screens/coach/CoachWorkoutBuilderScreen';
import { blocksIn } from '../../../screens/coach/client-plan/planDraft';
import { letterAt } from '../../../screens/coach/client-plan/planWeek';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography, type SemanticTokens } from '../../../theme/tokens';
import { isBodyWeightExercise, readsBW } from '../../../utils/workout/bodyWeight';
import { restSpoken, restWords, setsWords, weightWords } from '../../../utils/workout/changeLine';
import { exerciseById } from '../../../utils/workout/exerciseSearch';
import CoachExerciseName from './CoachExerciseName';
import { useNames, type FoundNames } from './foundNames';

/** "5 exercises · about 55 min". Without minutes only the count. */
export const workoutLine = (count: number, minutes: string): string =>
  [TRAIN_COPY.exercises(count), parseInt(minutes, 10) > 0 ? TRAIN_COPY.minutes(parseInt(minutes, 10)) : null].filter(Boolean).join(' \u00b7 ');

interface Shared {
  names: FoundNames;
  off: boolean; // no row opens
  dim: boolean; // and it looks so
  onOpen: (clientId: string) => void;
}
export default function BuilderRows({ rows, ...shared }: Shared & { rows: DraftExerciseRow[] }) {
  const { semanticColors: sc } = useTheme();
  const s = useMemo(() => makeStyles(sc), [sc]);
  let at = 0;
  return (
    <View testID="builder-rows" style={shared.dim && s.dim}>
      {blocksIn(rows).map((block, b) => {
        const from = at;
        at += block.length;
        const letter = letterAt(from);
        const each = block.map((row, i) => <Row key={row.clientId} {...shared} row={row} at={from + i} letter={letter} inner={block.length > 1} s={s} />);
        return (
          <View key={block[0].clientId} style={s.block}>
            {block.length > 1 ? <Together rows={block} letter={letter} names={shared.names} s={s} /> : null}
            {each}
          </View>
        );
      })}
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
const Letter = ({ letter, s }: { letter: string; s: Styles }) => <View style={s.mark}><Text maxFontSizeMultiplier={1.3} style={s.letter}>{letter}</Text></View>;

/** Over the exercises of a superset: its letter, their names, its rounds. */
function Together({ rows, letter, names, s }: { rows: DraftExerciseRow[]; letter: string; names: FoundNames; s: Styles }) {
  const name = useNames(names, rows);
  const rounds = TRAIN_COPY.rounds(Math.max(...rows.map((r) => r.sets)));
  return (
    <View accessible accessibilityLabel={[letter, name, TRAIN_COPY.superset, rounds].join(', ')} style={s.row}>
      <Letter letter={letter} s={s} />
      <View style={s.words}>
        <Text style={s.name}>{name}</Text>
        <Text style={s.numbers}>{`${TRAIN_COPY.superset} \u00b7 ${rounds}`}</Text>
      </View>
    </View>
  );
}

function Row({ row, at, letter, inner, names, off, onOpen, s }: Shared & { row: DraftExerciseRow; at: number; letter: string; inner: boolean; s: Styles }) {
  const italic = useCoachItalic();
  const name = useNames(names, [row]);
  const sets = setsWords(row);
  const body = readsBW(isBodyWeightExercise(exerciseById(row.exercise_external_id) ?? {}), row.weight_lbs);
  const load = body ? { shown: 'body weight', spoken: 'body weight' } : row.weight_lbs ? weightWords(row.weight_lbs) : null;
  const note = row.notes?.trim();
  // "4 by 5", and "rest 2 minutes 30": the last word is left out where the minutes say it.
  const said = [letter, name, sets.spoken.replace(/ sets? of /, ' by '), load?.spoken, restSpoken(row.rest_seconds).replace(/(minutes? \d+) seconds?$/, '$1')];
  return (
    <HapticPressable testID={`row-${at}-header`} accessibilityRole="button" accessibilityLabel={`${said.filter(Boolean).join(', ')}${note ? `. ${note}` : ''}`}
      disabled={off} onPress={() => onOpen(row.clientId)} style={[s.row, s.tap]}>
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
      <Ionicons name="chevron-forward" size={20} color={s.numbers.color} style={s.chevron} />
    </HapticPressable>
  );
}

const makeStyles = (sc: SemanticTokens) => StyleSheet.create({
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
  chevron: { marginTop: 1 },
});
