/* LS lens scratch: the plus and minus line as it stands in the builder on main, to compare with. */
import React, { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import HapticPressable from '../../HapticPressable';
import { radius, spacing, typography, type SemanticTokens } from '../../../theme/tokens';
export default function StepperField(props: {
  label: string;
  spoken: string;
  value: number;
  onChange: (n: number) => void;
  sc: SemanticTokens;
  step: number;
  min?: number;
  editable?: boolean;
  divider?: boolean;
  inputRef?: (input: TextInput | null) => void;
}) {
  const { label, spoken, value, onChange, sc, step, min = 0, editable = true, divider, inputRef } = props;
  // Only for the number it was typed over: an undo or a newer plan shows its own.
  const [typed, setTyped] = useState<{ text: string; over: number } | null>(null);
  const draft = typed?.over === value ? typed.text : undefined;
  const clamp = (n: number) => Math.min(9999, Math.max(min, n));
  const canDown = editable && value > min;
  const canUp = editable && value < 9999;
  const button = (dir: -1 | 1, enabled: boolean) => (
    <HapticPressable
      intent="light"
      accessibilityRole="button"
      accessibilityLabel={`${dir < 0 ? 'Decrease' : 'Increase'} ${spoken}`}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={() => {
        setTyped(null);
        onChange(clamp(value + dir * step));
      }}
      style={[stepperStyles.button, { borderColor: sc.textPrimary, backgroundColor: sc.bgSurface }, !enabled && { opacity: 0.4 }]}
    >
      <Ionicons name={dir < 0 ? 'remove-outline' : 'add-outline'} size={22} color={sc.textPrimary} />
    </HapticPressable>
  );
  return (
    <View style={[stepperStyles.line, divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.surface.sageLine }]}>
      <Text style={[typography.body, stepperStyles.label, { color: sc.textPrimary }]}>{label}</Text>
      <View style={stepperStyles.group}>
        {button(-1, canDown)}
        <TextInput
          ref={inputRef}
          accessibilityLabel={label}
          value={draft ?? String(value)}
          editable={editable}
          onChangeText={(t) => {
            const parsed = parseInt(t.replace(/[^0-9]/g, ''), 10);
            const next = Number.isFinite(parsed) ? parsed : 0;
            setTyped(next < min ? { text: t, over: value } : null);
            if (next >= min) onChange(next);
          }}
          onBlur={() => {
            if (draft === undefined) return;
            setTyped(null);
            onChange(min);
          }}
          keyboardType="number-pad"
          style={[typography.h4, stepperStyles.value, { color: sc.textPrimary }]}
          maxLength={4}
        />
        {button(1, canUp)}
      </View>
    </View>
  );
}

const stepperStyles = StyleSheet.create({
  // The minus-number-plus group moves under its label as one group when they
  // do not fit on one line (320 wide, large text). The number is 60 wide:
  // four 17 px digits at 130% text (about 55) still fit.
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.sm, rowGap: spacing.xs, paddingVertical: spacing.sm },
  label: { flexGrow: 1, flexShrink: 1 },
  group: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginStart: 'auto' },
  button: { width: 44, height: 44, borderRadius: radius.chip, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  value: { width: 60, minHeight: 44, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontVariant: ['tabular-nums'], paddingVertical: 0 },
});

