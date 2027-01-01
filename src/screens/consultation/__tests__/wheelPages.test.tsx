/**
 * FIRST-WEEK-M: the birthday, height and weight, and goal weight pages laid out by the phone's own layout engine. The wheels
 * of one page have one size of letters, every value stands on one line inside its column, a row is whole points (a fraction
 * makes an iPhone move the wheel by itself), and what is chosen stands over the foot.
 */
import React from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { StyleSheet, type TextStyle } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import QuestionScreen from '../QuestionScreen';
import { screenById } from '../../../lib/consultation/definitions';
import { NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { resetStores } from '../../../lib/consultation/__fixtures__/flowHarness';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { lineWidth } from '../../../ui/text/FitText';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => false }));
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'US' }] }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, consultTilesV2: true } };
});
jest.setTimeout(120000);

const HIDDEN = { includeHiddenElements: true };
const noop = () => undefined;
const WHEELS = { B2: ['wheel-dob-month', 'wheel-dob-day', 'wheel-dob-year'], B3: ['wheel-height', 'wheel-weight'], B4: ['wheel-goal'] } as const;
const PHONES = [[320, 568, 20, 0], [360, 780, 24, 48], [375, 667, 20, 0], [393, 852, 59, 34], [412, 915, 24, 24]] as const;

async function page(id: keyof typeof WHEELS, [width, height, top, bottom]: (typeof PHONES)[number], fontScale: number, answers = {}, unit?: string) {
  mockWindow = { width, height, scale: 3, fontScale };
  const insets = { top, bottom, left: 0, right: 0 };
  const r = await render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <QuestionScreen screen={screenById(id)!} answers={answers} progress={null} ctx={{ firstName: 'Maya', coachName: null, now: NOW }} now={NOW} onAnswer={noop} onNext={noop} onBack={noop} onFinishLater={noop} />
    </SafeAreaInsetsContext.Provider>);
  if (unit) await fireEvent.press(r.getByTestId(`unit-${unit}`));
  const lay = () => onPhone([r.toJSON() as unknown as Part], { ...mockWindow, insets });
  const at = (all: ReturnType<typeof lay>, testID: string) => all.find((p) => p.part.props.testID === testID)!;
  for (let turn = 0; turn < 2; turn += 1) {
    const all = lay();
    for (const w of WHEELS[id]) { const { x, y, width: wide, height: high } = at(all, w); await act(async () => { fireEvent(r.getByTestId(w), 'layout', { nativeEvent: { layout: { x, y, width: wide, height: high } } }); }); }
  }
  return { r, all: lay(), at };
}
beforeEach(async () => { await resetStores(); });

const cases = (Object.keys(WHEELS) as (keyof typeof WHEELS)[]).flatMap((id) => PHONES.flatMap((phone) => [1, 1.3, 2].map((text) => [id, phone[0], text, phone] as const)));
it.each(PHONES.flatMap((phone) => [1, 1.3, 2].map((text) => [phone[0], text, phone] as const)))('B3 at %i wide, text times %f, nothing chosen: the rows in the bands and the line that says what is missing are in sight', async (_wide, text, phone) => {
  const { r, all, at } = await page('B3', phone, text);
  for (const w of WHEELS.B3) {
    const box = at(all, w);
    const [first, second] = r.getByTestId(`${w}-scroll`, HIDDEN).props.snapToOffsets as number[];
    if (phone[1] >= 780) expect(box.y + (box.height + second - first) / 2).toBeLessThanOrEqual(at(all, 'consult-footer').y);
  }
  const line = at(all, 'consult-measure-hint');
  const button = at(all, 'consult-continue');
  expect(line.y).toBeGreaterThanOrEqual(button.y + button.height);
  expect(line.y + line.height).toBeLessThanOrEqual(phone[1] - phone[3] + 0.5); // half a point for rounding
  await r.unmount();
});

// Metric words are shorter, so their letters and rows would grow taller; an old short Android has no room for that either.
it.each([[640, 1], [640, 1.3], [780, 1.3], [780, 2]].flatMap(([high, text]) => ['imperial', 'metric'].map((unit) => [unit, high, text] as const)))('B3 in %s at 360 x %i, text times %f, nothing chosen: the rows in the bands stand whole over the foot', async (unit, high, text) => {
  const { r, all, at } = await page('B3', [360, high, 24, high < 700 ? 0 : 48] as never, text, {}, unit);
  for (const w of WHEELS.B3) {
    const box = at(all, w);
    const [first, second] = r.getByTestId(`${w}-scroll`, HIDDEN).props.snapToOffsets as number[];
    expect(box.y + (box.height + second - first) / 2).toBeLessThanOrEqual(at(all, 'consult-footer').y);
  }
  await r.unmount();
});

it.each(cases)('%s at %i wide, text times %f', async (id, wide, text, phone) => {
  const { r, all, at } = await page(id, phone, text, { B2: '1964-09-30', B3: { height_cm: 210.8, weight_lbs: 600, unit: 'imperial' }, B4: 172 });
  const sizes = new Set<number>();
  const foot = at(all, 'consult-footer').y;
  for (const w of WHEELS[id]) {
    const box = at(all, w);
    const [first, second] = r.getByTestId(`${w}-scroll`, HIDDEN).props.snapToOffsets as number[];
    const row = second - first;
    expect(row).toBe(Math.round(row));
    expect(box.height).toBeCloseTo(row * (text > (id === 'B3' && phone[1] < 700 ? 1.15 : 1.3) ? 3 : 5), 0);
    // Seen whole over the foot, as Continue waits for it (under 700 high the page slides).
    if (phone[1] >= 780) expect(box.y + (box.height + row) / 2).toBeLessThanOrEqual(foot);
    const value = r.getByTestId(w).props.accessibilityValue.text as string;
    const chosen = StyleSheet.flatten(r.getAllByText(value, HIDDEN)[0].props.style) as TextStyle;
    sizes.add(chosen.fontSize!);
    expect(lineWidth([[value, chosen]])).toBeLessThanOrEqual(box.width);
    expect(chosen.lineHeight).toBeLessThanOrEqual(row);
  }
  expect(sizes.size).toBe(1);
  // At large text the month has more of the card, so the three grow and do not stop at the size drawn for 100 percent.
  if (text > 1 && wide >= 360) expect([...sizes][0]).toBeGreaterThan(33);
  await r.unmount();
});
