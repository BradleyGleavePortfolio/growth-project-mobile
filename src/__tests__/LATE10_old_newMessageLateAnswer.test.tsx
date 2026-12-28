import { notifyManager as lateBy } from '@tanstack/react-query';
const lateClock = setTimeout;
lateBy.setScheduler((told) => { lateClock(told, 10); });
/**
 * KEYBOARD-COACH-2-M: New message with a real stack navigator and the real page (written by the LS seat of m#1117, round 1).
 * A client is tapped and the server answers later, or the keyboard comes up before the clients are there.
 */
import React from 'react';
import { DeviceEventEmitter, Platform, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Casey Lee' }) }));
jest.mock('../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: 'ws' } }) }));
const mockAnswers: Record<string, { ok: () => void; fail: (e: unknown) => void }> = {};
jest.mock('../api/communityApi', () => {
  const real = jest.requireActual('../api/communityApi');
  return { ...real, communityApi: { ...real.communityApi, openDmThread: jest.fn((_ws: string, id: string) => new Promise((ok, fail) => { mockAnswers[id] = { ok: () => ok({}), fail }; })) } };
});
let mockRoster: { resolve: () => void } = { resolve: () => undefined };
let mockHold = false;
const mockPeople = Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, name: `Client ${i}`, email: `c${i}@example.org`, archived_at: null }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: {} })), post: jest.fn(async () => ({ data: {} })) },
  coachApi: { getClients: jest.fn(() => (mockHold ? new Promise((done) => { mockRoster = { resolve: () => done({ data: mockPeople }) }; }) : Promise.resolve({ data: mockPeople }))) },
}));
import CoachDmNewScreen from '../screens/community/coach-dm/CoachDmNewScreen';

const Stack = createNativeStackNavigator<Record<string, object | undefined>>();
const page = (name: string) => function Page({ route }: { route: { params?: object } }) { return <Text testID={`page-${name}`}>{JSON.stringify(route.params ?? null)}</Text>; };
const Home = page('home'), Thread = page('thread'), SignIn = page('signin');
const ref = createNavigationContainerRef<Record<string, object | undefined>>();
let signOut: (v: boolean) => void = () => undefined;
function App() {
  const [out, setOut] = React.useState(false);
  signOut = setOut;
  return (
    <NavigationContainer ref={ref}>
      {out ? <Stack.Navigator key="auth"><Stack.Screen name="SignIn" component={SignIn} /></Stack.Navigator> : (
        <Stack.Navigator key="in" screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Home" component={Home} />
          <Stack.Screen name="New" component={CoachDmNewScreen} />
          <Stack.Screen name="CommunityDmThread" component={Thread} />
        </Stack.Navigator>
      )}
    </NavigationContainer>
  );
}
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const names = () => ref.getRootState().routes.map((r) => (r.params ? `${r.name}:${(r.params as { name?: string }).name ?? ''}` : r.name));
const realOS = Platform.OS;
const answerAs = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
let client: QueryClient;
const start = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 24, bottom: 48, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 360, height: 800 } }}>
      <QueryClientProvider client={client}><App /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
  await act(async () => ref.navigate('New'));
  await settle();
  return view;
};
const DOWN = { endCoordinates: { screenX: 0, screenY: 800, width: 360, height: 0 }, duration: 0, easing: 'keyboard' };
afterEach(async () => { await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', DOWN); }); mockHold = false; client.clear(); answerAs(realOS); });

it('left by Back: nothing opens', async () => {
  const view = await start();
  await fireEvent.press(view.getByTestId('coach-dm-new-row-c1'));
  await act(async () => ref.goBack());
  await act(async () => mockAnswers.c1.ok());
  await settle();
  expect(names()).toEqual(['Home']);
});

it('left by Back and opened again while the first answer is on its way: the new page stays', async () => {
  const view = await start();
  await fireEvent.press(view.getByTestId('coach-dm-new-row-c1'));
  await act(async () => ref.goBack());
  await act(async () => ref.navigate('New'));
  await settle();
  await act(async () => mockAnswers.c1.ok());
  await settle();
  expect(names()).toEqual(['Home', 'New']);
});

it('another chat opened over it, from a notification: the late chat takes the place under it, the one in front stays', async () => {
  const view = await start();
  await fireEvent.press(view.getByTestId('coach-dm-new-row-c1'));
  await act(async () => ref.dispatch(StackActions.push('CommunityDmThread', { name: 'Client 7' })));
  await act(async () => mockAnswers.c1.ok());
  await settle();
  expect(names()).toEqual(['Home', 'CommunityDmThread:Client 1', 'CommunityDmThread:Client 7']);
});

it('two taps in the same moment on two people: one chat, and it is the one whose answer came first', async () => {
  const view = await start();
  const [a, b] = [view.getByTestId('coach-dm-new-row-c1'), view.getByTestId('coach-dm-new-row-c2')];
  await act(async () => { a.props.onClick?.({ stopPropagation() {}, persist() {} }); b.props.onClick?.({ stopPropagation() {}, persist() {} }); });
  await act(async () => mockAnswers.c2.ok());
  await act(async () => mockAnswers.c1.ok());
  await settle();
  expect(names()).toEqual(['Home', 'CommunityDmThread:Client 2']);
});

it('signed out before the answer: no crash, sign in stays', async () => {
  const view = await start();
  await fireEvent.press(view.getByTestId('coach-dm-new-row-c1'));
  await act(async () => signOut(true));
  await settle();
  await act(async () => mockAnswers.c1.ok());
  await settle();
  expect(names()).toEqual(['SignIn']);
  expect(view.getByTestId('page-signin')).toBeTruthy();
});

it('iPhone: the keyboard comes up while the clients are still loading: the list is there to take the room it is told of once', async () => {
  answerAs('ios');
  mockHold = true;
  const view = await start();
  const lifts = () => view.container.queryAll((n) => /ScrollView$/.test(String(n.type)) && n.props.automaticallyAdjustKeyboardInsets === true).length > 0;
  const padded = () => view.container.queryAll((n) => { const s = ([] as object[]).concat(n.props.style ?? {}).flat(9).filter(Boolean); return Object.assign({}, ...s).paddingBottom === 296; }).length > 0;
  expect(view.getByTestId('coach-dm-new-loading')).toBeTruthy();
  const up = { endCoordinates: { screenX: 0, screenY: 504, width: 360, height: 296 }, duration: 0, easing: 'keyboard' };
  const heard = lifts(); // React Native gives the room at the announcement, to the scroll views that are there then
  await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', up); DeviceEventEmitter.emit('keyboardDidShow', up); });
  await act(async () => mockRoster.resolve());
  await settle();
  expect(view.getByTestId('coach-dm-new-row-c8')).toBeTruthy();
  expect(heard || padded()).toBe(true);
});
