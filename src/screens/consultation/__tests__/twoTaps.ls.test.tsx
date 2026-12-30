/** Seat LS, mobile#1381 round 1: the real flow of the questions, closed after one wheel, and two taps on Continue. */
import React from 'react';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
import ConsultationFlow from '../ConsultationFlow';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, resetStores, seedLocal } from '../../../lib/consultation/__fixtures__/flowHarness';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'US' }] }));
jest.mock('../../../tutorial/tutorialStore', () => ({ startClientTutorial: () => true }));

const inc = { nativeEvent: { actionName: 'increment' } };
const flow = (api: ReturnType<typeof makeApi>) => render(<ConsultationFlow userId="u1" firstName="Maya" coachName="Bradley" api={api} onFinished={jest.fn()} now={() => NOW} autoAdvanceMs={0} prepMinMs={0} />);
const says = (r: RenderResult) => ['height', 'weight'].map((w) => r.getByTestId(`wheel-${w}`).props.accessibilityValue?.text);
const saved = async (r: RenderResult, api: ReturnType<typeof makeApi>) => {
  const before = api.save.mock.calls.length;
  await fireEvent.press(r.getByTestId('consult-finish-later'));
  await waitFor(() => expect(api.save.mock.calls.length).toBeGreaterThan(before));
  return api.save.mock.calls.at(-1)![0].answers;
};
beforeEach(async () => {
  await resetStores();
  const seed = fullAnswers();
  for (const k of ['B3', 'B4']) delete seed[k];
  await seedLocal(seed, 'B3');
});

it('one wheel turned, the app closed and opened, Finish later: no height and no weight is kept or sent', async () => {
  const api = makeApi();
  const first = await flow(api);
  await waitFor(() => first.getByTestId('consult-screen-B3'));
  await fireEvent(first.getByTestId('wheel-height'), 'accessibilityAction', inc);
  expect(says(first)).toEqual(['5 ft 7 in', undefined]);
  await first.unmount();
  const r = await flow(api);
  await waitFor(() => r.getByTestId('consult-screen-B3'));
  expect(says(r)).toEqual([undefined, undefined]);
  expect((await saved(r, api)).B3).toBeUndefined();
});
it('two taps on Continue before the next page is drawn: height and weight as chosen, and no goal weight', async () => {
  const api = makeApi();
  const r = await flow(api);
  await waitFor(() => r.getByTestId('consult-screen-B3'));
  for (const w of ['wheel-height', 'wheel-weight']) await fireEvent(r.getByTestId(w), 'accessibilityAction', inc);
  let node: ReturnType<typeof r.getByTestId> | null = r.getByTestId('consult-continue');
  while (node && !node.props.onClick) node = node.parent as typeof node;
  await act(async () => { node!.props.onClick({ stopPropagation: () => undefined }); node!.props.onClick({ stopPropagation: () => undefined }); });
  const sent = await saved(r, api);
  expect([sent.B3, sent.B4]).toEqual([{ height_cm: 170.2, weight_lbs: 173, unit: 'imperial' }, undefined]);
});
