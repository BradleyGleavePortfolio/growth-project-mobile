/**
 * COACH-START-C-M: a new coach's setup pages wear the first-day look (C7 Style B, the green top of #DYN-E31). What a page
 * is made of, what a screen reader is told, and what a tap does. Places and sizes: coachFirstDayPhone.test.tsx.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1' }) }));
jest.mock('../../../../api/coachSetupApi', () => ({ coachSetupApi: { inviteLink: async () => ({ code: 'GP-RS7K2Q', url: 'https://example.com/join/GP-RS7K2Q' }) } }));
const mockTick = jest.fn();
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: () => mockTick(), softImpact: jest.fn(), mediumImpact: jest.fn() } }));
jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, coachRomanNoDailyLimit: true } };
});

import CoachConsultationFlow from '../CoachConsultationFlow';
import { STEP_COMPONENTS } from '../registry';
import KCAICredits from '../steps/KCAICredits';
import { draftKey } from '../../../../lib/coachConsultation/draft';
import type { CoachConsultApi } from '../../../../lib/coachConsultation/api';
import { lightTokens as sc, radius } from '../../../../theme/tokens';

type R = Awaited<ReturnType<typeof render>>;
type Host = ReturnType<R['getByTestId']>;
const FOREST = sc.surface.forestBand;
const FULL = { display_name: 'Jordan Reyes', clients_today: '1_10' };
const BUDGET = { period_end: '2026-11-01T00:00:00.000Z', base_displayed_cents: 12500, total_displayed_cents: 12500, used_displayed_cents: 0 };
const NEVER = () => new Promise<never>(() => undefined);

async function open(step: string, answers: object = FULL, over: Partial<CoachConsultApi> = {}, props: object = {}) {
  await AsyncStorage.setItem(draftKey('c1'), JSON.stringify({ v: 1, step, updatedAt: '2026-12-23T20:00:00.000Z', answers }));
  const api = { load: jest.fn(async () => null), saveDraft: jest.fn(async () => 'saved'), complete: jest.fn(async () => undefined), ...over } as unknown as CoachConsultApi;
  const r = await render(
    <CoachConsultationFlow userId="c1" user={{ name: 'Jordan Reyes' }} api={api} onComplete={jest.fn()} onSignOut={jest.fn()}
      steps={{ ...STEP_COMPONENTS, KC: KCAICredits }} credits={{ budget: BUDGET, packsSold: true } as never} {...props} />,
  );
  if (!over.load) await waitFor(() => expect(r.queryByTestId('coach-consult-loading')).toBeNull());
  return r;
}
const css = (el: Host) => (StyleSheet.flatten(el.props.style) ?? {}) as Record<string, unknown>;
const up = (el: Host): Host[] => (el.parent ? [el.parent, ...up(el.parent)] : []);
/** The colour that lies under a part: its own, or the nearest one round it. */
const ground = (el: Host) => [el, ...up(el)].map((n) => css(n).backgroundColor).find(Boolean);
/** Everything a screen reader stops at, in the order of the page. */
const spoken = (el: Host): string[] => {
  if (el.props.accessibilityElementsHidden) return [];
  if (el.props.accessibilityLabel) return [String(el.props.accessibilityLabel)];
  if (el.type === 'Text') return [el.children.filter((c) => typeof c === 'string').join('')];
  return el.children.flatMap((c) => (typeof c === 'string' ? [] : spoken(c)));
};
beforeEach(async () => { mockTick.mockClear(); await AsyncStorage.clear(); });

