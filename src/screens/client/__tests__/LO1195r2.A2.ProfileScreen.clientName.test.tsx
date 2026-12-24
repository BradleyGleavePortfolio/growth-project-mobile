/**
 * CLIENT-NAME-M (t1, t2, t3): the client's Profile draws the client's own saved name (the initial, the h1 and the Name
 * row, profileDisplay buildProfileRows), and the coach's saved name in the sharing line (GET /v1/clients/me/coach). The server saves the email address as the name for a Google or Apple sign-up
 * with no name, and the part before the at sign for an adopted email sign-up. Neither is a name: Profile keeps its own
 * words, "No name set", and no initial; the address shows only as the email. A coach saved under an address is "your
 * coach" in the sharing line. A real name is unchanged. Mounted with
 * the mocks of ProfileScreen.savedValues.test.tsx. Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

const mockFocus = jest.fn<void, [() => void | (() => void)]>();
const mockApiGet = jest.fn(async (_u: string): Promise<{ data: unknown }> => ({ data: null }));
let mockUser: CurrentUser;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: (callback: () => void | (() => void)) => mockFocus(callback),
}));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: (u: string) => mockApiGet(u) }, profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../api/macrosApi', () => ({ macrosApi: { currentForSelf: jest.fn(async () => ({ data: null })) } }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../../../utils/logger', () => ({ logger: { warn: jest.fn() } }));
jest.mock('../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/community/MilestoneCabinet', () => () => null);
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: require('../../../constants/colors').default,
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('../../../components/HapticPressable', () => {
  const React = require('react'), { View } = require('react-native');
  return { __esModule: true, default: ({ intent: _i, ...props }: import('../../../components/HapticPressable').HapticPressableProps) =>
    React.createElement(View, props) };
});

import ProfileScreen from '../ProfileScreen_A2';
import { buildProfileRows } from '../profileDisplay';

const EMAIL = 'jo.lee@example.org';
const show = async (name: string, coach?: string) => {
  mockUser = { id: 'client', name, email: EMAIL, profile: {}, ...(coach ? { coach_id: 'k1' } : {}) };
  mockApiGet.mockImplementation(async (u: string) => ({
    data: u === '/v1/clients/me/coach' ? { id: 'k1', name: coach }
      : u.startsWith('/consent/me') ? { coach_id: 'k1', owner_access: false, consents: [{ scope: 'fitness.workouts', granted: true }, { scope: 'fitness.food_macros', granted: true }] }
      : null,
  }));
  const view = await render(<ProfileScreen />);
  await act(async () => { for (const [cb] of mockFocus.mock.calls.slice(-2)) cb(); });
  return view;
};
const nameRow = (name: string) => buildProfileRows({ name, email: EMAIL }, {}).find((r) => r.label === 'Name');

beforeEach(() => jest.clearAllMocks());

describe('t2: Profile never draws an address as the client\'s name', () => {
  it.each([EMAIL, 'jo.lee', 'x7k2q9@privaterelay.example.org'])('a saved name "%s": "No name set" and no initial', async (name) => {
    const view = await show(name);
    expect(view.getAllByText('No name set')).toHaveLength(2); // the h1 and the Name row
    expect(view.getAllByText(EMAIL)).toHaveLength(2); // the email under the name and the Email row only
    expect(view.queryByText(/^[JX]$/, { includeHiddenElements: true })).toBeNull();
    expect(view.queryByText('jo.lee')).toBeNull();
    expect(view.queryByText(/x7k2q9/)).toBeNull();
  });

  it.each([EMAIL, 'jo.lee'])('profileDisplay: the Name row for "%s" is missing', (name) => {
    expect(nameRow(name)).toEqual({ label: 'Name', value: 'No name set', missing: true });
  });
});

describe('t1: the sharing line never names a coach address', () => {
  it.each(['coach.sam@example.org', 'x7k2q9@privaterelay.example.org'])('a coach saved as "%s" is "your coach"', async (coach) => {
    const view = await show('Jo Lee', coach);
    expect(await view.findByText('Workouts and meals are shared with your coach.')).toBeTruthy();
    expect(view.queryByText(/coach\.sam|x7k2q9/)).toBeNull();
  });

  it('t3: a real coach name is unchanged', async () => {
    const view = await show('Jo Lee', 'Sam Carter');
    expect(await view.findByText('Workouts and meals are shared with Sam Carter.')).toBeTruthy();
  });
});

describe('t3: a real name is unchanged', () => {
  it('the h1, the Name row and the initial', async () => {
    const view = await show('Jo Lee');
    expect(view.getAllByText('Jo Lee')).toHaveLength(2);
    expect(view.getByText('J', { includeHiddenElements: true })).toBeTruthy();
    expect(view.queryByText('No name set')).toBeNull();
    expect(nameRow('Jo Lee')).toEqual({ label: 'Name', value: 'Jo Lee', missing: false });
    expect(nameRow('')).toEqual({ label: 'Name', value: 'No name set', missing: true });
  });
});
