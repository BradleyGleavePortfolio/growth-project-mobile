/**
 * Review LS round 3 of growth-project-mobile#1144: a coach joined with a code on Home, who is not the client's coach any more.
 * The server has said so on this page; the next read fails. The account is the real one (useCurrentUser over the real user
 * cache), which still holds that coach, because nothing on the phone hears of it. The page must not name the coach again.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import TrustCenterScreen from '../../TrustCenterScreen';
import { readCoachSharing } from '../../../api/coachSharingApi';
import { clearUserCache, patchUserCache, setUserCache } from '../../../lib/userCache';
import { authEvents } from '../../../utils/authEvents';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => { throw new Error('off'); }), post: jest.fn() } }));
jest.mock('../../../api/coachSharingApi', () => ({ readCoachSharing: jest.fn() }));

const COACH = /^Your coach — everything you log/;
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 10)); });
const focus = new Set<() => void>();
const navigation = { goBack: jest.fn(), navigate: jest.fn(), getState: () => ({ type: 'stack' }), getParent: () => undefined, addListener: (_: string, cb: () => void) => { focus.add(cb); return () => focus.delete(cb); } };
const back = async (read: object) => {
  jest.mocked(readCoachSharing).mockResolvedValue(read as never);
  await act(async () => { focus.forEach((cb) => cb()); });
  await settle();
};
const NONE = { kind: 'no_coach' }; const FAILED = { kind: 'error' }; const OURS = { kind: 'ok', state: { coachId: 'c' } };
const open = async (coach_id: string, read: object) => {
  focus.clear();
  await clearUserCache();
  await setUserCache({ id: 'u', email: 'alex@example.com', role: 'student', coach_id });
  jest.mocked(readCoachSharing).mockResolvedValue(read as never);
  const ui = await render(<TrustCenterScreen navigation={navigation as never} />);
  await settle();
  return ui;
};
const joinOnHome = () => act(async () => { await patchUserCache({ coach_id: 'c' }); }); // CoachCodeSheet.tsx:190

it('green at d4ca117b, red at 78ccdece: joined on Home, named, left, the server says none, then a read fails: the coach is not named again', async () => {
  const ui = await open('', NONE);
  await joinOnHome();
  await back(OURS); expect(ui.getByText(COACH)).toBeTruthy();
  await back(NONE); expect(ui.queryByText(COACH)).toBeNull();
  await back(FAILED);
  expect(ui.queryByText(COACH)).toBeNull();
});

it('red at both heads: the same for a coach who was there when the page was opened', async () => {
  const ui = await open('c', OURS);
  await back(NONE); expect(ui.queryByText(COACH)).toBeNull();
  await back(FAILED);
  expect(ui.queryByText(COACH)).toBeNull();
});

it('control: joined on Home, and the read on the way back fails: the coach is named', async () => {
  const ui = await open('', NONE);
  await joinOnHome();
  await back(FAILED);
  expect(ui.getByText(COACH)).toBeTruthy();
});

it('control: left one coach, joined another on Home, the read fails: a coach is named', async () => {
  const ui = await open('c', OURS);
  await back(NONE);
  await act(async () => { await patchUserCache({ coach_id: 'd' }); });
  await back(FAILED);
  expect(ui.getByText(COACH)).toBeTruthy();
});

describe('two people on one phone, the page still open', () => {
  const sam = (coach_id: string) => act(async () => { await setUserCache({ id: 'v', email: 'sam@example.com', role: 'student', coach_id }); });
  const told = async (what: 'login' | 'logout') => { await act(async () => { authEvents.emit(what); }); await settle(); };

  it('the account is changed underneath and nobody has said so yet: the coach of the next person is not named to the first', async () => {
    const ui = await open('', NONE);
    await sam('d'); await back(FAILED);
    expect(ui.queryByText(COACH)).toBeNull();
  });
  it('signed out: a failed read names nobody, and nothing is read', async () => {
    const ui = await open('', NONE);
    await joinOnHome(); await act(clearUserCache); await told('logout');
    jest.mocked(readCoachSharing).mockClear(); await back(FAILED);
    expect(readCoachSharing).not.toHaveBeenCalled(); expect(ui.queryByText(COACH)).toBeNull();
  });
  it('the first person had a coach, the next has none and has no signal: no coach is named', async () => {
    const ui = await open('c', OURS); expect(ui.getByText(COACH)).toBeTruthy();
    await act(clearUserCache); await told('logout');
    jest.mocked(readCoachSharing).mockResolvedValue(FAILED as never);
    await sam(''); await told('login');
    expect(ui.queryByText(COACH)).toBeNull();
  });
  it('the first person had none, the next has a coach and has no signal: a coach is named', async () => {
    const ui = await open('', NONE);
    await act(clearUserCache); await told('logout');
    jest.mocked(readCoachSharing).mockResolvedValue(FAILED as never);
    await sam('d'); await told('login');
    expect(ui.getByText(COACH)).toBeTruthy();
  });
});
