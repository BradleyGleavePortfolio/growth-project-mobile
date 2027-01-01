/**
 * CONSULT-C-M: what has just come into sight takes no press for about 350 ms, so a second quick tap never lands on a
 * part its reader has not seen. A tap finds its target here as on a phone: what lies over a button takes the touch.
 */
import React, { useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import ConsultationFlow from '../ConsultationFlow';
import QuestionScreen from '../QuestionScreen';
import { SCREENS, screenById } from '../../../lib/consultation/definitions';
import { chapterProgress } from '../../../lib/consultation/engine';
import { answersBeforeSafety, fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, resetStores, RESULT, seedLocal } from '../../../lib/consultation/__fixtures__/flowHarness';
import type { Answers, ScreenDef } from '../../../lib/consultation/types';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'US' }] }));
jest.mock('../../../tutorial/tutorialStore', () => ({ startClientTutorial: () => true }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, consultTilesV2: true } };
});

type R = Awaited<ReturnType<typeof render>>;
type Host = ReturnType<R['getByTestId']>;
const TOO_SOON = [100, 200, 300, 340];
const noop = () => undefined;
const place = { top: 0, height: 0 };

beforeEach(async () => {
  Object.assign(place, { top: 0, height: 0 });
  await resetStores();
  (AccessibilityInfo.isScreenReaderEnabled as jest.Mock).mockResolvedValue(false);
  jest.spyOn(View.prototype as unknown as { measureLayout: (within: unknown, done: (x: number, y: number, w: number, h: number) => void) => void }, 'measureLayout')
    .mockImplementation((_within, done) => done(24, place.top, 312, place.height));
  jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => object }, 'getInnerViewRef').mockReturnValue({});
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(noop as never);
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

const isOver = (el: Host) => {
  const st = (StyleSheet.flatten(el.props.style) ?? {}) as Record<string, unknown>;
  return st.position === 'absolute' && [st.top, st.right, st.bottom, st.left].every((x) => x === 0) && el.props.pointerEvents !== 'none' && st.pointerEvents !== 'none';
};
/** What a phone does: the last thing drawn at the place of a touch takes it. */
const covered = (el: Host): boolean => {
  for (let n: Host = el; n.parent; n = n.parent) {
    const beside = n.parent.children.filter((c): c is Host => typeof c !== 'string');
    if (beside.slice(beside.indexOf(n) + 1).some(isOver)) return true;
  }
  return false;
};
const tap = async (r: R, id: string) => {
  const el = r.getByTestId(id);
  if (!covered(el)) await fireEvent.press(el);
};
const HIDDEN = { includeHiddenElements: true };
/** The page has stood for a while; from here on the clock is held. */
const stood = async (r: R, id: string) => {
  await waitFor(() => r.getByTestId(id));
  await waitFor(() => expect(r.queryAllByTestId('consult-settling', HIDDEN)).toHaveLength(0));
  jest.useFakeTimers();
};
const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

let onNext: jest.Mock;
let got: () => Answers;
function Question({ id, from }: { id: string; from: Answers }) {
  const [answers, setAnswers] = useState<Answers>(from);
  got = () => answers;
  const screen = screenById(id) as ScreenDef;
  return (
    <QuestionScreen screen={screen} answers={answers} progress={chapterProgress(id, answers)} ctx={{ firstName: 'Maya', coachName: 'Bradley', now: NOW }} now={NOW}
      onAnswer={(k, v) => setAnswers((a) => ({ ...a, [k]: v }))} onAnswers={(patch) => setAnswers((a) => ({ ...a, ...patch }))} onNext={onNext} onBack={noop} onFinishLater={noop} />
  );
}
/** A question that has stood for a while. `moves`: a small phone, where the answer to a press brings the page up. */
async function question(id: string, from: Answers, moves = false): Promise<R> {
  jest.useFakeTimers();
  onNext = jest.fn();
  const r = await render(<Question id={id} from={from} />);
  await fireEvent(r.getByTestId('consult-scroll'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 312, height: 466 } } });
  await later(1000);
  if (moves) Object.assign(place, { top: 420, height: 180 });
  return r;
}

