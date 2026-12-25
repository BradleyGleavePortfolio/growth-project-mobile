/**
 * LO round 2 on growth-project-mobile#1221: a new coach from the last page of the setup on, in one container, with the
 * real setup, the real CoachNavigator and the real pages of the Calendar tab. Only the transport is a stand-in.
 */
import React from 'react';
import { Text } from 'react-native';
import * as fs from 'fs';
import * as path from 'path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, MaterialCommunityIcons: () => null, Feather: () => null }));
const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, coachTabsV2: true, coachHomeV11: true, coachAiCredits: false } };
});
const REAL = /CoachAvailabilityEditorScreen|CoachBookingInboxScreen|CoachAppointmentTypesScreen|CoachHoursScreen/;
const navSource = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (REAL.test(modulePath)) continue;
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

configure({ asyncUtilTimeout: 8000 });
jest.setTimeout(60000);
const COACH = { id: 'coach-A', email: 'sam@example.com', name: 'Sam Rivera', role: 'coach' };
const HOURS_URL = '/scheduling/coaches/coach-A/availability';
const TYPES_URL = '/scheduling/coaches/coach-A/session-types';
const MONDAY = { id: 'h1', coach_id: 'coach-A', day_of_week: 1, start_minute: 540, end_minute: 720, session_type_id: null, created_at: '', updated_at: '' };
const CALL = { id: 't1', coach_id: 'coach-A', name: 'Check-in call', description: null, duration_minutes: 30, auto_approve: false, default_video_provider: 'manual', archived_at: null as string | null, created_at: '', updated_at: '' };
type Row = Record<string, unknown>;
let hours: unknown = [];
let types: unknown = [];
let sessions: Row[] = [];
let signal = true;
let sent: string[] = [];
const ref = createNavigationContainerRef<ParamListBase>();
const adapter: AxiosAdapter = async (config) => {
  if (!signal) throw new AxiosError('Network Error', 'ERR_NETWORK', config);
  const url = (config.url ?? '').split('?')[0];
  const route = `${(config.method ?? 'get').toUpperCase()} ${url}`;
  sent.push(route);
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
  let held: unknown = 404;
  if (route === 'POST /coach/consultation/complete') held = {};
  if (route === 'GET /scheduling/coach/calendar') {
    const [from, to] = [new Date(config.params?.from ?? 0), new Date(config.params?.to ?? 0)];
    held = { from: config.params?.from, to: config.params?.to, timezone: 'UTC', generated_at: new Date().toISOString(), min_notice_minutes: 0, booking_window_days: 60, stretches: [], full_days: [],
      sessions: sessions.filter((s) => +new Date(s.start_at as string) >= +from && +new Date(s.start_at as string) < +to) };
  }
  if (route === 'GET /scheduling/sessions') {
    const status = String(config.params?.status ?? '').split(',');
    held = config.params?.scope === 'past' ? [] : sessions.filter((s) => status.includes(s.status as string));
  }
  if (route === `GET ${HOURS_URL}`) held = hours;
  if (route === `POST ${HOURS_URL}`) { hours = (body.windows as Row[]).map((w, i) => ({ ...MONDAY, ...w, id: `h${i}` })); held = hours; }
  if (route === `GET ${TYPES_URL}`) held = types;
  if (route === 'POST /scheduling/session-types') { types = [CALL]; held = CALL; }
  if (route === 'PATCH /scheduling/session-types/t1') { const row = { ...CALL, archived_at: body.archived ? '2026-12-20T09:00:00.000Z' : null }; types = [row]; held = row; }
  if (/open-slots$/.test(url)) held = { timezone: 'UTC', slots: [] };
  const answer = await held;
  const status = typeof answer === 'number' ? answer : 200;
  const response = { data: status === 200 ? answer : {}, status, statusText: '', headers: {}, config } as AxiosResponse;
  if (status === 200) return response;
  throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

function App({ setup }: { setup: boolean }) {
  const [done, setDone] = React.useState(!setup);
  React.useEffect(() => authEvents.onAuthChange(() => setDone(true)), []);
  return <NavigationContainer ref={ref}>{done ? <CoachNavigator /> : <CoachWizardNavigator />}</NavigationContainer>;
}
let qc: QueryClient;
const realAdapter = api.defaults.adapter;
beforeEach(async () => {
  await AsyncStorage.clear();
  api.defaults.adapter = adapter;
  hours = []; types = []; sessions = []; signal = true; sent = [];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  await setUserCache(COACH);
  await AsyncStorage.setItem(draftKey(COACH.id), JSON.stringify({
    v: 1, step: 'K8', updatedAt: '2026-12-20T20:00:00.000Z', answers: { display_name: 'Sam Rivera', clients_today: 'none' },
  }));
});
afterEach(async () => { await cleanup(); qc.clear(); });
afterAll(() => { api.defaults.adapter = realAdapter; });

const [NONE, LANDS, NOT_YET, HOURS, SET, ADD] = ['No sessions yet', 'Your first booking lands here', 'Clients can\u2019t book you yet.',
  'Set the hours you take sessions. Your clients see open times inside them, in their own time.', 'Set your hours', 'Add what clients can book'];
const said = () => [NONE, LANDS, NOT_YET, HOURS, SET, ADD].filter((line) => screen.queryByText(line));
const pale = () => !!screen.queryByTestId('calendar-ring-waiting');
const moment = (ms = 40) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const quiet = async () => { await moment(); await waitFor(() => expect(qc.isFetching()).toBe(0)); await moment(); };
const page = () => ref.getCurrentRoute()?.name;
const pull = () => act(async () => { (screen.getByTestId('coach-calendar').props.refreshControl as React.ReactElement<{ onRefresh: () => void }>).props.onRefresh(); });
const back = async () => { await act(async () => { ref.goBack(); }); await quiet(); };
const start = async (setup = false) => {
  await render(<QueryClientProvider client={qc}><App setup={setup} /></QueryClientProvider>);
  if (setup) return;
  await waitFor(() => expect(ref.getRootState()).toBeDefined());
};
const openCalendar = async () => { await fireEvent.press(screen.getByLabelText(/^Calendar, tab/)); await waitFor(() => expect(page()).toBe('CoachBookingInbox')); await quiet(); };
const reads = () => sent.filter((r) => r === `GET ${HOURS_URL}` || r === `GET ${TYPES_URL}`).length;
const inDays = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return d; };
const session = (status: string, at: Date): Row => ({
  id: 's1', client_id: 'c1', coach_id: 'coach-A', status, title: 'Check-in call', session_type: { name: 'Check-in call' }, client_name: 'Jo Park',
  start_at: at.toISOString(), end_at: new Date(+at + 1_800_000).toISOString(), video_url: null, meeting_link_status: 'pending', created_at: new Date().toISOString(),
});
const saveHours = async () => {
  await fireEvent.press((await screen.findAllByText('Add window'))[1]);
  // The zone of the calendar is read before a save is possible.
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
  await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
  await screen.findByText('Saved.');
};

