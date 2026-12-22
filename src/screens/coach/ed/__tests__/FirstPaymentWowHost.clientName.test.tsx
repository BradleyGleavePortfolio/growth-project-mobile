/**
 * CLIENT-NAME-M (t2, t3): the coach's first-payment celebration names the coach (FirstPaymentWowHost's coachName,
 * firstName else name). The server saves the email address as the name for a Google or Apple sign-up with no name,
 * and the part before the at sign for an adopted email sign-up. Neither is a name: the host keeps its own no-name
 * word, "Coach". A real name is unchanged. Harness: FirstPaymentWowHost.logout.btest.test.tsx's. Made-up addresses on a
 * reserved example domain.
 */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockGet = jest.fn();
let mockUser: Record<string, unknown> = {};
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...args: unknown[]) => mockGet(...args) },
}));
jest.mock('../../../../config/featureFlags', () => ({
  NOTIFICATIONS_MOCK_ENABLED: false,
  featureFlags: { romanFirstPaymentWow: true },
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../FirstPaymentWowScreen', () => {
  const R = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ coachName, testID }: { coachName: string; testID: string }) => R.createElement(Text, { testID }, coachName),
  };
});

import FirstPaymentWowHost from '../FirstPaymentWowHost';

const EMAIL = 'sam.carter@example.org';
let seq = 0;
const coachNameFor = async (user: Record<string, unknown>) => {
  seq += 1;
  mockUser = { id: `coach-name-${seq}`, email: EMAIL, ...user };
  const view = await render(<FirstPaymentWowHost>{null}</FirstPaymentWowHost>);
  await waitFor(() => expect(view.queryByTestId('first-payment-wow')).not.toBeNull());
  const name = view.getByTestId('first-payment-wow').props.children as string;
  await view.unmount();
  return name;
};

beforeEach(async () => {
  await AsyncStorage.clear();
  mockGet.mockReset();
  mockGet.mockResolvedValue({
    data: {
      items: [{
        id: 'first-payment', kind: 'first_payment', body: 'A payment has cleared.',
        payload: { amount: 4900, currency: 'usd', clientId: 'client-1' }, read_at: null, created_at: '2026-12-21T18:00:00.000Z',
      }],
      nextCursor: null,
    },
  });
});

describe('t2: the first-payment celebration never names the coach by an address', () => {
  it.each([
    ['the address', { name: EMAIL }],
    ['the part before the at sign', { name: 'sam.carter' }],
    ['the address in firstName', { firstName: EMAIL, name: EMAIL }],
    ['a relay address', { name: 'x7k2q9@privaterelay.example.org' }],
  ])('a saved name that is %s reads "Coach"', async (_l, user) => {
    expect(await coachNameFor(user)).toBe('Coach');
  });
});

describe('t3: a real name is unchanged', () => {
  it('firstName, else the saved name', async () => {
    expect(await coachNameFor({ firstName: 'Sam', name: 'Samuel Carter' })).toBe('Sam');
    expect(await coachNameFor({ name: 'Sam Carter' })).toBe('Sam Carter');
    expect(await coachNameFor({ name: '  ' })).toBe('Coach');
  });
});
