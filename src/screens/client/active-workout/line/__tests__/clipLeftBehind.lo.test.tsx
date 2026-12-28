/**
 * LO seat, mobile#1326 round 1, B1: the page before a workout stands under the workout and both ask for the same clip. The
 * clip did not load. Real navigation, the real door of the clips; only the network and the phone's video part are faked (a
 * player that was given back throws, as the phone's own does).
 */
import React from 'react';
import { Text } from 'react-native';
import { act, cleanup, render, screen } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Exercise } from '../../../../../api/exerciseLibraryApi';
import { forgetPlayers, players } from '../../../../../testSupport/fakeVideo';
import { forgetFilms } from '../clipFilms';
import { useClipSlot } from '../clipSlot';

jest.mock('expo-video', () => jest.requireActual('../../../../../testSupport/fakeVideo').fakeVideo());
jest.mock('../../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: jest.fn(async () => { throw new Error('no signal'); }) } }));

const GOBLET = 'seed:legs-027';
const nav = createNavigationContainerRef<Record<string, undefined>>();
const Stack = createNativeStackNavigator();
const page = (name: string) => function Page() {
  useClipSlot({ exerciseId: GOBLET, exerciseName: 'Goblet Squat' });
  return <Text>{name}</Text>;
};
const [Train, Start, Workout] = [() => <Text>Train</Text>, page('Start'), page('Workout')];

class AppError extends React.Component<{ children: React.ReactNode }, { broken: string | null }> {
  state = { broken: null as string | null };
  static getDerivedStateFromError(error: Error) { return { broken: error.message }; }
  render() { return this.state.broken ? <Text>{`The app's error page: ${this.state.broken}`}</Text> : this.props.children; }
}
const settle = () => act(async () => { await jest.advanceTimersByTimeAsync(1000); });

beforeEach(() => { jest.useFakeTimers(); forgetPlayers(); });
afterEach(async () => { await cleanup(); forgetFilms(); jest.useRealTimers(); });

it('a clip that did not load: after the workout the client is back on Train, not on the error page of the app', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['exercises', 'by-id', GOBLET], { id: GOBLET, video_url: 'https://files.example/legs-027.mp4?token=1' } as unknown as Exercise);
  await render(
    <AppError>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav}>
          <Stack.Navigator><Stack.Screen name="Train" component={Train} /><Stack.Screen name="Start" component={Start} /><Stack.Screen name="Workout" component={Workout} /></Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </AppError>,
  );
  await act(async () => nav.navigate('Start'));
  await settle();
  expect(players).toHaveLength(1);
  await players[0].fails(); // no signal, or a file this phone cannot play
  await settle();
  await act(async () => nav.navigate('Workout'));
  await settle();
  await act(async () => nav.reset({ index: 0, routes: [{ name: 'Train' }] }));
  await settle();
  expect(screen.queryByText(/The app's error page/)).toBeNull();
  expect(screen.getByText('Train')).toBeTruthy();
  client.clear();
});
