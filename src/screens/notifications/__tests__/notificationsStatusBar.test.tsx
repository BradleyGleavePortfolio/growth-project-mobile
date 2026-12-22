/**
 * BELL-C-M: with the real navigator and the real band, the phone's status bar stands on the masthead's own green with
 * light icons on both pages and goes back to bone on close; the kitchen's masthead (StyleCMasthead) keeps its own green.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, render } from '@testing-library/react-native';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { lightTokens } from '../../../theme/tokens';
import { StyleCMasthead } from '../../../ui/layout/StyleCPage';
import NotificationCenterScreen from '../NotificationCenterScreen';
import NotificationPreferencesScreen from '../NotificationPreferencesScreen';
import { GROUND } from '../ground';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => require('react').createElement(require('react-native').Text, null, `icons-${style}`),
}));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'coach-a', role: 'coach' }) }));
jest.mock('../../../services/notificationsApi', () => ({
  KIND_PREFS_PREFIX: { message: 'message' },
  fetchNotifications: jest.fn(() => Promise.reject(new Error('Network Error'))),
  fetchUnreadCount: jest.fn().mockResolvedValue(0),
  fetchNotificationPreferences: jest.fn(() => Promise.reject(new Error('Network Error'))),
}));

type Routes = { Start: undefined; NotificationCenter: undefined; NotificationPreferences: undefined; Kitchen: undefined };
const Stack = createNativeStackNavigator<Routes>();
const Start = () => <Text>Start</Text>;
const Kitchen = () => <StyleCMasthead title="Kitchen" />;

it('light icons on the masthead green on both pages, bone again on close, and the kitchen keeps its green', async () => {
  const nav = createNavigationContainerRef<Routes>();
  const screen = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Start" component={Start} />
          <Stack.Screen name="NotificationCenter" component={NotificationCenterScreen} />
          <Stack.Screen name="NotificationPreferences" component={NotificationPreferencesScreen} />
          <Stack.Screen name="Kitchen" component={Kitchen} />
        </Stack.Navigator>
      </NavigationContainer>
      <StatusBarBand />
    </SafeAreaInsetsContext.Provider>,
  );
  const band = () => [
    StyleSheet.flatten(screen.getByTestId('status-bar-band').props.style).backgroundColor, !!screen.queryByText('icons-light')];
  const go = (step: () => void) => act(async () => { step(); });

  expect(band()).toEqual([STATUS_BAR_BONE, false]);
  await go(() => nav.navigate('NotificationCenter'));
  expect(band()).toEqual([GROUND, true]);
  await go(() => nav.navigate('NotificationPreferences'));
  expect(band()).toEqual([GROUND, true]);
  await go(() => nav.goBack());
  expect(band()).toEqual([GROUND, true]);
  await go(() => nav.goBack());
  expect(band()).toEqual([STATUS_BAR_BONE, false]);
  await go(() => nav.navigate('Kitchen'));
  expect(band()).toEqual([lightTokens.surface.forestBand, true]);
});