it('W1: the setup, Home, the first Calendar, hours, something to book, the first request: every line is true and every button opens what it names', async () => {
  await start(true);
  const button = await screen.findByTestId('k8-show-me-around');
  expect(screen.getByText(/Next is Home/)).toBeTruthy();
  expect(button.props.accessibilityLabel).toBe('Open Home');
  await fireEvent.press(button);
  await waitFor(() => { const root = ref.getRootState(); expect(root.routes[root.index].name).toBe('CommandCenter'); });
  expect(reads()).toBe(0);
  await openCalendar();
  expect(said()).toEqual([NONE, NOT_YET, HOURS, SET]);
  await fireEvent.press(screen.getByRole('button', { name: SET }));
  expect(page()).toBe('CoachAvailabilityEditor');
  await saveHours();
  await back();
  expect(page()).toBe('CoachBookingInbox');
  expect(said()).toEqual([NONE, NOT_YET, ADD]);
  await fireEvent.press(screen.getByRole('button', { name: ADD }));
  expect(page()).toBe('CoachAppointmentTypes');
  await fireEvent.press(await screen.findByTestId('coach-types-add'));
  await fireEvent.changeText(screen.getByTestId('coach-type-name'), 'Check-in call');
  await fireEvent.press(screen.getByTestId('coach-type-save'));
  await screen.findByTestId('coach-type-t1');
  await back();
  expect(said()).toEqual([LANDS]);
  // The first client asks for a time in two weeks: this week stays empty.
  sessions = [session('requested', inDays(14))];
  await pull();
  await quiet();
  expect(said()).toEqual([]);
  expect(screen.getByTestId('calendar-waiting')).toBeTruthy();
  expect(screen.getByText('Requests 1')).toBeTruthy();
  const before = reads();
  await pull();
  await quiet();
  expect(reads()).toBe(before);
});

it('W2: the only type is archived on its own page: back on the Calendar nothing is promised', async () => {
  hours = [MONDAY]; types = [CALL];
  await start(); await openCalendar();
  expect(said()).toEqual([LANDS]);
  await act(async () => { ref.navigate('CalendarStack', { screen: 'CoachAppointmentTypes', params: { coachId: 'coach-A' } }); });
  await fireEvent.press(await screen.findByTestId('coach-type-archive-t1'));
  await quiet();
  await back();
  expect(said()).toEqual([NONE, NOT_YET, ADD]);
});

