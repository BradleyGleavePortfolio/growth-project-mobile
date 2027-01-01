/** Seat LS, mobile#1381 round 2: a tap on the row in the band, and the line under Continue. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render } from '@testing-library/react-native';
import QuestionScreen from '../QuestionScreen';
import { screenById } from '../../../lib/consultation/definitions';
import type { Answers, ScreenDef } from '../../../lib/consultation/types';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

let mockWindow = { width: 412, height: 915, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, consultTilesV2: true } };
});
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'US' }] }));
jest.setTimeout(120000);
const HIDDEN = { includeHiddenElements: true };
const NOW = new Date('2026-12-30T15:00:00');
const LINE = 'Choose your height and weight.';
async function b3(answers: Answers = {}, insets = { top: 24, bottom: 24, left: 0, right: 0 }) {
  const onAnswer = jest.fn(); const onNext = jest.fn();
  const r = await render(<SafeAreaInsetsContext.Provider value={insets}><QuestionScreen screen={screenById('B3') as ScreenDef} answers={answers} now={NOW} ctx={{ firstName: 'Maya', coachName: null, now: NOW }} progress={null as never} onAnswer={onAnswer} onNext={onNext} onBack={jest.fn()} onFinishLater={jest.fn()} /></SafeAreaInsetsContext.Provider>);
  const at = (y: number) => ({ nativeEvent: { contentOffset: { x: 0, y } } });
  const scroll = (w: string) => r.getByTestId(`wheel-${w}-scroll`, HIDDEN);
  return { r, onAnswer, onNext, scroll, at,
    waits: () => r.getByTestId('consult-continue').props.accessibilityState?.disabled === true,
    says: (w: string) => r.getByTestId(`wheel-${w}`).props.accessibilityValue?.text,
    tap: (words: string) => act(async () => { fireEvent.press(r.getByText(words, HIDDEN)); }),
    press: (id: string) => act(async () => { fireEvent.press(r.getByTestId(id)); }),
    turn: async (w: string, row: number) => { await fireEvent(scroll(w), 'scrollBeginDrag', at(0)); await fireEvent(scroll(w), 'scrollEndDrag', { nativeEvent: { contentOffset: { x: 0, y: row * 44 } } }); } };
}

it('a metric client taps the two rows in the bands: what is sent reads back as the rows they tapped, in either unit', async () => {
  const p = await b3();
  await p.press('unit-metric');
  await p.tap('168 cm'); await p.tap('78 kg');
  expect([p.says('height'), p.says('weight'), p.waits()]).toEqual(['168 cm', '78 kg', false]);
  await p.press('consult-continue');
  const sent = p.onNext.mock.calls[0][0];
  expect(sent).toEqual({ B3: { height_cm: 168, weight_lbs: 172, unit: 'metric' } });
  const again = await b3(sent);
  expect([again.says('height'), again.says('weight')]).toEqual(['168 cm', '78 kg']);
});
it('one row tapped and the unit changed: the tapped one stays, the other is not chosen, the line stays', async () => {
  const p = await b3();
  await p.tap('5 ft 6 in'); await p.press('unit-metric');
  expect([p.says('height'), p.says('weight'), p.waits(), p.onAnswer.mock.calls]).toEqual(['168 cm', undefined, true, []]);
  expect(StyleSheet.flatten(p.r.getByTestId('consult-measure-hint').props.style).opacity).toBe(1);
  await p.tap('78 kg'); await p.press('consult-continue');
  expect(p.onNext).toHaveBeenCalledTimes(1);
  expect(p.onNext.mock.calls[0][0].B3).toEqual({ height_cm: 167.6, weight_lbs: 172, unit: 'metric' });
});
it('a tap on Continue while it waits, on the line, on the rows beside the band or on the page chooses and sends nothing', async () => {
  const p = await b3();
  await p.press('consult-continue');
  for (const words of ['5 ft 5 in', '5 ft 7 in', '171 lb', '173 lb', LINE]) await p.tap(words);
  expect([p.waits(), p.says('height'), p.says('weight'), p.onAnswer.mock.calls, p.onNext.mock.calls]).toEqual([true, undefined, undefined, [], []]);
});
it('after a turn a tap on the old row does not take the turn back', async () => {
  const p = await b3();
  await p.turn('height', 12);
  expect(p.says('height')).toBe('5 ft 0 in');
  await p.tap('5 ft 6 in');
  expect(p.says('height')).toBe('5 ft 0 in');
});

const PHONES = [[360, 780, 24, 48, [1, 1.3, 2]], [412, 915, 24, 24, [1, 1.3, 2]], [393, 852, 59, 34, [1, 2, 3.1]], [375, 667, 20, 0, [1]]] as const;
it('C: at 200 percent on 360 x 780 with three buttons the rows in the bands stand whole over the foot, in both units', async () => {
  mockWindow = { width: 360, height: 780, scale: 3, fontScale: 2 };
  const insets = { top: 24, bottom: 48, left: 0, right: 0 };
  const under: Record<string, number> = {};
  for (const unit of ['imperial', 'metric']) {
    const p = await b3({}, insets);
    await p.press(`unit-${unit}`);
    const find = (id: string) => onPhone([p.r.toJSON() as unknown as Part], { ...mockWindow, insets }).find((one) => one.part.props.testID === id)!;
    for (let i = 0; i < 2; i += 1) for (const w of ['wheel-height', 'wheel-weight']) {
      const { x, y, width, height } = find(w);
      await act(async () => { fireEvent(p.r.getByTestId(w), 'layout', { nativeEvent: { layout: { x, y, width, height } } }); });
    }
    const wheel = find('wheel-height'); const [first, second] = p.scroll('height').props.snapToOffsets as number[];
    under[unit] = Math.max(0, Math.round(wheel.y + (wheel.height + second - first) / 2 - find('consult-footer').y));
    await p.r.unmount();
  }
  expect(under).toEqual({ imperial: 0, metric: 0 });
});
