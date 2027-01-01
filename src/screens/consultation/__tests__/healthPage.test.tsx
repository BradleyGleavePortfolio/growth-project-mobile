/**
 * START-SHORT, 1. The owner: "we ask ALL the screening questions in one page with one yes/no". P1 to P7 stand on one page
 * with one answer for all of them; what is saved is what the seven pages of before saved.
 */
import React from 'react';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import ConsultationFlow from '../ConsultationFlow';
import { answersBeforeSafety, fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, resetStores, seedLocal } from '../../../lib/consultation/__fixtures__/flowHarness';
import { readLocalState } from '../../../lib/consultation/storage';
import type { Answers } from '../../../lib/consultation/types';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

/** Letter by letter as the seven pages had them: a doctor and a lawyer look at these words. */
const SENTENCES = [
  'Has a doctor ever told you that you have a heart condition, or that you should only do physical activity recommended by a doctor?',
  'Do you feel pain or discomfort in your chest during physical activity, or have you in the past month?',
  'Have you lost your balance because of dizziness, or lost consciousness, in the last 12 months?',
  'Do you have a bone, joint, or soft-tissue problem (for example, back, knee, hip, or shoulder) that could get worse with exercise?',
  'Is a doctor currently prescribing you medication for blood pressure or a heart condition?',
  'Are you currently pregnant, or have you given birth in the last 6 months?',
  'Is there any other reason, such as an injury, a surgery, or a chronic condition, that makes you concerned about starting an exercise program?',
];
const KEYS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'];
const seven = (a: Answers = {}) => KEYS.map((k) => a[k]);
const NO = KEYS.map(() => 'no');

beforeEach(resetStores);

type View = Awaited<ReturnType<typeof open>>['view'];
async function open(from: Answers, at = 'P') {
  await seedLocal(from, at);
  const api = makeApi();
  const view = await render(<ConsultationFlow userId="u1" firstName="Maya" coachName="Bradley" api={api} onFinished={jest.fn()} now={() => NOW} autoAdvanceMs={0} prepMinMs={0} />);
  return { view, saved: () => (api.save.mock.calls.at(-1)?.[0].answers ?? {}) as Answers };
}
const tap = async (view: View, ...ids: string[]) => { for (const id of ids) await fireEvent.press(await view.findByTestId(id)); };
const NONE = 'consult-screening-none';
const SOME = 'consult-screening-some';
const chosen = (view: View) => [NONE, SOME].filter((id) => view.getByTestId(id).props.accessibilityState.selected);
const waits = (view: View) => view.getByTestId('consult-continue').props.accessibilityState.disabled === true;
const ticks = (view: View) => KEYS.filter((k) => view.getByTestId(`consult-tick-${k}`).props.accessibilityState.checked);

it('shows the seven sentences as they were, two answers, and nothing chosen: nobody goes on without one', async () => {
  const { view } = await open(answersBeforeSafety());
  await view.findByTestId('consult-screen-P');
  const words = within(view.getByTestId('consult-screening-list')).getAllByText(/\?$/).map((x) => x.props.children);
  expect(words).toEqual(SENTENCES);
  expect([view.getByText('None of these apply to me'), view.getByText('One or more apply')]).toHaveLength(2);
  expect([chosen(view), waits(view)]).toEqual([[], true]);
  await tap(view, 'consult-continue');
  expect(view.getByTestId('consult-screen-P')).toBeTruthy();
});

it('"None": a tap and then Continue, and seven times no is saved', async () => {
  const { view, saved } = await open(answersBeforeSafety());
  await tap(view, NONE);
  expect([view.getByTestId('consult-screen-P') !== null, chosen(view)]).toEqual([true, [NONE]]); // it never moves on by itself
  await tap(view, 'consult-continue');
  await view.findByTestId('consult-screen-C1');
  await waitFor(() => expect(seven(saved())).toEqual(NO));
});

it('"One or more": the same list to tick, one at least; the ticked are yes, the rest no, and the physician page follows', async () => {
  const { view, saved } = await open(answersBeforeSafety());
  await tap(view, SOME);
  expect([ticks(view), waits(view)]).toEqual([[], true]);
  expect(view.getByTestId('consult-screening-hint').props.children).toBe('Tick each one that applies.');
  expect(KEYS.map((k) => view.getByTestId(`consult-tick-${k}`).props.accessibilityLabel)).toEqual(SENTENCES);
  await tap(view, 'consult-tick-P2', 'consult-tick-P4', 'consult-tick-P2');
  expect([ticks(view), waits(view)]).toEqual([['P4'], false]);
  await fireEvent.changeText(view.getByTestId('consult-detail-text-P4'), 'It was in May');
  await tap(view, 'consult-continue');
  await view.findByTestId('consult-screen-P8');
  await tap(view, 'consult-continue');
  await waitFor(() => expect(seven(saved())).toEqual(['no', 'no', 'no', 'yes', 'no', 'no', 'no']));
  expect(saved()).toMatchObject({ P4_note: 'It was in May', P2_note: null });
});

it('a person who comes back sees what was ticked; "None" takes all of it back', async () => {
  const { view, saved } = await open(fullAnswers({ P3: 'yes', P5: 'yes', P5_note: 'Left knee' }));
  await view.findByTestId('consult-screen-P');
  expect([chosen(view), ticks(view), view.getByTestId('consult-detail-text-P5').props.value]).toEqual([[SOME], ['P3', 'P5'], 'Left knee']);
  await tap(view, NONE, 'consult-continue');
  await waitFor(() => expect(seven(saved())).toEqual(NO));
  expect(saved().P5_note).toBeNull();
});

it('"None" of before, then "One or more", and the page left: here and at the server nothing is answered any more', async () => {
  const { view, saved } = await open(fullAnswers());
  await view.findByTestId('consult-screen-P');
  expect(chosen(view)).toEqual([NONE]);
  await tap(view, SOME, 'consult-finish-later');
  await waitFor(() => expect(seven(saved())).toEqual(KEYS.map(() => null)));
  await view.unmount();
  const again = await open((await readLocalState('u1'))!.answers, 'SUM');
  await again.view.findByTestId('consult-screen-P');
  expect([chosen(again.view), waits(again.view)]).toEqual([[], true]);
});

it('a start left at the third question of an older version opens the page, and two of seven are no answer yet', async () => {
  const { view } = await open({ ...answersBeforeSafety(), P1: 'no', P2: 'no' }, 'P3');
  await view.findByTestId('consult-screen-P');
  expect([chosen(view), waits(view)]).toEqual([[], true]);
});
