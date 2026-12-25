/**
 * COACH-BOOK-M: the rows of the page "Book a session" and what a row opens in its place: the coach's clients, and the
 * appointment types. The open times are TimeChoice.tsx.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { SessionType } from '../../../api/schedulingApi';
import type { AssignableClient } from '../../../api/programsApi';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import type { useSearchOnTop } from '../../../ui/layout/keepInView';
import { bringInSight } from '../../../ui/pickers/PhonePicker';
import { DOT } from '../calendar/requestWords';
import { Facts } from '../calendar/RequestCard';

const CHEVRON = 20;
const BESIDE = 2 * (spacing.lg + StyleSheet.hairlineWidth) + CHEVRON + spacing.md; // what stands beside a value in the card
const SEARCH_FROM = 8; // so many names have a search over them
const said = (words: string) => words.replace(/\s*\u00B7\s*/g, ', ');

interface BookRowProps {
  word: string;
  /** What is chosen; `quiet`: words that stand where nothing is chosen yet. */
  value?: string;
  quiet?: boolean;
  small?: string | null;
  open: boolean;
  first?: boolean;
  disabled?: boolean;
  /** Absent: nothing can be chosen here yet, so it is no button. */
  onPress?: () => void;
  /** Stands under the row, open or not. */
  under?: React.ReactNode;
  /** What the row opens. `bring`: it comes into sight, with the row over it, as it is laid out, until it is touched. */
  children?: React.ReactNode;
  bring?: boolean;
  testID: string;
}

/** One line of the card: a button that opens what can be chosen, right under itself. */
export function BookRow({ word, value, quiet = false, small, open, first = false, disabled = false, onPress, under, children, bring = false, testID }: BookRowProps) {
  const { semanticColors: sc } = useTheme();
  const box = useRef<View>(null);
  const touched = useRef(false);
  return (
    <View style={!first && [styles.next, { borderTopColor: sc.border }]}>
      <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={[word, value, small].filter(Boolean).map((words) => said(String(words))).join(', ')} accessibilityState={onPress && { expanded: open, disabled }}
        disabled={disabled || !onPress} onPress={() => { void HapticService.selection(); onPress?.(); }} testID={testID} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={styles.fill}>
          <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{word}</Text>
          {value ? <Facts line={value} letter={11.3} beside={BESIDE} style={[typography.h2, styles.value, { color: quiet ? sc.textMuted : sc.textPrimary }]} testID={`${testID}-value`} /> : null}
          {small ? <Text style={[typography.bodySmall, { color: sc.textPrimary }]}>{small}</Text> : null}
        </View>
        {onPress ? <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={CHEVRON} color={sc.textMuted} /> : null}
      </Pressable>
      {under ? <View style={styles.under}>{under}</View> : null}
      {open && children ? (
        <View ref={box} collapsable={false} style={styles.opened} testID={`${testID}-open`}
          onTouchStart={() => { touched.current = true; }} onLayout={() => { if (bring && !touched.current) bringInSight(box.current); }}>{children}</View>
      ) : null}
    </View>
  );
}

/** The sentence under a row that says why the button waits, or what a coach should know before the press: each time it is said (`about` tells one from the next, null: not now) it comes into sight. */
export function InSight({ about, children }: { about: string | null; children: React.ReactNode }) {
  const box = useRef<View>(null);
  useEffect(() => { if (about) bringInSight(box.current); }, [about]);
  return <View ref={box} collapsable={false}>{children}</View>;
}

interface OptionProps { word: string; small?: string; on: boolean; disabled: boolean; onPress: () => void; testID: string }
function Option({ word, small, on, disabled, onPress, testID }: OptionProps) {
  const { semanticColors: sc } = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on, disabled }} accessibilityLabel={[word, small].filter(Boolean).join(', ')} disabled={disabled} testID={testID}
      onPress={() => { if (!on) void HapticService.selection(); onPress(); }} style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
      <View style={[styles.radio, { borderColor: on ? sc.accent : sc.textMuted }]}>{on ? <View style={[styles.dot, { backgroundColor: sc.accent }]} /> : null}</View>
      <View style={styles.fill}>
        <Text style={[on ? typography.bodyMd : typography.body, { color: sc.textPrimary }]}>{word}</Text>
        {small ? <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{small}</Text> : null}
      </View>
    </Pressable>
  );
}

/** `disabled`, here and below: a booking is on its way, and the choice it is made of stands. */
export function ClientList({ clients, chosen, disabled, onChoose, search }: { clients: AssignableClient[]; chosen?: string; disabled: boolean; onChoose: (id: string) => void; search: ReturnType<typeof useSearchOnTop<TextInput>> }) {
  const { semanticColors: sc } = useTheme();
  const [q, setQ] = useState('');
  const shown = clients.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      {clients.length >= SEARCH_FROM ? (
        <TextInput ref={search.row} {...search.box} value={q} onChangeText={setQ} placeholder="Search your clients" placeholderTextColor={sc.textMuted} accessibilityLabel="Search" autoCorrect={false}
          style={[styles.search, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgPrimary }]} testID="book-search" />
      ) : null}
      <View ph-no-capture accessibilityRole="radiogroup" accessibilityLabel="Your clients">
        {shown.map((c) => <Option key={c.id} word={c.name} on={c.id === chosen} disabled={disabled} onPress={() => { search.box.onBlur(); onChoose(c.id); }} testID={`book-client-${c.id}`} />)}
      </View>
      {shown.length ? null : <Text style={[typography.bodySmall, { color: sc.textPrimary }]}>{`No clients match "${q.trim()}".`}</Text>}
    </>
  );
}

export const minutes = (type: SessionType) => `${type.duration_minutes} min`;
export function KindList({ kinds, chosen, disabled, onChoose }: { kinds: SessionType[]; chosen?: string; disabled: boolean; onChoose: (id: string) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Your appointment types">
      {kinds.map((k) => <Option key={k.id} word={k.name} small={minutes(k)} on={k.id === chosen} disabled={disabled} onPress={() => onChoose(k.id)} testID={`book-kind-${k.id}`} />)}
    </View>
  );
}

/** "Mon, Jan 18 | 9:00 AM" and "Jordan | Strength session", with the dot the app draws. */
export const withDot = (...facts: string[]) => facts.join(DOT);

const styles = StyleSheet.create({
  next: { borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 66, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  fill: { flex: 1 },
  value: { fontVariant: ['lining-nums'] },
  under: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  opened: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.sm },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.touchMin, paddingVertical: spacing.sm },
  radio: { width: 26, height: 26, borderRadius: radius.chip, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 14, height: 14, borderRadius: radius.chip },
  search: { ...typography.body, lineHeight: undefined, minHeight: 48, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input }, // an iPhone draws a box's text at the foot of a line height
  pressed: { opacity: 0.6 },
});
