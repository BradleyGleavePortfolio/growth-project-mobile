/**
 * FOOD-DAY-ONE-M (owner #ALM-E206): what stands under the last meal of every day of Food. The day's carbs and fat in one quiet
 * line, in line with the meals' names; calories and protein are the masthead's. On another day than today, which has no now
 * line to carry it, the "Add" stands at the end of the same row. In the lighter start (calories and protein only) no line.
 */
import React from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import type { MacroDisplayMode } from '../../../macros/macroDisplay';
import { layout } from '../../../theme/tokens';
import { notKnownLine, type NotKnown } from '../../../utils/log/notKnown';
import type { Styles } from '../FoodDayView';
import { n } from './dayRows';

export interface DayTotals {
  carbs: number;
  fat: number;
  targets: { carbs: number; fat: number } | null;
  mode: MacroDisplayMode;
  /** QUICK-ADD: the foods these two leave out. */
  notKnown?: NotKnown | null;
}

const amount = (label: string, eaten: number, target = 0) => `${label} ${n(eaten)}${target > 0 ? ` of ${n(target)}` : ''} g.`;
/** Room for one letter of the line (Inter 13), a little more than it takes. */
const LETTER = 6.6;

export default function DayTotalsLine({ s, totals, onAdd }: { s: Styles; totals?: DayTotals; onAdd?: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const both = totals && totals.mode !== 'simple'
    ? [amount('Carbs', totals.carbs, totals.targets?.carbs), amount('Fat', totals.fat, totals.targets?.fat)] : null;
  if (!both && !onAdd) return null;
  // Too long for one line, it breaks between the two amounts (at large text wherever it must). "Add" stands beside it while
  // the longer amount has its room there, else under it. A least width and no base width: the phone gives the only part of a
  // row that grows and shrinks a base of nothing, and a browser its whole text, and then they break the row differently.
  const line = both && [...both.map((x) => (fontScale > 1.3 ? x : x.replace(/ /g, '\u00A0'))), notKnownLine(totals?.notKnown) ?? []].flat().join(' ');
  const room = Math.min(Math.max(0, ...(both ?? []).map((x) => x.length)) * LETTER * fontScale, width - 2 * layout.gutter - s.endLine.marginLeft);
  return (
    <View style={s.end} testID="food-day-end">
      {line ? <Text style={[s.endLine, { minWidth: room }]}>{line}</Text> : null}
      {onAdd ? (
        <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel="Add" testID="food-day-add" style={s.nowAdd}>
          <Text style={s.linkText}>Add</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
