/**
 * LS lens, round 1 on growth-project-mobile#1225: ClientNavigator.tsx:941 asks navigation.isFocused() before it tells the app of a
 * save. Does the tab of the person who left still say yes once the sign-in pages, or the pages of the next person, are drawn?
 */
import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const Tab = createBottomTabNavigator();
const Auth = createNativeStackNavigator();
type Nav = { isFocused: () => boolean; navigate: (to: string) => void };
let food: Record<string, Nav> = {};
const Tabs = ({ who }: { who: string }) => (
  <Tab.Navigator screenOptions={{ lazy: false }}>
    <Tab.Screen name="Home">{() => <Text>home</Text>}</Tab.Screen>
    <Tab.Screen name="Log">{({ navigation }) => { food[who] = navigation as unknown as Nav; return <Text>food</Text>; }}</Tab.Screen>
  </Tab.Navigator>
);
const App = ({ who }: { who: string | null }) => (
  <NavigationContainer>
    {who ? <Tabs key={who} who={who} /> : <Auth.Navigator><Auth.Screen name="Welcome">{() => <Text>welcome</Text>}</Auth.Screen></Auth.Navigator>}
  </NavigationContainer>
);
it.each([['the sign-in pages are drawn', null], ['the next person is in', 'B']] as const)('the food tab of the person who left is not the focused one once %s', async (_w, next) => {
  food = {};
  const app = await render(<App who="A" />);
  await act(async () => { food.A.navigate('Log'); });
  expect(food.A.isFocused()).toBe(true);
  await app.rerender(<App who={null} />);
  if (next) await app.rerender(<App who={next} />);
  expect(food.A.isFocused()).toBe(false);
});
