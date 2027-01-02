/**
 * "Fasted 13.8 hr" of the client's own timer, with its start and its end. The card is the same for every length: no goal, no praise,
 * no color of its own. One that runs counts on while the page is open; its line ends in a ring, and nothing stands past it.
 */
import React, { useEffect, useReducer } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ClientFast } from '../../../api/coachFoodReviewApi';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, typography } from '../../../theme/tokens';
import { fastWords } from '../../../utils/coach/fastBesideMeals';
import { bucketDateLocal } from '../../../utils/date';
import { weekdayName } from '../../client/habits/ring/ringModel';
import { clockIn } from './clientFood';

const CAP = 1.3;
const MINUTE_MS = 60_000;

export function FastCard({ fast, zone }: { fast: ClientFast; zone: string | null }) {
  const sc = useTheme().semanticColors;
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const runs = !fast.end_time;
  useEffect(() => {
    if (!runs) return undefined;
    const timer = setInterval(tick, MINUTE_MS);
    return () => clearInterval(timer);
  }, [runs]);

  const now = Date.now();
  const words = fastWords(fast, now);
  if (words === null) return null;
  const stop = (moment: string | number, zoned: string) => ({ clock: clockIn(moment, zoned), day: weekdayName(bucketDateLocal(new Date(moment), zoned)) });
  const from = zone ? stop(fast.start_time, zone) : null;
  const to = zone ? { ...stop(fast.end_time ?? now, zone), ...(runs && { day: 'Now' }) } : null;
  const said = from && to ? (runs ? `, since ${from.clock} ${from.day}` : `, ${from.clock} ${from.day} to ${to.clock} ${to.day}`) : '';
  const light = { color: sc.textOnAccent };
  const white = { backgroundColor: sc.textOnAccent };
  const end = (at: { clock: string; day: string }, right = false) => (
    <View style={right ? s.right : null}>
      <Text maxFontSizeMultiplier={CAP} style={[s.clock, light]}>{at.clock}</Text>
      <Text maxFontSizeMultiplier={CAP} style={[s.day, { color: sc.textOnMastheadMuted }]}>{at.day}</Text>
    </View>
  );
  return (
    <View accessible accessibilityLabel={`${words}${said}`} style={[s.card, { backgroundColor: sc.surface.masthead }]} testID={`fast-${fast.id}`}>
      <Text maxFontSizeMultiplier={CAP} style={[s.hours, light]}>{words}</Text>
      <View style={s.line}>
        <View style={[s.dot, white]} />
        <View style={[s.way, white]} />
        {runs ? <View style={[s.ring, { borderColor: sc.textOnAccent }]}><View style={[s.dot, white]} /></View> : <View style={[s.dot, white]} />}
      </View>
      {from && to ? <View style={s.ends}>{end(from)}{end(to, true)}</View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 18 },
  hours: { fontFamily: 'CormorantGaramond_500Medium', fontSize: 34, lineHeight: 43, fontVariant: ['lining-nums', 'proportional-nums'] },
  line: { flexDirection: 'row', alignItems: 'center', minHeight: 20, marginTop: 10, marginBottom: 6, marginHorizontal: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  way: { flex: 1, height: 2 },
  ring: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  ends: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  right: { alignItems: 'flex-end' },
  clock: { fontFamily: 'Inter_600SemiBold', fontSize: 20, lineHeight: 25, fontWeight: '600', fontVariant: ['tabular-nums'] },
  day: { ...typography.bodySmall, fontSize: 13, lineHeight: 18 },
});