describe('two quick taps on Yes', () => {
  it.each(TOO_SOON)('injuries, the page moves up: a second tap after %i ms chooses no area', async (ms) => {
    const r = await question('T3', {}, true);
    await tap(r, 'consult-option-yes');
    await later(ms);
    for (const at of ['consult-detail-chip-upper_back_neck', 'consult-detail-chip-knee', 'consult-option-no', 'consult-continue']) await tap(r, at);
    expect(got()).toEqual({ T3: 'yes' });
    expect(onNext).not.toHaveBeenCalled();
  });

  it.each(TOO_SOON)('injuries, the page stays: the areas that came take nothing after %i ms either', async (ms) => {
    const r = await question('T3', {});
    await tap(r, 'consult-option-yes');
    await later(ms);
    await tap(r, 'consult-detail-chip-knee');
    expect(got()).toEqual({ T3: 'yes' });
  });

  it('after 400 ms an area counts', async () => {
    for (const moves of [true, false]) {
      const r = await question('T3', {}, moves);
      await tap(r, 'consult-option-yes');
      await later(400);
      await tap(r, 'consult-detail-chip-knee');
      expect(got()).toEqual({ T3: 'yes', T3_areas: ['knee'] });
      await r.unmount();
    }
  });

  it('safety: "One or more apply" brings the list, and a tap meant for the page before ticks nothing until 350 ms', async () => {
    for (const ms of [...TOO_SOON, 400]) {
      const r = await question('P', {}, true);
      await tap(r, 'consult-screening-some');
      await later(ms);
      await tap(r, 'consult-tick-P4');
      expect([ms, got().P4]).toEqual([ms, ms === 400 ? 'yes' : null]);
      await r.unmount();
    }
  });
});

describe('an answer that moves on, and the last buttons', () => {
  const flow = async (over: Parameters<typeof makeApi>[0] = {}) => {
    const onFinished = jest.fn();
    const api = makeApi(over);
    const r = await render(<ConsultationFlow userId="u1" firstName="Maya" coachName="Bradley" api={api as never} onFinished={onFinished} now={() => NOW} />);
    return { r, onFinished };
  };
  const upTo = (last: string): Answers => {
    const a = fullAnswers();
    for (const k of ['S3', 'S3b', 'N1', 'N2', 'N3', 'N4', 'N5', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'C1']) if (k >= last || k > 'N') delete a[k];
    return a;
  };
  const tiles = (r: R) => r.getAllByRole('radio');
  /** The tile that stands third on whichever question is there. */
  const tapThird = async (r: R) => { const el = tiles(r)[2]; if (!covered(el)) await fireEvent.press(el); };
  const chosen = (r: R) => tiles(r).filter((x) => x.props.accessibilityState.selected).length;

  it.each(TOO_SOON)('where you train: a second tap after %i ms does not answer how you eat', async (ms) => {
    await seedLocal(upTo('S3'), 'S3');
    const { r } = await flow();
    await stood(r, 'consult-screen-S3');
    await tapThird(r);
    await later(ms);
    await tapThird(r);
    await later(2000);
    expect(r.getByTestId('consult-screen-N1')).toBeTruthy();
    expect(chosen(r)).toBe(0);
  });

  it('the health page: "None" is not reached by a second tap on the Continue before it, and never goes on by itself', async () => {
    for (const ms of [...TOO_SOON, 400]) {
      jest.useRealTimers();
      await resetStores();
      await seedLocal(answersBeforeSafety(), 'N5');
      const { r } = await flow();
      await stood(r, 'consult-screen-N5');
      await tap(r, 'consult-continue');
      expect(r.getByTestId('consult-screen-P')).toBeTruthy();
      await later(ms);
      await tap(r, 'consult-screening-none');
      await later(2000);
      expect(r.getByTestId('consult-screen-P')).toBeTruthy();
      expect([ms, chosen(r)]).toEqual([ms, ms === 400 ? 1 : 0]);
      await r.unmount();
    }
  });

  it('400 ms after the next question came, one tap answers it and moves on', async () => {
    await seedLocal(upTo('S3'), 'S3');
    const { r } = await flow();
    await stood(r, 'consult-screen-S3');
    await tapThird(r);
    await later(280);
    expect(r.getByTestId('consult-screen-N1')).toBeTruthy();
    await later(400);
    await tapThird(r);
    expect(chosen(r)).toBe(1);
    await later(280);
    expect(r.getByTestId('consult-screen-N2')).toBeTruthy();
  });

  /**
   * On a phone some milliseconds pass between the end of the step (280 ms) and the next page on the glass. A second tap
   * in that moment still lands on the old answer. It must not count for a page its reader has not seen.
   */
  it.each([
    ['G1', 'consult-option-muscle_gain', 'G2'],
    ['L1', 'consult-option-moderate', 'L2'],
    ['T3', 'consult-option-no', 'T4'],
    ['S1', 'consult-chip-4', 'S2'],
    ['N3', 'consult-chip-5', 'N4'],
    ['N4', 'consult-option-some', 'N5'],
  ])('%s: a second tap while the page changes does not leave the next question unseen', async (id, answer, next) => {
    const from = SCREENS.map((x) => x.id);
    const a = fullAnswers() as Record<string, unknown>;
    for (const k of Object.keys(a)) if (from.indexOf(k.split('_')[0]) >= from.indexOf(id)) delete a[k];
    await seedLocal(a as Answers, id);
    const { r } = await flow();
    await stood(r, `consult-screen-${id}`);
    const old = r.getByTestId(answer);
    const press = (old.props as { onClick: (e: object) => void }).onClick; // the old page's own button
    await tap(r, answer);
    await act(async () => { jest.advanceTimersByTime(280); press({}); }); // the step is over, the next page is not drawn yet
    expect(r.getByTestId(`consult-screen-${next}`)).toBeTruthy();
    await later(2000);
    expect(r.getByTestId(`consult-screen-${next}`)).toBeTruthy();
  });

  it('"Next: your plan": a second tap never presses "Show me around" before 350 ms; the plan stays', async () => {
    for (const ms of [...TOO_SOON, 400]) {
      jest.useRealTimers();
      const { r, onFinished } = await flow({ getState: jest.fn(async () => ({ completed: true, result: RESULT, answers: fullAnswers() })) });
      await stood(r, 'consult-macro-next');
      await tap(r, 'consult-macro-next');
      await later(ms);
      expect(r.getByTestId('plan-name')).toBeTruthy();
      await tap(r, 'consult-finish');
      expect([ms, onFinished.mock.calls.length]).toEqual([ms, ms === 400 ? 1 : 0]);
      await r.unmount();
    }
  });
});

