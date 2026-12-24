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
      steps={{ ...STEP_COMPONENTS, KC: Credits }} credits={credits ? ({ budget: { base_displayed_cents: 5000 }, packsSold: false } as never) : null} />,
  );
  await waitFor(() => expect(ui.queryByTestId('coach-consult-loading')).toBeNull());
  await act(async () => undefined);
  return ui;
}
type Ui = Awaited<ReturnType<typeof talk>>;
const bar = (ui: Ui) => ui.getByTestId('coach-consult-progress');
const segments = (ui: Ui) => (bar(ui).children as unknown[]).length;

/** LS lens, round 1 of growth-project-mobile#1220. */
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
it('a saved place on "Your personal link." of a coach who is stopped: the last page, once, and not the end of the talk', async () => {
  const ui = await talk('K6');
  await waitFor(() => expect(ui.getByTestId('coach-step-K8')).toBeTruthy());
  await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
  expect(ui.getByTestId('coach-step-K8')).toBeTruthy();
  expect(ui.getByText('Open Home')).toBeTruthy();
});
it('a coach who is stopped comes back to the last page of the talk: it names Home and Get paid', async () => {
  const waiting: Array<(v: object) => void> = [];
  mockLink.mockResolvedValueOnce(link(true)).mockImplementation(() => new Promise((done) => { waiting.push(done); }));
  const ui = await talk('K8');
  await waitFor(() => expect(ui.getByText('Next is Home. Finish Get paid there to bring in your first client.')).toBeTruthy());
});
it('a page before the stop is known, then the stop: the count changes and no page is left', async () => {
  const waiting: Array<(v: object) => void> = [];
  mockLink.mockImplementation(() => new Promise((done) => { waiting.push(done); }));
  const ui = await talk('K3');
  expect(ui.getByText('Your practice \u00b7 3 of 5')).toBeTruthy();
  await act(async () => { waiting.forEach((done) => done(link(true))); });
  expect(ui.getByText('Your practice \u00b7 3 of 4')).toBeTruthy();
  expect(ui.getByTestId('coach-consult-K3')).toBeTruthy();
});
