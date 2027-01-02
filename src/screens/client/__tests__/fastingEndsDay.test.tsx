/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * REFINE-2-1, 3: a fast may end tomorrow, so its end says the day, as its start does: the phone's own day, here in New York.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react-native';
import FastingScreen from '../FastingScreen';
import { fastingApi } from '../../../services/api';

const mockUser = { id: 'client-1' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/usePhysicianOk', () => ({ usePhysicianOk: () => ({ known: true, waits: false, haveIt: jest.fn(), ask: jest.fn(async () => undefined) }) }));
jest.mock('../../../services/api', () => ({ fastingApi: { getHistory: jest.fn(), start: jest.fn(), end: jest.fn(), deleteFast: jest.fn() } }));
jest.mock('../../../utils/logger', () => ({ logger: { error: jest.fn() } }));
jest.mock('../../../utils/notifications', () => ({ scheduleFastingAlert: jest.fn(async () => null) }));

beforeEach(() => { jest.useFakeTimers({ doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] }); });
afterEach(() => { jest.useRealTimers(); });

it.each([
  ['24 hours, over midnight', '24:0', '2027-01-25T15:00:00Z', 'Started Monday, 10:00 am', 'Ends Tuesday, 10:00 am'],
  ['12 hours, over midnight in New York only', '12:12', '2027-01-26T02:30:00Z', 'Started Monday, 9:30 pm', 'Ends Tuesday, 9:30 am'],
  ['12 hours of one day in New York, two days in UTC', '12:12', '2027-01-25T14:00:00Z', 'Started Monday, 9:00 am', 'Ends Monday, 9:00 pm'],
])('%s', async (_name, protocol, start, started, ends) => {
  jest.setSystemTime(new Date(Date.parse(start) + 3_600_000));
  jest.mocked(fastingApi.getHistory).mockResolvedValue({ data: [{ id: 'run', protocol, start_time: start, end_time: null }] } as never);
  await render(<FastingScreen />);
  const side = within(await screen.findByTestId('fasting-side'));
  expect(side.getByText(started)).toBeTruthy();
  expect(side.getByText(ends)).toBeTruthy();
});
