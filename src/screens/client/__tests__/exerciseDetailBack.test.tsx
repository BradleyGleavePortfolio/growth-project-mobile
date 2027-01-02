/**
 * PHONE-FINDS-M: an iPhone draws no arrow on a modal, so the page of one exercise had an empty bar and only a swipe down led
 * out. It now has the house's own Back there. The same page opens over a live workout: Back closes the page and nothing
 * else, also when it is tapped twice. Android draws its own arrow and stays as it was.
 */
import React from 'react';
import { Platform, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackHeaderProps } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import ExerciseDetailScreen from '../ExerciseDetailScreen';

jest.mock('expo-video', () => jest.requireActual('../../../testSupport/fakeVideo').fakeVideo());
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: () => Promise.reject({ response: { status: 404 } }), defaults: { baseURL: 'http://test.local' } } }));

const Stack = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
let options: NativeStackHeaderProps['options'] = {};
/** Hears what the page asks of the phone's bar; the library draws the left side itself. */
function Bar(props: NativeStackHeaderProps) {
  options = props.options;
  return null;
}
const Workouts = () => <Text>Workouts</Text>;
const closed = jest.fn();
function LiveWorkout({ navigation }: { navigation: { addListener(type: 'beforeRemove', heard: () => void): () => void } }) {
  React.useEffect(() => navigation.addListener('beforeRemove', closed), [navigation]);
  return <Text>Set 2 of 4</Text>;
}
const realOS = Platform.OS;
const on = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
beforeEach(() => { closed.mockClear(); options = {}; });
afterEach(() => on(realOS));

async function open() {
  const view = await render(
    <NavigationContainer ref={ref} initialState={{ index: 2, routes: [{ name: 'Workouts' }, { name: 'ActiveWorkout' }, { name: 'ExerciseDetail', params: { idOrSlug: 'bench-press' } }] }}>
      <Stack.Navigator>
        <Stack.Screen name="Workouts" component={Workouts} />
        <Stack.Screen name="ActiveWorkout" component={LiveWorkout as never} options={{ headerShown: false }} />
        <Stack.Screen name="ExerciseDetail" component={ExerciseDetailScreen as never} options={{ presentation: 'modal', header: Bar }} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await waitFor(() => expect(options.title).toBe(''));
  return view;
}

it('an iPhone has Back on the page, and two fast taps leave the live workout open', async () => {
  on('ios');
  const view = await open();
  await fireEvent.press(view.getByLabelText('Back'));
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('ActiveWorkout'));
  // The bar still stands while the page slides away: the second tap reaches the same arrow.
  const second = options.headerLeft?.({ canGoBack: true }) as React.ReactElement<{ onBack: () => void }>;
  await act(async () => { second.props.onBack(); });
  expect(ref.getCurrentRoute()?.name).toBe('ActiveWorkout');
  expect(closed).not.toHaveBeenCalled();
});

it('Android keeps the arrow of the phone', async () => {
  on('android');
  const view = await open();
  expect(options.headerLeft).toBeUndefined();
  expect(view.queryByLabelText('Back')).toBeNull();
});
