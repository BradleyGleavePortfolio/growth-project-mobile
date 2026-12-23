/**
 * COACH-START-C-M part 14: a second quick tap never skips a step of the coach's setup unseen. For 350 ms after a page
 * came, its own part and its foot take no press. A tap finds its target here as on a phone (consultSettles.test.tsx).
 */
import React from 'react';
import { AccessibilityInfo, Alert, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../../../config/importAvailability', () => ({ IMPORT_FROM_OTHER_APPS_READY: true }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1' }) }));
jest.mock('../../../../api/coachSetupApi', () => ({ coachSetupApi: { inviteLink: async () => ({ code: 'GP-RS7K2Q', url: 'https://example.com/join/GP-RS7K2Q' }) } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));

import CoachConsultationFlow from '../CoachConsultationFlow';
import { STEP_COMPONENTS } from '../registry';
import KCAICredits from '../steps/KCAICredits';
import { draftKey } from '../../../../lib/coachConsultation/draft';

type R = Awaited<ReturnType<typeof render>>;
type Host = ReturnType<R['getByTestId']>;
const TOO_SOON = [100, 200, 340];
const BUDGET = { period_end: '2026-11-01T00:00:00.000Z', base_displayed_cents: 12500, total_displayed_cents: 12500, used_displayed_cents: 0 };
const KC = { steps: { ...STEP_COMPONENTS, KC: KCAICredits }, credits: { budget: BUDGET, packsSold: true } as never };
const HIDDEN = { includeHiddenElements: true };

beforeEach(async () => {
  await AsyncStorage.clear();
  (AccessibilityInfo.isScreenReaderEnabled as jest.Mock).mockResolvedValue(false);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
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
const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

const saved = jest.fn(async () => 'saved' as const);
const complete = jest.fn(async (): Promise<void> => undefined);
/** The step `from` as it has stood for a while, then a first tap on `press`; the clock is held from there on. */
async function after(from: string, press: string[], props: object = KC): Promise<R> {
  await AsyncStorage.setItem(draftKey('c1'), JSON.stringify({ v: 1, step: from, updatedAt: '2026-12-23T20:00:00.000Z', answers: { display_name: 'Jordan Reyes', clients_today: '1_10' } }));
  const r = await render(<CoachConsultationFlow userId="c1" user={null} importOn onSignOut={jest.fn()} onComplete={jest.fn()} api={{ load: async () => null, saveDraft: saved, complete }} {...props} />);
  await waitFor(() => expect(r.queryByTestId('coach-consult-loading')).toBeNull());
  await waitFor(() => expect(r.queryAllByTestId('consult-settling', HIDDEN)).toHaveLength(0));
  jest.useFakeTimers();
  for (const id of press) { await tap(r, id); await later(press.length > 1 ? 400 : 0); }
  if (/K[345]/.test(from) && !/skip/.test(press[0])) await later(280); // a single choice moves on by itself
  return r;
}
const NO_KC = { steps: STEP_COMPONENTS };
/** From a step, what is tapped, the page that comes, and what stands on it; the last of these moves on when it is seen. */
const PAIRS: [string, string, string, string[], object?][] = [
  ['K0', 'coach-consult-K0-cta', 'coach-consult-K1', ['coach-consult-K1-cta']],
  ['K1', 'coach-consult-K1-cta', 'coach-consult-K2', ['coach-consult-K2-strength', 'coach-consult-K2-cta', 'coach-consult-K2-skip']],
  ['K2', 'coach-consult-K2-skip', 'coach-consult-K3', ['coach-consult-K3-none', 'coach-consult-K3-26_50']],
  ['K3', 'coach-consult-K3-1_10', 'coach-consult-K4', ['coach-consult-K4-close', 'coach-consult-K4-skip']],
  ['K4', 'coach-consult-K4-close', 'coach-step-K5', ['k5-own', 'k5-skip']],
  ['K4', 'coach-consult-K4-skip', 'coach-step-K5', ['k5-own', 'k5-skip']],
  ['K5', 'k5-skip', 'coach-step-K6', ['k6-copy', 'k6-later']],
  ['K6', 'k6-later', 'coach-step-K7', ['k7-show-me', 'k7-later']],
  ['K7', 'k7-show-me', 'coach-step-KC', ['kc-continue']],
  ['K7', 'k7-later', 'coach-step-K8', ['k8-show-me-around'], NO_KC],
  ['KC', 'kc-continue', 'coach-step-K8', ['k8-show-me-around']],
  ['K1', 'coach-consult-finish-later', 'coach-consult-paused', ['coach-consult-paused-link', 'coach-consult-resume']],
];

describe.each(PAIRS)('%s, a tap on %s: on %s', (from, press, page, there, props) => {
  it('a second quick tap chooses nothing and moves nothing on', async () => {
    for (const ms of TOO_SOON) {
      complete.mockClear();
      const r = await after(from, [press], props);
      expect(r.getByTestId(page)).toBeTruthy();
      await later(ms);
      const sent = saved.mock.calls.length;
      for (const id of there) await tap(r, id);
      await later(1000);
      expect([ms, !!r.queryByTestId(page), complete.mock.calls.length, saved.mock.calls.length - sent, (Alert.alert as jest.Mock).mock.calls.length]).toEqual([ms, true, 0, 0, 0]);
      expect([...r.queryAllByRole('radio'), ...r.queryAllByRole('checkbox')].filter((c) => c.props.accessibilityState.checked && c.props.testID !== 'coach-consult-K3-1_10')).toEqual([]);
      await r.unmount();
      jest.useRealTimers();
    }
  });

  it('after 400 ms the tap counts, and nothing looked switched off before', async () => {
    complete.mockClear();
    const r = await after(from, [press], props);
    const last = r.getByTestId(there[there.length - 1]);
    expect(last.props.accessibilityState?.disabled ?? false).toBe(false);
    await later(400);
    await tap(r, there[there.length - 1]);
    await later(1000);
    expect(page === 'coach-step-K8' ? complete.mock.calls.length === 1 : r.queryByTestId(page) === null).toBe(true);
  });
});

it('the page that could not save: two quick taps on Try again send once and leave the page as it is', async () => {
  complete.mockRejectedValue(Object.assign(new Error('x'), { response: { status: 429 } }));
  const r = await after('K8', ['k8-show-me-around']);
  expect(r.getByTestId('coach-consult-problem')).toBeTruthy();
  complete.mockClear();
  await tap(r, 'coach-consult-retry');
  await tap(r, 'coach-consult-problem-link');
  expect([complete.mock.calls.length, !!r.queryByTestId('coach-consult-problem')]).toEqual([0, true]);
  await later(400);
  await tap(r, 'coach-consult-retry');
  await later(100);
  await tap(r, 'coach-consult-retry');
  await tap(r, 'coach-consult-problem-link');
  expect([complete.mock.calls.length, !!r.queryByTestId('coach-consult-problem')]).toEqual([1, true]);
  complete.mockResolvedValue(undefined);
});

it('with a screen reader the next step takes a press at once', async () => {
  (AccessibilityInfo.isScreenReaderEnabled as jest.Mock).mockResolvedValue(true);
  const r = await after('K0', ['coach-consult-K0-cta']);
  await tap(r, 'coach-consult-K1-cta');
  expect(r.queryByTestId('coach-consult-K2')).toBeTruthy();
});
