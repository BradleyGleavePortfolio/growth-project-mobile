import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { HapticService } from '../../../ui/haptics/haptics.service';
import type { SemanticTokens } from '../../../theme/tokens';
import { useCheckInPage, usePageBox } from './CheckInPage';
import { ENERGY_LABELS, MOOD_LABELS } from './constants';
import type { DailyAsk } from './checkInPayload';
import type { HabitsStyles } from './styles';

const SCALE = [1, 2, 3, 4, 5];

/**
 * Answers as white chips; the chosen one is forest (C8 C_checkin). No emoji, no colour code. `even`: all of one width, in one
 * row (CHECKIN-KEPT-M: the coach's 1 to 5, and yes or no).
 */
export function AnswerRow<V extends number | boolean>({
  value,
  answers,
  onChange,
  even,
  styles,
}: {
  value: V | undefined;
  answers: Array<{ value: V; words: string; spoken?: string }>;
  onChange: (value: V) => void;
  even?: boolean;
  styles: HabitsStyles;
}) {
  return (
    <View style={styles.ratingRow} accessibilityRole="radiogroup">
      {answers.map((answer) => {
        const on = value === answer.value;
        return (
          <Pressable
            key={answer.words}
            style={({ pressed }) => [styles.ratingBtn, even && styles.ratingBtnEven, on && styles.ratingBtnActive, pressed && styles.pressed]}
            onPress={() => {
              void HapticService.selection();
              onChange(answer.value);
            }}
            accessibilityRole="radio"
            accessibilityLabel={answer.spoken ?? answer.words}
            accessibilityState={{ checked: on }}
          >
            <Text style={[styles.ratingLabel, on && styles.ratingLabelActive]} numberOfLines={1}>
              {answer.words}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const rated = (labels: string[]) => SCALE.map((value) => ({ value, words: labels[value] }));
const [MOODS, ENERGIES] = [rated(MOOD_LABELS), rated(ENERGY_LABELS)];

/** Half an hour up or down, from 0 to 14; the first tap on either button starts at 7. */
const step = (by: number) => (h?: number) => (h == null ? 7 : Math.min(14, Math.max(0, h + by)));

/**
 * The four questions. What is undefined is not answered: no chip is filled, and the hours are a dash (CHECKIN-FINISH-M).
 * `asks`: only these of them (CHECKIN-KEPT-M: a check-in of the coach can ask fewer).
 */
export function MoodEnergyPicker({
  asks,
  mood,
  setMood,
  energy,
  setEnergy,
  sleepHours,
  setSleepHours,
  notes,
  setNotes,
  sc,
  styles,
}: {
  asks?: (what: DailyAsk) => boolean;
  mood: number | undefined;
  setMood: (n: number) => void;
  energy: number | undefined;
  setEnergy: (n: number) => void;
  sleepHours: number | undefined;
  setSleepHours: (next: (h?: number) => number) => void;
  notes: string;
  setNotes: (s: string) => void;
  sc: SemanticTokens;
  styles: HabitsStyles;
}) {
  const { coach, note } = useCheckInPage();
  const noteBox = usePageBox(note);
  const asked = (what: DailyAsk) => !asks || asks(what);
  return (
    <>
      {asked('mood') ? <View style={styles.section}>
        <Text style={styles.prompt} accessibilityLabel="Mood. How are you feeling?">How are you feeling?</Text>
        <AnswerRow value={mood} onChange={setMood} answers={MOODS} styles={styles} />
      </View> : null}

      {asked('energy') ? <View style={styles.section}>
        <Text style={styles.prompt} accessibilityLabel="Energy. How is your energy?">How is your energy?</Text>
        <AnswerRow value={energy} onChange={setEnergy} answers={ENERGIES} styles={styles} />
      </View> : null}

      {asked('sleep') ? <View style={styles.section}>
        <Text style={styles.prompt} accessibilityLabel="Sleep. Hours slept last night">Hours slept last night</Text>
        <View style={styles.stepperRow}>
          <HapticPressable
            intent="light"
            disableAnimation
            style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Decrease sleep hours"
            onPress={() => setSleepHours(step(-0.5))}
          >
            <Ionicons name="remove" size={22} color={sc.textPrimary} />
          </HapticPressable>
          <Text
            style={[styles.stepperValue, sleepHours == null && { color: sc.textMuted }]}
            accessibilityLiveRegion="polite"
            accessibilityLabel={sleepHours == null ? 'No hours yet' : `${sleepHours} ${sleepHours === 1 ? 'hour' : 'hours'}`}
          >
            {sleepHours == null ? '\u2014' : `${sleepHours}\u00A0h`}
          </Text>
          <HapticPressable
            intent="light"
            disableAnimation
            style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Increase sleep hours"
            onPress={() => setSleepHours(step(0.5))}
          >
            <Ionicons name="add" size={22} color={sc.textPrimary} />
          </HapticPressable>
        </View>
      </View> : null}

      {asked('note') ? <View style={styles.section}>
        <Text style={styles.prompt}>{coach ? `A line for ${coach} (optional)` : 'Notes'}</Text>
        <TextInput
          {...noteBox}
          style={styles.notesInput}
          accessibilityLabel="Check-in notes"
          placeholder="Anything worth noting about today"
          placeholderTextColor={sc.textMuted}
          value={notes}
          onChangeText={setNotes}
          multiline
          maxLength={500}
        />
      </View> : null}
    </>
  );
}
