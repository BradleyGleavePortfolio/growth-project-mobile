/**
 * PeriodTabs — 7D / 30D / 90D / All as text tabs, underline on the active one
 * (CATALOG patterns: "Filter rows use underline-on-active, no pill backgrounds").
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import HapticPressable from '../HapticPressable';
import { useTheme } from '../../theme/ThemeProvider';
import { PERIODS, type Period } from './progressFormat';
import { featureFlags } from '../../config/featureFlags';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useReduceMotion } from '../../screens/client/wearables/components/useReduceMotion';

export default function PeriodTabs({
  value,
  onChange,
  variant,
  periods,
}: {
  value: Period;
  onChange: (period: Period) => void;
  variant?: 'dark';
  /** The dark tabs a page has the days for (HEALTH-C-M: 30 days, so Week and Month); left out, Week, Month and All. */
  periods?: ReadonlyArray<'7D' | '30D' | 'All'>;
}): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  if ((featureFlags.clientProgressV2 || periods) && variant === 'dark') {
    return <WeightPeriodTabs value={value} onChange={onChange} periods={periods} />;
  }
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {PERIODS.map((p) => {
        const active = p === value;
        return (
          <HapticPressable
            key={p}
            intent="light"
            onPress={() => onChange(p)}
            accessibilityRole="button"
            accessibilityLabel={`Show ${p} period`}
            accessibilityState={{ selected: active }}
            style={styles.tab}
          >
            <Text style={[styles.label, { color: active ? sc.textPrimary : sc.textMuted }]}>{p}</Text>
            <View style={[styles.underline, { backgroundColor: active ? sc.accent : 'transparent' }]} />
          </HapticPressable>
        );
      })}
    </View>
  );
}

const DARK_LABEL = { '7D': 'Week', '30D': 'Month', All: 'All' } as const;
const ALL_DARK = ['7D', '30D', 'All'] as const;

function WeightPeriodTabs({ value, onChange, periods = ALL_DARK }: { value: Period; onChange: (p: Period) => void; periods?: ReadonlyArray<'7D' | '30D' | 'All'> }) {
  const { semanticColors: sc } = useTheme();
  const reduceMotion = useReduceMotion();
  const layouts = useRef<Record<string, { x: number; width: number }>>({});
  const left = useRef(new Animated.Value(0)).current;
  const width = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const target = layouts.current[value];
    if (!target) return;
    if (reduceMotion) { left.setValue(target.x); width.setValue(target.width); return; }
    const animation = Animated.parallel([
      Animated.timing(left, { toValue: target.x, duration: 200, useNativeDriver: false }),
      Animated.timing(width, { toValue: target.width, duration: 200, useNativeDriver: false }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [value, reduceMotion, left, width]);
  return <View style={styles.row} accessibilityRole="tablist" accessibilityLabel="Weight period">
    {periods.map((p) => <Pressable key={p} style={styles.tab}
      onLayout={({ nativeEvent: { layout } }) => {
        layouts.current[p] = layout;
        if (p === value) { left.setValue(layout.x); width.setValue(layout.width); }
      }}
      accessibilityRole="tab" accessibilityLabel={DARK_LABEL[p]}
      accessibilityState={{ selected: value === p }}
      onPress={() => { void HapticService.selection(); onChange(p); }}>
      <Text style={[styles.label, { color: value === p ? sc.textOnAccent : sc.textOnMastheadMuted }]}>{DARK_LABEL[p]}</Text>
    </Pressable>)}
    <Animated.View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left, width, height: 1, backgroundColor: sc.data.trend }} />
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 28, marginTop: 4, marginBottom: 16 },
  tab: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  label: { fontFamily: 'Inter_500Medium', fontWeight: '500', fontSize: 15, lineHeight: 22, fontVariant: ['tabular-nums'] },
  underline: { height: 1, alignSelf: 'stretch', marginTop: 4 },
});
