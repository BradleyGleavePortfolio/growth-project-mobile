/**
 * BUILDER-TOP-M: what stands behind the three dots of the workout builder: a calm sheet from the foot, one line for each thing
 * a coach does now and then. The page says which lines there are; one that does not apply is not in the list. "Type and
 * minutes" opens in the same sheet. A line that leads to another page waits until this sheet has gone (useNextWindow).
 */
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import HapticPressable from '../../HapticPressable';
import type { WorkoutType } from '../../../api/workoutBuilderApi';
import type { useNextWindow } from '../../../hooks/useNextWindow';
import { useReduceMotion } from '../../../screens/client/wearables/components/useReduceMotion';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography, type SemanticTokens } from '../../../theme/tokens';
import { footerBottomPadding, PrimaryButton, useScreenInsets } from '../../../ui';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';
import { useFieldInView } from '../../../ui/layout/keepInView';
import { useAssignCopy, type CopyToAssign } from '../ai-entry/ClientCopyBar';

export const WORKOUT_TYPES: WorkoutType[] = ['strength', 'cardio', 'mobility'];
/** Item 9 (WE_A): the pill shows "Strength"; the type sent to the server stays lower case. */
export const typeWord = (t: WorkoutType) => t.charAt(0).toUpperCase() + t.slice(1);
/** What the server takes for a workout's minutes: 1 to 600. */
const MINUTES_MAX = 600;
/** Null: none. */
export const minutesOf = (text: string) => { const n = parseInt(text, 10); return n > 0 ? n : null; };
/** As typed, but for signs and a 0 in front; empty is no number of minutes. */
const minutesTyped = (text: string) => { const n = minutesOf(text.replace(/\D/g, '')); return n ? String(Math.min(n, MINUTES_MAX)) : ''; };

export interface MenuLine {
  key: string;
  words: string;
  end?: string; // what it is now, at the end of the line
  off?: boolean;
  busy?: boolean;
  /** The sheet stays: the answer comes in it. */
  stays?: boolean;
  /** "minutes": the line opens that part of the sheet. */
  onPress: (() => void) | 'minutes';
}
export interface TypeAndMinutes {
  type: WorkoutType;
  onType: (type: WorkoutType) => void;
  minutes: string;
  onMinutes: (minutes: string) => void;
  off: boolean;
  onDone: () => void; // however the sheet closes
}
interface SheetProps { window: ReturnType<typeof useNextWindow<true>>; lines: MenuLine[]; details: TypeAndMinutes; note?: string | null }

/** `copy`: the client's copy this workout is. Fixed for the life of the page. */
export default function BuilderMenu({ copy, ...sheet }: SheetProps & { copy: CopyToAssign | null }) {
  return copy ? <CopyMenu copy={copy} {...sheet} /> : <Sheet {...sheet} />;
}
/** Outside the window, so "Assigned" is still known when the sheet is opened again. */
function CopyMenu({ copy, lines, ...sheet }: SheetProps & { copy: CopyToAssign }) {
  const { note, ...line } = useAssignCopy(copy);
  return <Sheet {...sheet} lines={[...lines, { key: 'assign', stays: true, ...line }]} note={note} />;
}

