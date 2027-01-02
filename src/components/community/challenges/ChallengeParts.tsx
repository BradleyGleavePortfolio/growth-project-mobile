/**
 * CHALLENGES-TAB-M: what every challenge page of the client is made of, as the goal picture client_7_challenges and the
 * board of Style B have it: the small line, the number with its pieces, the button, the card, and the words about days.
 * The first and the last day are the coach's (utils/challengeDays); how many are left is counted on the phone's own calendar.
 * What the server did not send is not drawn, and never a nought.
 */
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import HapticPressable from '../../HapticPressable';
import type { CommunityChallenge } from '../../../api/communityChallengesApi';
import { brand, forestPop as fp, lightTokens, neutral, radius } from '../../../theme/tokens';
import { firstDayOf, lastDayOf } from '../../../utils/challengeDays';
import { dateText } from '../../../utils/date';

/** The line icons of the drawing, on a grid of 24. A reader never hears one; the row says it. */
const GLYPHS = {
  flag: 'M6 21V4M6 4h11l-2 4 2 4H6',
  bars: 'M4 20h16M7 16.5v-4M12 16.5v-11M17 16.5V9',
  lock: 'M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3',
  plus: 'M12 5v14M5 12h14',
  right: 'M9 5l7 7-7 7',
  check: 'M5.5 12.5l4.2 4.2L18.5 7.5',
} as const;
export function Glyph({ name, size = 20, color = fp.forest, weight = 1.75 }: { name: keyof typeof GLYPHS; size?: number; color?: string; weight?: number }): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={GLYPHS[name]} stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// ─── Days ────────────────────────────────────────────────────────────────────
/** The phone's calendar day of a moment, as a number of days. */
const day = (at: number): number => {
  const d = new Date(at);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
};
/** The last moment of something that ends then: an end at midnight belongs to the day before. */
const lastMoment = (endsAt: string): number => Date.parse(endsAt) - 1;

/** Nothing on the server closes a challenge when its last day is gone, so the phone looks at the day too. */
export function phaseOf(c: Pick<CommunityChallenge, 'status' | 'starts_at' | 'ends_at'>, now: number): 'soon' | 'running' | 'over' {
  if (c.status === 'completed' || (c.ends_at !== null && lastMoment(c.ends_at) < now)) return 'over';
  return c.starts_at !== null && Date.parse(c.starts_at) > now ? 'soon' : 'running';
}

const LATE_LOG = 24 * 60 * 60 * 1000;
/** Whether the server takes a log: from the start until 24 hours after the end (its community-challenge-life.ts), so the last
 *  evening counts on a phone west of the coach, where the challenge is over before the day is. */
export function takesLog(c: Pick<CommunityChallenge, 'status' | 'starts_at' | 'ends_at'>, now: number): boolean {
  const phase = phaseOf(c, now);
  if (phase !== 'over') return phase === 'running';
  const since = c.ends_at === null ? -1 : now - Date.parse(c.ends_at);
  return since >= 0 && since < LATE_LOG;
}

/** "14 days left"; on the last day "Ends today". */
export function daysLeftWords(endsAt: string, now: number): string {
  const left = day(lastMoment(endsAt)) - day(now);
  return left <= 0 ? 'Ends today' : `${left} ${left === 1 ? 'day' : 'days'} left`;
}

/** "Week 2 of 8" of a space that has a first and a last day and runs now; else null, never a made-up week. */
export function weekWords(startsAt: unknown, endsAt: unknown, now: number): string | null {
  if (typeof startsAt !== 'string' || typeof endsAt !== 'string') return null;
  const [first, last, today] = [day(Date.parse(startsAt)), day(lastMoment(endsAt)), day(now)];
  const weeks = Math.round((last - first + 1) / 7);
  if (!(weeks >= 1) || today < first || today > last) return null;
  return `Week ${Math.min(weeks, Math.floor((today - first) / 7) + 1)} of ${weeks}`;
}

type Challenge = CommunityChallenge;
/** "Oct 1" and "Oct 31": the coach's first day and last day. */
export const firstDayWords = (startsAt: string): string => dateText(firstDayOf(startsAt), 'short');
export const lastDayWords = (endsAt: string): string => dateText(lastDayOf(endsAt), 'short');
/** "Starts Nov 1" before it runs, else "Oct 10 to Nov 9". */
export function spanWords(c: Pick<Challenge, 'status' | 'starts_at' | 'ends_at'>, now: number): string | null {
  const first = c.starts_at && firstDayWords(c.starts_at);
  if (phaseOf(c, now) === 'soon') return `Starts ${first}`;
  const last = c.ends_at && lastDayWords(c.ends_at);
  return first && last ? `${first} to ${last}` : last ? `Ends ${last}` : null;
}

/** The days of a card: "14 days left", "Starts Nov 1", "Ended Oct 31"; null when the coach gave none. */
export function whenWords(c: Pick<Challenge, 'status' | 'starts_at' | 'ends_at'>, now: number): string | null {
  const phase = phaseOf(c, now);
  if (phase === 'over') return c.ends_at && Date.parse(c.ends_at) <= now ? `Ended ${lastDayWords(c.ends_at)}` : 'Finished';
  if (phase === 'soon') return `Starts ${firstDayWords(c.starts_at as string)}`;
  return c.ends_at ? daysLeftWords(c.ends_at, now) : null;
}

// ─── The number and its pieces ───────────────────────────────────────────────
const count = (n: number): string => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const isSessions = (unit: string | null): boolean => /^sessions?$/i.test(unit ?? '');
/** What is measured and not counted: one bar, however small the goal. */
const MEASURED = /^(km|kilomet(er|re)s?|mi|miles?|min|mins|minutes?|hours?)$/i;
const MOST_PIECES = 31;

