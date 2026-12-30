/**
 * FOOD-C2-MATCH-M: water on the Food day, as one row at its end. The word and what is drunk of the goal, and two adds. A tap on
 * the words opens the whole water card of the older food log (WaterTracker: the bar, the third amount, each glass with
 * Remove, the starter goal), so the row leaves nothing out. While a glass waits on this phone, or was refused, the second
 * line says so in the card's own words. FOOD-DAY-ONE-M: a refused glass is said until the next one is saved; then the total is
 * back, and the refused glass stays marked on the card. A glass that was not saved at all is said the same way.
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

/** A glass that waits on this phone (or was sent and not read back) and was added after the refusal: both times are the phone's own. */
const waitsAfter = (e: ShownWaterEntry, refused: ShownWaterEntry): boolean =>
  e.offline === 'waiting' && Date.parse(e.logged_at) > Date.parse(refused.refused_at ?? '');

/**
 * True while a refused glass is the last word on the day's water: no glass was saved after it. The server gives a glass its day
 * and no hour (midnight UTC), so no time of a saved glass is read. The row goes by what comes while it stands here: a saved
 * glass that was not there is a later one, unless it is a glass from before the refusal that has just left the phone (sent
 * together with it). On a page opened later the day's saved glasses speak, and the card keeps the mark.
 */
function useRefusedGlass(entries: ShownWaterEntry[]): boolean {
  const seen = useRef<{ entries: ShownWaterEntry[]; over: Set<string> }>({ entries: [], over: new Set() }).current;
  const opened = useRef(true);
  const refused = entries.filter((e) => e.offline === 'refused');
  const had = (e: ShownWaterEntry) => seen.entries.some((x) => x.id === e.id && x.offline === e.offline);
  const came = entries.filter((e) => !e.offline && !had(e)).length;
  const left = seen.entries.filter((e) => e.offline === 'waiting' && !entries.some((x) => x.id === e.id));
  for (const r of refused) {
    if ((opened.current || had(r)) && came > left.filter((e) => !waitsAfter(e, r)).length) seen.over.add(r.id);
  }
  seen.entries = entries;
  opened.current = false;
  return refused.some((r) => !seen.over.has(r.id) && !entries.some((e) => waitsAfter(e, r)));
}

/** `notSaved`: the last glass got no yes from the server and is nowhere (the page's message says it too), until the next is saved. */
export default function WaterRow({ today, notSaved = false, ...water }: WaterTrackerProps & { today: boolean; notSaved?: boolean }) {
  const { semanticColors: sc } = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const { metric, unit, spokenUnit, current, target, amounts, toOz } = useWaterNumbers(water.currentOz, water.targetOz);
  const entries = water.entries ?? [];
  const waiting = entries.filter((e) => e.offline === 'waiting');
  const refused = useRefusedGlass(entries);
  const mark = refused || notSaved ? 'refused' : waiting.length > 0 ? 'waiting' : undefined;
  const offline = waterOfflineLine(mark, waiting.reduce((ml, e) => ml + e.amount_ml, 0), metric);
  const spoken = [`Water, ${metric ? 'about ' : ''}${current} of ${target} ${spokenUnit}`, offline?.replace(/\.$/, ''), `Show ${today ? "today's" : "this day's"} water`]
    .filter(Boolean).join('. ');
  return (
    <View style={[s.row, { borderTopColor: sc.border }]} testID="water-row">
      <HapticPressable intent="light" disableAnimation onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={spoken}
        containerStyle={[s.wide, { minWidth: Math.min(96 * fontScale, width - 2 * layout.gutter) }]} style={s.words}>
        <Text style={[s.title, { color: sc.textPrimary }]}>Water</Text>
        <Text style={[s.line, { color: sc.textMuted }]}>{offline ?? `${metric ? '\u2248 ' : ''}${current} of ${target} ${unit}`}</Text>
      </HapticPressable>
      <View style={s.adds}>
        {[amounts[0], amounts[2]].map((amount) => (
          <HapticPressable key={amount} intent="light" onPress={() => water.onAdd(toOz(amount))} disabled={!!water.removingId}
            accessibilityRole="button" accessibilityLabel={`Add ${amount} ${spokenUnit} of water`}
            style={[s.add, { borderColor: sc.border, backgroundColor: sc.bgSurface }]}>
            <Text style={[s.addText, { color: sc.accentText }]}>{waterAddLabel(amount, unit)}</Text>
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
