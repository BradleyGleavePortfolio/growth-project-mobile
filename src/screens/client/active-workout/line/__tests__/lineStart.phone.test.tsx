/**
 * LINE-START-M: the real page before a workout, laid out by the phone's own engine with the app's own letters. The sixteen
 * contents of the drawing's measure.js for "start", without a clip too, on five phones at 100 and 130 percent text: nothing is
 * cut, nothing overlaps, lines that belong together stand together. With a clip the room that is left is shared evenly; without
 * one the words close up and there is one pause, above the button. And the list behind the dots with twenty exercises.
 */
import React from 'react';
import { Dimensions, Platform, StyleSheet, View, type TextStyle } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LineStart, type LineStartProps } from '../LineStart';
import { LineStartList } from '../LineStartList';
import { gap } from '../lineRules';
import { PHONES, type LinePhone } from '../../../../../testSupport/linePages';
import { onPhone, type Part, type Placed } from '../../../../../testSupport/phoneScreen';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useFocusEffect: jest.fn() }));

const FIVE = Object.keys(PHONES) as LinePhone[];
const SHORT = 'Take it easy on the shoulders today.';
const LONG = 'Keep your shoulder blades back and down the whole time, touch low on the chest, and stop the set as soon as your elbows start to flare out. If your left shoulder pinches, go down 20 lb and keep the last three slow. Feet stay flat, breathe out on the way up, and rest a full two minutes before the next one.';
const SIX = ['Warm up first.', 'Slow on the way down.', 'Elbows in.', 'Breathe out on the way up.', 'Rest two minutes.', 'Stop if it hurts.'].join('\n');
interface Content { title?: string; count?: number; minutes?: number; first?: [name: string, weight: number | null, times: number]; note?: string; clip?: 'trim' | 'wide' | 'square' | null }
/** The sixteen of measure.js, in its order, and a note on six lines. */
const CONTENTS: Content[] = [
  ...['Full Body A', 'Conditioning', 'Kettlebell Conditioning', 'Hypertrophy', 'Calisthenics', 'Upper Body Strength', 'Lower Body Strength and Mobility'].map((title) => ({ title })),
  { title: 'Push Hypertrophy A', count: 20, minutes: 100 }, { title: 'Upper Body Strength', first: ["World's Greatest Stretch", null, 5] },
  { title: 'Lower Body Strength', first: ['Dumbbell Romanian Deadlift', null, 10] },
  { note: LONG }, { note: SIX }, { title: 'Upper Body Strength', first: ['Smith Machine Incline Bench Press', 225, 12], note: LONG },
  { count: 1, minutes: 5, note: '' }, { clip: 'square' }, { clip: 'wide' }, { clip: 'square', title: 'Upper Body Strength' },
];
const nothing = () => undefined;
const row = (order: number, weight: number | null, times: number, notes: string | null = null) => ({
  exercise_external_id: `${order}`, order, sets: 3, reps_or_duration_seconds: times, weight_lbs: weight, rest_seconds: 90, superset_group_id: null, notes,
});
const none = { by: 'sam', noteBy: 'sam', marks: new Map(), removed: [], changedExercises: false };
const page = ({ title = 'Session A', count = 8, minutes = 40, first = ['Wall Slide', null, 6], note = SHORT, clip = 'trim' }: Content): LineStartProps => ({
  plan: { name: title, type: 'strength', durationMinutes: minutes, changes: none, exercises: Array.from({ length: count }, (_, i) => row(i + 1, first[1], first[2])) },
  nameOf: () => first[0], knownName: nothing, by: null, since: null, takenOut: null, note, author: 'Sam', resume: false, loading: false, waiting: false,
  onStart: nothing, tour: { pointsHere: false, backAlone: false },
  clip: clip && { shape: clip === 'square' ? 'square' : 'wide', sidesMayGo: clip === 'trim', draw: () => <View testID="film" style={{ flex: 1 }} /> },
});
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
async function lay(phone: LinePhone, scale: number, node: React.ReactElement): Promise<Placed[]> {
  const [width, height, top, bottom] = PHONES[phone];
  const window = { width, height, scale: 3, fontScale: scale };
  Dimensions.set({ window, screen: window });
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>{node}</SafeAreaProvider>);
  const json = screen.toJSON() as unknown as Part | Part[];
  return onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: scale, insets: { top, bottom, left: 0, right: 0 } });
}
const by = (all: Placed[], testID: string) => all.find((one) => one.part.props.testID === testID);
/** A text of the middle as the eye sees it: from its tallest letter to the tail of a g. */
const ink = (one: Placed) => {
  const style = StyleSheet.flatten(one.part.props.style as TextStyle) as { fontSize: number; lineHeight: number; fontFamily: string; paddingVertical?: number };
  const [size, line, inter, pad] = [style.fontSize, style.lineHeight, style.fontFamily.startsWith('Inter'), style.paddingVertical ?? 0];
  const tall = (inter ? 1.21 : 1.211) * size;
  const lifted = Platform.OS === 'ios' && line < tall ? tall - line : (tall - line) / 2;
  const height = one.height - 2 * pad;
  const top = one.y + pad - lifted + (inter ? 0.235 : 0.19) * size;
  return { text: words(one.part), size, line, x: one.x, right: one.x + one.width, top, bottom: one.y + pad + height - line - lifted + tall - (inter ? 0.022 : 0.006) * size };
};
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(() => jest.restoreAllMocks());

