/**
 * TWO-STEP-M: the field for the six digits and what it answers, the same when a coach signs in and when they turn the
 * step on. The phone may offer the digits itself (one-time-code). After a wrong code the next digit begins a new one.
 */
import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { lightTokens, typography } from '../../theme/tokens';
import { SecondStepError, type SecondStepReason } from '../../services/secondStep/provider';
import { FieldCard } from './AuthStyleB';

export const CODE_LENGTH = 6;
export const codeDigits = (typed: string) => typed.replace(/\D/g, '');
const shown = (code: string) => (code.length > 3 ? `${code.slice(0, 3)} ${code.slice(3)}` : code);

export interface CodeAnswer { line: string; more?: string }
const answers = (again: string): Record<SecondStepReason, CodeAnswer> => ({
  wrong_code: { line: 'That code did not work.', more: 'A code lasts 30 seconds. Type the one you see now.' },
  too_many: { line: 'Too many tries. Wait a minute, then type a new code.' },
  no_answer: { line: 'No answer yet. Check your connection, then tap again.' },
  expired: { line: `This took too long. Go back and ${again}.` },
  code_needed: { line: `This took too long. Go back and ${again}.` },
  refused: { line: `Your code could not be checked. Go back and ${again}.` },
});
/** What the page says when the digits did not get through; anything unknown counts as no answer. `again`: what to do when this try is over. */
export const codeAnswer = (err: unknown, again = 'sign in again'): CodeAnswer => answers(again)[err instanceof SecondStepError ? err.reason : 'no_answer'];

export function SixDigits({ code, onCode, answer, answerRef, editable = true }: {
  code: string; onCode: (code: string) => void; answer: CodeAnswer | null; answerRef?: React.Ref<View>; editable?: boolean;
}) {
  const { semanticColors: sc = lightTokens } = useTheme();
  const type = (typed: string) => {
    const digits = codeDigits(typed);
    onCode(digits.length > CODE_LENGTH && answer && digits.startsWith(code) ? digits.slice(CODE_LENGTH) : digits.slice(0, CODE_LENGTH));
  };
  return (
    <>
      <View style={s.field}>
        <FieldCard label="SIX DIGITS" invalid={!!answer}>
          <TextInput style={[s.digits, { color: sc.textPrimary }]} value={shown(code)} onChangeText={type} editable={editable}
            keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" autoCorrect={false}
            maxFontSizeMultiplier={1.3} accessibilityLabel="Six digits" testID="six-digits" />
        </FieldCard>
      </View>
      {answer ? (
        <View ref={answerRef} collapsable={false} testID="six-digits-answer">
          <Text style={[typography.bodyMd, { color: sc.textPrimary }]} accessibilityRole="alert" accessibilityLiveRegion="assertive">{answer.line}</Text>
          {answer.more ? <Text style={[s.more, { color: sc.textMuted }]}>{answer.more}</Text> : null}
        </View>
      ) : null}
    </>
  );
}

const s = StyleSheet.create({
  field: { marginTop: 16 },
  digits: { ...typography.bodyMd, fontSize: 30, lineHeight: undefined, letterSpacing: 7, fontVariant: ['tabular-nums'], minHeight: 48, paddingVertical: 4, paddingHorizontal: 0 },
  more: { ...typography.body, lineHeight: 25 },
});
