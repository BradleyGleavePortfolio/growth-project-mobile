/**
 * FOOD-C2-MATCH-M: water on the Food day, as one row at its end. The word and what is drunk of the goal, and two adds. A tap on
 * the words opens the whole water card of the older food log (WaterTracker: the bar, the third amount, each glass with
 * Remove, the starter goal), so the row leaves nothing out. While a glass waits on this phone, or was refused, the second
 * line says so in the card's own words. FOOD-DAY-ONE-M: a refused glass is said until the next one is saved; then the total is
 * back, and the refused glass stays marked on the card.
 */
import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import HapticPressable from '../../HapticPressable';
import SheetGrip from '../SheetGrip';
import WaterTracker, { useWaterNumbers, waterAddLabel, waterOfflineLine, type WaterTrackerProps } from '../../WaterTracker';
import { TextLink, footerBottomPadding, useScreenInsets } from '../../../ui';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../theme/tokens';
import type { ShownWaterEntry } from '../../../utils/log/queuedDay';

/**
 * True while a refused glass is the last word on the day's water: no glass was added after it. A glass came after it when it
 * was not there as the refused one first showed, or, on a page opened later, when it was logged a minute or more after the
 * refusal (glasses sent together with it are not after it).
 */
function useRefusedGlass(entries: ShownWaterEntry[]): boolean {
  const there = useRef(new Map<string, Set<string>>()).current;
  const at = (iso?: string) => (iso ? Date.parse(iso) : NaN);
  return entries.filter((e) => e.offline === 'refused').reduce((told, refused) => {
    const before = there.get(refused.id) ?? new Set(entries.map((e) => e.id));
    there.set(refused.id, before);
    const after = entries.some((e) => e.offline !== 'refused' && ((!before.has(e.id) && !(at(e.logged_at) < at(refused.logged_at)))
      || at(e.logged_at) > at(refused.refused_at) + 60 * 1000));
    return told || !after;
  }, false);
}

export default function WaterRow({ today, ...water }: WaterTrackerProps & { today: boolean }) {
  const { semanticColors: sc } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const { metric, unit, spokenUnit, current, target, amounts, toOz } = useWaterNumbers(water.currentOz, water.targetOz);
  const entries = water.entries ?? [];
  const waiting = entries.filter((e) => e.offline === 'waiting');
  const mark = useRefusedGlass(entries) ? 'refused' : waiting.length > 0 ? 'waiting' : undefined;
  const offline = waterOfflineLine(mark, waiting.reduce((ml, e) => ml + e.amount_ml, 0), metric);
  const spoken = [`Water, ${metric ? 'about ' : ''}${current} of ${target} ${spokenUnit}`, offline?.replace(/\.$/, ''), `Show ${today ? "today's" : "this day's"} water`]
    .filter(Boolean).join('. ');
  return (
    <View style={[s.row, { borderTopColor: sc.border }]} testID="water-row">
      <HapticPressable intent="light" disableAnimation onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={spoken}
        containerStyle={[s.wide, { minWidth: 96 * fontScale }]} style={s.words}>
        <Text style={[s.title, { color: sc.textPrimary }]}>Water</Text>
        <Text style={[s.line, { color: sc.textMuted }]}>{offline ?? `${metric ? '\u2248 ' : ''}${current} of ${target} ${unit}`}</Text>
      </HapticPressable>
      <View style={s.adds}>
        {[amounts[0], amounts[2]].map((amount) => (
          <HapticPressable key={amount} intent="light" onPress={() => water.onAdd(toOz(amount))} disabled={!!water.removingId}
            accessibilityRole="button" accessibilityLabel={`Add ${amount} ${spokenUnit} of water`}
            style={[s.add, { borderColor: sc.border, backgroundColor: sc.bgSurface }]}>
            {/* The largest text an amount keeps on one line at, on a phone 320 wide. */}
            <Text style={[s.addText, { color: sc.accentText }]} maxFontSizeMultiplier={2.8}>{waterAddLabel(amount, unit)}</Text>
          </HapticPressable>
        ))}
      </View>
      {open ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <WaterSheet onClose={() => setOpen(false)}><WaterTracker {...water} onSheet /></WaterSheet>
        </Modal>
      ) : null}
    </View>
  );
}

function WaterSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const insets = useScreenInsets();
  return (
    <View style={[s.overlay, { backgroundColor: sc.overlay }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={[s.sheet, { backgroundColor: sc.bgPrimary, paddingBottom: footerBottomPadding(insets.bottom) }]} accessibilityViewIsModal testID="water-sheet">
        <SheetGrip />
        <ScrollView style={s.card}>{children}</ScrollView>
        <TextLink label="Done" tone="accent" onPress={onClose} style={s.done} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  // 64 under its line. At large text the adds take a line of their own under the words, and at the largest one each.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 8, minHeight: 65, paddingVertical: 10, borderTopWidth: 1 },
  wide: { flex: 1 },
  words: { minHeight: layout.touchMin, justifyContent: 'center' },
  title: { ...typography.bodyMd, fontSize: 15, lineHeight: 21, letterSpacing: 0 },
  line: { ...typography.bodySmall, fontSize: 13, lineHeight: 18 },
  adds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  add: { minHeight: layout.touchMin, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: radius.chip, borderWidth: 1 },
  addText: { ...typography.bodyMd, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  // PartOfMealSheet's sheet: the page white on the dimmed day, its card scrolls, Done stays.
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, maxHeight: '92%' },
  card: { flexGrow: 0, flexShrink: 1, paddingHorizontal: layout.gutter },
  done: { marginTop: 8 },
});
