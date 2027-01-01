/**
 * SIGN-OUT (owner, 12-31, on a Samsung: "the logout button is gone"): on coach Settings, You, client Settings and Profile
 * the way out is a full-width button with its sign, the last thing on the page to press. Laid out by the phone's own
 * layout engine (testSupport/phoneScreen.ts) over a tab bar, on a phone 320 wide with text at 200 percent too. The
 * question after the tap is the page's own (services/authActions stands in for nothing but the sign-out itself).
 */
import React from 'react';
import { Alert, Dimensions, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import api from '../../services/api';
import { signOut } from '../../services/authActions';
import { allAnswered } from '../../testSupport/answers';
import { onPhone, type Part, type Placed } from '../../testSupport/phoneScreen';
import CoachSettings from '../../screens/coach/SettingsScreen';
import ProfileScreen from '../../screens/client/ProfileScreen';
import ClientSettings from '../../screens/client/SettingsScreen';
import YouScreen from '../../screens/client/YouScreen';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, size }: { name: string; size: number }) => require('react').createElement(require('react-native').View, { testID: `icon-${name}`, style: { width: size, height: size } }),
}));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => undefined, addListener: () => () => undefined };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useIsFocused: () => true, useNavigation: () => mockNav,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useAIBudget', () => ({ useAIBudget: () => ({ isError: true }) }));
jest.mock('../../hooks/useCalendar', () => ({ useBookingOptions: () => ({ isError: false }) }));
jest.mock('../../hooks/useBiometricGate', () => ({ isBiometricSupportedOnDevice: async () => true, getBiometricOptIn: async () => false }));
// Jest has no workout database: here it answers that no finished workout waits.
jest.mock('../../offline/sync/sync-engine', () => ({ ...jest.requireActual('../../offline/sync/sync-engine'), countQueuedWorkouts: async () => 0 }));
jest.mock('../../services/authActions', () => ({ ...jest.requireActual('../../services/authActions'), signOut: jest.fn(async () => undefined) }));

jest.setTimeout(300000);
const PAGES: [string, string, () => React.ReactElement, string | null][] = [
  ['coach Settings', 'coach', () => <CoachSettings />, 'TGP Fitness v1.0.0'],
  ['coach Settings', 'owner', () => <CoachSettings />, 'TGP Fitness v1.0.0'],
  ['coach Settings', 'sub_coach', () => <CoachSettings />, 'TGP Fitness v1.0.0'],
  ['You', 'student', () => <YouScreen />, 'TGP Fitness v1.0.0'],
  ['client Settings', 'student', () => <ClientSettings navigation={mockNav as never} />, 'TGP Fitness v1.0.0'],
  ['Profile', 'student', () => <ProfileScreen />, null],
];
const realWindow = Dimensions.get('window');
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((done) => { setImmediate(done); }); });
async function open(page: () => React.ReactElement, [width, height, top, bottom]: number[] = [412, 915, 24, 24], fontScale = 1) {
  const phone = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const insets = { top, bottom, left: 0, right: 0 };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider initialMetrics={{ insets, frame: { x: 0, y: 0, width, height } }}>
        <View style={{ height }}>
          <View style={{ flex: 1 }}>{page()}</View>
          {/* ClientNavigator's bar: 64 over the phone's own; it stands under the page, never on it. */}
          <View testID="tab-bar" style={{ height: 64 + bottom }} />
        </View>
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
  await settle();
  await allAnswered(client);
  return () => onPhone([screen.toJSON() as unknown as Part].flat(), { width, height, fontScale, insets });
}
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const inside = (part: Part): Part[] => [part, ...(part.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : inside(c)))];
const controls = (all: Placed[]) => all.filter(({ part }) => /^(button|link|switch|radio)$/.test(String(part.props.accessibilityRole ?? '')));
const [right, foot] = [(p: Placed) => p.x + p.width, (p: Placed) => p.y + p.height];

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.spyOn(api, 'get').mockImplementation((async () => ({ data: {} })) as never);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => { Dimensions.set({ window: realWindow }); jest.restoreAllMocks(); });

const PHONES = [[[412, 915, 24, 24], 1], [[320, 568, 20, 0], 2]] as const;
it.each(PAGES.flatMap((p) => PHONES.map((g) => [...p, ...g] as const)))('%s for %s: Sign out is a whole button with its sign, the last to press (%#)', async (_, role, page, version, glass, text) => {
  mockUser = { id: 'u1', role, name: 'Marcus Bell', email: 'marcus@example.org' };
  const all = (await open(page, [...glass], text))();
  const out = controls(all).at(-1)!;
  expect([out.part.props.accessibilityLabel, out.part.props.accessibilityRole]).toEqual(['Sign out', 'button']);
  expect(controls(all).filter((p) => p.part.props.accessibilityLabel === 'Sign out')).toHaveLength(1);
  // The whole width of the page's column, an edge of its own, 48 high or more.
  expect([out.x, right(out)]).toEqual([24, glass[0] - 24]);
  expect(out.height).toBeGreaterThanOrEqual(48);
  const edge = Object.assign({}, ...[out.part.props.style].flat(9).filter(Boolean)) as { borderWidth?: number };
  expect(edge.borderWidth).toBe(1);
  expect(inside(out.part).some((p) => p.props.testID === 'icon-log-out-outline')).toBe(true);
  // Its words are whole: inside the button, on one line.
  const words = all.find((p) => p.part.type === 'Text' && said(p.part) === 'Sign out' && inside(out.part).includes(p.part))!;
  expect([words.x >= out.x, right(words) <= right(out), words.y >= out.y, foot(words) <= foot(out), words.height < 40]).toEqual([true, true, true, true, true]);
  // Above the version line, never next to the deletion: a card of other rows stands between them.
  if (version) expect(all.find((p) => said(p.part) === version && p.part.type === 'Text')!.y).toBeGreaterThanOrEqual(foot(out));
  const last = controls(all).at(-2)!;
  expect(String(last.part.props.accessibilityLabel)).not.toMatch(/^Delete/);
  // Scrolled to its end the page shows all of it: the area ends over the tab bar, and the button ends over the page's end.
  const bar = all.find((p) => p.part.props.testID === 'tab-bar')!;
  const area = all.find((p) => /ScrollView/.test(p.part.type))!;
  expect(foot(area)).toBeLessThanOrEqual(bar.y);
  const ends = all.filter((p) => inside(area.part).includes(p.part)).map(foot);
  expect(Math.max(...ends) - foot(out)).toBeGreaterThanOrEqual(24);
});

it.each(PAGES)('%s for %s: the question still comes, also while the account is still loading', async (_, role, page) => {
  for (const user of [{ id: 'u1', role, name: 'Marcus Bell', email: 'marcus@example.org' }, null]) {
    jest.mocked(Alert.alert).mockClear();
    jest.mocked(signOut).mockClear();
    mockUser = user;
    await open(page);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    const [title, words, buttons] = jest.mocked(Alert.alert).mock.calls[0];
    expect([title, words, buttons?.map((b) => b.text)]).toEqual(['Sign out', 'Are you sure you want to sign out?', ['Cancel', 'Sign out']]);
    expect(signOut).not.toHaveBeenCalled();
    await act(async () => { buttons?.[1].onPress?.(); });
    expect(signOut).toHaveBeenCalledTimes(1);
    await screen.unmount();
  }
});