describe('a fast person on a page that did not move', () => {
  it('three reasons one after another all count, also when "Up to three." comes', async () => {
    const r = await question('G2', {});
    for (const id of ['energy', 'strength', 'family']) { await tap(r, `consult-chip-${id}`); await later(80); }
    expect(got()).toEqual({ G2: ['energy', 'strength', 'family'] });
    expect(r.getByText('Up to three.')).toBeTruthy();
    await tap(r, 'consult-chip-strength');
    expect(got()).toEqual({ G2: ['energy', 'family'] });
  });

  it('Yes put right to No counts at once', async () => {
    const r = await question('T3', {});
    await tap(r, 'consult-option-yes');
    await later(120);
    await tap(r, 'consult-option-no');
    expect(got()).toEqual({ T3: 'no' });
  });

  it('when the page did move, what is now under the finger waits', async () => {
    const r = await question('G2', { G2: ['energy', 'strength'] }, true);
    await tap(r, 'consult-chip-family');
    await later(120);
    await tap(r, 'consult-chip-strength');
    expect(got()).toEqual({ G2: ['energy', 'strength', 'family'] });
    await later(280);
    await tap(r, 'consult-chip-strength');
    expect(got()).toEqual({ G2: ['energy', 'family'] });
  });
});

describe('who does not wait', () => {
  it('with a screen reader on, a press works at once, on the first page too', async () => {
    (AccessibilityInfo.isScreenReaderEnabled as jest.Mock).mockResolvedValue(true);
    jest.useFakeTimers();
    onNext = jest.fn();
    Object.assign(place, { top: 420, height: 180 });
    const r = await render(<Question id="T3" from={{}} />);
    await later(0);
    await tap(r, 'consult-option-yes');
    await later(0);
    await tap(r, 'consult-detail-chip-knee');
    await tap(r, 'consult-continue');
    expect(got()).toEqual({ T3: 'yes', T3_areas: ['knee'] });
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('a press without a touch (TalkBack, a keyboard) works at once', async () => {
    const r = await question('T3', {}, true);
    await fireEvent(r.getByTestId('consult-option-yes'), 'click', {});
    await fireEvent(r.getByTestId('consult-detail-chip-knee'), 'click', {});
    await fireEvent(r.getByTestId('consult-continue'), 'click', {});
    expect(got()).toEqual({ T3: 'yes', T3_areas: ['knee'] });
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('nothing looks or reads different while it waits, and the page still scrolls under the finger', async () => {
    jest.useFakeTimers();
    onNext = jest.fn();
    const r = await render(<Question id="T3" from={{}} />);
    await later(0);
    const over = r.getAllByTestId('consult-settling', HIDDEN);
    expect(over.length).toBeGreaterThan(0);
    for (const el of over) {
      expect(Object.keys(StyleSheet.flatten(el.props.style) as object).sort()).toEqual(['bottom', 'left', 'position', 'right', 'top']);
      expect(el.children).toHaveLength(0);
    }
    expect(r.queryAllByTestId('consult-settling')).toHaveLength(0); // no screen reader meets it
    for (const el of r.getAllByRole('radio')) expect(el.props.accessibilityState.disabled).toBeFalsy();
    // Over what the page scrolls, never over the scroll itself.
    const scroll = r.getByTestId('consult-scroll');
    expect(covered(scroll)).toBe(false);
    expect(covered(r.getByTestId('consult-back'))).toBe(false); // Back and Finish later stand still and answer as ever
    await later(400);
    expect(r.queryAllByTestId('consult-settling', HIDDEN)).toHaveLength(0);
  });
});
