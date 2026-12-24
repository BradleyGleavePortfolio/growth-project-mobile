/**
 * @jest-environment ./src/__tests__/helpers/profileDateZones.cjs
 *
 * LS seat, round 1 of growth-project-mobile#1228: the 16th birthday in every zone of the United States, against the server's own
 * count (growth-project-backend src/macros/macro-calculator.ts ageInYears, src/auth/client-age.ts:26-28).
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockUpdate = jest.fn();
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ authApi: { me: jest.fn() }, profileApi: { update: (body: unknown) => mockUpdate(body) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import EditProfileScreen from '../EditProfileScreen';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

const setZone = (globalThis as unknown as { setZone: (zone: string) => void }).setZone;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const at = (now: Date) => jest.useFakeTimers({ now, doNotFake: ['setTimeout', 'setImmediate', 'clearTimeout', 'clearImmediate', 'setInterval', 'clearInterval', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
const serverTakes = (dob: string, now: Date) => {
  const born = new Date(dob);
  let age = now.getUTCFullYear() - born.getUTCFullYear();
  const m = now.getUTCMonth() - born.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < born.getUTCDate())) age -= 1;
  return age >= 16;
};
beforeEach(async () => { mockUpdate.mockReset().mockResolvedValue({}); await clearUserCache(); });
afterEach(() => { jest.useRealTimers(); setZone('UTC'); });

const ZONES = ['America/Puerto_Rico', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'Pacific/Guam'];
const CLOCKS = ['2027-02-28T12:00:00', '2027-02-28T19:30:00', '2027-02-28T23:59:00', '2027-03-01T00:01:00', '2027-03-01T12:00:00', '2027-03-01T23:59:00'];
it.each(ZONES)('AGE1 %s: Save takes a date exactly when the server does, and whoever has turned 16 there is taken on that day', async (zone) => {
  setZone(zone);
  const off: string[] = [];
  for (const clock of CLOCKS) for (const dob of ['2011-02-28', '2011-03-01', '2011-03-02', '2012-02-29']) {
    const now = new Date(clock);
    at(now);
    mockUpdate.mockClear();
    await setUserCache({ id: 'client-1', email: 'client@example.test', profile: SIGNED_UP } as unknown as CurrentUser);
    const view = await render(<EditProfileScreen />);
    await settle();
    await fireEvent.changeText(screen.getByLabelText('Date of birth'), dob);
    await fireEvent.press(screen.getByLabelText('Save profile'));
    await settle();
    const taken = mockUpdate.mock.calls.length === 1;
    if (taken !== serverTakes(dob, now)) off.push(`${clock} ${dob}: taken ${taken}`);
    if (zone.startsWith('America') || zone.endsWith('Honolulu')) if (dob <= `${Number(clock.slice(0, 4)) - 16}${clock.slice(4, 10)}` && !taken) off.push(`${clock} ${dob}: 16 there, refused`);
    await view.unmount();
    jest.useRealTimers();
  }
  expect(off).toEqual([]);
});
