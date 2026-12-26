/**
 * LOGGER-SUPERSET-M: a superset on one card, done as the coach meant it. At the top what to do ("Pull-up, then Push-up, then
 * rest 1:00") and the coach's notes; then the rounds, each with a row for every exercise that has a set in it; then the one
 * rest, and the tools of each exercise as its own card has them. Which set is next is the screen's word (supersetRounds.ts).
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { lightTokens as sc, spacing } from '../../../theme/tokens';
import { Headline, Overline } from '../../../ui';
import { restWords } from '../../../utils/workout/changeLine';
import { activeCard, ClosedBlock, ExerciseCard, LetterTile, RestTools, SetOf, type ExerciseCardProps } from './ExerciseCard';
import { partsOf, roundOf, type NextSet } from './supersetRounds';

export function SupersetCard({ cards, letter, next, active, foldable, notStarted, onChangeRest }: {
  /** Its exercises, each as its own card would get it. */
  cards: ExerciseCardProps[];
  letter: string;
  /** The set to do next, wherever it is. */
  next: NextSet | null;
  active: boolean;
  foldable: boolean;
  notStarted: boolean;
  onChangeRest: (seconds: number) => void;
}) {
  const [open, setOpen] = useState(false);
  // As on an exercise's card: after a set was removed the rows are new, so no open field moves onto another set.
  const [cuts, setCuts] = useState(0);
  const { styles, disabled, exIdx: first } = cards[0];
  const exercises = cards.map((c) => c.exercise);
  const parts = partsOf(exercises).map((i) => exercises[i]);
  const names = parts.map((e) => e.exerciseName);
  const both = names.join(' + ');
  const sets = exercises.flatMap((e) => e.sets);
  const finished = sets.filter((s) => s.completed).length;
  const done = sets.length > 0 && finished === sets.length;
  const rounds = [...new Set(exercises.flatMap((e) => e.sets.map((_, i) => roundOf(e, i))))].sort((a, b) => a - b);
  const restSec = parts[0]?.restSec ?? 0;
  const tile = <LetterTile letter={letter} done={done} active={active} testID={`exercise-letter-${first}`} />;
  const count = `${finished} of ${sets.length} ${sets.length === 1 ? 'set' : 'sets'} complete`;

  if (notStarted && !open && !active) {
    const line = `Superset · ${rounds.length} ${rounds.length === 1 ? 'round' : 'rounds'}`;
    return (
      <ClosedBlock styles={styles} tile={tile} name={both} label={`Show sets for ${both}, ${line}`} onOpen={() => setOpen(true)} testID={`exercise-waiting-${first}`}>
        <Text style={styles.exerciseSummary}>{line}</Text>
      </ClosedBlock>
    );
  }
  if (foldable && !open) {
    return (
      <ClosedBlock styles={styles} tile={tile} name={`${letter} · ${both}`} label={`Show sets for ${both}, ${count}`} onOpen={() => setOpen(true)}
        testID={`exercise-folded-${first}`} done>
        <Text style={styles.exerciseSummary}>{count}</Text>
      </ClosedBlock>
    );
  }
  return (
    <View style={[styles.exerciseCard, active && activeCard]} testID={active ? `exercise-active-${first}` : undefined}>
      <View pointerEvents={disabled ? 'none' : 'auto'}>
        <View style={styles.exerciseHeader}>
          {tile}
          <View style={styles.exerciseHeaderText}>
            <Headline level="h3">Superset</Headline>
            <Text style={[styles.exerciseSummary, local.order]}>{`${names.join(', then ')}${restSec > 0 ? `, then ${restWords(restSec)}` : ''}`}</Text>
          </View>
          {foldable ? (
            <HapticPressable intent="light" style={styles.toolButton} onPress={() => setOpen(false)}
              accessibilityRole="button" accessibilityState={{ expanded: true }} accessibilityLabel={`Hide sets for ${both}`}>
              <Ionicons name="chevron-up" size={20} color={sc.textPrimary} />
            </HapticPressable>
          ) : null}
        </View>
        {cards.map(({ exercise, exIdx }) => (exercise.coachNote && !exercise.swappedAway ? (
          <Text key={exIdx} style={styles.coachNote} testID={`coach-note-${exIdx}`}>{`${exercise.exerciseName}: ${exercise.coachNote}`}</Text>
        ) : null))}
        {rounds.map((round) => (
          <View key={round} style={local.round}>
            <Overline accessibilityRole="header">{`Round ${round + 1}`}</Overline>
            {cards.map((card) => card.exercise.sets.map((_, setIdx) => (roundOf(card.exercise, setIdx) === round ? (
              <View key={`${cuts}-${card.exercise.exerciseId}-${card.exercise.planOrder ?? ''}-${card.exIdx}-${setIdx}`}>
                <Text style={[styles.setLineLabel, local.name]}>{card.exercise.exerciseName}</Text>
                <SetOf card={card} setIdx={setIdx} round={round + 1} active={active} nextUp={active && next?.exercise === card.exIdx && next.set === setIdx}
                  onRemoved={() => setCuts((n) => n + 1)} />
              </View>
            ) : null)))}
          </View>
        ))}
        <RestTools styles={styles} restSec={restSec} of="the superset" buttons onChange={onChangeRest} />
      </View>
      {cards.map((card) => <ExerciseCard key={`${card.exercise.exerciseId}-${card.exIdx}`} {...card} inSuperset />)}
    </View>
  );
}

const local = StyleSheet.create({
  // Tabular figures make the hyphen of a name as wide as a figure: "Pull - up".
  order: { fontVariant: ['proportional-nums'] },
  // A round stands apart from the one before it; in it the name stands where "Set 1" does on a normal exercise, over its row.
  round: { marginTop: spacing.lg },
  name: { marginTop: spacing.sm, marginBottom: 2, marginLeft: spacing.xs, color: sc.textPrimary },
});
