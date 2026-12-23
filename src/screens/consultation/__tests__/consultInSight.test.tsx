/**
 * CONSULT-C-M: the buttons of a consultation page stand in a foot that stays, so what a press opens or says in the part
 * that scrolls is brought into sight over that foot (the trap of growth-project-mobile#1135, #1136 and #1141).
 */
import React, { useState } from 'react';
import { Linking, ScrollView, TextInput, View } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import QuestionScreen from '../QuestionScreen';
import { CompleteProblemScreen, EscapeRow, MacroRevealScreen, PausedScreen, PlanRevealScreen, SummaryScreen } from '../RevealScreens';
import { screenById } from '../../../lib/consultation/definitions';
import { chapterProgress } from '../../../lib/consultation/engine';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { resetStores, RESULT } from '../../../lib/consultation/__fixtures__/flowHarness';
import type { Answers, ScreenDef } from '../../../lib/consultation/types';

let mockReduced = false;
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }));
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'US' }] }));
jest.mock('../../../tutorial/tutorialStore', () => ({ startClientTutorial: () => true }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, consultTilesV2: true } };
});

type R = Awaited<ReturnType<typeof render>>;
const ROOM = 466; // the part that scrolls on a 360 x 640 phone
const EDGE = 12; // the room left over and under an answer
const ctx = { firstName: 'Maya', coachName: 'Bradley', now: NOW };
const noop = () => undefined;
const place = { top: 0, height: 0 };
let slide: jest.SpyInstance;
let mail: jest.SpyInstance;

beforeEach(async () => {
  mockReduced = false;
  Object.assign(place, { top: 0, height: 0 });
  await resetStores();
  jest.spyOn(View.prototype as unknown as { measureLayout: (within: unknown, done: (x: number, y: number, w: number, h: number) => void) => void }, 'measureLayout')
    .mockImplementation((_within, done) => done(24, place.top, 312, place.height));
  jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => object }, 'getInnerViewRef').mockReturnValue({});
  slide = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(noop as never);
  mail = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no mail app'));
});
afterEach(() => jest.restoreAllMocks());

/** Where the page went. The wheels scroll themselves too, always at once, so a page that slides is told apart. */
const went = () => slide.mock.calls.map(([to]) => to as { y: number; animated: boolean }).filter((to) => to.animated).map((to) => to.y);

function Question({ id, from, onNext = noop, error = null }: { id: string; from: Answers; onNext?: () => void; error?: 'version_mismatch' | null }) {
  const [answers, setAnswers] = useState<Answers>(from);
  const screen = screenById(id) as ScreenDef;
  return (
    <QuestionScreen screen={screen} answers={answers} progress={screen.chapter ? chapterProgress(id, answers) : null} ctx={ctx} now={NOW}
      onAnswer={(k, v) => setAnswers((a) => ({ ...a, [k]: v }))} onNext={onNext} onBack={noop} onFinishLater={noop} consent={{ error }}
      escape={(stopped) => (stopped ? <EscapeRow onSignOut={noop} /> : null)} />
  );
}

const box = (r: R, at: string) => (at === 'Up to three.' ? r.getByText(at) : r.getByTestId(at));
/** Laid out by the phone: the part of the page this stands in hears it. */
const laid = (r: R, at: string, height: number) => fireEvent(box(r, at), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 312, height } } });
/** The page is laid out as it opens: its room, then the part `at` stands in. */
async function opens(r: R, at: string, height: number) {
  await laid(r, 'consult-scroll', ROOM);
  await laid(r, at, height);
}
/** What a press opened is laid out at this place on the page. */
async function answers(r: R, at: string, top: number, height: number) {
  Object.assign(place, { top, height });
  await laid(r, at, height);
}