/** Points: a third of one to which a phone rounds each of two edges, and the rounding of a line. */
const NEAR = 1.34;
const cases = FIVE.flatMap((phone) => [1, 1.3].map((scale) => [phone, scale] as const));

describe.each(cases)('%s, text %s', (phone, scale) => {
  const [W, H, inset, bottom] = PHONES[phone];
  const G = gap(W);

  it.each([...CONTENTS, ...CONTENTS.slice(0, 14).map((one) => ({ ...one, clip: null }))].map((one) => [JSON.stringify(one).slice(0, 110), one] as const))('%s', async (_name, content) => {
    const all = await lay(phone, scale, <LineStart {...page(content)} />);
    const middle = by(all, 'line-middle')!;
    const button = by(all, 'line-button')!;
    expect([button.x, button.width, button.height, Math.abs(H - button.y - 60 - Math.max(16, bottom + 8)) <= 1]).toEqual([24, W - 48, 60, true]);
    const texts = all.filter((one) => one.part.type === 'Text' && one.y < button.y).map(ink);
    const film = by(all, 'line-clip');
    const scrolls = !!by(all, 'line-fade');
    // Every word is there, inside the margins, in the drawn order.
    const { title = 'Session A', count = 8, minutes = 40, note = SHORT } = content;
    expect(texts[0].text).toBe(title);
    expect(texts[1].text).toBe(`${count === 1 ? '1 exercise' : `${count} exercises`}, about ${minutes}\u00a0min`);
    // A cut note keeps the sentences that say when to stop, and says that a tap opens it (FIRST-WEEK-M).
    if (note) expect([texts[3].text, texts[2].text === note || note.startsWith(texts[2].text.split('…')[0]) || note === SIX]).toEqual(['Sam', true]);
    if (note && texts[2].text !== note) expect(texts[2].text).toMatch(note === SIX ? /(^|… )Stop if it hurts\. Read\u00a0all$/ : /… Read\u00a0all$/);
    expect(texts).toHaveLength(note ? 5 : 3);
    // Four lines of a coach's note at most.
    if (note) expect(Math.round((texts[2].bottom - texts[2].top) / texts[2].line)).toBeLessThanOrEqual(4);
    for (const { text, x, right, size } of texts) {
      expect([text, x >= 24 - 0.04 * size, right <= W - 24 + 0.5]).toEqual([text, true, true]);
    }
    // At most three sizes of the serif, and only a large text size or a long note may make the page scroll.
    expect(new Set(texts.filter(({ size }) => size > 21).map(({ size }) => size)).size).toBeLessThanOrEqual(3);
    if (scale === 1 && phone !== '375x667') expect(scrolls).toBe(false);
    // Top to bottom: what belongs together, then what stands apart.
    const move = texts[texts.length - 1];
    const groups: Array<Array<{ top: number; bottom: number }>> = [texts.slice(0, 2), ...(note ? [texts.slice(2, 4)] : []), [...(film ? [{ top: film.y, bottom: film.y + film.height }] : []), move]];
    for (const group of groups) for (let i = 1; i < group.length; i += 1) {
      const between = group[i].top - group[i - 1].bottom;
      expect([between >= 7, between <= 16 + NEAR]).toEqual([true, true]);
    }
    const apart = groups.slice(1).map((group, i) => group[0].top - groups[i][groups[i].length - 1].bottom);
    const pause = button.y - move.bottom;
    if (film && !scrolls) apart.push(pause);
    expect(texts[0].top - inset - 48).toBeGreaterThanOrEqual(20 * 0.7 - NEAR);
    for (const one of apart) expect(one).toBeGreaterThanOrEqual(0.7 * G - NEAR);
    expect(Math.max(...apart) - Math.min(...apart)).toBeLessThanOrEqual(3); // never one hole beside a tight place
    // Without a clip the words close up: one pause, above the button.
    if (!film) expect([Math.max(...apart) <= G + NEAR, scrolls || pause >= Math.max(...apart) - NEAR]).toEqual([true, true]);
    if (scrolls) expect(move.bottom).toBeGreaterThan(middle.y + middle.height - 24 - G);
    else expect(move.bottom).toBeLessThanOrEqual(button.y - 29);
    if (film) {
      const col = W - 48;
      expect([film.x, film.width]).toEqual([24, col]);
      expect([film.height >= 149, film.height <= 0.905 * col + 1]).toEqual([true, true]);
      // Room to spare goes to the clip before it opens a gap.
      if (Math.max(...apart) > G * 1.35) expect(film.height).toBeGreaterThanOrEqual(Math.floor(col * (content.clip === 'wide' ? 0.6667 : 0.905)) - 1);
    }
  });

  it('the list of twenty exercises: every word inside the margins, none over another, and the end stands clear', async () => {
    const [twenty] = [Array.from({ length: 20 }, (_, i) => row(i + 1, 135, 10, i % 3 ? null : 'RPE 2. WARM-UP. Slow on the way down.'))];
    const all = await lay(phone, scale, (
      <LineStartList plan={{ exercises: twenty, changes: none }} nameOf={(id) => (Number(id) % 2 ? 'Smith Machine Incline Bench Press' : 'Leg Press')} knownName={nothing}
        by="Sam" since="Sam changed this workout after you started. You finish it as it began." takenOut="Sam took out Walking Lunge." onClose={nothing} />
    ));
    const texts = all.filter((one) => one.part.type === 'Text' && !/^([A-Z]|\d+)$/.test(words(one.part)));
    expect(texts).toHaveLength(3 + 20 * 2 + 7);
    texts.forEach((one, i) => {
      expect([one.x >= 22.5, one.x + one.width <= W - 24 + 0.5]).toEqual([true, true]);
      if (i) expect(one.y).toBeGreaterThanOrEqual(texts[i - 1].y + texts[i - 1].height - 0.5);
    });
    const cross = by(all, 'line-cross')!;
    expect([cross.x + cross.width, cross.y, cross.width, cross.height]).toEqual([W - 24, inset, 48, 48]);
    const content = all[all.indexOf(by(all, 'line-middle')!) + 1];
    const last = texts[texts.length - 1];
    expect(content.y + content.height - last.y - last.height).toBeGreaterThanOrEqual(24 + Math.max(16, bottom + 8) - 0.5);
  });
});
