import React, { useRef, useState } from 'react';
import { View, StyleSheet, type AccessibilityActionEvent, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { colors, radius } from '../../theme/tokens';
import { HapticService } from '../../ui/haptics/haptics.service';
import { formatPortion } from '../../utils/log/quickLog';

// STYLEC-916 (C2 C_portion, index.md section 5): one ruler step per unit; grams move by 10 g.
const STEPS: Record<string, number> = { g: 10, oz: 0.5, serving: 0.5, cup: 0.25, tbsp: 0.5, tsp: 0.5 };
export const TICK_GAP = 12;
const MAX_STEPS = 500;
// A tap this soon after the ruler came up is the second of a double tap on the food that opened its sheet.
const SECOND_TAP_MS = 400;
const tidy = (n: number) => Math.round(n * 1000) / 1000;

export const rulerStep = (unit: string) => STEPS[unit] ?? 1;
/** The ruler ends after 500 steps, or at `most` (the largest amount the box has held) where that is more. */
const clamp = (n: number, step: number, most = 0) => Math.min(Math.max(step * MAX_STEPS, most), Math.max(step, tidy(n)));
const snap = (n: number, step: number, most: number) => clamp(Math.round(n / step) * step, step, most);
/** The next ruler mark above or below a value (a typed 137 g goes to 140 or 130). */
export const stepUp = (n: number, step: number, most = 0) => clamp(Math.floor(tidy(n / step)) * step + step, step, most);
export const stepDown = (n: number, step: number, most = 0) => clamp(Math.ceil(tidy(n / step)) * step - step, step, most);

/** What React Native keeps of every finger on the glass, by its identifier (ResponderTouchHistoryStore). */
type Touches = GestureResponderEvent & { touchHistory?: { touchBank: ({ startTimeStamp?: number; currentTimeStamp?: number } | undefined)[] } };

interface Props {
  value: number | null;
  unit: string;
  label: string;
  onChange: (value: number) => void;
  disabled?: boolean;
}

/**
 * Drag or tap to move by the unit's step; screen readers swipe up or down (adjustable). React Native views only. The
 * sheet around it scrolls: a touch that goes up or down before it goes sideways is that scroll, and moves nothing. One
 * finger moves it, the one the touch was given to; any other on the glass is not heard.
 */
export default function PortionRuler({ value, unit, label, onChange, disabled = false }: Props) {
  const [width, setWidth] = useState(0);
  const step = rulerStep(unit);
  const base = value ?? 0;
  const most = useRef(0);
  most.current = Math.max(most.current, base);
  const cameUp = useRef(Date.now());
  const drag = useRef({ finger: undefined as unknown, startX: 0, startY: 0, atX: 0, from: 0, last: 0, moved: false, scroll: false, early: false });

  const emit = (next: number) => {
    if (disabled || next === value) return;
    onChange(next);
    void HapticService.selection();
  };
  const onGrant = (e: GestureResponderEvent) => {
    // A finger that was down already (a scroll let it go when a second finger lifted) is on its way: its lift is no tap.
    const { startTimeStamp: down, currentTimeStamp: at } = (e as Touches).touchHistory?.touchBank[Number(e.nativeEvent.identifier)] ?? {};
    drag.current = { finger: e.nativeEvent.identifier, startX: e.nativeEvent.pageX, startY: e.nativeEvent.pageY, atX: e.nativeEvent.locationX, from: base, last: base,
      moved: false, scroll: false, early: down !== at || Date.now() - cameUp.current < SECOND_TAP_MS };
  };
  const isScroll = (e: GestureResponderEvent) => {
    const up = Math.abs(e.nativeEvent.pageY - drag.current.startY);
    if (!drag.current.moved && up >= 4 && up > Math.abs(e.nativeEvent.pageX - drag.current.startX)) drag.current.scroll = true;
    return drag.current.scroll;
  };
  const other = (e: GestureResponderEvent) => e.nativeEvent.identifier !== drag.current.finger;
  const onMove = (e: GestureResponderEvent) => {
    if (other(e) || isScroll(e)) return;
    const dx = e.nativeEvent.pageX - drag.current.startX;
    if (Math.abs(dx) >= 4) drag.current.moved = true;
    if (!drag.current.moved) return;
    const next = snap(drag.current.from - (dx / TICK_GAP) * step, step, most.current);
    if (next !== drag.current.last) {
      drag.current.last = next;
      emit(next);
    }
  };
  const onRelease = (e: GestureResponderEvent) => {
    if (other(e) || isScroll(e) || drag.current.moved || drag.current.early || !width) return;
    emit(snap(drag.current.from + ((drag.current.atX - width / 2) / TICK_GAP) * step, step, most.current));
  };
  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment') emit(stepUp(base, step, most.current));
    if (e.nativeEvent.actionName === 'decrement') emit(stepDown(base, step, most.current));
  };

  const ticks: { key: number; x: number; fade: number }[] = [];
  if (width > 0) {
    const half = width / 2;
    const reach = Math.ceil(half / TICK_GAP) + 1;
    const first = Math.floor(base / step);
    for (let i = -reach; i <= reach; i += 1) {
      const mark = tidy((first + i) * step);
      const x = half + ((mark - base) / step) * TICK_GAP;
      if (mark < 0 || x < 0 || x > width) continue;
      const fade = 0.55 * Math.max(0, Math.min(1, x / (width * 0.18), (width - x) / (width * 0.18)));
      ticks.push({ key: mark, x, fade });
    }
  }

  return (
    <View
      testID="portion-ruler"
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: value == null ? '' : formatPortion(value, unit) }}
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAction}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => !disabled}
      onMoveShouldSetResponder={() => !disabled}
      onResponderTerminationRequest={() => drag.current.scroll}
      onResponderGrant={onGrant}
      onResponderMove={onMove}
      onResponderRelease={onRelease}
      style={styles.ruler}
    >
      {ticks.map((t) => (
        <View key={t.key} pointerEvents="none" style={[styles.tick, { left: t.x, opacity: t.fade }]} />
      ))}
      <View pointerEvents="none" testID="portion-ruler-needle" style={[styles.needle, width ? { left: width / 2 - 1.25 } : styles.needleCentre]} />
    </View>
  );
}

const styles = StyleSheet.create({
  // The drawing's 58 pt marks have 8 pt above and 6 pt below inside its 72 pt wrapper.
  ruler: { height: 72, justifyContent: 'center', marginTop: 0, marginBottom: 0 },
  tick: { position: 'absolute', top: 8, width: 1, height: 58, backgroundColor: colors.charcoal },
  needle: { position: 'absolute', top: 0, width: 2.5, height: 72, borderRadius: radius.control, backgroundColor: colors.forest },
  needleCentre: { alignSelf: 'center' },
});
