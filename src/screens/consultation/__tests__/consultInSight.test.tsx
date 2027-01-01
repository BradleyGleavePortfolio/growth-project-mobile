/**
 * CONSULT-C-M: the buttons of a consultation page stand in a foot that stays, so what a press opens or says in the part
 * that scrolls is brought into sight over that foot (the trap of growth-project-mobile#1135, #1136 and #1141).
 */
import React, { useState } from 'react';
import { ActionSheetIOS, DeviceEventEmitter, Linking, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { AccountAndSupport } from '../AccountAndSupport';
import { AnalyticsExcluded } from '../components';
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

function Question({ id, from, error = null, ways = null }: { id: string; from: Answers; error?: 'version_mismatch' | null; ways?: React.ReactNode }) {
  const [answers, setAnswers] = useState<Answers>(from);
  const screen = screenById(id) as ScreenDef;
  return (
    <QuestionScreen screen={screen} answers={answers} progress={screen.chapter ? chapterProgress(id, answers) : null} ctx={ctx} now={NOW}
      onAnswer={(k, v) => setAnswers((a) => ({ ...a, [k]: v }))} onAnswers={(patch) => setAnswers((a) => ({ ...a, ...patch }))} onNext={noop} onBack={noop} onFinishLater={noop} consent={{ error }}
      escape={(stopped) => (stopped ? <EscapeRow onSignOut={noop} /> : ways)} />
  );
}

const box = (r: R, at: string) => (at === 'Up to three.' ? r.getByText(at) : r.getByTestId(at));
/** Laid out by the phone: the part of the page this stands in hears it. */
const laid = (r: R, at: string, height: number) => fireEvent(box(r, at), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 312, height } } });
/** The place on the page of what the next press opens. */
const answersAt = (top: number, height: number) => Object.assign(place, { top, height });

type Case = { name: string; el: () => React.ReactElement; press: (r: R) => Promise<void>; answer: string };
const tap = (...ids: string[]) => async (r: R) => { for (const id of ids) await fireEvent.press(await waitFor(() => r.getByTestId(id))); };
const turn = (id: string, actionName: 'increment' | 'decrement') => async (r: R) => { await fireEvent(r.getByTestId(id), 'accessibilityAction', { nativeEvent: { actionName } }); };
const CASES: Case[] = [
  { name: 'P, One or more apply: the list to tick', el: () => <Question id="P" from={{}} />, press: tap('consult-screening-some'), answer: 'consult-screening-list' },
  { name: 'P, a tick: its note', el: () => <Question id="P" from={{ P1: 'yes' }} />, press: tap('consult-tick-P5'), answer: 'consult-detail-text-P5' },
  { name: 'T3, Yes: the areas', el: () => <Question id="T3" from={{}} />, press: tap('consult-option-yes'), answer: 'consult-detail-text-T3' },
  { name: 'G2, Something else: the field', el: () => <Question id="G2" from={{ G2: ['energy'] }} />, press: tap('consult-chip-other'), answer: 'consult-detail-text-G2' },
  { name: 'G2, the third: up to three', el: () => <Question id="G2" from={{ G2: ['energy', 'strength'] }} />, press: tap('consult-chip-longevity'), answer: 'Up to three.' },
  { name: 'N2, Something else: the field', el: () => <Question id="N2" from={{ N2: ['dairy'] }} />, press: tap('consult-chip-other'), answer: 'consult-detail-text-N2' },
  { name: 'B2, from 28 to 29 February 1997: not a date', el: () => <Question id="B2" from={{ B2: '1997-02-28' }} />, press: turn('wheel-dob-day', 'increment'), answer: 'consult-validation' },
  { name: 'Paused, Contact support with no mail app', el: () => <PausedScreen ctx={ctx} onResume={noop} onSignOut={noop} />, press: tap('consult-support'), answer: 'consult-support-fallback' },
  { name: 'Could not save, Contact support with no mail app', el: () => <CompleteProblemScreen problem="network" onAction={noop} onBack={noop} />, press: tap('consult-support'), answer: 'consult-support-fallback' },
  { name: 'Too young, Contact support with no mail app', el: () => <Question id="B2" from={{ B2: '2015-01-01' }} />, press: tap('consult-support'), answer: 'consult-support-fallback' },
  { name: 'Why these numbers', el: () => <MacroRevealScreen result={RESULT} answers={fullAnswers()} ctx={ctx} held={false} onNext={noop} />, press: tap('macro-why'), answer: 'macro-why' },
  { name: 'Why this plan', el: () => <PlanRevealScreen result={RESULT} answers={fullAnswers()} ctx={ctx} now={NOW} onBack={noop} onFinish={noop} />, press: tap('plan-why'), answer: 'plan-why' },
];