describe('the pages that are forest to every edge', () => {
  it('the welcome: light words, the gold rule, Roman in Inter, one cream button', async () => {
    const r = await open('K0');
    expect(css(r.getByTestId('coach-consult-K0')).backgroundColor).toBe(FOREST);
    expect(css(r.getByText('Your practice')).color).toBe(sc.textOnMastheadMuted);
    expect(css(r.getByTestId('coach-consult-K0-title')).color).toBe(sc.textOnAccent);
    expect(css(r.getByTestId('roman-line-text'))).toMatchObject({ color: sc.textOnAccent, fontSize: 16 });
    expect(css(r.getByTestId('coach-consult-K0-cta')).backgroundColor).toBe(sc.textOnAccent);
    expect(css(within(r.getByTestId('coach-consult-K0-cta')).getByText('Set up my practice')).color).toBe(FOREST);
    expect(r.queryByTestId('coach-consult-topbar-back')).toBeNull();
  });

  it('the wait and the save: a light spinner on the same green, the spoken words as before', async () => {
    const wait = await open('K1', FULL, { load: NEVER });
    expect(css(wait.getByTestId('coach-consult-loading')).backgroundColor).toBe(FOREST);
    expect(wait.getByLabelText('Loading your practice setup').props.color).toBe(sc.textOnAccent);
    await wait.unmount();
    // A registry without K8: completion then has a page of its own.
    const r = await open('K1', FULL, { complete: NEVER }, { steps: { K1: STEP_COMPONENTS.K1 } });
    await fireEvent.press(r.getByTestId('coach-consult-K1-cta'));
    expect(css(r.getByTestId('coach-consult-saving')).backgroundColor).toBe(FOREST);
    expect(r.getByLabelText('Saving your practice').props.color).toBe(sc.textOnAccent);
  });
});

describe('the frame of every step', () => {
  const STEPS = [['K1', 'coach-consult-K1'], ['K2', 'coach-consult-K2'], ['K3', 'coach-consult-K3'], ['K4', 'coach-consult-K4'], ['K5', 'coach-step-K5'], ['K6', 'coach-step-K6'], ['KC', 'coach-step-KC'], ['K8', 'coach-step-K8']];
  it.each(STEPS)('%s: the row and the serif title on one green, the page on sand, the names of the parts as before', async (step, id) => {
    const r = await open(step);
    const page = r.getByTestId(id);
    expect(css(page).backgroundColor).toBe(sc.bgPrimary);
    const title = r.getByRole('header');
    expect([ground(r.getByTestId('coach-consult-topbar')), ground(title)]).toEqual([FOREST, FOREST]);
    expect(css(title)).toMatchObject({ color: sc.textOnAccent, fontSize: 32 });
    expect(r.getByLabelText('Back')).toBe(r.getByTestId('coach-consult-topbar-back'));
    expect(css(r.getByTestId('coach-consult-topbar-back'))).toMatchObject({ width: 44, height: 44 });
    const bars = r.queryByTestId('coach-consult-progress');
    expect([!!bars, !!r.queryByTestId('coach-consult-finish-later')]).toEqual(step === 'K8' ? [false, false] : [true, true]);
    if (bars) {
      expect(bars.children).toHaveLength(5);
      const [one] = bars.children as Host[];
      expect(css(one)).toMatchObject({ height: 4, borderRadius: radius.chip });
      expect(css(one.children[0] as Host).backgroundColor).toBe(sc.textOnAccent);
      expect(css(within(r.getByTestId('coach-consult-finish-later')).getByText('Finish later')).color).toBe(sc.textOnAccent);
    }
  });

  it('a screen reader hears Back, Finish later, the bar, the label, the title and its line, then the page', async () => {
    const r = await open('K2');
    expect(spoken(r.getByTestId('coach-consult-K2')).slice(0, 7)).toEqual(
      ['Back', 'Finish later', 'Practice setup progress', 'Your practice · 2 of 5', 'What do you specialise in?', 'Choose up to five.', 'Fat loss']);
    expect(r.getByTestId('coach-consult-progress').props.accessibilityValue).toEqual({ min: 0, max: 5, now: 2, text: 'Step 2 of 5' });
    expect(ground(r.getByText('Choose up to five.'))).toBe(FOREST);
  });

  it('K8 while it completes: no Back, the row stays', async () => {
    const r = await open('K8', FULL, { complete: NEVER });
    await fireEvent.press(r.getByTestId('k8-show-me-around'));
    expect(r.queryByTestId('coach-consult-topbar-back')).toBeNull();
    expect(ground(r.getByTestId('coach-consult-topbar'))).toBe(FOREST);
  });
});

