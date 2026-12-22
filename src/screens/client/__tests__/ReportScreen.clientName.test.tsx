/**
 * CLIENT-NAME-M (t2, t3): the Weekly report's cover draws the client's own saved name (firstName, else name). The
 * server saves the email address as the name for a Google or Apple sign-up with no name, and the part before the at
 * sign for an adopted email sign-up. Neither is a name: the cover keeps its no-name drawing, an empty name line, as for
 * a client with no saved name. A real name is unchanged. Harness: ReportScreen.weighInNull.refine972.test.tsx's.
 * Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { logApi, weightApi } from '../../../services/api';
import ReportScreen from '../ReportScreen';
import { featureFlags } from '../../../config/featureFlags';

jest.replaceProperty(featureFlags, 'clientProgressV2', false);

let mockUser: Record<string, unknown> = {};
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../../constants/colors').default, semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../api/macrosApi', () => ({ macrosApi: { currentForSelf: async () => ({ data: null }) } }));
jest.mock('../../../services/api', () => ({
  logApi: { getDaily: jest.fn() },
  weightApi: { getHistory: jest.fn() },
}));

const EMAIL = 'jo.lee@example.org';
const navigation = { goBack: jest.fn() as () => void } as NavigationProp<ParamListBase>;
const show = async (user: Record<string, unknown>) => {
  mockUser = { id: 'u1', email: EMAIL, profile: {}, ...user };
  const s = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <ReportScreen navigation={navigation} />
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(weightApi.getHistory).toHaveBeenCalled());
  return s;
};
// The cover's name line: the Text right after "Weekly progress report".
const coverName = (s: Awaited<ReturnType<typeof show>>) => {
  const sub = s.getByText('Weekly progress report');
  const siblings = (sub.parent?.children ?? []).filter((c): c is NonNullable<typeof sub> => typeof c !== 'string');
  const line = siblings[siblings.indexOf(sub) + 1];
  return [line?.props.children].flat().filter((c) => c !== null && c !== undefined && c !== false).join('');
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [] } } as Awaited<ReturnType<typeof logApi.getDaily>>);
  jest.mocked(weightApi.getHistory).mockResolvedValue({ data: { logs: [] } } as never);
});

describe('t2: the report cover never draws an address as the client\'s name', () => {
  it.each([
    ['the address', { name: EMAIL }],
    ['the part before the at sign', { name: 'jo.lee' }],
    ['the address in firstName', { firstName: EMAIL, name: EMAIL }],
    ['a relay address', { name: 'x7k2q9@privaterelay.example.org' }],
  ])('a saved name that is %s leaves the name line empty', async (_l, user) => {
    const s = await show(user);
    expect(coverName(s)).toBe('');
    expect(s.queryByText(/jo\.lee|x7k2q9/)).toBeNull();
  });
});

describe('t3: a real name is unchanged', () => {
  it('firstName, else the saved name', async () => {
    expect(coverName(await show({ firstName: 'Jo', name: 'Joanna Lee' }))).toBe('Jo');
    expect(coverName(await show({ name: 'Jo Lee' }))).toBe('Jo Lee');
  });
});
