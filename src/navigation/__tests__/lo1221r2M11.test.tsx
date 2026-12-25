/**
 * COACH-FIRST-DAY-M: the last button of a coach's setup opens the page it names, and the line over it names the same one.
 * Real: the setup (CoachWizardNavigator with the consultation, resumed on its last page K8 from the phone's own draft),
 * authEvents and CoachNavigator, in ONE container that stays, as RootNavigator holds them. The transport under
 * services/api is a stand-in, and the pages of the coach app are names on screen. The words are read, not known here
 * (practiceCopy.ts `handOff`), so this holds the words and the landing (coachLanding.ts) together whichever page it is.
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
jest.mock('../../screens/coach/consultation/steps/practiceCopy', () => ({ ...jest.requireActual('../../screens/coach/consultation/steps/practiceCopy'), handOff: () => ({ roman: 'Next is your Clients page.', cta: 'Go to my clients' }) }));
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
const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  const status = route === 'POST /coach/consultation/complete' ? 200 : 404;
  const response = { data: {}, status, statusText: '', headers: {}, config } as AxiosResponse;
  if (status === 200) return response;
  throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

function App() {
  const [done, setDone] = React.useState(false);
  React.useEffect(() => authEvents.onAuthChange(() => setDone(true)), []);
  return <NavigationContainer ref={ref}>{done ? <CoachNavigator /> : <CoachWizardNavigator />}</NavigationContainer>;
}
let qc: QueryClient;
const tab = () => { const root = ref.getRootState(); return root.routes[root.index].name; };

const realAdapter = api.defaults.adapter;
beforeEach(async () => {
  await AsyncStorage.clear();
  api.defaults.adapter = adapter;
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await setUserCache(COACH);
  await AsyncStorage.setItem(draftKey(COACH.id), JSON.stringify({
    v: 1, step: 'K8', updatedAt: '2026-12-20T20:00:00.000Z', answers: { display_name: 'Sam Rivera', clients_today: 'none' },
  }));
});
afterEach(() => { qc.clear(); });
afterAll(() => { api.defaults.adapter = realAdapter; });

/** The last button of the setup, found by its place, and the page its own words name. */
const last = async () => {
  const button = await screen.findByTestId('k8-show-me-around');
  const said = String(button.props.accessibilityLabel);
  expect(said).toMatch(/home|clients/i);
  return { button, page: /home/i.test(said) ? 'CommandCenter' : 'ClientsStack' };
};
const opened = () => waitFor(() => expect(['CommandCenter', 'ClientsStack']).toContain(ref.getRootState() && tab()));

it('the last button of the setup opens the page it names, also when the sign-in is looked at again', async () => {
  await render(<QueryClientProvider client={qc}><App /></QueryClientProvider>);
  const { button, page } = await last();
  await fireEvent.press(button);
  await opened();
  expect(tab()).toBe(page);
  await act(async () => { authEvents.emit(); });
  expect(tab()).toBe(page);
});

it('the line over the button names the same page', async () => {
  await render(<QueryClientProvider client={qc}><App /></QueryClientProvider>);
  const { button, page } = await last();
  const line = screen.queryByText(/Next is Home/) ? 'CommandCenter' : 'ClientsStack';
  await fireEvent.press(button);
  await opened();
  expect([page, tab()]).toEqual([line, line]);
});
