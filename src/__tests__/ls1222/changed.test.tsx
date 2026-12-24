/**
 * LS on #1222, point 1: an answer changed after the server made the plan and its answer was lost. The server keeps the first
 * result (onboarding.service.ts completeOnce: "the frozen result") and takes the new answers. The stand-in server does as the
 * server does, with the server's own calculator; the questions, the summary and the page are the real ones.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import ConsultationFlow from '../../screens/consultation/ConsultationFlow';
import type { CompleteOutcome } from '../../api/consultationApi';
import { fullAnswers, NOW } from '../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, RESULT, resetStores, seedLocal } from '../../lib/consultation/__fixtures__/flowHarness';
import type { Answers } from '../../lib/consultation/types';
import { computeMacros, resolveMacroInputs } from './serverCalculator';

jest.mock('../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const SAFETY = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'];
function server() {
  let answers: Answers = {};
  let result: typeof RESULT | null = null;
  let lost = true;
  const held = () => SAFETY.some((p) => answers[p] === 'yes');
  const s = { held: null as boolean | null, answers: () => answers, result: () => result };
  const api = makeApi({
    save: jest.fn(async (body: { answers: Answers }) => { answers = body.answers; return { saved_at: '2026-09-30T19:05:00Z', completed_chapters: [1] }; }),
    getState: jest.fn(async () => (result ? { answers, completed: true, completed_at: '2026-09-30T19:00:00.000Z', saved_at: '2026-09-30T19:05:00.000Z', result } : null)),
    complete: jest.fn(async (): Promise<CompleteOutcome> => {
      if (!result) {
        const r = resolveMacroInputs({ current_weight_lbs: 172, target_weight_lbs: 150, height_cm: 167.6, date_of_birth: '1988-03-14',
          sex: 'female', activity_level: 'moderate', goal_type: String(answers.G1) }, NOW);
        if (!r.ok) throw new Error('inputs');
        s.held = held();
        const m = computeMacros({ ...r.inputs, screening_yes: held() });
        result = { ...RESULT, macros: { ...RESULT.macros, calories: m.calories, protein_g: m.protein_g, carbs_g: m.carbs_g, fat_g: m.fat_g } };
      }
      if (lost) { lost = false; return { kind: 'error', status: null }; }
      return { kind: 'ok', data: result };
    }),
  });
  return { api, s };
}
const flow = (api: ReturnType<typeof server>['api']) => render(<ConsultationFlow userId="u1" firstName="Maya" coachName="Bradley" api={api}
  onFinished={jest.fn()} now={() => NOW} autoAdvanceMs={0} prepMinMs={0} />);
type View = Awaited<ReturnType<typeof flow>>;

/** Prepare, no answer, Back to the safety page's question, another answer, on to the summary, Prepare. */
async function changeAfterLostAnswer(page: string, from: 'yes' | 'no', to: 'yes' | 'no') {
  const net = server();
  await seedLocal(fullAnswers({ [page]: from }), 'SUM');
  const view = await flow(net.api);
  await fireEvent.press(await view.findByTestId('consult-prepare'));
  await waitFor(() => view.getByTestId('consult-problem-network'));
  for (let i = 0; i < 12 && !view.queryByTestId(`consult-screen-${page}`); i += 1) await fireEvent.press(view.getByTestId('consult-back'));
  await fireEvent.press(view.getByTestId(`consult-option-${to}`));
  for (let i = 0; i < 30 && !view.queryByTestId('consult-screen-SUM'); i += 1) {
    if (view.queryByTestId('consult-continue')) await fireEvent.press(view.getByTestId('consult-continue'));
    else if (view.queryByTestId('consult-option-no')) await fireEvent.press(view.getByTestId('consult-option-no'));
    else break;
  }
  await waitFor(() => view.getByTestId('consult-screen-SUM'));
  return { view, net };
}
const words = (view: View) => view.queryByLabelText(/hold your weight steady/) ? 'held' : view.queryByLabelText(/lose fat at a steady pace/) ? 'lose' : 'neither';

beforeEach(resetStores);

it.each([['no', 'yes'], ['yes', 'no']] as const)('%s, no answer from the server, then %s: the words are not the opposite of the number', async (from, to) => {
  const { view, net } = await changeAfterLostAnswer('P7', from, to);
  await fireEvent.press(view.getByTestId('consult-prepare'));
  await waitFor(() => view.getByTestId('consult-screen-MACRO'));
  expect(net.s.answers().P7).toBe(to);
  expect(net.s.held).toBe(from === 'yes');
  expect(words(view)).not.toBe(net.s.held ? 'lose' : 'held');
});

it('the same, and the app is closed before the second Prepare and opened again', async () => {
  const { view, net } = await changeAfterLostAnswer('P7', 'no', 'yes');
  await waitFor(() => expect(net.s.answers().P7).toBe('yes'));
  await view.unmount();
  const again = await flow(net.api);
  await waitFor(() => again.getByTestId('consult-screen-MACRO'));
  expect({ saved: net.s.answers().P7, held: net.s.held, words: words(again) }).not.toMatchObject({ saved: 'yes', held: false, words: 'held' });
});

it('no answer from the server and nothing changed: Try again says what the number is', async () => {
  const net = server();
  await seedLocal(fullAnswers({ P3: 'yes' }), 'SUM');
  const view = await flow(net.api);
  await fireEvent.press(await view.findByTestId('consult-prepare'));
  await waitFor(() => view.getByTestId('consult-problem-network'));
  await fireEvent.press(view.getByTestId('consult-problem-action'));
  await waitFor(() => view.getByTestId('consult-screen-MACRO'));
  expect(words(view)).toBe('held');
});

it('as on main: the goal changed the same way, by Edit on the summary', async () => {
  const net = server();
  await seedLocal(fullAnswers(), 'SUM');
  const view = await flow(net.api);
  await fireEvent.press(await view.findByTestId('consult-prepare'));
  await waitFor(() => view.getByTestId('consult-problem-network'));
  await fireEvent.press(view.getByTestId('consult-back'));
  await fireEvent.press(await view.findByTestId('summary-edit-1'));
  for (let i = 0; i < 4 && !view.queryByTestId('consult-screen-G1'); i += 1) await fireEvent.press(view.getByTestId('consult-continue'));
  await fireEvent.press(view.getByTestId('consult-option-muscle_gain'));
  for (let i = 0; i < 10 && !view.queryByTestId('consult-screen-SUM'); i += 1) await fireEvent.press(view.getByTestId('consult-continue'));
  await fireEvent.press(await view.findByTestId('consult-prepare'));
  await waitFor(() => view.getByTestId('consult-screen-MACRO'));
  expect(view.queryByLabelText(/build muscle steadily/)).toBeNull();
});
