/**
 * FIRST-WEEK-M (#CABO-E27): the sign-up questions tell the truth, as drawn.
 *   11  the first page says how many questions there are, not a time it does not keep
 *   17  the targets say why they hold the weight of a client who chose to lose fat; the plan page says the length Train says
 *   and a wheel that still runs counts with the row it comes to rest on, never with the one it was let go at
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import ConsultationFlow from '../ConsultationFlow';
import QuestionScreen from '../QuestionScreen';
import { MacroRevealScreen } from '../RevealScreens';
import { COACHLESS_COPY, screenById, SCREENS } from '../../../lib/consultation/definitions';
import { macroRomanLine, sessionMinutesLine } from '../../../lib/consultation/copy';
import { nextScreenId } from '../../../lib/consultation/engine';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, RESULT, resetStores, seedLocal } from '../../../lib/consultation/__fixtures__/flowHarness';
import type { Answers } from '../../../lib/consultation/types';

const mockAssignments = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: () => mockAssignments() } }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => false }));

const HIDDEN = { includeHiddenElements: true };
const noop = () => undefined;
const ctx = { firstName: 'Maya', coachName: null, coachless: true, now: NOW };
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 0)); });
beforeEach(async () => { jest.clearAllMocks(); await resetStores(); mockAssignments.mockResolvedValue([]); });

describe('11: the first page', () => {
  const page = (coachless: boolean) => render(
    <QuestionScreen screen={screenById('W1')!} answers={{}} progress={null} ctx={{ ...ctx, coachName: coachless ? null : 'Bradley', coachless }} now={NOW} onAnswer={noop} onNext={noop} onBack={noop} onFinishLater={noop} />);
  it.each([
    [true, "I'm Roman. Before anything is built for you, I'd like to understand you properly, the way a good trainer would at a first consultation. There are about 30 short questions. You can pause at any point, and I'll keep your place."],
    [false, "I'm Roman. Before Bradley builds anything for you, I'd like to understand you properly, the way a good trainer would at a first consultation. There are about 30 short questions. You can pause at any point, and I'll keep your place."],
  ])('says the count (coachless: %s)', async (coachless, words) => {
    const r = await page(coachless);
    expect(r.getByText(words)).toBeTruthy();
    expect(r.getByText('About 30 short questions.')).toBeTruthy();
    expect(r.queryByText(/five minutes/)).toBeNull();
  });
  it('the count is true: from the first question to the last there are 25 to 34 pages, whatever is answered', () => {
    const walk = (answers: Answers) => { let n = 0; for (let id: string | null = 'P0'; id; id = nextScreenId(id, answers)) n += 1; return n - 1; }; // without the agreement
    const screening = Object.fromEntries(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'].map((k) => [k, 'yes']));
    for (const answers of [fullAnswers(), fullAnswers(screening), fullAnswers({ G1: 'maintenance' })]) {
      expect(walk(answers)).toBeGreaterThanOrEqual(25);
      expect(walk(answers)).toBeLessThanOrEqual(34);
    }
  });
  it('no line of the questions speaks of five minutes any more, and each coachless line still has its own first line', () => {
    const said = SCREENS.flatMap((s) => [s.roman, s.timeLeft, s.sub, s.question].filter((x): x is string => typeof x === 'string'));
    expect(said.filter((x) => /five minutes/.test(x))).toEqual([]);
    expect(Object.keys(COACHLESS_COPY)).toContain(screenById('W1')!.roman);
  });
});

describe('17: the targets of a client who chose to lose fat and whose health answers hold the weight', () => {
  const WHY = 'You chose to lose body fat. Your health answers come first, so this holds your weight steady.';
  const roman = async (answers: Answers, held: boolean | null) => {
    const r = await render(<MacroRevealScreen result={RESULT} held={held} answers={answers} ctx={ctx} onNext={noop} />);
    const said = r.getByLabelText(/^Roman says: Here are your daily targets/).props.accessibilityLabel as string;
    await r.unmount();
    return said.replace('Roman says: ', '');
  };
  it('say why, in one sentence', async () => {
    expect(await roman(fullAnswers({ G1: 'fat_loss', P4: 'yes' }), true)).toBe(`Here are your daily targets, Maya. ${WHY} Aim for close, not perfect.`);
  });
  it.each<[string, Answers, boolean | null, string]>([
    ['held for the age and not for a health answer', fullAnswers({ G1: 'fat_loss', B2: '2010-05-05' }), true, 'This is set to hold your weight steady.'],
    ['another goal', fullAnswers({ G1: 'maintenance', P4: 'yes' }), true, 'This is set to hold your weight steady.'],
    ['nothing held', fullAnswers({ G1: 'fat_loss' }), false, 'This is set to help you lose fat at a steady pace.'],
    ['an answer changed since', fullAnswers({ G1: 'fat_loss', P4: 'yes' }), null, 'This is set to keep you fueled and steady.'],
  ])('%s: the sentence stays as it was', async (_why, answers, held, words) => {
    expect(await roman(answers, held)).toBe(`Here are your daily targets, Maya. ${words} Aim for close, not perfect.`);
  });
  it('with the steady minimum, both are said', () => {
    expect(macroRomanLine('fat_loss', null, true, true, true)).toBe(
      `Here are your daily targets. ${WHY} I've kept this at a steady minimum so you have enough energy to train. Aim for close, not perfect.`);
  });
});

describe('17: how long a session takes', () => {
  it.each<[string, (number | null)[], string | null]>([
    ['one length', [25, 25, 25], 'About 25 minutes each.'],
    ['two lengths', [30, 25, 28], 'About 25 to 30 minutes each.'],
    ['one session without a length', [25, null], null],
    ['no session', [], null],
  ])('%s', (_name, minutes, words) => { expect(sessionMinutesLine(minutes)).toBe(words); });

  const session = (minutes: number | null, over = {}) => ({ id: `a${Math.random()}`, client_id: 'u1', scheduled_for: '2026-10-01', completed_at: null, exercises: [], workout_plan: { name: 'Session A', duration_estimate_minutes: minutes, exercises: [] }, ...over });
  const toPlan = async () => {
    const { C1: _date, ...rest } = fullAnswers({ T4: '30_45' });
    await seedLocal({ ...rest, C1: _date }, 'C1');
    const r = await render(<ConsultationFlow userId="u1" firstName="Maya" coachName="Bradley" api={makeApi()} onFinished={jest.fn()} now={() => NOW} autoAdvanceMs={0} prepMinMs={0} />);
    await waitFor(() => r.getByTestId('consult-screen-C1'));
    await fireEvent.press(r.getByTestId('consult-continue'));
    await waitFor(() => r.getByTestId('consult-prepare'));
    await fireEvent.press(r.getByTestId('consult-prepare'));
    await waitFor(() => r.getByTestId('consult-macro-next'));
    await settle();
    await fireEvent.press(r.getByTestId('consult-macro-next'));
    await waitFor(() => r.getByTestId('consult-screen-PLAN'));
    return r;
  };
  const line = (r: Awaited<ReturnType<typeof toPlan>>) => r.getByTestId('plan-week-line').props.children as string;

  it('is the number Train shows, there with the page, not the range that was asked for', async () => {
    mockAssignments.mockResolvedValue([session(25), session(25), session(40, { completed_at: '2026-09-01T10:00:00.000Z' })]);
    const r = await toPlan();
    expect(line(r)).toBe('3 days a week. About 25 minutes each.');
    expect(mockAssignments).toHaveBeenCalledTimes(1);
  });
  it('is not said while it is not known, and asked for once more on the plan page', async () => {
    mockAssignments.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([session(25)]);
    const r = await toPlan();
    await settle();
    expect(line(r)).toBe('3 days a week. About 25 minutes each.');
    expect(mockAssignments).toHaveBeenCalledTimes(2);
  });
  it('without a signal there is no length at all, never a made-up one', async () => {
    mockAssignments.mockRejectedValue(new Error('offline'));
    const r = await toPlan();
    await settle();
    expect(line(r)).toBe('3 days a week.');
  });
});

describe('a wheel that still runs', () => {
  const ROW = 44;
  const page = async (id: 'B2' | 'B3' | 'B4', answers: Answers) => {
    const onNext = jest.fn(); const onAnswer = jest.fn();
    const r = await render(<QuestionScreen screen={screenById(id)!} answers={answers} progress={null} ctx={ctx} now={NOW} onAnswer={onAnswer} onNext={onNext} onBack={noop} onFinishLater={noop} />);
    const scroll = (wheel: string) => r.getByTestId(`${wheel}-scroll`, HIDDEN);
    /** A flick: the finger is off, the wheel is on its way. */
    const flick = async (wheel: string) => {
      await fireEvent(scroll(wheel), 'scrollBeginDrag', { nativeEvent: { contentOffset: { x: 0, y: 0 } } });
      await fireEvent(scroll(wheel), 'scrollEndDrag', { nativeEvent: { contentOffset: { x: 0, y: ROW }, velocity: { x: 0, y: 1.8 } } });
    };
    const rest = (wheel: string, row: number) => fireEvent(scroll(wheel), 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 0, y: row * ROW } } });
    return { r, onNext, onAnswer, scroll, flick, rest, go: () => fireEvent.press(r.getByTestId('consult-continue')) };
  };
  const BODY = { height_cm: 167.6, weight_lbs: 172, unit: 'imperial' };

  it.each<['B2' | 'B3' | 'B4', Answers, string, number, unknown]>([
    ['B3', { B3: BODY }, 'wheel-weight', 110, { B3: { ...BODY, weight_lbs: 180 } }],
    ['B4', { B3: BODY, B4: 160 }, 'wheel-goal', 85, { B4: 155 }],
    ['B2', { B2: '1990-05-12' }, 'wheel-dob-day', 19, { B2: '1990-05-20' }],
  ])('%s: Continue tapped on the way waits, and the row it comes to rest on is the one that goes on', async (id, answers, wheel, row, sent) => {
    const { onNext, flick, rest, go } = await page(id, answers);
    await flick(wheel);
    await go();
    await go(); // a second tap changes nothing
    expect(onNext).not.toHaveBeenCalled();
    await rest(wheel, row);
    expect(onNext.mock.calls).toEqual([[sent]]);
  });

  it('two wheels on their way: it waits for both', async () => {
    const { onNext, flick, rest, go } = await page('B3', { B3: BODY });
    await flick('wheel-height'); await flick('wheel-weight');
    await go();
    await rest('wheel-weight', 110);
    expect(onNext).not.toHaveBeenCalled();
    await rest('wheel-height', 19);
    expect(onNext.mock.calls).toEqual([[{ B3: { height_cm: 170.2, weight_lbs: 180, unit: 'imperial' } }]]);
  });

  it('a phone that never says the end does not hold the client: Continue goes on by itself', async () => {
    const { onNext, flick, go } = await page('B3', { B3: BODY });
    jest.useFakeTimers();
    await flick('wheel-weight');
    await go();
    await act(async () => { jest.advanceTimersByTime(4000); });
    jest.useRealTimers();
    expect(onNext.mock.calls).toEqual([[{ B3: BODY }]]);
  });

  it('at rest Continue goes on at once', async () => {
    const { onNext, flick, rest, go } = await page('B3', { B3: BODY });
    await flick('wheel-weight');
    await rest('wheel-weight', 110);
    expect(onNext).not.toHaveBeenCalled();
    await go();
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('another unit tapped on the way: the wheel starts anew on what was chosen, and nothing nobody chose is taken', async () => {
    const { r, onNext, onAnswer, scroll, flick, rest, go } = await page('B3', {});
    await flick('wheel-height');
    const running = scroll('wheel-height');
    await fireEvent.press(r.getByTestId('unit-metric'));
    expect(scroll('wheel-height') === running).toBe(false); // a new wheel: the old one runs nowhere
    await rest('wheel-height', 46); // an iPhone tells of the end when the page itself set the wheel on its row
    expect(onAnswer).not.toHaveBeenCalled();
    expect(r.getByTestId('wheel-height').props.accessibilityValue).toBeUndefined();
    expect(r.getByTestId('consult-continue').props.accessibilityState).toMatchObject({ disabled: true });
    await flick('wheel-weight');
    await rest('wheel-weight', 48); // 80 kg
    await flick('wheel-height');
    await rest('wheel-height', 48); // 170 cm
    await go();
    expect(onNext.mock.calls).toEqual([[{ B3: { height_cm: 170, weight_lbs: 176, unit: 'metric' } }]]);
  });

  it("an iPhone's finger that lets go still and on its row has ended its turn: a scroll of the page's own takes nothing (AUDIT 8210626394)", async () => {
    const { onAnswer, scroll, rest } = await page('B4', { B3: BODY, B4: 182 });
    await fireEvent(scroll('wheel-goal'), 'scrollBeginDrag', { nativeEvent: { contentOffset: { x: 0, y: 112 * ROW } } });
    await fireEvent(scroll('wheel-goal'), 'scrollEndDrag', { nativeEvent: { contentOffset: { x: 0, y: 112 * ROW }, targetContentOffset: { x: 0, y: 112 * ROW }, velocity: { x: 0, y: 0 } } });
    await rest('wheel-goal', 0);
    expect(onAnswer).not.toHaveBeenCalled();
  });
});
