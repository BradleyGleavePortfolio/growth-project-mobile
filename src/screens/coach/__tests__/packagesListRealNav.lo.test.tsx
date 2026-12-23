/** Review seat LO, round 2 of growth-project-mobile#1169: a coach on a weak line, in the real tabs and stack. */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn() }));
const mockList = jest.fn();
jest.mock('../../../api/packagesApi', () => ({ coachPackagesApi: { list: () => mockList() } }));
import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';

const NO_SIGNAL = 'The service could not be reached. Check your connection and try again.';
const pack = (title: string) => ({ id: title, title, status: 'active', priceCents: 14900, currency: 'usd', billingInterval: 'monthly', intervalCount: 1, subscriberCount: 2, monthlyRevenueCents: 29800 });
const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Under = () => <Text>under</Text>;
const Edit = () => <Text>the editor</Text>;
const Pages = () => (
  <Stack.Navigator screenOptions={{ headerShown: false, animation: 'none' }}>
    <Stack.Screen name="Under" component={Under} />
    <Stack.Screen name="CoachPackagesList" component={CoachPackagesListScreen as never} />
    <Stack.Screen name="CoachPackageEdit" component={Edit} />
  </Stack.Navigator>
);
let reads: { ok: (titles: string[]) => Promise<void>; lose: () => Promise<void> }[] = [];
beforeEach(() => {
  reads = [];
  mockList.mockReset().mockImplementation(() => new Promise((ok, no) => {
    reads.push({ ok: (t) => act(async () => { ok({ data: t.map(pack) }); }), lose: () => act(async () => { no(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })); }) });
  }));
});
const go = (name: string, params?: object) => act(async () => { nav.navigate(name, params); });
const App = ({ coach }: { coach: string }) => (
  <SafeAreaProvider key={coach} initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
    <NavigationContainer ref={nav}>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Settings" component={Pages} />
        <Tab.Screen name="Elsewhere" component={Under} />
      </Tab.Navigator>
    </NavigationContainer>
  </SafeAreaProvider>
);

it('a weak line, then none, then a good one', async () => {
  const view = await render(<App coach="a" />);
  await go('Settings', { screen: 'CoachPackagesList' });
  console.log(`LO-TABLE reads at the opening: ${reads.length}`);
  expect(reads).toHaveLength(2);
  await reads[0].ok(['Twelve weeks']);
  await reads[1].lose();
  expect(view.getByText('Twelve weeks')).toBeTruthy();
  expect(view.getByText(NO_SIGNAL)).toBeTruthy();
  expect(view.queryByLabelText('Try again')).toBeNull();
  // Into the package and back, without a signal.
  await fireEvent.press(view.getByLabelText('Edit Twelve weeks'));
  expect(nav.getCurrentRoute()?.name).toBe('CoachPackageEdit');
  await act(async () => { nav.goBack(); });
  expect(reads).toHaveLength(3);
  expect(view.getByText('Twelve weeks')).toBeTruthy();
  await reads[2].lose();
  expect(view.getByText('Twelve weeks')).toBeTruthy();
  expect(view.getByText(NO_SIGNAL)).toBeTruthy();
  // Another tab and back, the signal is there again.
  await go('Elsewhere');
  await go('Settings');
  expect(reads).toHaveLength(4);
  await reads[3].ok(['Twelve weeks', 'Meal plan']);
  expect(view.getByText('Meal plan')).toBeTruthy();
  expect(view.queryByText(NO_SIGNAL)).toBeNull();
});

it('both reads lost, another tab, back, still nothing, back again with a signal: never "No packages yet"', async () => {
  const view = await render(<App coach="a" />);
  await go('Settings', { screen: 'CoachPackagesList' });
  await reads[1].lose();
  await reads[0].lose();
  const never = () => expect(view.queryByText('No packages yet')).toBeNull();
  expect(view.getByLabelText('Try again')).toBeTruthy();
  never();
  await go('Elsewhere');
  await go('Settings');
  never();
  expect(view.getByRole('progressbar')).toBeTruthy();
  await reads[2].lose();
  expect(view.getByLabelText('Try again')).toBeTruthy();
  never();
  await go('Elsewhere');
  await go('Settings');
  await reads[3].ok(['Twelve weeks']);
  expect(view.getByText('Twelve weeks')).toBeTruthy();
  never();
});

it('another coach on the same phone while the reads of the first run: nothing of the first is shown', async () => {
  const view = await render(<App coach="a" />);
  await go('Settings', { screen: 'CoachPackagesList' });
  const old = reads;
  reads = [];
  await view.rerender(<App coach="b" />);
  await go('Settings', { screen: 'CoachPackagesList' });
  await old[0].ok(['Of the first coach']);
  await old[1].ok(['Of the first coach']);
  expect(view.queryByText('Of the first coach')).toBeNull();
  expect(view.getByRole('progressbar')).toBeTruthy();
  await reads[0].ok([]);
  await reads[1].ok([]);
  expect(view.getByText('No packages yet')).toBeTruthy();
});