type Case = { name: string; el: () => React.ReactElement; born?: string; press: (r: R) => Promise<void>; answer: string };
const tap = (...ids: string[]) => async (r: R) => { for (const id of ids) await fireEvent.press(await waitFor(() => r.getByTestId(id))); };
const turn = (id: string, actionName: 'increment' | 'decrement') => async (r: R) => { await fireEvent(r.getByTestId(id), 'accessibilityAction', { nativeEvent: { actionName } }); };
const CASES: Case[] = [
  { name: 'P1, Yes: the note', el: () => <Question id="P1" from={{}} />, born: 'consult-option-yes', press: tap('consult-option-yes'), answer: 'consult-detail-text-P1' },
  { name: 'T3, Yes: the areas', el: () => <Question id="T3" from={{}} />, born: 'consult-option-yes', press: tap('consult-option-yes'), answer: 'consult-detail-text-T3' },
  { name: 'G2, Something else: the field', el: () => <Question id="G2" from={{ G2: ['energy'] }} />, press: tap('consult-chip-other'), answer: 'consult-detail-text-G2' },
  { name: 'G2, the third: up to three', el: () => <Question id="G2" from={{ G2: ['energy', 'strength'] }} />, press: tap('consult-chip-longevity'), answer: 'Up to three.' },
  { name: 'N2, Something else: the field', el: () => <Question id="N2" from={{ N2: ['dairy'] }} />, press: tap('consult-chip-other'), answer: 'consult-detail-text-N2' },
  { name: 'B2, from 28 to 29 February 1997: not a date', el: () => <Question id="B2" from={{ B2: '1997-02-28' }} />, press: turn('wheel-dob-day', 'increment'), answer: 'consult-validation' },
  { name: 'Paused, Contact support with no mail app', el: () => <PausedScreen ctx={ctx} onResume={noop} onSignOut={noop} />, born: 'consult-support', press: tap('consult-support'), answer: 'consult-support-fallback' },
  { name: 'Could not save, Contact support with no mail app', el: () => <CompleteProblemScreen problem="network" onAction={noop} onBack={noop} />, born: 'consult-support', press: tap('consult-support'), answer: 'consult-support-fallback' },
  { name: 'Too young, Contact support with no mail app', el: () => <Question id="B2" from={{ B2: '2015-01-01' }} />, born: 'consult-support', press: tap('consult-support'), answer: 'consult-support-fallback' },
  { name: 'Why these numbers', el: () => <MacroRevealScreen result={RESULT} answers={fullAnswers()} ctx={ctx} onNext={noop} />, born: 'macro-why', press: tap('macro-why'), answer: 'macro-why' },
  { name: 'Why this plan', el: () => <PlanRevealScreen result={RESULT} answers={fullAnswers()} ctx={ctx} now={NOW} onBack={noop} onFinish={noop} />, born: 'plan-why', press: tap('plan-why'), answer: 'plan-why' },
];