/** The button's words follow the unit. */
export const logWords = (unit: string | null): string => (isSessions(unit) ? 'Log a session' : 'Log progress');

type Goal = Pick<Challenge, 'target_value' | 'unit'>;
const goalOf = (target: number | null): number | null => (target !== null && target > 0 ? target : null);
const restOf = ({ target_value: target, unit }: Goal): string => [goalOf(target) === null ? null : `of ${count(target as number)}`, unit].filter(Boolean).join(' ');
/** "7 of 12 sessions" */
export const amountWords = (value: number, c: Goal): string => `${count(value)} ${restOf(c)}`.trim();
/** "5 to go"; null without a goal and once it is reached. */
export const toGoWords = (value: number, c: Goal): string | null => (goalOf(c.target_value) !== null && value < (c.target_value as number) ? `${count((c.target_value as number) - value)} to go` : null);
/** "20 sessions goal" */
export const goalWords = (c: Goal): string | null => (goalOf(c.target_value) === null ? null : `${[count(c.target_value as number), c.unit].filter(Boolean).join(' ')} goal`);

/** The person's own number, large, and under it one piece for each unit, or one bar. Read aloud once: "7 of 12 sessions".
 *  `deep`: on a deep card, where what is still open is an outline, and the card itself says the number aloud.
 *  `people`: the coach's "18 of 24 joined", one round bar. */
export function ChallengeProgress({ value, target, unit, deep = false, numberSize = 58, people = false }: {
  value: number; target: number | null; unit: string | null; deep?: boolean; numberSize?: number; people?: boolean;
}): React.ReactElement {
  const goal = goalOf(target);
  const rest = restOf({ target_value: target, unit });
  const [open, done] = deep ? [s.openDeep, s.doneDeep] : [null, s.done];
  const pieces = !people && goal !== null && Number.isInteger(goal) && goal <= MOST_PIECES && !MEASURED.test(unit ?? '');
  return (
    <View accessible={!deep} accessibilityLabel={amountWords(value, { target_value: target, unit })} accessibilityLiveRegion="polite">
      <View style={s.numbers}>
        <Text style={[s.number, { fontSize: numberSize, lineHeight: numberSize }, deep ? s.onDeep : null]} maxFontSizeMultiplier={1}>{count(value)}</Text>
        {rest ? <Text style={[s.rest, deep ? s.mutedDeep : null]}>{rest}</Text> : null}
      </View>
      {goal === null ? null : (
        <View style={[s.bar, deep ? s.barDeep : null]}>
          {pieces
            ? Array.from({ length: goal }, (_, i) => (
              <View key={i} style={[s.piece, i < Math.floor(value) ? done : open]} testID={i < Math.floor(value) ? 'challenge-piece-done' : 'challenge-piece-open'} />
            ))
            : <View style={[s.piece, open, people ? s.round : null, people && deep ? s.trackDeep : null]}><View style={[s.fill, value > 0 ? done : null, people ? s.round : null, { width: `${Math.min(100, Math.max(0, (value / goal) * 100))}%` }]} testID="challenge-bar-fill" /></View>}
        </View>
      )}
    </View>
  );
}

// ─── Small things ────────────────────────────────────────────────────────────
export function Overline({ children, style, header = false }: { children: string; style?: StyleProp<TextStyle>; header?: boolean }): React.ReactElement {
  return <Text style={[s.overline, style]} accessibilityRole={header ? 'header' : undefined}>{children}</Text>;
}

/** The one main button of a challenge page: forest, 52 high; its words go on a second line before they are cut. */
export function ChallengeButton({ label, onPress, plus = false, busy = false, testID }: {
  label: string; onPress: () => void; plus?: boolean; busy?: boolean; testID?: string;
}): React.ReactElement {
  return (
    <HapticPressable intent="medium" onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: busy, busy }} style={s.button} testID={testID}>
      {plus ? <Glyph name="plus" color={fp.onDeep} weight={2} /> : null}
      <Text style={s.buttonText}>{label}</Text>
    </HapticPressable>
  );
}

/** A challenge page's white card: a line around it and no shadow (GOAL 12). */
export const challengeCard = { backgroundColor: neutral[0], borderWidth: 1, borderColor: fp.sageLine, borderRadius: 20 } as const;
export const TITLE = { fontFamily: 'CormorantGaramond_500Medium', color: fp.ink, fontVariant: ['lining-nums'] } as const satisfies TextStyle;

const s = StyleSheet.create({
  numbers: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12, marginTop: 14, marginBottom: 16 },
  number: TITLE,
  rest: { flexShrink: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.n700 },
  bar: { flexDirection: 'row', columnGap: 3 },
  barDeep: { marginTop: 2 },
  piece: { flex: 1, height: 10, borderRadius: 3, backgroundColor: fp.sageLine, overflow: 'hidden' },
  done: { backgroundColor: fp.forest },
  doneDeep: { backgroundColor: fp.leaf, borderWidth: 1, borderColor: fp.leaf }, // the edge an open piece has, so all pieces are as wide
  openDeep: { backgroundColor: 'transparent', borderWidth: 1, borderColor: lightTokens.data.frameOnDark },
  round: { borderRadius: 5 },
  trackDeep: { borderWidth: 0, backgroundColor: fp.well },
  onDeep: { color: fp.onDeep },
  mutedDeep: { color: fp.onDeepMuted },
  fill: { height: 10, borderRadius: 3 },
  overline: { fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.1, textTransform: 'uppercase', color: brand[500] },
  button: { marginTop: 10, minHeight: 52, borderRadius: radius.button, backgroundColor: fp.forest, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  buttonText: { flexShrink: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.onDeep, textAlign: 'center' },
});