describe('what a press opens or says stands over the foot', () => {
  it.each(CASES)('$name', async ({ name, el, press, answer }) => {
    const r = await render(el());
    if (name.startsWith('Too young')) await tap('consult-continue')(r);
    await laid(r, 'consult-scroll', ROOM);
    expect(went()).toEqual([]);
    answersAt(420, 180);
    await press(r);
    await waitFor(() => box(r, answer));
    expect(went().at(-1)).toBe(420 + 180 + EDGE - ROOM);
  });

  it('B4: the words under the wheel come into sight each time they change, also at the same height', async () => {
    const r = await render(<Question id="B4" from={{ B3: { height_cm: 170, weight_lbs: 182, unit: 'imperial' }, B4: 128 }} />);
    await laid(r, 'consult-scroll', ROOM);
    answersAt(520, 34);
    expect(went()).toEqual([]);
    await turn('wheel-goal', 'decrement')(r);
    expect(r.getByTestId('goal-weight-note').props.children).toMatch(/^That's a long road/);
    expect(went()).toEqual([520 + 34 + EDGE - ROOM]);
  });

  it('an answer taller than the page starts at its top; one that is in sight moves nothing', async () => {
    const r = await render(<Question id="T3" from={{}} />);
    await laid(r, 'consult-scroll', ROOM);
    answersAt(60, 200);
    await tap('consult-option-yes')(r);
    expect(went()).toEqual([]);
    await tap('consult-option-no')(r);
    answersAt(300, 640);
    await tap('consult-option-yes')(r);
    expect(went().at(-1)).toBe(300 - EDGE);
  });

  it('T3: the last area taken back, and why Continue rests comes into sight', async () => {
    const r = await render(<Question id="T3" from={{ T3: 'yes', T3_areas: ['knee'] }} />);
    await laid(r, 'consult-scroll', ROOM);
    answersAt(640, 22);
    await tap('consult-detail-chip-knee')(r);
    expect(r.getByTestId('consult-validation')).toBeTruthy();
    expect(went()).toEqual([640 + 22 + EDGE - ROOM]);
  });

  it('the age step, no mail app: under its link', async () => {
    const r = await render(<Question id="B2" from={{}} ways={<AccountAndSupport />} />);
    await laid(r, 'consult-scroll', ROOM);
    answersAt(420, 180);
    jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(({ options }, pick) => void pick(options.indexOf('Contact support')));
    await tap('age-account-support')(r);
    await waitFor(() => r.getByTestId('consult-support-fallback'));
    expect(went()).toEqual([420 + 180 + EDGE - ROOM]);
  });

  it('a page that opens with its answer on it stays at its top, also when a font or a name lays it out again', async () => {
    answersAt(420, 180);
    const r = await render(<Question id="T3" from={{ T3: 'yes', T3_areas: ['knee'], T3_note: 'Left knee' }} />);
    await laid(r, 'consult-scroll', ROOM);
    for (const height of [180, 260]) await fireEvent(r.getByTestId('consult-option-yes'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 312, height } } });
    expect(slide).not.toHaveBeenCalled();
  });

  it('Continue arrives with the answer and shortens the page: once more then, but never while a field is in use', async () => {
    const r = await render(<Question id="T3" from={{}} />);
    await laid(r, 'consult-scroll', ROOM + 90);
    answersAt(420, 180);
    await tap('consult-option-yes')(r);
    await laid(r, 'consult-scroll', ROOM);
    expect([...new Set(went())]).toEqual([420 + 180 + EDGE - ROOM - 90, 420 + 180 + EDGE - ROOM]);
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: noop } as never);
    slide.mockClear();
    await laid(r, 'consult-scroll', ROOM - 260); // Android's keyboard
    expect(slide).not.toHaveBeenCalled();
  });

  it('a person who scrolls on is left alone', async () => {
    const r = await render(<Question id="T3" from={{}} />);
    await laid(r, 'consult-scroll', ROOM);
    answersAt(420, 180);
    await tap('consult-option-yes')(r);
    await fireEvent(r.getByTestId('consult-scroll'), 'scrollBeginDrag', { nativeEvent: {} });
    slide.mockClear();
    await laid(r, 'consult-scroll', ROOM - 40);
    expect(slide).not.toHaveBeenCalled();
  });

  it('with Reduce Motion it comes without a slide', async () => {
    mockReduced = true;
    const r = await render(<Question id="P" from={{}} />);
    await laid(r, 'consult-scroll', ROOM);
    answersAt(420, 180);
    await tap('consult-screening-some')(r);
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

describe('the iPhone keyboard on every question with a text box', () => {
  const emit = (name: string, screenY: number, height: number) =>
    act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY, width: 390, height }, duration: 0, easing: 'keyboard' }); });

  it.each([['390 by 844', 844, 508], ['375 by 667', 667, 407]])('%s: the note and Continue end over it', async (_phone, height, keyboardTop) => {
    for (const [id, from] of [['T3', { T3: 'yes' }], ['P', { P7: 'yes' }], ['G2', { G2: ['other'] }], ['N2', { N2: ['other'] }]] as [string, Answers][]) {
      const r = await render(<AnalyticsExcluded><Question id={id} from={from} /></AnalyticsExcluded>);
      const page = r.getByTestId(`consult-screen-${id}`); // the keyboard view is the page itself
      const bottom = () => (StyleSheet.flatten(page.props.style) as { paddingBottom?: number }).paddingBottom ?? 0;
      // Its real start: the one part of a view that fills the screen area from the top, with no bar or band over it.
      expect(page.parent!.children).toHaveLength(1);
      expect(page.parent!.props.style).toEqual({ flex: 1 });
      await fireEvent(page, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height } }, persist: noop });
      await emit('keyboardWillShow', keyboardTop, height - keyboardTop);
      expect([id, height - bottom()]).toEqual([id, keyboardTop]);
      const parts = page.children as (typeof page)[];
      expect(parts.at(-1)!.props.testID).toBe('consult-footer');
      const inside = (el: typeof page | null): boolean => !!el && (el === page || inside(el.parent));
      expect([r.getByTestId(`consult-detail-text-${id === 'P' ? 'P7' : id}`), r.getByTestId('consult-continue')].map(inside)).toEqual([true, true]);
      await emit('keyboardWillHide', height, 0);
      expect(bottom()).toBe(0);
      await r.unmount();
    }
  });
});
