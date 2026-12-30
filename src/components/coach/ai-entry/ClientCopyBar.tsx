/** AIB-FINISH-127 job 6: the builder on a client's copy. The copy reaches the client only when assigned here; the assignment freezes
 * the rows at that moment (backend writeAssignmentSnapshot), so it comes after Ask AI, and the last edit is saved first.
 * BUILDER-TOP-M: the note stands on the page itself, without a box round it and the button.
 * GIVE-REASON-M: a refusal says its reason; of a client who is not on the list it is not asked for again. */
import React, { useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';
import HapticPressable from '../../HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, spacing, typography } from '../../../theme/tokens';
import { useAssignWorkoutPlan } from '../../../hooks/useWorkoutBuilder';
import { fireAiHaptic } from '../ai-builder/useAiBuilder';
import { whyNotThisClient } from '../../../utils/coach/notGiven';
import { getTodayString } from '../../../utils/date';

export const clientCopyCopy = (first: string) => ({
  intro: `${first}'s copy. Roman fits it to ${first}'s consultation answers. ${first} gets it when you assign it.`,
  assign: `Assign to ${first} for today`,
  assigned: `Assigned to ${first} for today.`,
  saving: 'Your last edit is still saving. Assign again in a moment.',
  failed: `The workout was not assigned to ${first}. Check your connection and try again.`,
});

export function ClientCopyBar({ planId, clientId, firstName, prepare, rests = false, onSaid }: {
  /** Roman works on the copy, or a draft waits: it is not assigned meanwhile. */
  rests?: boolean;
  /** Where its answer ends on the page. */
  onSaid?: (end: number) => void;
  planId: string; clientId: string; firstName: string; prepare: () => Promise<{ ok: boolean; content?: string }>;
}) {
  const { semanticColors: sc } = useTheme();
  const assign = useAssignWorkoutPlan();
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [gone, setGone] = useState(false);
  // Android reads the live region; an iPhone has none and is told, the same line a second time too.
  const tell = (line: string) => { setNote(line); if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(line); };
  const copy = clientCopyCopy(firstName);
  const busy = assign.isPending;
  const off = busy || done || gone || rests;
  const onAssign = async () => {
    if (off) return;
    setNote(null);
    const { ok, content } = await prepare();
    if (!ok) return tell(copy.saving);
    try {
      // The server keeps a calendar day: today on this phone, not the UTC day of now.
      await assign.mutateAsync({ planId, content, input: { client_id: clientId, scheduled_for: getTodayString() } });
      fireAiHaptic('success');
      setDone(true);
      tell(copy.assigned);
    } catch (err) {
      fireAiHaptic('error');
      const why = whyNotThisClient(err);
      setGone(!!why?.gone);
      tell(why?.line ?? copy.failed);
    }
  };
  return (
    <View testID="client-copy-bar" style={styles.bar} onLayout={({ nativeEvent: { layout: at } }) => { if (note) onSaid?.(at.y + at.height); }}>
      <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{copy.intro}</Text>
      {/* REDO-COACH-133: an outlined forest action; the builder's Save is the
          screen's one filled button. The press haptic comes from HapticPressable. */}
      <HapticPressable intent="medium" testID="client-copy-assign" accessibilityRole="button" accessibilityLabel={copy.assign}
        accessibilityState={{ disabled: off, busy }} disabled={off} onPress={() => void onAssign()}
        style={[styles.button, { borderColor: off ? sc.border : sc.accentText }]}>
        <Text style={[typography.bodyMd, { color: off ? sc.textMuted : sc.accentText }]}>
          {done ? 'Assigned' : busy ? 'Assigning' : copy.assign}
        </Text>
      </HapticPressable>
      {note ? <Text testID="client-copy-note" accessibilityLiveRegion="polite" style={[typography.body, { color: sc.textPrimary }]}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing.md, marginTop: spacing.md, marginBottom: spacing.md },
  button: { alignItems: 'center', borderWidth: 1, borderRadius: radius.button, paddingVertical: spacing.sm, minHeight: 44, justifyContent: 'center' },
});
