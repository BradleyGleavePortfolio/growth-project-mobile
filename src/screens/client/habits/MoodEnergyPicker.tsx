import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { HapticService } from '../../../ui/haptics/haptics.service';
import type { SemanticTokens } from '../../../theme/tokens';
import { useCheckInPage } from './CheckInPage';
import { ENERGY_LABELS, MOOD_LABELS } from './constants';
import type { HabitsStyles } from './styles';

const SCALE = [1, 2, 3, 4, 5];

/** Five answers as white chips; the chosen one is forest (C8 C_checkin). No emoji, no colour code. */
function RatingRow({
  value,
  onChange,
  labels,
  styles,
}: {
  value: number;
  onChange: (n: number) => void;
  labels: string[];
  styles: HabitsStyles;
}) {
  return (
    <View style={styles.ratingRow} accessibilityRole="radiogroup">
      {SCALE.map((val) => {
        const on = value === val;
        return (
          <Pressable
            key={val}
            style={({ pressed }) => [styles.ratingBtn, on && styles.ratingBtnActive, pressed && styles.pressed]}
            onPress={() => {
              void HapticService.selection();
              onChange(val);
            }}
            accessibilityRole="radio"
            accessibilityLabel={labels[val]}
            accessibilityState={{ checked: on }}
          >
            <Text style={[styles.ratingLabel, on && styles.ratingLabelActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {labels[val]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function MoodEnergyPicker({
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
  mood: number;
  setMood: (n: number) => void;
  energy: number;
  setEnergy: (n: number) => void;
  sleepHours: number;
  setSleepHours: React.Dispatch<React.SetStateAction<number>>;
  notes: string;
  setNotes: (s: string) => void;
  sc: SemanticTokens;
  styles: HabitsStyles;
}) {
  const { coach, note, onNoteTouch } = useCheckInPage();
  return (
    <>
      <View style={styles.section}>
        <Text style={styles.prompt} accessibilityLabel="Mood. How are you feeling?">How are you feeling?</Text>
        <RatingRow value={mood} onChange={setMood} labels={MOOD_LABELS} styles={styles} />
      </View>

      <View style={styles.section}>
        <Text style={styles.prompt} accessibilityLabel="Energy. How is your energy?">How is your energy?</Text>
        <RatingRow value={energy} onChange={setEnergy} labels={ENERGY_LABELS} styles={styles} />
      </View>

      <View style={styles.section}>
        <Text style={styles.prompt} accessibilityLabel="Sleep. Hours slept last night">Hours slept last night</Text>
        <View style={styles.stepperRow}>
          <HapticPressable
            intent="light"
            disableAnimation
            style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Decrease sleep hours"
            onPress={() => setSleepHours((h) => Math.max(0, h - 0.5))}
          >
            <Ionicons name="remove" size={22} color={sc.textPrimary} />
          </HapticPressable>
          <Text style={styles.stepperValue} accessibilityLiveRegion="polite" accessibilityLabel={`${sleepHours} ${sleepHours === 1 ? 'hour' : 'hours'}`}>{`${sleepHours}\u00A0h`}</Text>
          <HapticPressable
            intent="light"
            disableAnimation
            style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Increase sleep hours"
            onPress={() => setSleepHours((h) => Math.min(14, h + 0.5))}
          >
            <Ionicons name="add" size={22} color={sc.textPrimary} />
          </HapticPressable>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.prompt}>{coach ? `A line for ${coach} (optional)` : 'Notes'}</Text>
        <TextInput
          ref={note}
          onPressIn={onNoteTouch}
          style={styles.notesInput}
          accessibilityLabel="Check-in notes"
          placeholder="Anything worth noting about today"
          placeholderTextColor={sc.textMuted}
          value={notes}
          onChangeText={setNotes}
          multiline
          maxLength={500}
        />
      </View>
    </>
  );
}
