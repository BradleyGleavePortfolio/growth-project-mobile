/**
 * RUN-LOG-M: a run the client logged, as the coach reads it (the drawing "Question by question", 7): one sentence, when it
 * began and when it was written down, and one line to write back, which the client reads under the run.
 */
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';
import { usePreferences } from '../../../hooks/usePreferences';
import { coachApi } from '../../../services/api';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, spacing } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { capital, dayText, feltSentence, runSentence, type SavedRun } from '../../../utils/run/runLog';

const words = {
  by: (first?: string) => `Added by ${first ?? 'the client'}`,
  times: (began: string, written: string | null) => `Began ${began}${written ? `, written down ${written}` : ''}`,
  line: (first?: string) => `Write a line to ${first ?? 'your client'}`,
  reads: (first: string | undefined, noun: string) => `${first ?? 'Your client'} reads it under this ${noun}.`,
  sent: 'Sent.', send: 'Send', notSent: 'Not sent. Your line is still here, try once more.',
};

export function CoachRunCard({ run, comment, clientId, first, look: { heading, body, meta }, onSent }: {
  run: SavedRun;
  /** What this coach wrote under it before. */ comment?: string;
  clientId?: string; first?: string; look: Record<'heading' | 'body' | 'meta', TextStyle>; onSent?: () => void;
}): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const system = usePreferences().prefs.units;
  const [kept, setKept] = useState(comment ?? '');
  const [text, setText] = useState(kept);
  const [state, setState] = useState<'rest' | 'sending' | 'sent' | 'failed'>('rest');
  const busy = useRef(false); // the keyboard's Send and the button, or two quick taps
  const line = text.trim();
  const facts = runSentence(run, system);
  const said = [facts && `${facts}.`, feltSentence(run.felt)].filter(Boolean).join(' ');
  const send = async () => {
    if (!clientId || !run.id || line === kept || busy.current) return;
    busy.current = true;
    setState('sending');
    try {
      await (line ? coachApi.putWorkoutComment(clientId, run.id, line) : coachApi.deleteWorkoutComment(clientId, run.id));
      setKept(line);
      setState('sent');
      onSent?.();
    } catch {
      setState('failed');
    } finally {
      busy.current = false;
    }
  };
  const under = state === 'failed' ? words.notSent : [state === 'sent' && kept ? words.sent : '', kept || line ? words.reads(first, run.kind.noun) : ''].filter(Boolean).join(' ');
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Text style={[heading, styles.name]}>{run.kind.word}</Text>
        <View style={[styles.chip, { backgroundColor: sc.surface.sage }]}><Text style={[meta, { color: sc.textPrimary }]}>{words.by(first)}</Text></View>
      </View>
      <Text style={meta}>{capital(dayText(run.day))}</Text>
      {said ? <Text style={[body, { color: sc.textPrimary }]}>{said}</Text> : null}
      {run.beganAt ? <Text style={meta}>{words.times(run.beganAt, run.writtenAt)}</Text> : null}
      {run.words ? <Text style={body}>{`Client note: ${run.words}`}</Text> : null}
      {clientId && run.id ? (
        <>
          <TextInput
            value={text} onChangeText={(next) => { setText(next); if (state !== 'sending') setState('rest'); }} onSubmitEditing={() => void send()} maxLength={1000} multiline
            submitBehavior="blurAndSubmit" returnKeyType="send" placeholder={words.line(first)} placeholderTextColor={sc.textMuted} accessibilityLabel={words.line(first)}
            testID={`coach-run-${run.id}-line`} style={[body, styles.line, { color: sc.textPrimary, borderBottomColor: sc.data.planned }]}
          />
          {under ? <Text style={meta} accessibilityLiveRegion="polite" testID={`coach-run-${run.id}-under`}>{under}</Text> : null}
          {line !== kept ? <PrimaryButton label={words.send} onPress={() => void send()} disabled={state === 'sending'} busy={state === 'sending'} testID={`coach-run-${run.id}-send`} /> : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md, rowGap: spacing.xs },
  name: { flexShrink: 1 },
  chip: { borderRadius: radius.chip, paddingHorizontal: spacing.md, paddingVertical: 4 },
  line: { minHeight: 48, paddingHorizontal: 0, paddingVertical: 12, borderBottomWidth: 1 },
});
