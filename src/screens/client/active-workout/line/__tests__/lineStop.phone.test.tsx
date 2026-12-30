/**
 * FIRST-WEEK-M, row 1: nobody misses the sentence that says when to stop. A note stands whole while the page has room for it.
 * When it has not, the sentences that say stop or skip stay, and "Read all" says that a tap opens the rest.
 */
import React from 'react';
import { Dimensions, Platform, StyleSheet, type TextStyle } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LinePage } from '../LinePage';
import { cutNote, foot, steps, type LinePiece } from '../lineRules';
import { LAST, PHONES, clip, lead, set, type LinePhone } from '../../../../../testSupport/linePages';
import { onPhone, type Part } from '../../../../../testSupport/phoneScreen';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(() => jest.restoreAllMocks());

const STOP = 'Stop if painful or unsteady.';
const SKIP = 'Skip any movement that conflicts with restrictions or brings on symptoms.';
const SQUAT = `Effort 3 of 10. Unloaded regression only: hands on a fixed support, small comfortable squat toward a stable chair against a wall; no barbell and no depth target. Before work, rehearse 3 easy reps. ${STOP}`;
// The longest a client can get: a careful start after a "yes" in the health questions.
const CARE = `${SQUAT} Extra-care: effort 2 to 3 of 10, one work set only; no automatic progression. ${SKIP} Ask coach for an individual adjustment.`;
const page = (text: string, film: boolean): LinePiece[][] => [...(film ? [[clip(false)]] : []), set('Back Squat', lead('3\u00a0times'), ...(film ? [LAST] : [])), [{ kind: 'coach', text }]];
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));

async function open(phone: LinePhone, text: string, film: boolean, fontScale: number) {
  const [width, height, top, bottom] = PHONES[phone];
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  const groups = page(text, film);
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <LinePage page="now" top="dots" onTop={() => undefined} bar={[0]} button={{ label: 'Done', onPress: () => undefined }} groups={groups} />
    </SafeAreaProvider>,
  );
  const look = () => {
    const json = screen.toJSON() as unknown as Part | Part[];
    const all = onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
    const middle = all.find((one) => one.part.props.testID === 'line-middle')!;
    const note = all.find((one) => one.part.type === 'Text' && String((StyleSheet.flatten(one.part.props.style as TextStyle) ?? {}).fontFamily).includes('Italic'))!;
    return { shown: words(note.part), inSight: note.y + note.height <= middle.y + middle.height + 1, rows: (middle.y + middle.height - note.y) / (StyleSheet.flatten(note.part.props.style as TextStyle).lineHeight ?? 1), right: note.x + note.width };
  };
  return { look, step: steps({ page: 'now', groups, W: width, H: height, room: height - top - 48 - 60 - foot(bottom), scale: fontScale }).step };
}

const CASES = (Object.keys(PHONES) as LinePhone[]).flatMap((phone) => [false, true].flatMap((film) => [1, 1.3, 2].flatMap((scale) => [[phone, film, scale] as const])));
it.each(CASES)('%s, a clip: %s, text of %f: the sentence that says when to stop is on the page', async (phone, film, scale) => {
  for (const text of [SQUAT, CARE]) {
    const { look, step } = await open(phone, text, film, scale);
    const { shown, inSight, right, rows } = look();
    expect(shown).toContain(STOP);
    if (text === CARE) expect(shown).toContain(SKIP);
    if (step < 7) expect(inSight).toBe(true);
    // Where the page must scroll, the note begins with it, in sight (its two lines at the largest letters; one on the smallest phone).
    else expect([shown.startsWith(STOP), rows >= (phone === '375x667' && scale === 2 ? 1 : 2)]).toEqual([true, true]);
    expect(right).toBeLessThanOrEqual(PHONES[phone][0]);
    if (shown !== text) {
      // Cut: it says so, a tap opens all of it, and a second one closes it.
      expect(shown.endsWith('Read\u00a0all')).toBe(true);
      await act(async () => { fireEvent.press(screen.getByTestId('line-coach')); });
      expect(look().shown).toBe(text);
      await act(async () => { fireEvent.press(screen.getByTestId('line-coach')); });
      expect(look().shown).toBe(shown);
    }
    await screen.unmount();
  }
});

it('without a clip a phone of 393 has room for all of it', async () => {
  expect((await open('MEDIUM', SQUAT, false, 1)).look().shown).toBe(SQUAT);
});

it('the cut takes from what stands before, never from the sentences that say stop or skip', () => {
  const lines = (text: string) => Math.ceil(text.length / 30);
  expect(cutNote(SQUAT, 4, lines)).toMatch(/^Effort 3 of 10\. Unloaded .*… Stop if painful or unsteady\. Read\u00a0all$/);
  expect(lines(cutNote(SQUAT, 4, lines))).toBeLessThanOrEqual(4);
  expect(cutNote(CARE, 1, lines)).toBe(`${STOP} ${SKIP} Read\u00a0all`);
  expect(cutNote('Slow down.', 4, lines)).toBe('Slow down.');
  // A note that says stop in its one sentence is never cut, and one that never says it is cut at its end.
  expect(cutNote('Keep your elbows in the whole way and stop as soon as they start to flare out again', 1, lines)).toMatch(/flare out again$/);
  expect(cutNote('Keep your elbows in the whole way and drive up as fast as you can', 1, lines)).toMatch(/^Keep your .*… Read\u00a0all$/);
});
