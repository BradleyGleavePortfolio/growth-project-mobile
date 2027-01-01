/**
 * COACH-WEEK-M: a day of the coach's calendar as a timeline (K5 Style C, C_week): the time at the left, a thin line with
 * a dot, two lines of words. It only draws; the page passes every word. COACH-DAY-M uses it again.
 */
import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { layout, radius, spacing, typography, voiceFaces, withAlpha } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { Facts, cardStyles } from './RequestCard';

/** Drawn words a screen reader hears from the row's own label; a finger goes through them to the row. */
export const drawn = { pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

export interface PressRowProps {
  /** Everything the row says, spoken in one go. */
  label: string;
  /** Absent: the row is no button. */
  onPress?: () => void;
  /** Whether the row stands open; absent for a row that leads to another page. */
  expanded?: boolean;
  /** Under the row: what it opened, or the answer to its button. `onGrow` gets it each time it takes more room, and the row with it. */
  below?: React.ReactNode;
  onGrow?: (below: View, whole?: View | null) => void;
  /** Gets the row with all under it when it first stands, and each time it takes another height. */
  onStand?: (whole: View) => void;
  testID?: string;
}

/** The row is one button, and a second one in `children` is its neighbour: never a button inside a button. */
export function PressRow({ label, onPress, expanded, below, onGrow, onStand, testID, style, children }: PressRowProps & { style: object; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const box = useRef<View>(null);
  const whole = useRef<View>(null);
  return (
    <View ref={whole} collapsable={false} onLayout={onStand && (() => { if (whole.current) onStand(whole.current); })} testID={testID && `${testID}-whole`}>
      <View style={style}>
        {onPress ? (
          <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress} testID={testID}
            style={({ pressed }) => [StyleSheet.absoluteFill, styles.press, pressed && { backgroundColor: withAlpha(sc.textPrimary, 0.05) }]} />
        ) : <View accessible accessibilityLabel={label} style={StyleSheet.absoluteFill} testID={testID} />}
        {children}
      </View>
      {below ? <View ref={box} onLayout={() => { if (box.current) onGrow?.(box.current, whole.current); }}>{below}</View> : null}
    </View>
  );
}

export type TimelineMark = 'check' | 'missed' | 'next' | 'later' | 'request';
export interface TimelineRow extends PressRowProps {
  id: string;
  time: string;
  mark: TimelineMark;
  title: string;
  /** The title in the colour of a request, where no second line carries it (COACH-MONTH-M). */
  inked?: boolean;
  /** That it was moved, over `line`. */
  moved?: string | null;
  line: string | null;
  /** A second button beside the line ("Mark done"). */
  action?: React.ReactNode;
}

const DOT = 16;
const TIME = 68; // "10:00 AM" in bold is 64.7 wide
const LINE = 24; // the title's own line at 100 percent
export const LETTER = 7.87; // pt a letter of a title at 100 percent, see Facts

function Dot({ mark }: { mark: TimelineMark }) {
  const { semanticColors: sc } = useTheme();
  const c = DOT / 2;
  if (mark === 'check') {
    return (
      <Svg width={DOT} height={DOT}>
        <Circle cx={c} cy={c} r={c} fill={sc.data.moss} />
        <Path d="M4.8 8.3l2.2 2.2 4.2-4.4" stroke={sc.textOnAccent} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
    );
  }
  const w = mark === 'next' ? 4 : 2;
  const stroke = { next: sc.accentText, later: sc.data.planned, missed: sc.data.missed, request: sc.data.peakInk }[mark];
  return (
    <Svg width={DOT} height={DOT}>
      <Circle cx={c} cy={c} r={(DOT - w) / 2} fill={mark === 'next' ? sc.bgSurface : 'none'} stroke={stroke} strokeWidth={w}
        strokeDasharray={mark === 'missed' ? [2, 2] : mark === 'request' ? [5, 2.33] : undefined} />
    </Svg>
  );
}

export function CalendarTimeline({ rows, testID }: { rows: TimelineRow[]; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const time = Math.ceil(TIME * fontScale);
  const beside = DOT + styles.row.gap;
  // Under 130 pt for the words (as they measure at 100 percent) the time stands over them, not beside them.
  const stacked = (width - 2 * layout.gutter - beside - time - styles.row.gap) / fontScale < 130;
  const room = stacked ? beside : beside + time + styles.row.gap;
  const rail = { width: 1.5, backgroundColor: withAlpha(sc.data.moss, 0.35) };
  return (
    <View testID={testID}>
      {rows.map(({ id, time: at, mark, title, inked, moved, line, action, ...row }, i) => {
        const bold = mark === 'next' && { fontFamily: voiceFaces.semibold, fontWeight: '600' as const };
        const clock = <Text style={[typography.bodySmall, styles.clock, cardStyles.grey, bold, bold && { color: sc.accentText }]}>{at}</Text>;
        const color = mark === 'request' ? sc.data.peakInk : bold ? sc.accentText : undefined;
        return (
          <PressRow key={id} {...row} style={styles.row}>
            {stacked ? null : <View {...drawn} style={[styles.time, { width: time }]}>{clock}</View>}
            <View {...drawn} style={styles.rail}>
              <View style={[rail, { height: (LINE * fontScale - DOT) / 2 }]} />
              <Dot mark={mark} />
              {i < rows.length - 1 ? <View style={[rail, styles.rest]} /> : null}
            </View>
            <View pointerEvents="box-none" style={styles.words}>
              <View {...drawn}>
                {stacked ? clock : null}
                <Facts line={title} letter={LETTER} beside={room} style={[typography.body, styles.title, { color: inked ? sc.data.peakInk : sc.textPrimary }, bold]} />
                {moved ? <Facts line={moved} letter={6.1} beside={room} style={[typography.bodySmall, cardStyles.grey]} /> : null}
              </View>
              <View pointerEvents="box-none" style={styles.second}>
                {line ? <View {...drawn} style={styles.whole}><Facts line={line} letter={6.1} beside={room} style={[typography.bodySmall, cardStyles.grey, color ? [cardStyles.semibold, styles.line, { color }] : null]} /></View> : null}
                {action}
              </View>
            </View>
          </PressRow>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  press: { borderRadius: radius.button },
  row: { flexDirection: 'row', gap: 10, minHeight: 56 },
  time: { alignItems: 'flex-end' },
  clock: { lineHeight: LINE },
  rail: { width: DOT, alignItems: 'center' },
  rest: { flexGrow: 1 },
  words: { flex: 1, paddingBottom: spacing.md },
  title: { lineHeight: LINE },
  second: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xs },
  whole: { maxWidth: '100%' },
  line: { ...typography.bodySmall, fontFamily: voiceFaces.semibold, fontWeight: '600' },
});
