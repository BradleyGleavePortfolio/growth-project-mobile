/**
 * LS-LINE-FRAME-1-1 (mobile#1309, round 1): a coach's note with line breaks. Both boxes a coach writes a note in take the
 * return key (PlanExercisePage, PlanNotePage: multiline, 500 letters), and noteForClient keeps the breaks. FIRST-WEEK-M: a
 * note stands whole while there is room; then it is cut, and what says stop stays. The page scrolls only when nothing else helps.
 */
import React from 'react';
import { Dimensions, Platform, StyleSheet, type TextStyle } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LinePage } from '../LinePage';
import { foot, linesOf, steps, type LinePageName, type LinePiece } from '../lineRules';
import { LAST, PHONES, clip, lead, set, type LinePhone } from '../../../../../testSupport/linePages';
import { onPhone, type Part } from '../../../../../testSupport/phoneScreen';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(() => jest.restoreAllMocks());

const FOUR = 'Elbows in.\nPause 2 sec at the bottom.\nDrive up fast.\nStop at 8.';
const SIX = 'Warm up first.\nElbows in.\nPause 2 sec.\nDrive up fast.\nRest 2 min.\nStop at 8.';
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
const now = (text: string): LinePiece[][] => [[clip(false)], set('Goblet Squat', lead('35\u00a0lb, 10\u00a0times'), LAST), [{ kind: 'coach', text }]];
const start = (text: string): LinePiece[][] => [
  [{ kind: 'title', text: 'Session A' }, { kind: 'label', text: '8 exercises, about 40 min' }], [{ kind: 'coach', text }, { kind: 'label', text: 'Sam' }],
  [clip(false), { kind: 'line', text: 'Wall Slide, 6\u00a0times' }]];

async function open(phone: LinePhone, page: LinePageName, groups: LinePiece[][]) {
  const [width, height, top, bottom] = PHONES[phone];
  const window = { width, height, scale: 3, fontScale: 1 };
  Dimensions.set({ window, screen: window });
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <LinePage page={page} top="dots" onTop={() => undefined} bar={[0]} button={{ label: 'Done', onPress: () => undefined }} groups={groups} />
    </SafeAreaProvider>,
  );
  const json = screen.toJSON() as unknown as Part | Part[];
  const all = onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: 1, insets: { top, bottom, left: 0, right: 0 } });
  const middle = all.find((one) => one.part.props.testID === 'line-middle')!;
  const note = all.find((one) => one.part.type === 'Text' && String((StyleSheet.flatten(one.part.props.style as TextStyle) ?? {}).fontFamily).includes('Italic'))!;
  const { lineHeight, paddingVertical } = StyleSheet.flatten(note.part.props.style as TextStyle) as { lineHeight: number; paddingVertical: number };
  const fit = steps({ page, groups, W: width, H: height, room: height - top - 48 - 60 - foot(bottom) });
  return {
    shown: words(note.part), lines: Math.round((note.height - 2 * paddingVertical) / lineHeight), counted: fit.rows.find((row) => row.piece?.kind === 'coach')!.lines,
    step: fit.step, tooHigh: Math.round(all[all.indexOf(middle) + 1].height - middle.height),
  };
}

it('counts a line break as a new line', () => {
  expect(linesOf('Elbows in.\nStop at 8.', 'italic', 28, 345)).toBe(2);
});

describe.each(Object.keys(PHONES) as LinePhone[])('%s', (phone) => {
  it.each([['now', now], ['start', start]] as const)('%s: a note of four short lines has the room of four lines', async (page, groups) => {
    const note = await open(phone, page, groups(FOUR));
    expect(note).toMatchObject({ lines: note.counted });
    if (note.step < 7) expect(note.tooHigh).toBeLessThanOrEqual(1);
  });

  it('now: a note of six short lines stands whole, or keeps the line that says stop, and the page does not scroll for it', async () => {
    const note = await open(phone, 'now', now(SIX));
    expect(note).toMatchObject({ lines: note.counted });
    if (note.shown !== SIX) expect(note.shown).toMatch(/Stop at 8\.[^]*Read\u00a0all$/);
    if (note.step < 7) expect(note.tooHigh).toBeLessThanOrEqual(1);
  });

  it('start: a note of six short lines shows four at most, then three dots, and the page does not scroll for it', async () => {
    const note = await open(phone, 'start', start(SIX));
    expect(note.lines).toBeLessThanOrEqual(4);
    expect(note.shown).toMatch(/…$/);
    if (note.step < 7) expect(note.tooHigh).toBeLessThanOrEqual(1);
  });
});
