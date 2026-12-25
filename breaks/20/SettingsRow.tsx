/**
 * COACH-SETTINGS-C-M: a row of coach Settings that StyleCRow cannot draw, in its look, with its room and its one tick:
 * a detail cut to one line, spoken words, a colour or a face of its own, a second small line, another mark at the end.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeProvider';
import { colors, typography } from '../../src/theme/tokens';
import type { IoniconName } from '../../src/types/common';
import { HapticService } from '../../src/ui/haptics/haptics.service';
import { StyleCRowIcon, styleCRow, useRowRoom } from '../../src/ui/layout/StyleCYouPage';

/** Row words grow to twice their size, as in StyleCRow. */
const GROWS = 2;

export interface SettingsRowProps {
  icon?: IoniconName;
  /** A picture in the place of the icon (Roman's face). It stays where an icon leaves: with large text it stands over the words. */
  face?: React.ReactNode;
  /** For the icon and the label. */
  color?: string;
  label: string;
  detail?: string;
  oneLine?: boolean;
  /** A line under the detail; its testID is the row's with "-note". */
  note?: string | null;
  /** At the right, or under the words with large text; its testID is the row's with "-value". */
  value?: string;
  /** What a screen reader says where it is not "label, detail". */
  spoken?: string;
  hint?: string;
  role?: 'button' | 'link';
  /** The mark at the end of a row that can be pressed; null for none. */
  end?: IoniconName | null;
  onPress?: () => void;
  disabled?: boolean;
  testID?: string;
}

export function SettingsRow({
  icon, face, color, label, detail, oneLine, note, value, spoken, hint, role = 'button', end = 'chevron-forward', onPress, disabled, testID,
}: SettingsRowProps) {
  const sc = useTheme().semanticColors;
  const { under: goesUnder } = useRowRoom();
  const roomy = true;
  const under = goesUnder(label, value ?? '', 0.6, true);
  const valueText = value ? (
    <Text testID={`${testID}-value`} maxFontSizeMultiplier={GROWS} style={[s.value, under ? s.under : s.right]}>{value}</Text>
  ) : null;
  const body = (
    <>
      {roomy ? face : null}
      {icon ? <StyleCRowIcon name={icon} color={color} /> : null}
      <View style={s.words}>
        {roomy ? null : face}
        <Text maxFontSizeMultiplier={GROWS} style={[styleCRow.label, { color: color ?? sc.textPrimary }]}>{label}</Text>
        {detail ? <Text maxFontSizeMultiplier={GROWS} numberOfLines={oneLine ? 1 : undefined} style={s.detail}>{detail}</Text> : null}
        {note ? <Text testID={`${testID}-note`} maxFontSizeMultiplier={GROWS} style={s.detail}>{note}</Text> : null}
        {under ? valueText : null}
      </View>
      {under ? null : valueText}
      {onPress && end ? <Ionicons name={end} size={20} color={sc.textMuted} /> : null}
    </>
  );
  const says = spoken ?? [label, detail].filter(Boolean).join(', ');
  if (!onPress) return <View testID={testID} accessible accessibilityLabel={says} style={styleCRow.row}>{body}</View>;
  return (
    <Pressable testID={testID} disabled={disabled} onPress={() => { void HapticService.selection(); onPress(); }}
      accessibilityRole={role} accessibilityLabel={says} accessibilityHint={hint}
      style={({ pressed }) => [styleCRow.row, pressed && s.pressed]}>
      {body}
    </Pressable>
  );
}

const s = StyleSheet.create({
  words: { flex: 1, minWidth: 0 },
  detail: { ...typography.bodySmall, lineHeight: 20, marginTop: 2, color: colors.graphite },
  value: { ...typography.body, lineHeight: 22, color: colors.graphite, fontVariant: ['tabular-nums'] },
  right: { flexShrink: 0, maxWidth: '60%', textAlign: 'right' },
  under: { marginTop: 2 },
  pressed: { opacity: 0.6 },
});
