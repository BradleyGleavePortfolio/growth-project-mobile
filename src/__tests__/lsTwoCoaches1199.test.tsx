/**
 * LS seat, round 1 on #1199: two coaches on one phone, with the real useCurrentUser (the phone reads who the coach is from
 * its own disk, a moment after a page opens) and the real sign-out and sign-in events. The answers are the server's
 * (growth-project-backend#1383, src/invite-codes/share-readiness.ts).
 */
import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';

jest.mock('../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
let mockWho: { id: string } | null = null;
let mockDisk: Promise<void> = Promise.resolve();
jest.mock('../lib/userCache', () => ({ readUserCache: async () => { const who = mockWho; await mockDisk; return who; } }));
const mockLink = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: () => mockLink() }, coachApi: {} }));

import { authEvents } from '../utils/authEvents';
import { lastShareWord, useShareStop } from '../lib/coachSetup/shareStop';

const says = (needs: boolean) => mockLink.mockImplementation(async () => ({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: needs } }));
const seen: string[] = [];
function Page() {
  const { state, link } = useShareStop(undefined);
  seen.push(state);
  return <Text testID="state">{`${state} ${link ? 'link' : 'none'}`}</Text>;
}
beforeEach(() => { seen.length = 0; mockDisk = Promise.resolve(); });

it('the first coach is stopped and signs out, the second one is ready: no answer goes from one to the other', async () => {
  mockWho = { id: 'coach-a' }; says(true);
  const view = await render(<Page />);
  await act(async () => undefined);
  expect(view.getByTestId('state')).toHaveTextContent('stop link');
  await act(async () => { authEvents.emit('logout'); });
  expect(view.getByTestId('state')).toHaveTextContent('checking none');
  mockWho = { id: 'coach-b' };
  let answer: (v: object) => void = () => undefined;
  mockLink.mockImplementation(() => new Promise((done) => { answer = done; }));
  await act(async () => { authEvents.emit('login'); });
  expect(view.getByTestId('state')).toHaveTextContent('checking none');
  await act(async () => { answer({ data: { code: 'TGP-OTHR234', url: 'https://app.example.test/join/TGP-OTHR234', share_needs_get_paid: false } }); });
  expect(view.getByTestId('state')).toHaveTextContent('open link');
  expect([lastShareWord('coach-a'), lastShareWord('coach-b')]).toEqual(['stop', 'open']);
});

it('the first coach is ready and signs out, the second one is not: the second never meets an open page', async () => {
  mockWho = { id: 'coach-c' }; says(false);
  const view = await render(<Page />);
  await act(async () => undefined);
  expect(view.getByTestId('state')).toHaveTextContent('open link');
  await act(async () => { authEvents.emit('logout'); });
  seen.length = 0;
  mockWho = { id: 'coach-d' }; says(true);
  await act(async () => { authEvents.emit('login'); });
  await act(async () => undefined);
  expect(view.getByTestId('state')).toHaveTextContent('stop link');
  expect(seen).not.toContain('open');
});

it('no signal: a coach who was stopped a moment ago opens the next page, and the read fails before the disk has told who it is', async () => {
  mockWho = { id: 'coach-e' }; says(true);
  const before = await render(<Page />);
  await act(async () => undefined);
  await before.unmount();
  seen.length = 0;
  let told: () => void = () => undefined;
  mockDisk = new Promise((done) => { told = done; });
  mockLink.mockImplementation(async () => { throw Object.assign(new Error('Network Error'), { isAxiosError: true }); });
  const view = await render(<Page />);
  await act(async () => undefined);
  await act(async () => { told(); });
  // Between the two it is open for as long as the disk takes: a failed read of a coach nobody knows yet (LS round 1, N).
  expect(view.getByTestId('state')).toHaveTextContent('stop none');
});
