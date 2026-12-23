/**
 * COACH-WEEK-M: a day of the coach's calendar as a timeline (K5 Style C, C_week): the time at the left, a thin line with
 * a dot, two lines of words. It only draws; the page passes every word. COACH-DAY-M uses it again.
 */
import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { layout, radius, spacing, typography, voiceFaces, withAlpha } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { cardStyles } from './RequestCard';

/** Drawn words a screen reader hears from the row's own label; a finger goes through them to the row. */
export const drawn = { pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

export interface PressRowProps {
  /** Everything the row says, spoken in one go. */
  label: string;
  /** Absent: the row is no button. */
  onPress?: () => void;
  /** Whether the row stands open; absent for a row that leads to another page. */
  expanded?: boolean;
  /** Under the row: what it opened, or the answer to its button. `onGrow` gets it each time it takes more room. */
  below?: React.ReactNode;
  onGrow?: (below: View | null) => void;
  testID?: string;
}

/** The row is one button, and a second one in `children` is its neighbour: never a button inside a button. */
export function PressRow({ label, onPress, expanded, below, onGrow, testID, style, children }: PressRowProps & { style: object; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const box = useRef<View>(null);
  return (
    <View>
      <View style={style}>
        {onPress ? (
          <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress} testID={testID}
            style={({ pressed }) => [StyleSheet.absoluteFill, styles.press, pressed && { backgroundColor: withAlpha(sc.textPrimary, 0.05) }]} />
        ) : <View accessible accessibilityLabel={label} style={StyleSheet.absoluteFill} testID={testID} />}
        {children}
      </View>
      {below ? <View ref={box} onLayout={() => onGrow?.(box.current)}>{below}</View> : null}
    </View>
  );
}

export type TimelineMark = 'check' | 'missed' | 'next' | 'later' | 'request';
export interface TimelineRow extends PressRowProps {
  id: string;
  time: string;
  mark: TimelineMark;
  title: string;
  line: string | null;
  /** A second button beside the line ("Mark done"). */
  action?: React.ReactNode;
}

const DOT = 16;
const TIME = 62; // "10:00 AM" in bold
const LINE = 24; // the title's own line at 100 percent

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
  // Under 110 pt for the words (as they measure at 100 percent) the time stands over them, not beside them.
  const stacked = (width - 2 * layout.gutter - time - DOT - 2 * spacing.md) / fontScale < 110;
  const rail = { width: 1.5, backgroundColor: withAlpha(sc.data.moss, 0.35) };
  return (
    <View testID={testID}>
      {rows.map(({ id, time: at, mark, title, line, action, ...row }, i) => {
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
                <Text style={[typography.body, styles.title, { color: sc.textPrimary }, bold]}>{title}</Text>
              </View>
              <View pointerEvents="box-none" style={styles.second}>
                {line ? <View {...drawn}><Text style={[typography.bodySmall, cardStyles.grey, color ? [cardStyles.semibold, styles.line, { color }] : null]}>{line}</Text></View> : null}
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
  row: { flexDirection: 'row', gap: spacing.md, minHeight: 56 },
  time: { alignItems: 'flex-end' },
  clock: { lineHeight: LINE, fontVariant: ['tabular-nums'] },
  rail: { width: DOT, alignItems: 'center' },
  rest: { flexGrow: 1 },
  words: { flex: 1, paddingBottom: spacing.md },
  title: { lineHeight: LINE },
  second: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xs },
  line: { ...typography.bodySmall, fontFamily: voiceFaces.semibold, fontWeight: '600' },
});
