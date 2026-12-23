/**
 * Review LS round 2 of growth-project-mobile#1144: Trust & Privacy stays open under its tab, a coach is joined in the app, and
 * the read on the way back fails. The page must name the coach by the account's own link (DECISION 7982339198, point 6).
 * Here the account is the real one: useCurrentUser over the real user cache, as the two ways to join leave it.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import TrustCenterScreen from '../../TrustCenterScreen';
import { readCoachSharing } from '../../../api/coachSharingApi';
import { patchUserCache, clearUserCache } from '../../../lib/userCache';
import { authEvents } from '../../../utils/authEvents';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => { throw new Error('off'); }), post: jest.fn() } }));
jest.mock('../../../api/coachSharingApi', () => ({ readCoachSharing: jest.fn() }));

const COACH = /^Your coach — everything you log/;
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 15)); });
const focus = new Set<() => void>();
const navigation = { goBack: jest.fn(), navigate: jest.fn(), getState: () => ({ type: 'stack' }), getParent: () => undefined, addListener: (_: string, cb: () => void) => { focus.add(cb); return () => focus.delete(cb); } };

const openWithoutACoach = async () => {
  await clearUserCache();
  await patchUserCache({ id: 'u', email: 'alex@example.com', role: 'student' });
  jest.mocked(readCoachSharing).mockResolvedValue({ kind: 'no_coach' } as never);
  const ui = await render(<TrustCenterScreen navigation={navigation as never} />);
  await settle();
  expect(ui.queryByText(COACH)).toBeNull();
  jest.mocked(readCoachSharing).mockResolvedValue({ kind: 'error' } as never);
  return ui;
};
const back = async () => { await act(async () => { focus.forEach((cb) => cb()); }); await settle(); };

beforeEach(() => { focus.clear(); });

it('joined with a code under Settings (the account is told to everybody): the coach is named when the read fails', async () => {
  const ui = await openWithoutACoach();
  await act(async () => { await patchUserCache({ coach_id: 'c' }); authEvents.emit('login'); }); // AddCoachCodeScreen
  await back();
  expect(ui.getByText(COACH)).toBeTruthy();
});

it('joined with a code on Home or in Messages (only the cached account changes): the coach is named when the read fails', async () => {
  const ui = await openWithoutACoach();
  await act(async () => { await patchUserCache({ coach_id: 'c' }); }); // CoachCodeSheet, joinPackage, useServerCoachRefresh
  await back();
  expect(ui.getByText(COACH)).toBeTruthy();
});

it('the same page opened new after such a join names the coach when the read fails', async () => {
  const first = await openWithoutACoach();
  await first.unmount();
  await act(async () => { await patchUserCache({ coach_id: 'c' }); });
  const ui = await render(<TrustCenterScreen navigation={navigation as never} />);
  await settle();
  expect(ui.getByText(COACH)).toBeTruthy();
});
