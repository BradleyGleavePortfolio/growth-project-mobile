/**
 * START-SHORT, 2: twelve pages with a question before Home. Short questions that belong together stand on one page; what
 * neither the plan nor the daily targets read is asked by Home later; nothing the server needs is missing.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import ConsultationFlow from '../ConsultationFlow';
import { LATER_QUESTIONS, QUESTIONS, SCREENS } from '../../../lib/consultation/definitions';
import { nextScreenId, questionsOf, resumeScreenId, validateScreen } from '../../../lib/consultation/engine';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, resetStores, seedLocal } from '../../../lib/consultation/__fixtures__/flowHarness';
import type { Answers } from '../../../lib/consultation/types';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const P = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'];
/** growth-project-backend src/onboarding/consultation-answers.ts, missingRequired: without these there is no plan. */
const NEEDED = ['P0', 'G1', 'B1', 'B2', 'B3', 'L1', 'T1', 'T3', 'S1', 'S3', 'S3b', 'N1', 'N2', ...P, 'C1'];
const LATER = ['G2', 'L2', 'T2', 'T4', 'N3', 'N5'];

beforeEach(resetStores);

async function open(from: Answers, at: string) {
  await seedLocal(from, at);
  const api = makeApi();
  const view = await render(<ConsultationFlow userId="u1" firstName="Maya" coachName="Bradley" api={api} onFinished={jest.fn()} now={() => NOW} autoAdvanceMs={0} prepMinMs={0} />);
  let taps = 0;
  const tap = async (...ids: string[]) => { for (const id of ids) { await fireEvent.press(await view.findByTestId(id)); taps += 1; } };
  return { view, tap, taps: () => taps, waits: () => view.getByTestId('consult-continue').props.accessibilityState.disabled === true,
    saved: () => Object.assign({}, ...api.save.mock.calls.map((c: [{ answers: Answers }]) => c[0].answers)) as Answers };
}

it('the pages ask everything the server needs, Home asks the rest, and no question is lost', () => {
  const asked = SCREENS.flatMap(questionsOf).map((q) => q.id);
  expect(NEEDED.filter((id) => !asked.includes(id))).toEqual([]);
  expect(LATER_QUESTIONS.map((q) => q.id)).toEqual(LATER);
  expect([...asked, ...LATER].sort()).toEqual(QUESTIONS.map((q) => q.id).sort());
});

it.each<[string, Answers]>([['a gym', { S3: 'gym' }], ['at home', { S3: 'home_some' }], ['a yes among the health questions', { P4: 'yes' }]])(
  'twelve pages with a question, %s', (_who, over) => {
    const pages: string[] = [];
    for (let id = nextScreenId('P0', fullAnswers(over)); id; id = nextScreenId(id, fullAnswers(over))) pages.push(id);
    expect(pages.filter((id) => id !== 'P8')).toHaveLength(12);
  });

it('the whole start with the birthday and the weight chosen: 22 taps, and only what was answered is sent', async () => {
  const { B2, B3, P0 } = fullAnswers();
  const { view, tap, taps, saved } = await open({ P0, B2, B3 }, 'G1');
  const go = 'consult-continue';
  await tap('consult-option-fat_loss');
  for (const [page, ...ids] of [
    ['B2', go], ['B3', go], ['B4', go],
    ['L', 'consult-option-light', 'consult-chip-female', go],
    ['T', 'consult-option-beginner', 'consult-chip-never', go], ['T3', 'consult-option-no'],
    ['S', 'consult-chip-3', 'consult-chip-morning', go], ['W', 'consult-option-gym', go],
    ['N', 'consult-chip-none', 'consult-chip-nothing', go],
    ['P', 'consult-screening-none', go], ['C1', go],
  ]) { await view.findByTestId(`consult-screen-${page}`); await tap(...ids); }
  await view.findByTestId('consult-screen-SUM');
  expect(taps()).toBe(22);
  await waitFor(() => expect(saved().C1).toBeTruthy());
  const given = Object.keys(saved()).filter((k) => saved()[k] !== null);
  expect(given.sort()).toEqual([...NEEDED.filter((k) => k !== 'S3b'), 'B4', 'S2', 'N4'].sort());
});

it('two on one page: an answer never moves on, Continue waits for the needed one, and the other may stay empty', async () => {
  const { S1: _a, S2: _b, ...rest } = fullAnswers();
  const { view, tap, waits, saved } = await open(rest as Answers, 'S');
  expect([waits(), view.getByTestId('consult-group-hint').props.children]).toEqual([true, 'An answer is still missing.']);
  expect([view.getByText('Realistically, how many days a week can you train?'), view.getByText('When do you prefer to train?'), view.getByText('Optional')]).toHaveLength(3);
  await tap('consult-chip-4');
  expect([view.getByTestId('consult-screen-S') !== null, waits()]).toEqual([true, false]);
  await tap('consult-continue');
  await view.findByTestId('consult-screen-W');
  await tap('consult-finish-later');
  await waitFor(() => expect(saved().S1).toBe('4'));
  expect(saved()).not.toHaveProperty('S2');
});

it('at home with some equipment: what there is stands on the same page and is needed; another place takes it back', async () => {
  const { S3: _a, S3b: _b, ...rest } = fullAnswers();
  const { view, tap, waits, saved } = await open(rest as Answers, 'W');
  expect(view.queryByText('What do you have at home?')).toBeNull();
  await tap('consult-option-home_some');
  expect([view.getByText('What do you have at home?') !== null, waits()]).toEqual([true, true]);
  await tap('consult-chip-dumbbells');
  expect(waits()).toBe(false);
  await tap('consult-option-gym', 'consult-continue');
  await waitFor(() => expect(saved()).toMatchObject({ S3: 'gym', S3b: null }));
});

it('a start left in an older version: a question that stands with others opens its page, one that waits for Home opens the next gap', () => {
  const { S3: _a, S3b: _b, N1: _c, ...rest } = fullAnswers();
  expect(resumeScreenId('S2', rest as Answers, NOW)).toBe('S');
  expect(resumeScreenId('N3', rest as Answers, NOW)).toBe('W');
  expect(validateScreen(SCREENS.find((s) => s.id === 'N')!, rest as Answers, NOW).valid).toBe(false);
});