it('W3: neither could be read: one pull is enough to know both', async () => {
  hours = 500; types = 500;
  await start(); await openCalendar();
  expect(said()).toEqual([NONE]);
  hours = [MONDAY]; types = [];
  await pull(); await quiet();
  expect(said()).toEqual([NONE, NOT_YET, ADD]);
  types = [CALL];
  await pull(); await quiet();
  expect(said()).toEqual([LANDS]);
});

it('W4: a pull still under way when the editor opens does not throw away what is typed there', async () => {
  await start(); await openCalendar();
  let land: () => void = () => undefined;
  hours = new Promise((ok) => { land = () => ok([]); });
  await pull();
  await fireEvent.press(screen.getByRole('button', { name: SET }));
  await fireEvent.press((await screen.findAllByText('Add window'))[1]);
  expect(screen.getAllByText('Remove')).toHaveLength(1);
  await act(async () => land());
  await quiet();
  expect(screen.getAllByText('Remove')).toHaveLength(1);
});

it('W5: another week claims nothing about bookings, and this week says the same as before', async () => {
  await start(); await openCalendar();
  await fireEvent.press(screen.getByLabelText('Next week'));
  await quiet();
  expect(said()).toEqual([]);
  await fireEvent.press(screen.getByLabelText('This week'));
  await moment(0);
  expect([said(), pale()]).toEqual([[NONE, NOT_YET, HOURS, SET], false]);
});

it('W6: the signal goes and comes back: no promise in between, and the way is there again', async () => {
  await start(); await openCalendar();
  signal = false;
  await pull(); await quiet();
  expect(screen.queryByText(LANDS)).toBeNull();
  signal = true;
  await pull(); await quiet();
  expect(said()).toEqual([NONE, NOT_YET, HOURS, SET]);
});

it('W7: hours taken away again on their page: the card of the hours, not of the types', async () => {
  hours = [MONDAY]; types = [CALL];
  await start(); await openCalendar();
  expect(said()).toEqual([LANDS]);
  await act(async () => { ref.navigate('CalendarStack', { screen: 'CoachAvailabilityEditor', params: { coachId: 'coach-A' } }); });
  await fireEvent.press(await screen.findByText('Remove'));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save availability' })).toBeEnabled());
  await fireEvent.press(screen.getByRole('button', { name: 'Save availability' }));
  await screen.findByText('Saved.');
  await back();
  expect(said()).toEqual([NONE, NOT_YET, HOURS, SET]);
});

it('W8: a first booking that needs no answer, next week: no card, nothing asked any more, also when nobody could book now', async () => {
  hours = []; types = [];
  sessions = [session('scheduled', inDays(14))];
  await start(); await openCalendar();
  expect(said()).toEqual([]);
  await pull(); await quiet();
  expect(reads()).toBe(0);
});

it('W9: with a type and no hours the types are not asked; the tab Day of a coach without hours promises nothing', async () => {
  types = [CALL];
  await start(); await openCalendar();
  expect(sent.filter((r) => r === `GET ${TYPES_URL}`)).toHaveLength(0);
  expect(said()).toEqual([NONE, NOT_YET, HOURS, SET]);
  await fireEvent.press(screen.getByText('Day'));
  await quiet();
  expect(screen.queryByText(LANDS)).toBeNull();
});

/** The gear at the top right of the Calendar: the page Hours. What a coach can read on it, of the lines about bookings. */
const gear = async () => {
  await fireEvent.press(screen.getByTestId('calendar-hours-button'));
  await quiet();
  expect(page()).toBe('CoachHours');
  return [NOT_YET, HOURS, ADD, SET, 'Edit hours'].filter((line) => screen.queryByText(line));
};
it('H1: no hours: the page Hours, opened from the first Calendar, says that clients cannot book yet', async () => {
  await start(); await openCalendar();
  expect(await gear()).toEqual([NOT_YET, HOURS, SET]);
});
it('H2: hours and nothing to book: the page Hours, opened from the first Calendar, says so with its way', async () => {
  hours = [MONDAY];
  await start(); await openCalendar();
  expect(await gear()).toEqual([NOT_YET, ADD, 'Edit hours']);
});
it('H3: no hours: opened a second time the page Hours says the same', async () => {
  await start(); await openCalendar();
  await gear(); await back();
  expect(await gear()).toEqual([NOT_YET, HOURS, SET]);
});
