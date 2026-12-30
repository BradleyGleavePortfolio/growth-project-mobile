/** Seat LS, mobile#1381 round 1: height and weight, no number that nobody chose. */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import QuestionScreen from '../QuestionScreen';
import { screenById } from '../../../lib/consultation/definitions';
import type { Answers, ScreenDef } from '../../../lib/consultation/types';

const NOW = new Date('2026-12-30T15:00:00');
async function b3(answers: Answers = {}) {
  const onAnswer = jest.fn(); const onNext = jest.fn();
  const r = await render(<QuestionScreen screen={screenById('B3') as ScreenDef} answers={answers} now={NOW} ctx={{ now: NOW } as never} progress={null as never} onAnswer={onAnswer} onNext={onNext} onBack={jest.fn()} onFinishLater={jest.fn()} />);
  const scroll = (w: string) => r.getByTestId(`wheel-${w}-scroll`, { includeHiddenElements: true });
  const at = (y: number) => ({ nativeEvent: { contentOffset: { x: 0, y } } });
  return { r, onAnswer, onNext, at, scroll,
    waits: () => r.getByTestId('consult-continue').props.accessibilityState?.disabled === true,
    begin: (w: string, y = 0) => fireEvent(scroll(w), 'scrollBeginDrag', at(y)),
    flick: (w: string, y: number) => fireEvent(scroll(w), 'scrollEndDrag', { nativeEvent: { contentOffset: { x: 0, y }, velocity: { x: 0, y: 1.8 } } }),
    rest: (w: string, y: number) => fireEvent(scroll(w), 'momentumScrollEnd', at(y)),
    says: (w: string) => r.getByTestId(`wheel-${w}`).props.accessibilityValue?.text,
    press: (id: string) => act(async () => { fireEvent.press(r.getByTestId(id)); }) };
}
const turn = async (p: Awaited<ReturnType<typeof b3>>, w: string, row: number) => { await p.begin(w); await p.flick(w, row * 22); await p.rest(w, row * 44); };

it('the page moves its own wheels, the unit changes back and forth: nothing is chosen, nothing is sent', async () => {
  const p = await b3();
  for (const unit of ['metric', 'imperial', 'metric']) {
    await p.press(`unit-${unit}`);
    for (const w of ['height', 'weight']) await p.rest(w, 46 * 44); // an iPhone says the end of a scroll of the page's own
  }
  await p.press('consult-continue'); await p.press('consult-continue');
  expect([p.waits(), p.says('height'), p.says('weight'), p.onAnswer.mock.calls, p.onNext.mock.calls]).toEqual([true, undefined, undefined, [], []]);
});
it('one wheel turned, the unit changed: that one stays, the other is not chosen, Continue waits', async () => {
  const p = await b3();
  await turn(p, 'height', 12); // 5 ft
  await p.press('unit-metric');
  expect([p.says('height'), p.says('weight'), p.waits(), p.onAnswer.mock.calls]).toEqual(['152 cm', undefined, true, []]);
  await p.press('unit-imperial');
  await turn(p, 'weight', 60); // 130 lb
  await p.press('consult-continue');
  expect(p.onNext.mock.calls).toEqual([[{ B3: { height_cm: 152.4, weight_lbs: 130, unit: 'imperial' } }]]);
});
it('a kept answer stands, and a change of unit alone changes neither number', async () => {
  const kept = { height_cm: 165.1, weight_lbs: 171, unit: 'imperial' as const };
  const p = await b3({ B3: kept });
  await p.press('unit-metric'); await p.press('unit-imperial'); await p.press('consult-continue');
  expect(p.onNext.mock.calls).toEqual([[{ B3: kept }]]);
});
it('C, rare: the unit is changed while a flicked wheel still runs: the row under it is not taken as chosen', async () => {
  const p = await b3();
  await p.begin('height'); await p.flick('height', 300);
  await p.press('unit-metric');
  await p.rest('height', 46 * 44); // the page has put the wheel on its resting row, 168 cm
  expect(p.says('height')).toBeUndefined();
});
