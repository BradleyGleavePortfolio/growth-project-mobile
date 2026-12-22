/**
 * CLIENT-NAME-M (t2, t3): the You tab's masthead draws the client's own saved name (the name, its initial and the
 * Edit button's spoken name). The server saves the email address as the name for a Google or Apple sign-up with no
 * name, and the part before the at sign for an adopted email sign-up. Neither is a name: You keeps its own no-name
 * drawing (no name line, the person icon, "Edit"). A real name is unchanged. Mounted with the mocks of
 * YouScreen.c9s1.test.tsx. Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
  useFocusEffect: jest.fn(),
}));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: new Proxy({}, { get: () => false }) }));
jest.mock('../../../config/healthConnect', () => ({ isAndroidHealthConnectEnabled: () => false }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }),
}));
jest.mock('../../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../../components/tutorial/TutorialTarget', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../../utils/haptics', () => ({ warningTap: jest.fn() }));
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => true }));
jest.mock('../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: [] }) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: null })) } }));
jest.mock('../../../lib/packagePayment', () => ({
  ...jest.requireActual('../../../lib/packagePayment'),
  listClientPlans: async () => [],
}));
jest.mock('../../../services/queryClient', () => {
  const { QueryClient } = jest.requireActual('@tanstack/react-query');
  return { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) };
});
jest.mock('../../../services/authActions', () => ({ prepareSignOutConfirm: jest.fn(), signOut: jest.fn() }));
jest.mock('../../../components/coachless/CoachCodeSheet', () => () => null);

import YouScreen from '../YouScreen';
import { queryClient as client } from '../../../services/queryClient';

const EMAIL = 'jo.lee@example.org';
const show = (name: string) => {
  mockUser = { id: 'u1', email: EMAIL, name, role: 'student' };
  client.clear();
  return render(<QueryClientProvider client={client}><YouScreen /></QueryClientProvider>);
};

describe('t2: You never draws an address as the client\'s name', () => {
  it.each([EMAIL, 'jo.lee', 'x7k2q9@privaterelay.example.org'])('a saved name "%s": no name line, the person icon, "Edit"', async (name) => {
    const view = await show(name);
    expect(view.getByTestId('you-edit').props.accessibilityLabel).toBe('Edit');
    expect(view.getByTestId('icon-person-outline', { includeHiddenElements: true })).toBeTruthy();
    expect(view.queryByText(/jo\.lee|x7k2q9/, { includeHiddenElements: true })).toBeNull();
    expect(view.queryByText(/^[JX]$/, { includeHiddenElements: true })).toBeNull();
  });
});

describe('t3: a real name is unchanged', () => {
  it('the name, its initial and "Jo Lee, Edit"', async () => {
    const view = await show('Jo Lee');
    expect(view.getByText('Jo Lee')).toBeTruthy();
    expect(view.getByText('J', { includeHiddenElements: true })).toBeTruthy();
    expect(view.getByTestId('you-edit').props.accessibilityLabel).toBe('Jo Lee, Edit');
  });
});
