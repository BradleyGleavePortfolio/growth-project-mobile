import React from 'react';
import { Text } from 'react-native';
import { act, cleanup, render } from '@testing-library/react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { FROM_HOME, useBackToHome } from '../navigation/backToHome';
import { wordsToKeep, wordsToShow } from '../screens/coach/payments/contents/messageWords';
import { pageWords } from '../screens/coach/unpaid/unpaidWords';

const ref = createNavigationContainerRef<ParamListBase>();
const Tab = createBottomTabNavigator();
const S = createNativeStackNavigator();
const P = () => <Text>p</Text>;
const File = (p: any) => { useBackToHome(p); return <Text>file</Text>; };
const Clients = () => (
  <S.Navigator>
    <S.Screen name="ClientsList" component={P} /><S.Screen name="ClientDetail" component={File} /><S.Screen name="SeveralChoose" component={File} />
    <S.Screen name="CallPage" component={P} /><S.Screen name="ProgramAssign" component={P} /><S.Screen name="SeveralGiven" component={P} />
  </S.Navigator>
);
const here = () => { const r: any = ref.getRootState(); return [r.routes[r.index].name, r.routes[1].state?.routes.map((x: any) => x.name).join('>')]; };
const go = (f: () => void) => act(async () => f());
const file = (id: string, from = true) => () => ref.navigate('ClientsStack', { screen: 'ClientDetail', params: { clientId: id, ...(from ? FROM_HOME : {}) }, initial: false });
beforeEach(async () => {
  await render(<NavigationContainer ref={ref}><Tab.Navigator backBehavior="history"><Tab.Screen name="CommandCenter" component={P} /><Tab.Screen name="ClientsStack" component={Clients} /></Tab.Navigator></NavigationContainer>);
});
afterEach(cleanup);

it('a page over the file goes back to the file, then Home; the three one after the other', async () => {
  for (const id of ['a', 'b', 'c']) {
    await go(file(id)); await go(() => ref.navigate('CallPage')); await go(() => ref.goBack());
    expect(here()).toEqual(['ClientsStack', 'ClientsList>ClientDetail']);
    await go(() => ref.goBack());
    expect(here()).toEqual(['CommandCenter', 'ClientsList']);
  }
});
it('left by the Home tab, then a file from another door: Back is the list', async () => {
  await go(file('a')); await go(() => ref.navigate('CommandCenter')); await go(file('b', false)); 
  await go(() => ref.goBack());
  console.log('other door', JSON.stringify(here()));
  expect(here()).toEqual(['ClientsStack', 'ClientsList']);
});
it('give, whole way', async () => {
  await go(() => ref.navigate('ClientsStack', { screen: 'SeveralChoose', params: { kind: 'program', ids: ['r'], ...FROM_HOME }, initial: false }));
  await go(() => ref.navigate('ProgramAssign')); await go(() => ref.dispatch(StackActions.replace('SeveralGiven')));
  await go(() => ref.goBack()); expect(here()).toEqual(['ClientsStack', 'ClientsList>SeveralChoose']);
  await go(() => ref.navigate('SeveralGiven')); await go(() => ref.dispatch(StackActions.popTo('ClientsList')));
  console.log('Done', JSON.stringify(here()));
});
it('hardware back after Home', async () => {
  await go(file('a')); await go(() => ref.goBack());
  const seen = [];
  for (let i = 0; i < 4 && ref.canGoBack(); i++) { await go(() => ref.goBack()); seen.push(here()[0]); }
  console.log('after', JSON.stringify(seen));
});
it('words', () => {
  for (const t of ['Hi {first name}', 'Hi {First Name}', 'Hi {{first_name}}', 'Hi [Name]', 'Hi {name}', 'See [link] {}', 'Sets {3x8}', 'a { b'])
    console.log(t, JSON.stringify(wordsToKeep(t, 4000)), wordsToShow(wordsToKeep(t, 4000).kept));
  for (const f of [['Starter'], ['Starter plan'], ['STARTER PLAN '], ['Floorplan'], ['Starter plan (free)'], ['A plan', 'B plan']])
    console.log(pageWords({ clientName: 'Marcus Webb', planName: 'X', amountCents: 1, currency: 'usd', freeNames: f, planEnded: false, unpaidSince: '2026-12-20', closedSince: '2027-01-03' } as any).keep.title);
});