describe('answers and fields', () => {
  it('specialties are pills: forest with a check when chosen, five at most, a sixth tap gives nothing', async () => {
    const r = await open('K2');
    for (const v of ['strength', 'fat_loss', 'muscle', 'beginners', 'older']) await fireEvent.press(r.getByTestId(`coach-consult-K2-${v}`));
    expect(mockTick).toHaveBeenCalledTimes(5);
    expect(css(r.getByTestId('coach-consult-K2-strength'))).toMatchObject({ backgroundColor: sc.accent, borderRadius: radius.chip });
    const sixth = r.getByTestId('coach-consult-K2-sports');
    expect(sixth.props.accessibilityState).toMatchObject({ checked: false, disabled: true });
    expect([sixth, ...up(sixth)].some((n) => n.props.pointerEvents === 'none' || css(n).pointerEvents === 'none')).toBe(true);
    await fireEvent.press(sixth);
    expect(mockTick).toHaveBeenCalledTimes(5);
    await fireEvent.press(r.getByTestId('coach-consult-K2-older'));
    expect(sixth.props.accessibilityState).toMatchObject({ checked: false, disabled: false });
  });

  it.each([['K4', 'coach-consult-K4-close', 'Close guidance. Frequent check-ins'], ['K5', 'k5-own', 'I write my own']])('%s: full-width tiles, a tick, the chosen one forest', async (step, id, label) => {
    const r = await open(step);
    const row = r.getByTestId(id);
    expect([row.props.accessibilityRole, row.props.accessibilityLabel, css(row).minHeight, css(row).borderRadius]).toEqual(['radio', label, 64, radius.card]);
    await fireEvent.press(row);
    expect(mockTick).toHaveBeenCalledTimes(1);
    expect(css(r.getByTestId(id)).backgroundColor).toBe(sc.accent);
    expect(r.getByTestId(id).props.accessibilityState).toEqual({ selected: true, checked: true });
  });

  it('Your card: white field cards with the label inside, and the settings of each field as before', async () => {
    const r = await open('K1');
    const [name, business, bio] = ['name', 'business', 'bio'].map((k) => r.getByTestId(`coach-consult-K1-${k}`));
    for (const field of [name, business, bio]) {
      const card = field.parent as Host;
      expect(css(card)).toMatchObject({ backgroundColor: sc.bgSurface, borderRadius: radius.card });
      expect(within(card).getByText(String(field.props.accessibilityLabel))).toBeTruthy();
      expect(field.props.placeholder).toBeUndefined();
    }
    expect([name, business, bio].map((f) => [f.props.autoCapitalize, f.props.maxLength, !!f.props.multiline])).toEqual([['words', 80, false], ['words', 80, false], ['sentences', 280, true]]);
  });

  it("the AI credits step shows Roman's words on the forest card", async () => {
    const r = await open('KC');
    expect(ground(r.getByTestId('roman-line-text'))).toBe(FOREST);
    expect(r.getByLabelText('Roman says: Ask me as often as you like. Every conversation uses your AI credits.')).toBeTruthy();
  });
});

describe('the pause and the page that could not save', () => {
  it('the pause: the green top, Roman on a forest card, no Back', async () => {
    const r = await open('K1');
    await fireEvent.press(r.getByTestId('coach-consult-finish-later'));
    expect(ground(r.getByRole('header'))).toBe(FOREST);
    expect(r.getByRole('header').children).toEqual(['Your place is kept.']);
    expect(ground(r.getByTestId('roman-line-text'))).toBe(FOREST);
    expect(css(r.getByTestId('coach-consult-paused')).backgroundColor).toBe(sc.bgPrimary);
    expect(r.queryByTestId('coach-consult-topbar-back')).toBeNull();
    expect([r.getByTestId('coach-consult-resume'), r.getByTestId('coach-consult-paused-link')].map((b) => b.props.accessibilityLabel)).toEqual(['Continue setting up', 'Sign out']);
  });

  it('could not save: the green top, the sentence in a white card, and Back returns to the step', async () => {
    const r = await open('K8', FULL, { complete: jest.fn(async () => { throw Object.assign(new Error('x'), { response: { status: 429 } }); }) });
    await fireEvent.press(r.getByTestId('k8-show-me-around'));
    await waitFor(() => r.getByTestId('coach-consult-problem'));
    expect(ground(r.getByRole('header'))).toBe(FOREST);
    const words = r.getByText(/Your answers are kept on this phone\./);
    expect(css(words)).toMatchObject({ color: sc.textPrimary, fontSize: 16 });
    expect(css(words.parent as Host)).toMatchObject({ backgroundColor: sc.bgSurface, borderRadius: radius.card });
    await fireEvent.press(r.getByTestId('coach-consult-problem-link'));
    await act(async () => undefined);
    expect(r.getByTestId('coach-step-K8')).toBeTruthy();
  });
});
