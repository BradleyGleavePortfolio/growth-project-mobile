/**
 * COACH-WORDS-M (#203-E216): until Get paid is finished "Your personal link." has nothing to show, so a coach who is stopped goes
 * past it, forward and back, and the bar counts only the pages this coach meets. The real flow with its real pages; the server's
 * answer is `share_needs_get_paid` of GET /coaches/me/invite-link (growth-project-backend src/invite-codes/invite-codes.controller.ts).
 */
import React from 'react';
import { BackHandler, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockCoach = 'c0'; // another one in each case: the app keeps the last word on each coach
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: mockCoach, role: 'coach' }) }));
jest.mock('../../../../components/roman/RomanAvatar', () => () => null);
const mockLink = jest.fn();
const mockStatus = jest.fn();
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: (url: string) => (url === '/coach/connect/status' ? mockStatus() : mockLink()) } }));

import CoachConsultationFlow from '../CoachConsultationFlow';
import { STEP_COMPONENTS } from '../registry';
import KRMeetRoman from '../steps/KRMeetRoman';
import type { CoachStepProps } from '../types';
import { draftKey } from '../../../../lib/coachConsultation/draft';
import { featureFlags } from '../../../../config/featureFlags';

const link = (needs?: boolean) => ({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: needs } });
const member = () => Promise.reject(Object.assign(new Error('403'), { response: { status: 403, data: { code: 'sub_coach_billing_blocked' } } }));
let person = 0;
let back: () => boolean = () => false;
beforeEach(async () => {
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_n: string, run: () => boolean) => { back = run; return { remove: () => undefined }; }) as never);
  await AsyncStorage.clear();
  mockCoach = `c${(person += 1)}`;
  mockLink.mockReset().mockResolvedValue(link(true));
  mockStatus.mockReset().mockResolvedValue({ data: {} });
  jest.replaceProperty(featureFlags, 'coachTabsV2', true); // what the store build has: the coach lands on Home
});
afterEach(() => jest.restoreAllMocks());

async function talk(step: string, credits = false) {
  await AsyncStorage.setItem(draftKey(mockCoach), JSON.stringify({ v: 1, step, updatedAt: '2026-12-24T20:00:00.000Z', answers: { display_name: 'Jordan Reyes', clients_today: '1_10' } }));
  const api = { load: jest.fn().mockResolvedValue(null), saveDraft: jest.fn().mockResolvedValue('unavailable'), complete: jest.fn().mockResolvedValue(undefined) };
  const Credits = (p: CoachStepProps) => <><Text>{p.eyebrow}</Text><Text testID="credits" onPress={p.onNext}>credits</Text></>;
  const ui = await render(
    <CoachConsultationFlow userId={mockCoach} user={{ name: 'Jordan Reyes' }} api={api as never} onComplete={jest.fn()}
      steps={{ ...STEP_COMPONENTS, KR: KRMeetRoman, KC: Credits }} credits={credits ? ({ budget: { base_displayed_cents: 5000 }, packsSold: false } as never) : null} />,
  );
  await waitFor(() => expect(ui.queryByTestId('coach-consult-loading')).toBeNull());
  await act(async () => undefined);
  return ui;
}
type Ui = Awaited<ReturnType<typeof talk>>;
const bar = (ui: Ui) => ui.getByTestId('coach-consult-progress');
const segments = (ui: Ui) => (bar(ui).children as unknown[]).length;

it('stopped: from the page before straight to "Your practice is ready.", and Back to the page before, on a phone with its own Back too', async () => {
  const ui = await talk('K5');
  expect(ui.getByText('Your practice \u00b7 4 of 4')).toBeTruthy();
  expect(segments(ui)).toBe(4);
  expect(bar(ui).props.accessibilityValue).toMatchObject({ max: 4, now: 4, text: 'Step 4 of 4' });
  await fireEvent.press(ui.getByTestId('k5-own'));
  await waitFor(() => expect(ui.getByTestId('coach-step-K8')).toBeTruthy());
  expect(ui.queryByText('Your personal link.')).toBeNull();
  expect(ui.getByTestId('k8-link')).toHaveTextContent('Your linkFinish Get paid setup to share your link.');
  await fireEvent.press(ui.getByTestId('coach-consult-topbar-back'));
  expect(ui.getByTestId('coach-step-K5')).toBeTruthy();
  await fireEvent.press(ui.getByTestId('k5-skip'));
  await act(async () => { expect(back()).toBe(true); });
  expect(ui.getByTestId('coach-step-K5')).toBeTruthy();
});

it('stopped: every page before it counts to four', async () => {
  const ui = await talk('K1');
  expect(ui.getByText('Your practice \u00b7 1 of 4')).toBeTruthy();
});

