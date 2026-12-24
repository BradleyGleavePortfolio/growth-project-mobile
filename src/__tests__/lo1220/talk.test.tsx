/** LO 1220 r1: the sign-up talk while the server's word on Get paid changes under the coach. */
import React from 'react';
import { AppState, BackHandler, Share } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockCoach = 'lo0';
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: mockCoach, role: 'coach' }) }));
jest.mock('../../components/roman/RomanAvatar', () => () => null);
const mockLink = jest.fn();
const mockStatus = jest.fn();
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: (url: string) => (url === '/coach/connect/status' ? mockStatus() : mockLink()) } }));
import CoachConsultationFlow from '../../screens/coach/consultation/CoachConsultationFlow';
import { draftKey } from '../../lib/coachConsultation/draft';
import { featureFlags } from '../../config/featureFlags';

const link = (needs?: boolean) => ({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: needs } });
let n = 0;
let front: Array<(s: string) => void> = [];
beforeEach(async () => {
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((() => ({ remove: () => undefined })) as never);
  front = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_n: string, run: (s: string) => void) => { front.push(run); return { remove: () => { front = front.filter((f) => f !== run); } }; }) as never);
  await AsyncStorage.clear();
  mockCoach = `lo${(n += 1)}`;
  mockLink.mockReset(); mockStatus.mockReset().mockResolvedValue({ data: {} });
  jest.replaceProperty(featureFlags, 'coachTabsV2', true);
});
afterEach(() => jest.restoreAllMocks());
const foreground = () => act(async () => { [...front].forEach((run) => run('active')); });
async function talk(step: string) {
  await AsyncStorage.setItem(draftKey(mockCoach), JSON.stringify({ v: 1, step, updatedAt: '2026-12-24T20:00:00.000Z', answers: { display_name: 'Jordan Reyes', clients_today: '1_10' } }));
  const api = { load: jest.fn().mockResolvedValue(null), saveDraft: jest.fn().mockResolvedValue('unavailable'), complete: jest.fn().mockResolvedValue(undefined) };
  const done = jest.fn();
  const ui = await render(<CoachConsultationFlow userId={mockCoach} user={{ name: 'Jordan Reyes' }} api={api as never} onComplete={done} />);
  await waitFor(() => expect(ui.queryByTestId('coach-consult-loading')).toBeNull());
  await act(async () => undefined);
  return { ui, api, done };
}

it('the last page follows the word both ways, and Back leads where the talk of that word leads', async () => {
  mockLink.mockResolvedValue(link(true));
  const { ui, api } = await talk('K8');
  expect(ui.getByText('Next is Home. Finish Get paid there to bring in your first client.')).toBeTruthy();
  mockLink.mockResolvedValue(link(false));
  await foreground();
  expect(ui.getByText('Next is Home. Share your link there to bring in your first client.')).toBeTruthy();
  expect(ui.getByTestId('k8-link')).toHaveTextContent('Your linkYour link is ready to share.');
  await fireEvent.press(ui.getByTestId('coach-consult-topbar-back'));
  expect(ui.getByTestId('coach-step-K6')).toBeTruthy();
  expect(ui.getByText('Your practice \u00b7 5 of 5')).toBeTruthy();
  mockLink.mockResolvedValue(link(true));
  await foreground();
  expect(ui.getByTestId('coach-step-K8')).toBeTruthy();
  expect(api.complete).not.toHaveBeenCalled();
});

it('the word comes while the talk is put aside on K6: Continue does not lead onto the empty page', async () => {
  let say: Array<(v: object) => void> = [];
  mockLink.mockImplementation(() => new Promise((r) => { say.push(r); }));
  const { ui } = await talk('K6');
  await fireEvent.press(ui.getByTestId('coach-consult-finish-later'));
  await act(async () => { say.forEach((r) => r(link(true))); say = []; });
  mockLink.mockResolvedValue(link(true));
  await fireEvent.press(ui.getByTestId('coach-consult-resume'));
  await waitFor(() => expect(ui.getByTestId('coach-step-K8')).toBeTruthy());
  expect(ui.queryByText('Your personal link.')).toBeNull();
});

it('the link is shared and the word turns in the same moment: the talk goes one page on, and finishes once', async () => {
  mockLink.mockResolvedValue(link(false));
  const { ui, api, done } = await talk('K6');
  let shared: (v: object) => void = () => undefined;
  jest.spyOn(Share, 'share').mockImplementation(() => new Promise((r) => { shared = r as never; }));
  await fireEvent.press(ui.getByTestId('k6-share'));
  mockLink.mockResolvedValue(link(true));
  await act(async () => { front.forEach((run) => run('active')); shared({ action: Share.sharedAction }); });
  await waitFor(() => expect(ui.getByTestId('coach-step-K8')).toBeTruthy());
  expect(api.complete).not.toHaveBeenCalled();
  await act(async () => { const b = ui.getByTestId('k8-show-me-around'); void fireEvent.press(b); void fireEvent.press(b); });
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  expect(api.complete).toHaveBeenCalledTimes(1);
});
