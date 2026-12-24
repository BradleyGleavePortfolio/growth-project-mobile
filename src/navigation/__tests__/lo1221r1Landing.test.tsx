/** LO round 1 on growth-project-mobile#1221, point 4: the landing in the app's own shape, one container that stays. */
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

/** As RootNavigator holds them: ONE container that stays, the setup and then the coach app inside it. */
function App({ opening }: { opening: number }) {
  const [done, setDone] = React.useState(opening > 0);
  React.useEffect(() => authEvents.onAuthChange(() => setDone(true)), []);
  return <NavigationContainer ref={ref}>{done ? <CoachNavigator /> : <CoachWizardNavigator />}</NavigationContainer>;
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

/** The last button of the setup, by its place: its words are what is asked. */
const last = async () => {
  const button = await screen.findByTestId('k8-show-me-around');
  const said = String(button.props.accessibilityLabel ?? '') || (screen.queryByText('Open Home') ? 'Open Home' : 'Go to my clients');
  return { button, page: /home/i.test(said) ? 'CommandCenter' : 'ClientsStack' };
};

it('the last button of the setup opens the page it names, in one container as the app has it, also when the sign-in is looked at again', async () => {
  await render(tree(0));
  const { button, page } = await last();
  await fireEvent.press(button);
  await waitFor(() => expect(ref.getRootState()).toBeDefined());
  await waitFor(() => expect(['CommandCenter', 'ClientsStack']).toContain(tab()));
  expect(tab()).toBe(page);
  await act(async () => { authEvents.emit(); });
  expect(tab()).toBe(page);
});

it('the line over it names the same page', async () => {
  await render(tree(0));
  const { button, page } = await last();
  const home = screen.queryByText(/Next is Home/) !== null;
  await fireEvent.press(button);
  await waitFor(() => expect(ref.getRootState()).toBeDefined());
  await waitFor(() => expect(['CommandCenter', 'ClientsStack']).toContain(tab()));
  expect([page, tab()]).toEqual(home ? ['CommandCenter', 'CommandCenter'] : ['ClientsStack', 'ClientsStack']);
});
