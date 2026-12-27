/**
 * CHECKIN-KEPT-M: the coach's own questions on the check-in page, over the daily ones (sheet 39, panels 9 and 17), in the
 * look of the page's own answers. Nothing is chosen before the client chooses, and a second tap on a chosen answer takes it
 * away. What is read, saved and sent is HabitsScreen's.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import HapticPressable from '../../../components/HapticPressable';
import { colors, layout, typography, type SemanticTokens } from '../../../theme/tokens';
import { TextLink } from '../../../ui';
import { useCheckInPage, usePageBox } from './CheckInPage';
import { ownValue, type OwnAnswer, type OwnValue } from './checkInPayload';
import { AnswerRow } from './MoodEnergyPicker';
import type { HabitsStyles } from './styles';

const ENTER_NUMBER = 'Enter a number.';
const FIVE = [1, 2, 3, 4, 5].map((value) => ({ value, words: String(value), spoken: `${value} of 5` }));
const YES_NO = [{ value: true, words: 'Yes' }, { value: false, words: 'No' }];

interface QuestionProps {
  question: OwnAnswer;
  /** What stands in the field: what the client put there, else the answer as it is kept. */
  value: OwnValue;
  onChange: (value: OwnValue) => void;
  /** Save was tapped with this number wrong: a new number each time. */
  insisted: number;
  sc: SemanticTokens;
  styles: HabitsStyles;
}

/** One question with the field it is answered in; the coach sees it too, as a still picture (coach/payments/contents/QuestionSheet.tsx). */
export function Question({ question: { kind, text }, value, onChange, insisted, sc, styles }: QuestionProps) {
  const [part, box] = [useRef<View>(null), useRef<TextInput>(null)];
  const inPage = usePageBox(box, part);
  const { show } = useCheckInPage();
  const [left, setLeft] = useState(false); // a number is not called wrong while it is typed for the first time
  const typed = value === null ? '' : String(value);
  const wrong = kind === 'number' && ownValue(kind, typed) === undefined;
  useEffect(() => {
    if (!insisted) return;
    setLeft(true);
    show?.({ box, question: part });
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(ENTER_NUMBER); // Android reads the live line
  }, [insisted, show]);
  const again = <V extends number | boolean>(next: V) => onChange(next === value ? null : next);
  const field = { ...inPage, value: typed, onChangeText: onChange, accessibilityLabel: text };
  return (
    <View ref={part} style={styles.section}>
      <Text style={styles.prompt}>{text}</Text>
      {kind === 'words' ? <TextInput {...field} style={[styles.notesInput, s.words]} multiline maxLength={1000} /> : null}
      {kind === 'scale' ? (
        <View style={s.scale}>
          <AnswerRow even value={value as number} answers={FIVE} onChange={again} styles={styles} />
          <Text style={styles.note}>1 is low, 5 is high</Text>
        </View>
      ) : null}
      {kind === 'yes_no' ? <AnswerRow even value={value as boolean} answers={YES_NO} onChange={again} styles={styles} /> : null}
      {kind === 'number' ? (
        <>
          <View style={styles.stepperRow}>
            <TextInput {...field} style={[s.number, { color: sc.textPrimary }]} keyboardType="decimal-pad" maxLength={12} onBlur={() => setLeft(true)} />
            {/* The number pad of an iPhone has no minus. */}
            <HapticPressable
              intent="light" disableAnimation onPress={() => onChange(typed.startsWith('-') ? typed.slice(1) : `-${typed}`)}
              accessibilityRole="button" accessibilityLabel="Minus" accessibilityState={{ selected: typed.startsWith('-') }}
              style={({ pressed }) => [s.minus, pressed && styles.pressed]}
            >
              <Text style={[styles.ratingLabel, { color: sc.textMuted }]} maxFontSizeMultiplier={2}>{'+/\u2212'}</Text>
            </HapticPressable>
          </View>
          {wrong && left ? <Text style={[styles.note, { color: colors.error }]} accessibilityLiveRegion="polite">{ENTER_NUMBER}</Text> : null}
        </>
      ) : null}
    </View>
  );
}

export function CoachQuestions({ own, typed, onChange, insisted, sc, styles }: {
  own: OwnAnswer[];
  /** What the client put in a field and has not saved, by the question's id. */
  typed: Record<string, OwnValue>;
  onChange: (id: string, value: OwnValue) => void;
  insisted: { id: string; times: number } | null;
  sc: SemanticTokens;
  styles: HabitsStyles;
}) {
  const { coach } = useCheckInPage();
  return (
    <>
      <Text style={[s.heading, { color: sc.textPrimary }]} accessibilityRole="header">{`${coach ?? 'Your coach'} asks`}</Text>
      {own.map((question) => (
        <Question
          key={question.id} question={question} value={question.id in typed ? typed[question.id] : question.value}
          onChange={(value) => onChange(question.id, value)} insisted={insisted?.id === question.id ? insisted.times : 0} sc={sc} styles={styles}
        />
      ))}
    </>
  );
}

/** In the place of the questions when they did not load; the page under it stands and can be saved. */
export function QuestionsNotLoaded({ onRetry, retrying, sc }: { onRetry: () => void; retrying: boolean; sc: SemanticTokens }) {
  const { coach } = useCheckInPage();
  return (
    <View style={[s.failed, { borderBottomColor: sc.border }]}>
      <Text style={[s.failedText, { color: sc.textPrimary }]} accessibilityRole="alert" accessibilityLiveRegion="polite">{`${coach ? `${coach}'s` : "Your coach's"} questions did not load.`}</Text>
      <TextLink label="Try again" tone="accent" underline={false} align="start" onPress={onRetry} loading={retrying} style={s.again} testID="checkin-questions-retry" />
    </View>
  );
}

const s = StyleSheet.create({
  heading: { ...typography.h2, marginBottom: 14 },
  words: { minHeight: 56 }, // one line, as the hours box; it grows as it is written in
  scale: { gap: 4 },
  number: { ...typography.h4, flex: 1, minWidth: 0, minHeight: layout.touchMin, paddingHorizontal: 10, fontVariant: ['tabular-nums'] },
  minus: { minWidth: layout.touchMin, minHeight: layout.touchMin, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  // Side by side while both fit whole; else Try again stands under the words.
  failed: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, marginBottom: 20, paddingBottom: 8, borderBottomWidth: 1 },
  failedText: { ...typography.body, maxWidth: '100%', flexShrink: 0 },
  again: { marginHorizontal: -4 }, // its words end, or begin, where the page's do
});
