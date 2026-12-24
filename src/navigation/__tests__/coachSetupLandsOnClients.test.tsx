/**
 * COACH-FIRST-DAY-M point 4: the last page of a coach's setup says "Go to my clients", and the coach app then opens on
 * Clients: once. Every later opening is Home, as COACHLAND says (coachLanding.test.tsx). Real: the setup
 * (CoachWizardNavigator with the consultation, resumed on its last page K8 from the phone's own draft), authEvents and
 * CoachNavigator in one container, as RootNavigator mounts them one after the other. The transport under services/api is
 * a stand-in, and the pages of the coach app are names on screen.
 */
import React from 'react';
import { Text } from 'react-native';
import * as fs from 'fs';
import * as path from 'path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, coachTabsV2: true, coachHomeV11: true, coachAiCredits: false } };
});
const navSource = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: () => <Text>{modulePath}</Text> }));
}
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
for (const name of ['ProgramsStackNavigator', 'CoachCommunityNavigator']) {
  jest.doMock(`../${name}`, () => ({ __esModule: true, default: () => <Text>{name}</Text> }));
}

/* eslint-disable @typescript-eslint/no-var-requires */
const api = require('../../services/api').default;
const { setUserCache } = require('../../lib/userCache');
const { draftKey } = require('../../lib/coachConsultation/draft');
const { authEvents } = require('../../utils/authEvents');
const CoachWizardNavigator = require('../CoachWizardNavigator').default;
const CoachNavigator = require('../CoachNavigator').default;
/* eslint-enable @typescript-eslint/no-var-requires */

configure({ asyncUtilTimeout: 5000 });
const COACH = { id: 'coach-A', email: 'sam@example.com', name: 'Sam Rivera', role: 'coach' };
const ref = createNavigationContainerRef<ParamListBase>();
let completes = 200;
const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  const status = route === 'POST /coach/consultation/complete' ? completes : 404;
  const response = { data: {}, status, statusText: '', headers: {}, config } as AxiosResponse;
  if (status === 200) return response;
  throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

/** RootNavigator's shape: the setup, then the coach app, mounted afresh for each opening. */
function App({ opening }: { opening: number }) {
  const [done, setDone] = React.useState(opening > 0);
  React.useEffect(() => authEvents.onAuthChange(() => setDone(true)), []);
  return done ? <NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer> : <CoachWizardNavigator />;
}
const tree = (opening: number) => (
  <QueryClientProvider client={qc}><App key={opening} opening={opening} /></QueryClientProvider>
);
let qc: QueryClient;
const tab = () => { const root = ref.getRootState(); return root.routes[root.index].name; };

const realAdapter = api.defaults.adapter;
beforeEach(async () => {
  await AsyncStorage.clear();
  api.defaults.adapter = adapter;
  completes = 200;
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await setUserCache(COACH);
  await AsyncStorage.setItem(draftKey(COACH.id), JSON.stringify({
    v: 1, step: 'K8', updatedAt: '2026-12-20T20:00:00.000Z', answers: { display_name: 'Sam Rivera', clients_today: 'none' },
  }));
});
afterEach(() => { qc.clear(); });
afterAll(() => { api.defaults.adapter = realAdapter; });

it('"Go to my clients" opens Clients; the next opening of the app is Home again', async () => {
  const view = await render(tree(0));
  const button = await screen.findByRole('button', { name: 'Go to my clients' });
  await fireEvent.press(button);
  await waitFor(() => expect(ref.isReady()).toBe(true));
  expect(tab()).toBe('ClientsStack');
  expect(ref.getCurrentRoute()?.name).toBe('ClientsList');
  await view.rerender(tree(1));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(tab()).toBe('CommandCenter');
});

it('a setup that did not save leaves nothing behind: the coach app opens on Home', async () => {
  completes = 500;
  const view = await render(tree(0));
  await fireEvent.press(await screen.findByRole('button', { name: 'Go to my clients' }));
  await screen.findByRole('button', { name: 'Try again' });
  await view.rerender(tree(1));
  await waitFor(() => expect(ref.isReady()).toBe(true));
  expect(tab()).toBe('CommandCenter');
});
