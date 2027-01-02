/**
 * BriefOpensItself: the day's brief comes up over the coach's Home once a day for each account, from 4 am to noon on the
 * phone's clock, and only when Home is in front, untouched, and the brief is there within two seconds.
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.useFakeTimers({ now: new Date('2026-11-05T07:30:00'), doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval',
  'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'hrtime'] });
const at = (time: string) => jest.setSystemTime(new Date(time));

let mockUser: { id: string } | null = { id: 'c1' };
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
let mockFocused = true;
const mockNavigation = { navigate: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNavigation, useIsFocused: () => mockFocused }));
const mockToday = jest.fn();
jest.mock('../../../../api/coachBriefApi', () => ({ coachBriefApi: { today: () => mockToday() } }));

import BriefOpensItself, { BRIEF_WAIT_MS } from '../BriefOpensItself';

const ready = (context: object = { roster_size: 3 }) => ({
  id: 'b-1', brief_date: '2026-11-05', status: 'generated', summary: { narrative: 'Good morning.', action_items: [], brief_context: context },
});
const home = <BriefOpensItself><Text>Home</Text></BriefOpensItself>;
const open = (brief = ready()) => ['SettingsStack', { screen: 'CoachBrief', params: { brief }, initial: false }];
const settle = () => act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); });

// The two-second wait ends when the test says so.
const realSetTimeout = global.setTimeout;
let late: Array<() => void> = [];
let change: (state: string) => void = () => undefined;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  at('2026-11-05T07:30:00');
  mockUser = { id: 'c1' };
  mockFocused = true;
  mockToday.mockImplementation(async () => ready());
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, run) => {
    change = run as (state: string) => void;
    return { remove: jest.fn() } as never;
  });
  late = [];
  Object.assign(global, { setTimeout: (cb: () => void, ms?: number) => (ms === BRIEF_WAIT_MS ? late.push(cb) : realSetTimeout(cb, ms)) });
});
afterEach(() => Object.assign(global, { setTimeout: realSetTimeout }));

const start = async () => {
  const s = await render(home);
  await settle();
  return s;
};
const front = async () => {
  await act(async () => change('active'));
  await settle();
};

it('comes up over Home with its words at the first start of the day, and not at the second', async () => {
  const s = await start();
  expect(s.getByText('Home')).toBeTruthy();
  expect(mockNavigation.navigate.mock.calls).toEqual([open()]);
  await s.unmount(); // the app is closed and started again
  await start();
  expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
  expect(mockToday).toHaveBeenCalledTimes(1);
});

it('comes again the next morning to an app that stayed open, from 4 am', async () => {
  await start();
  at('2026-11-06T03:59:00');
  await front();
  expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
  at('2026-11-06T04:00:00');
  await front();
  expect(mockNavigation.navigate).toHaveBeenCalledTimes(2);
});

it('comes up in the morning only: from noon on Home stays, and the next morning it comes again', async () => {
  at('2026-11-05T12:00:00');
  await start();
  expect(mockToday).not.toHaveBeenCalled();
  expect(mockNavigation.navigate).not.toHaveBeenCalled();
  at('2026-11-06T11:59:00');
  await front();
  expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
});

it('is once a day for each account on the phone', async () => {
  const s = await start();
  mockUser = { id: 'c2' };
  await s.rerender(<BriefOpensItself><Text>Home</Text></BriefOpensItself>);
  await settle();
  expect(mockNavigation.navigate).toHaveBeenCalledTimes(2);
});

it('waits while another page is in front (a chat, a call, a payment), and comes when Home is there again', async () => {
  mockFocused = false;
  const s = await start();
  expect(mockToday).not.toHaveBeenCalled();
  mockFocused = true;
  await s.rerender(<BriefOpensItself><Text>Home</Text></BriefOpensItself>);
  await settle();
  expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
});

it('does not take the page away from a coach who has begun to use Home, or who left it for what a push opened', async () => {
  let answer: (brief: object) => void = () => undefined;
  mockToday.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  const s = await start();
  await fireEvent(s.getByText('Home'), 'touchStart');
  await act(async () => answer(ready()));
  await settle();
  expect(mockNavigation.navigate).not.toHaveBeenCalled();
  await front();
  mockFocused = false;
  await s.rerender(<BriefOpensItself><Text>Home</Text></BriefOpensItself>);
  await act(async () => answer(ready()));
  await settle();
  expect(mockNavigation.navigate).not.toHaveBeenCalled();
});

it('leaves Home alone when the brief is not there within two seconds, and asks again at the next return', async () => {
  let answer: (brief: object) => void = () => undefined;
  mockToday.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
  await start();
  expect(late).toHaveLength(1);
  await act(async () => late[0]());
  await act(async () => answer(ready()));
  await settle();
  expect(mockNavigation.navigate).not.toHaveBeenCalled();
  await front();
  expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
});

it('leaves Home alone when it fails to load or is still being prepared, and asks again at the next return', async () => {
  mockToday.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ...ready(), status: 'generating', summary: null });
  await start();
  await front();
  expect(mockNavigation.navigate).not.toHaveBeenCalled();
  await front();
  expect(mockNavigation.navigate).toHaveBeenCalledTimes(1);
});

it.each([
  ['a coach with no clients', ready({ roster_size: 0 })],
  ['a head coach with no clients in the team', ready({ brief_mode: 'head_coach', team_clients_total: 0 })],
  ['a brief that could not be prepared', { ...ready(), status: 'failed', summary: null }],
])('%s: Home stays, and the server is asked once that day', async (_who, brief) => {
  mockToday.mockResolvedValue(brief);
  await start();
  await front();
  expect(mockNavigation.navigate).not.toHaveBeenCalled();
  expect(mockToday).toHaveBeenCalledTimes(1);
});