it('stopped, with Roman and the page about AI credits: those are the fifth, so the count stays five', async () => {
  const ui = await talk('K5', true);
  expect(ui.getByText('Your practice \u00b7 4 of 5')).toBeTruthy();
  await fireEvent.press(ui.getByTestId('k5-own'));
  await waitFor(() => expect(ui.getByTestId('coach-step-KR')).toBeTruthy());
  expect(bar(ui).props.accessibilityValue).toMatchObject({ max: 5, now: 5, text: 'Step 5 of 5' });
  await fireEvent.press(ui.getByTestId('kr-continue'));
  await waitFor(() => expect(ui.getByTestId('credits')).toBeTruthy());
  expect(ui.getByText('Your practice \u00b7 5 of 5')).toBeTruthy();
});

it.each([
  ['not stopped', () => Promise.resolve(link(false))],
  ['the server left the word out', () => Promise.resolve(link())],
  ['the link did not load', () => Promise.reject(Object.assign(new Error('x'), { response: { status: 503, data: {} } }))],
  ['no answer yet', () => new Promise(() => undefined)],
])('%s: the talk as today', async (_name, answer) => {
  mockLink.mockImplementation(answer);
  const ui = await talk('K5');
  expect(ui.getByText('Your practice \u00b7 4 of 5')).toBeTruthy();
  expect(segments(ui)).toBe(5);
  await fireEvent.press(ui.getByTestId('k5-own'));
  await waitFor(() => expect(ui.getByTestId('coach-step-K6')).toBeTruthy());
  expect(ui.getByText('Your practice \u00b7 5 of 5')).toBeTruthy();
  await fireEvent.press(ui.getByTestId('k6-later'));
  await fireEvent.press(ui.getByTestId('coach-consult-topbar-back'));
  expect(ui.getByTestId('coach-step-K6')).toBeTruthy();
  expect(mockStatus).not.toHaveBeenCalled();
});

it('the answer comes while "Your personal link." still asks: on to the end, and Back goes past it', async () => {
  const waiting: Array<(v: object) => void> = [];
  mockLink.mockImplementation(() => new Promise((done) => { waiting.push(done); }));
  const ui = await talk('K6');
  expect(ui.getByTestId('k6-loading')).toBeTruthy();
  await act(async () => { waiting[waiting.length - 1](link(true)); }); // the page's own question is the first to be answered
  await waitFor(() => expect(ui.getByTestId('coach-step-K8')).toBeTruthy());
  await act(async () => { waiting.forEach((done) => done(link(true))); });
  await fireEvent.press(ui.getByTestId('coach-consult-topbar-back'));
  expect(ui.getByTestId('coach-step-K5')).toBeTruthy();
});

// LS N4 of growth-project-mobile#1220, the seat's own case (btest/LS-1220-r1, lsTalk1220).
it('the stop comes while the talk is put aside on "Your personal link.": nothing moves or completes by itself, and going on leads to the last page', async () => {
  const waiting: Array<(v: object) => void> = [];
  mockLink.mockImplementation(() => new Promise((done) => { waiting.push(done); }));
  const ui = await talk('K6');
  await fireEvent.press(ui.getByTestId('coach-consult-finish-later'));
  await act(async () => { waiting.forEach((done) => done(link(true))); });
  expect(ui.getByTestId('coach-consult-paused')).toBeTruthy();
  await fireEvent.press(ui.getByTestId('coach-consult-resume'));
  await waitFor(() => expect(ui.getByTestId('coach-step-K8')).toBeTruthy());
  expect(ui.queryByText('Your personal link.')).toBeNull();
});

it('no signal at the start, and the stop is read later: the page that says it is passed, there is no way into a circle', async () => {
  mockLink.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true }));
  const ui = await talk('K5');
  await fireEvent.press(ui.getByTestId('k5-own'));
  await waitFor(() => expect(ui.getByTestId('coach-step-K8')).toBeTruthy());
  await fireEvent.press(ui.getByTestId('coach-consult-topbar-back'));
  expect(ui.getByTestId('coach-step-K5')).toBeTruthy();
});

it('a member of a team: past the page too, and the last page speaks of codes', async () => {
  mockStatus.mockImplementation(member);
  const ui = await talk('K5');
  await fireEvent.press(ui.getByTestId('k5-own'));
  await waitFor(() => expect(ui.getByTestId('coach-step-K8')).toBeTruthy());
  expect(ui.getByTestId('k8-link')).toHaveTextContent('Your linkInvite clients with a code instead.');
  expect(ui.getByText('Next is Home.')).toBeTruthy();
  expect(ui.queryByText(/Get paid/)).toBeNull();
});