describe('what a press opens or says stands over the foot', () => {
  it.each(CASES)('$name', async ({ name, el, born, press, answer }) => {
    const r = await render(el());
    if (name.startsWith('Too young')) await tap('consult-continue')(r);
    await laid(r, 'consult-scroll', ROOM);
    if (born) await laid(r, born, 64);
    expect(went()).toEqual([]);
    await press(r);
    await waitFor(() => box(r, answer));
    await answers(r, answer, 420, 180);
    expect(went().at(-1)).toBe(420 + 180 + EDGE - ROOM);
  });

  it('B4: the words under the wheel come into sight each time they change, also at the same height', async () => {
    const r = await render(<Question id="B4" from={{ B3: { height_cm: 170, weight_lbs: 182, unit: 'imperial' }, B4: 128 }} />);
    await opens(r, 'goal-weight-note', 22);
    Object.assign(place, { top: 520, height: 34 });
    expect(went()).toEqual([]);
    await turn('wheel-goal', 'decrement')(r);
    expect(r.getByTestId('goal-weight-note').props.children).toMatch(/^That's a long road/);
    expect(went()).toEqual([520 + 34 + EDGE - ROOM]);
  });

  it('an answer taller than the page starts at its top; one that is in sight moves nothing', async () => {
    const r = await render(<Question id="T3" from={{}} />);
    await opens(r, 'consult-option-yes', 64);
    await tap('consult-option-yes')(r);
    await answers(r, 'consult-option-yes', 60, 200);
    expect(went()).toEqual([]);
    await answers(r, 'consult-option-yes', 300, 640);
    expect(went()).toEqual([300 - EDGE]);
  });

  it('a page that opens with its answer on it stays at its top', async () => {
    Object.assign(place, { top: 420, height: 180 });
    const r = await render(<Question id="P1" from={{ P1: 'yes', P1_note: 'Left knee' }} />);
    await opens(r, 'consult-option-yes', 180);
    expect(went()).toEqual([]);
  });

  it('Continue arrives with the answer and shortens the page: once more then, but never while a field is in use', async () => {
    const r = await render(<Question id="P1" from={{}} />);
    await opens(r, 'consult-option-yes', 64);
    await laid(r, 'consult-scroll', ROOM + 90);
    await tap('consult-option-yes')(r);
    await answers(r, 'consult-option-yes', 420, 180);
    slide.mockClear();
    await laid(r, 'consult-scroll', ROOM);
    expect(slide.mock.calls).toEqual([[{ y: 420 + 180 + EDGE - ROOM, animated: false }]]);
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: noop } as never);
    slide.mockClear();
    await laid(r, 'consult-scroll', ROOM - 260); // Android's keyboard; the note that grows as it is typed keeps its own place
    await answers(r, 'consult-option-yes', 420, 240);
    expect(slide).not.toHaveBeenCalled();
  });

  it('a person who scrolls on is left alone', async () => {
    const r = await render(<Question id="P1" from={{}} />);
    await opens(r, 'consult-option-yes', 64);
    await tap('consult-option-yes')(r);
    await answers(r, 'consult-option-yes', 420, 180);
    await fireEvent(r.getByTestId('consult-scroll'), 'scrollBeginDrag', { nativeEvent: {} });
    slide.mockClear();
    await laid(r, 'consult-scroll', ROOM - 40);
    expect(slide).not.toHaveBeenCalled();
  });

  it('with Reduce Motion it comes without a slide', async () => {
    mockReduced = true;
    const r = await render(<Question id="P1" from={{}} />);
    await opens(r, 'consult-option-yes', 64);
    await tap('consult-option-yes')(r);
    slide.mockClear();
    await answers(r, 'consult-option-yes', 420, 180);
    expect(slide.mock.calls).toEqual([[{ y: 420 + 180 + EDGE - ROOM, animated: false }]]);
  });

  it('a mail app that opens leaves the page as it is', async () => {
    mail.mockResolvedValue(true);
    const r = await render(<PausedScreen ctx={ctx} onResume={noop} />);
    await laid(r, 'consult-scroll', ROOM);
    await tap('consult-support')(r);
    expect(r.queryByTestId('consult-support-fallback')).toBeNull();
    expect(went()).toEqual([]);
  });
});

describe('an answer that comes with a page stands first on it', () => {
  it('an agreement the server refused: why, over the agreement', async () => {
    const r = await render(<Question id="P0" from={{}} error="version_mismatch" />);
    const order = JSON.stringify(r.toJSON());
    expect(order.indexOf('Please update the app to read the current agreement')).toBeGreaterThan(0);
    expect(order.indexOf('Please update the app to read the current agreement')).toBeLessThan(order.indexOf('consent-checkbox'));
    const [first] = order.match(/"testID":"(consent-[a-z-]+)"/)!.slice(1);
    expect(first).toBe('consent-error');
  });

  it('preparing opens at its own top, wherever your answers were', async () => {
    const page = (preparing: boolean) => <SummaryScreen answers={fullAnswers()} ctx={ctx} now={NOW} onEdit={noop} onBack={noop} onPrepare={noop} preparing={preparing} />;
    const r = await render(page(false));
    const scrolled = r.getByTestId('consult-scroll');
    await r.rerender(page(true));
    expect(r.getByTestId('consult-scroll') === scrolled).toBe(false);
  });
});
