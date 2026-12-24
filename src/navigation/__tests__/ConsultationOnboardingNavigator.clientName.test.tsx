/**
 * CLIENT-NAME-M (t2, t3): the client's setup questions greet the client by first name (ConsultationFlow's firstName:
 * "Good morning, Jo." and "Prepared for Jo"). The server saves the email address as the name for a Google or Apple
 * sign-up with no name, and the part before the at sign for an adopted email sign-up. Neither is a name: the flow gets
 * no first name and keeps its own words ("Good morning." and no "Prepared for"). A real name is unchanged.
 * Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { render } from '@testing-library/react-native';

let mockUser: Record<string, unknown> | null = null;
const mockFlow = jest.fn((_p: Record<string, unknown>) => null);
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../lib/userCache', () => ({ patchUserCache: jest.fn() }));
jest.mock('../../screens/consultation/ConsultationFlow', () => ({ __esModule: true, default: (p: Record<string, unknown>) => mockFlow(p) }));
jest.mock('../../screens/settings/DeleteAccountScreen', () => ({ __esModule: true, default: function Screen() { return null; } }));
jest.mock('../../screens/settings/DataExportScreen', () => ({ __esModule: true, default: function Screen() { return null; } }));

import ConsultationOnboardingNavigator from '../ConsultationOnboardingNavigator';

const EMAIL = 'jo.lee@example.org';
const firstNameFor = async (user: Record<string, unknown>) => {
  mockUser = { id: 'u1', email: EMAIL, coach_id: 'k1', ...user };
  mockFlow.mockClear();
  await render(<NavigationContainer><ConsultationOnboardingNavigator /></NavigationContainer>);
  return mockFlow.mock.calls[mockFlow.mock.calls.length - 1][0].firstName;
};

describe('t2: the setup questions never greet the client by an address', () => {
  it.each([
    ['the address', { name: EMAIL }],
    ['the part before the at sign', { name: 'jo.lee' }],
    ['the address in firstName', { firstName: EMAIL, name: EMAIL }],
    ['a relay address', { name: 'x7k2q9@privaterelay.example.org' }],
  ])('a saved name that is %s gives no first name', async (_l, user) => {
    expect(await firstNameFor(user)).toBeNull();
  });
});

describe('t3: a real name is unchanged', () => {
  it('names the first word, or firstName when the phone holds one', async () => {
    expect(await firstNameFor({ name: 'Jo Lee' })).toBe('Jo');
    expect(await firstNameFor({ firstName: ' Jo ', name: 'Joanna Lee' })).toBe('Jo');
    expect(await firstNameFor({ name: '  ' })).toBeNull();
  });
});
