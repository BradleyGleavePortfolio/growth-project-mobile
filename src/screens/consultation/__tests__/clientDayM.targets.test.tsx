/**
 * CLIENT-DAY-M point 1: the line under the first targets. Whoever is held at the calories that keep the weight never reads
 * that the number makes them lose or gain. The real questions, summary, "Prepare my plan" and page; the server's answers
 * are the stand-in.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import ConsultationFlow, { type ConsultationApi } from '../ConsultationFlow';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, RESULT, resetStores, seedLocal } from '../../../lib/consultation/__fixtures__/flowHarness';
import type { Answers } from '../../../lib/consultation/types';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const HELD = /Here are your daily targets, Maya\. This is set to hold your weight steady\. Aim for close, not perfect\./;
/** To the goal it does not fit, the page says why (FIRST-WEEK-M, drawing 17). */
const HELD_FOR_HEALTH = /Here are your daily targets, Maya\. You chose to lose body fat\. Your health answers come first, so this holds your weight steady\. Aim for close, not perfect\./;
const LOSE_OR_GAIN = /help you lose fat|build muscle steadily/;

async function targets(answers: Answers, api: ConsultationApi = makeApi()) {
  await seedLocal(answers, 'SUM');
  const view = await render(<ConsultationFlow userId="u1" firstName="Maya" coachName="Bradley" api={api} onFinished={jest.fn()}
    now={() => NOW} autoAdvanceMs={0} prepMinMs={0} />);
  await fireEvent.press(await view.findByTestId('consult-prepare'));
  await waitFor(() => view.getByTestId('consult-screen-MACRO'));
  return view;
}

beforeEach(resetStores);

it.each([['fat_loss', HELD_FOR_HEALTH], ['muscle_gain', HELD]])('a yes on the safety page and the goal %s: the page says the weight is held', async (G1, words) => {
  const view = await targets(fullAnswers({ G1, P4: 'yes' }));
  expect(view.getByLabelText(words)).toBeTruthy();
  expect(view.queryByLabelText(LOSE_OR_GAIN)).toBeNull();
});

it('opened again after the app was closed on that page: the same words, from the answers the server sends back', async () => {
  const state = { answers: fullAnswers({ P2: 'yes' }), completed: true, completed_at: '2026-09-30T19:00:00.000Z', result: RESULT };
  const view = await render(<ConsultationFlow userId="u1" firstName="Maya" coachName="Bradley" onFinished={jest.fn()} now={() => NOW}
    api={makeApi({ getState: jest.fn(async () => state) })} />);
  await waitFor(() => view.getByTestId('consult-screen-MACRO'));
  expect(view.getByLabelText(HELD_FOR_HEALTH)).toBeTruthy();
});
