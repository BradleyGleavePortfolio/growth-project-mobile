/** LO attack (throwaway): the coach's bad day on Home's sheet, one after the other. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) } }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => {
  const insets = { top: 47, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: jest.requireActual('react').createContext(insets) };
});
const mockGrant = jest.fn();
jest.mock('../api/coachAiConsentApi', () => ({ coachAiConsentApi: { grant: () => mockGrant(), decline: jest.fn(async () => ({ kind: 'ok' })) } }));
import { HomeSheet, type DraftAsk } from '../screens/coach/home-v11/DraftSheets';
import * as server from '../testSupport/romanAnswers';

const ASK: DraftAsk = { clientName: 'Jordan Ellis', about: 'About Jordan.', request: { capability: 'draft.coach_message', subject_user_id: 'c1', message: 'x' } as DraftAsk['request'] };
const written = { data: { enabled: true, provider: 'anthropic', reply: 'Proud of you.', approval: { required: true, draft_id: 'dr-1' } } };
const net = NetInfo as unknown as { __setState: (s: object) => void };
const signal = (on: boolean) => act(async () => { net.__setState({ isConnected: on, isInternetReachable: on }); });
const onSent = jest.fn();
type V = Awaited<ReturnType<typeof render>>;
const press = (v: V, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
const open = async (ask = ASK) => { const v = await render(<HomeSheet list={null} ask={ask} onCloseList={jest.fn()} onCloseAsk={jest.fn()} onSent={onSent} />); await act(async () => undefined); return v; };
const standing = (v: V) => ['home-draft-ask', 'home-draft-send', 'home-draft-close', 'draft-refusal-turn-on', 'draft-refusal-retry'].filter((id) => v.queryByTestId(id));
beforeEach(() => {
  jest.clearAllMocks();
  mockPost.mockReset().mockResolvedValue(written);
  mockPatch.mockReset().mockResolvedValue({ data: { status: 'approved' } });
  mockGrant.mockResolvedValue({ kind: 'ok', status: { granted: true } });
  net.__setState({ isConnected: true, isInternetReachable: true });
});

it('LO1 Roman off, then the client\'s switch, then no credits: each its own reason, never a button that cannot work', async () => {
  mockPost.mockReset().mockRejectedValueOnce(server.coachRomanOff()).mockRejectedValueOnce(server.clientSwitchOff());
  const v = await open();
  await press(v, 'home-draft-ask');
  expect(standing(v)).toEqual(['home-draft-close', 'draft-refusal-turn-on']);
  await press(v, 'draft-refusal-turn-on');
  await press(v, 'draft-refusal-coach-sheet-allow');
  await waitFor(() => expect(v.getByText('AI help is off for this client')).toBeTruthy());
  expect([standing(v), !!v.queryByText('Roman is off'), !!v.queryByTestId('draft-refusal-coach-sheet')]).toEqual([['home-draft-close'], false, false]);
  const w = await open();
  mockPost.mockReset().mockRejectedValueOnce(server.coachRomanOff()).mockRejectedValueOnce(server.creditsUsedUp());
  await press(w, 'home-draft-ask');
  await press(w, 'draft-refusal-turn-on');
  await press(w, 'draft-refusal-coach-sheet-allow');
  await waitFor(() => expect(w.getByText(/AI credits for this month are used up/)).toBeTruthy());
  expect(standing(w)).toEqual(['home-draft-close']);
});

it('LO2 the grant itself is lost: the consent sheet stays with its own words, nothing is asked of Roman', async () => {
  mockPost.mockReset().mockRejectedValueOnce(server.coachRomanOff());
  mockGrant.mockResolvedValue({ kind: 'network' });
  const v = await open();
  await press(v, 'home-draft-ask');
  await press(v, 'draft-refusal-turn-on');
  await press(v, 'draft-refusal-coach-sheet-allow');
  expect([!!v.queryByTestId('draft-refusal-coach-sheet-failed'), mockPost.mock.calls.length]).toEqual([true, 1]);
  await press(v, 'draft-refusal-coach-sheet-close');
  expect(standing(v)).toEqual(['home-draft-close', 'draft-refusal-turn-on']);
});

it('LO3 lost three times, then the server takes it: four calls for one draft id, Sent once', async () => {
  const v = await open();
  await press(v, 'home-draft-ask');
  mockPatch.mockReset().mockRejectedValueOnce(server.noAnswer('ECONNABORTED')).mockRejectedValueOnce(server.raceInFlight()).mockRejectedValueOnce(server.notFound()).mockRejectedValueOnce(server.alreadyApproved());
  for (let i = 0; i < 3; i++) { await press(v, 'home-draft-send'); expect(v.getByText(/may have sent this already/)).toBeTruthy(); expect(v.queryByText(/Nothing was sent|Not sent/)).toBeNull(); }
  await press(v, 'home-draft-send');
  expect([!!v.getByText('Sent to Jordan'), onSent.mock.calls.length, new Set(mockPatch.mock.calls.map(([u]) => u)).size, mockPatch.mock.calls.length]).toEqual([true, 1, 1, 4]);
});

it('LO4 the same answer that nothing was filed: Home says cannot and offers Try again (the check-in sheet offers none)', async () => {
  mockPost.mockReset().mockResolvedValue({ data: { enabled: false, provider: 'stub', reply: 'x', approval: { required: true, draft_id: null } } });
  const v = await open();
  await press(v, 'home-draft-ask');
  expect([!!v.getByText("Roman can't write this right now. Nothing was sent."), standing(v), !!v.queryByText('Try again')]).toEqual([true, ['home-draft-ask', 'home-draft-close'], true]);
});

it('LO5 no signal while a refusal stands, and while Roman writes: nothing is asked by itself on reconnect', async () => {
  let fail!: (e: unknown) => void;
  mockPost.mockReset().mockReturnValueOnce(new Promise((_r, no) => { fail = no; }));
  const v = await open();
  await press(v, 'home-draft-ask');
  await signal(false);
  await act(async () => fail(server.noAnswer()));
  expect(v.getByText("Roman couldn't write this. Nothing was sent. Try again in a moment.")).toBeTruthy();
  await signal(true);
  expect(mockPost).toHaveBeenCalledTimes(1);
});