function Sheet({ window: w, ...inside }: SheetProps) {
  const { semanticColors: sc } = useTheme();
  const reduceMotion = useReduceMotion();
  const leave = () => { inside.details.onDone(); w.close(); };
  return (
    <Modal key={w.opening} visible={w.visible} transparent animationType={reduceMotion ? 'fade' : 'slide'} onDismiss={w.onGone} onRequestClose={leave} testID="builder-menu">
      <KeyboardAvoidingView testID="builder-menu-page" style={[layoutOf.whole, { backgroundColor: sc.overlay }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={leave} style={layoutOf.whole} />
        <Inside close={w.close} leave={leave} sc={sc} {...inside} />
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Inside({ close, leave, lines, details, note, sc }: Omit<SheetProps, 'window'> & { close: (next?: () => void) => void; leave: () => void; sc: SemanticTokens }) {
  const s = useMemo(() => makeStyles(sc), [sc]);
  const { bottom } = useScreenInsets();
  const { fontScale } = useWindowDimensions();
  const [minutes, setMinutes] = useState(false);
  const { type, onType, off } = details;
  const fieldInView = useFieldInView(); // with large text the box is lower than the keyboard leaves room for
  return (
    <View testID="builder-menu-sheet" style={[s.sheet, { paddingBottom: footerBottomPadding(bottom) }]}>
      <View style={s.handle} accessible={false} />
      <ScrollView {...fieldInView} testID="builder-menu-scroll" keyboardShouldPersistTaps="handled" bounces={false} style={s.scroll}>
        {minutes ? (
          <>
            <Text accessibilityRole="header" style={s.head}>Type and minutes</Text>
            <View style={s.types}>
              {WORKOUT_TYPES.map((one) => (
                <HapticPressable key={one} containerStyle={s.typeCell} accessibilityRole="radio" accessibilityState={{ checked: type === one, disabled: off }} disabled={off} onPress={() => onType(one)}
                  style={[s.type, type === one && s.typePicked]}>
                  <Text style={[typography.body, { color: type === one ? sc.textOnAccent : sc.textPrimary }]}>{typeWord(one)}</Text>
                </HapticPressable>
              ))}
            </View>
            <View style={s.duration}>
              {/* On a phone a label that shrinks is squeezed until its words break; this one sends the box to the next line instead. */}
              <Text style={[typography.body, s.durationLabel, { flexBasis: 120 * fontScale }]}>Estimated duration (minutes, optional)</Text>
              <TextInput accessibilityLabel="Estimated duration in minutes" value={details.minutes} onChangeText={(text) => details.onMinutes(minutesTyped(text))} editable={!off} keyboardType="number-pad" maxLength={4}
                selectTextOnFocus placeholder="45" placeholderTextColor={sc.textMuted} style={[s.box, { width: 88 * Math.max(1, fontScale / 1.5) }]} />
            </View>
          </>
        ) : lines.map(({ key, words, end, busy, stays, onPress, off: dim }, i) => (
          <HapticPressable key={key} testID={`menu-${key}`} accessibilityRole="button" accessibilityLabel={end ? `${words}, ${end}` : words} accessibilityState={{ disabled: !!dim, busy: !!busy }} disabled={dim}
            onPress={() => (onPress === 'minutes' ? setMinutes(true) : stays ? onPress() : close(onPress))} style={[s.line, i > 0 && s.under, dim && s.dim]}>
            <Text style={s.words}>{words}</Text>
            {end ? <Text style={s.end}>{end}</Text> : null}
          </HapticPressable>
        ))}
        {note && !minutes ? <Text testID="client-copy-note" accessibilityLiveRegion="polite" style={s.note}>{note}</Text> : null}
      </ScrollView>
      {/* Not in the part that scrolls: over the keyboard of a small phone it is in sight too. */}
      {minutes ? <PrimaryButton label="Done" testID="menu-done" onPress={leave} style={s.done} /> : null}
    </View>
  );
}

const layoutOf = StyleSheet.create({ whole: { flex: 1 } });
const makeStyles = (sc: SemanticTokens) => StyleSheet.create({
  sheet: {
    flexShrink: 1, maxHeight: '85%', backgroundColor: sc.bgPrimary, borderColor: sc.border, borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0,
    borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: layout.gutter, paddingTop: spacing.sm,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: radius.chip, marginBottom: spacing.sm, backgroundColor: sc.border },
  scroll: { flexGrow: 0 },
  // Neither text shrinks: where both have no room beside each other, the end goes under the words.
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md, minHeight: layout.rowMinHeight, paddingVertical: spacing.sm },
  under: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border },
  dim: { opacity: 0.4 },
  words: { ...typography.body, flexShrink: 0, maxWidth: '100%', color: sc.textPrimary },
  end: { ...typography.bodySmall, flexShrink: 0, maxWidth: '100%', color: sc.textMuted },
  note: { ...typography.bodySmall, color: sc.textPrimary, paddingBottom: spacing.sm },
  head: { ...typography.h2, color: sc.textPrimary, marginBottom: spacing.md },
  types: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  // Item 2 (WE_A): each pill grows to its share and is never narrower than its word plus 12 pt a side.
  typeCell: { flexGrow: 1, flexShrink: 0 },
  type: { paddingHorizontal: spacing.md, minHeight: layout.touchMin, borderWidth: 1, borderColor: sc.border, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  typePicked: { backgroundColor: sc.accent, borderColor: sc.accent },
  duration: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: spacing.sm, marginTop: spacing.lg },
  durationLabel: { flexGrow: 1, flexShrink: 0, maxWidth: '100%', color: sc.textPrimary },
  box: {
    ...typography.body, marginLeft: 'auto', minHeight: layout.touchMin, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, textAlign: 'center', color: sc.textPrimary,
    borderWidth: StyleSheet.hairlineWidth, borderColor: sc.border, borderRadius: radius.input,
  },
  done: { marginTop: spacing.xl },
});
