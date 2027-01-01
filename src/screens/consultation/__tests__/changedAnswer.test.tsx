/**
 * SMALL-TRUTHS-3-M, 3 (found by the review of growth-project-mobile#1222): the server made the plan, its answer was lost,
 * and an answer was changed since. The server takes the new answers and sends the first result again
 * (growth-project-backend src/onboarding/onboarding.service.ts, completeOnce), so the answers of now do not say how the
 * number was made, and the page says neither. The questions, the summary and the page are the real ones; the server is
 * the stand-in.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import ConsultationFlow from '../ConsultationFlow';
import type { CompleteOutcome } from '../../../api/consultationApi';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, RESULT, resetStores, seedLocal } from '../../../lib/consultation/__fixtures__/flowHarness';
import type { Answers } from '../../../lib/consultation/types';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const HELD = /holds? your weight steady/;
const LOSE = /lose fat at a steady pace/;

/** Keeps the answers it is sent, makes one plan, and the answer that says so is lost once. */
function server() {
  let answers: Answers = {};
  let made: { P7: unknown } | null = null;
  const api = makeApi({
    save: jest.fn(async (body: { answers: Answers }) => { answers = body.answers; return { saved_at: '2026-09-30T19:05:00.000Z', completed_chapters: [1] }; }),
    getState: jest.fn(async () => (made
      ? { answers, completed: true, completed_at: '2026-09-30T19:00:00.000Z', saved_at: '2026-09-30T19:05:00.000Z', result: RESULT } : null)),
    complete: jest.fn(async (): Promise<CompleteOutcome> => {
      if (made) return { kind: 'ok', data: RESULT };
      made = { P7: answers.P7 };
      return { kind: 'error', status: null };
    }),
  });
  return { api, madeWith: () => made?.P7, holds: () => answers.P7 };
}
const flow = (api: ReturnType<typeof server>['api']) => render(<ConsultationFlow userId="u1" firstName="Maya" coachName="Bradley" api={api}
  onFinished={jest.fn()} now={() => NOW} autoAdvanceMs={0} prepMinMs={0} />);

/** Prepare, no answer, Back to the last question of the safety page, an answer there, and on to the summary. */
async function changed(from: 'yes' | 'no', to: 'yes' | 'no') {
  const net = server();
  await seedLocal(fullAnswers({ P7: from }), 'SUM');
  const view = await flow(net.api);
  await fireEvent.press(await view.findByTestId('consult-prepare'));
  await waitFor(() => view.getByTestId('consult-problem-network'));
  for (let i = 0; i < 12 && !view.queryByTestId('consult-screen-P'); i += 1) await fireEvent.press(view.getByTestId('consult-back'));
  if (to === 'no') await fireEvent.press(view.getByTestId('consult-screening-none'));
  else if (from === 'no') for (const id of ['consult-screening-some', 'consult-tick-P7']) await fireEvent.press(view.getByTestId(id));
  for (let i = 0; i < 12 && !view.queryByTestId('consult-screen-SUM'); i += 1) await fireEvent.press(view.getByTestId('consult-continue'));
  await waitFor(() => expect(net.holds()).toBe(to));
  expect(net.madeWith()).toBe(from);
  return { view, net };
}

beforeEach(resetStores);

it.each<['yes' | 'no', 'yes' | 'no', boolean]>([
  ['no', 'yes', false], ['yes', 'no', false], ['yes', 'yes', true],
])('made with "%s", then "%s": the page says that the number holds the weight only while that is known', async (from, to, says) => {
  const { view } = await changed(from, to);
  await fireEvent.press(await view.findByTestId('consult-prepare'));
  await waitFor(() => view.getByTestId('consult-screen-MACRO'));
  expect([view.queryByLabelText(HELD) !== null, view.queryByLabelText(LOSE) !== null]).toEqual([says, false]);
});

it('made without a yes, then a yes, with the app closed before the second Prepare and opened again', async () => {
  const { view, net } = await changed('no', 'yes');
  await view.unmount();
  const again = await flow(net.api);
  await waitFor(() => again.getByTestId('consult-screen-MACRO'));
  expect([again.queryByLabelText(HELD) !== null, again.queryByLabelText(LOSE) !== null]).toEqual([false, false]);
});
