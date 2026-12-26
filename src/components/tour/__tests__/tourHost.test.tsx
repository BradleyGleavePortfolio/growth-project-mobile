/**
 * TOUR-CARDS-C-M: what the host around the tabs does and nobody sees. How a tour of version 0.5 ended is told to the account
 * once (growth-project-mobile#1248, fix round 1), the numbers' display mode goes on, and the tips learn who reads. The real
 * host, card, stores and what the phone kept; only the account's answers are ours.
 */
import React from 'react';
import { AppState, Text, type AppStateStatus, type ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, render, screen } from '@testing-library/react-native';

let mockOn = true;
jest.mock('../../../config/featureFlags', () => {
  const flags = { ...jest.requireActual('../../../config/featureFlags').featureFlags, romanChat: true };
  Object.defineProperty(flags, 'clientTutorial', { get: () => mockOn });
  return { featureFlags: flags };
});
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true, useNavigation: () => mockNavigation }));
const mockNavigation = { addListener: () => () => undefined };
let mockUser: { id: string; coach_id?: string } | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const mockAsked: unknown[] = [];
let mockCoach: string | null = 'Sam Carter';
jest.mock('../../../hooks/useCommunity', () => ({
  useMyCoachName: (coachId: string | null | undefined) => { mockAsked.push(coachId ?? null); return { name: coachId ? mockCoach : null, loading: false }; },
}));
let mockMacros: unknown;
jest.mock('../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: mockMacros }) }));
const mockReport = jest.fn();
jest.mock('../../../macros/macroDisplayStore', () => ({ reportMacroDisplay: (answer: unknown) => mockReport(answer) }));
const mockAccount = { tour: { skipped: false, seen: [] as string[] }, up: true, held: null as Promise<void> | null, reads: 0, sent: [] as unknown[] };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: async () => {
      mockAccount.reads += 1;
      await mockAccount.held;
      if (!mockAccount.up) throw new Error('Network Error');
      return { data: { tour: mockAccount.tour } };
    },
    patch: async (_path: string, { tour }: { tour: { seen?: string[]; skipped?: true } }) => {
      if (!mockAccount.up) throw new Error('Network Error');
      mockAccount.sent.push(tour);
      mockAccount.tour = { skipped: mockAccount.tour.skipped || tour.skipped === true, seen: [...new Set([...mockAccount.tour.seen, ...(tour.seen ?? [])])] };
      return { data: { tour: mockAccount.tour } };
    },
  },
}));

import TourHost from '../TourHost';
import TourTip from '../TourTip';
import { TIP_IDS } from '../../../tour/tourTips';
import { markSeen, restartTour, tourCopyKey, useTourStore } from '../../../tour/tourStore';
import { initialTutorialState } from '../../../tutorial/tutorialMachine';
import { saveTutorial } from '../../../tutorial/tutorialStorage';
import type { TutorialStatus } from '../../../tutorial/types';

const appState = new Set<(state: AppStateStatus) => void>();
const area = React.createRef<ScrollView>();
const settle = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const front = async () => { await act(async () => { appState.forEach((heard) => { heard('background'); heard('active'); }); }); await settle(); };
const old = (status: TutorialStatus) => saveTutorial('u1', { state: { ...initialTutorialState(), status, stepIndex: 1 }, payload: null });
const app = async () => { await render(<TourHost><Text>Home</Text></TourHost>); await settle(); };
/** The app is closed: memory is gone, the phone's storage stays. */
const close = async () => { await cleanup(); useTourStore.setState(useTourStore.getInitialState(), true); };

beforeEach(async () => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, heard: (state: AppStateStatus) => void) => {
    appState.add(heard);
    return { remove: () => appState.delete(heard) };
  }) as never);
  await close();
  await AsyncStorage.clear();
  mockOn = true;
  mockUser = { id: 'u1', coach_id: 'c1' };
  mockCoach = 'Sam Carter';
  mockMacros = undefined;
  mockAsked.length = 0;
  mockReport.mockClear();
  Object.assign(mockAccount, { tour: { skipped: false, seen: [] }, up: true, held: null, reads: 0, sent: [] });
});
afterEach(cleanup);

describe('a tour of version 0.5, which left no copy on the phone', () => {
  it.each([
    ['skipped', 'paused', [{ skipped: true }]],
    ['seen to its end', 'completed', [{ seen: ['story'] }]],
    ['still open', 'active', []],
  ] as const)('%s there: the account is told that, once', async (_name, was, told) => {
    await old(was);
    await app();
    await front();
    await close();
    await app();
    await front();
    expect(mockAccount.sent).toEqual(told);
  });

  it('skipped there: no page has a tip, on this phone and on a new one', async () => {
    await old('paused');
    const page = () => render(<TourHost><TourTip id="train" page={area} /></TourHost>);
    await page();
    await settle();
    expect(!!screen.queryByTestId('tour-tip-train')).toBe(false);
    await close();
    await AsyncStorage.clear();
    await app();
    await screen.rerender(<TourHost><TourTip id="train" page={area} /></TourHost>);
    expect([!!screen.queryByTestId('tour-tip-train'), mockAccount.tour.skipped]).toEqual([false, true]);
  });

  it('the first opening after the update has no connection: told at the next one', async () => {
    await old('paused');
    mockAccount.up = false;
    await app();
    await close();
    mockAccount.up = true;
    await app();
    expect(mockAccount.sent).toEqual([{ skipped: true }]);
  });

  it('told once only: tips brought back on another phone stay, whatever this phone sends afterwards', async () => {
    await old('paused');
    await app();
    mockAccount.tour = { skipped: false, seen: [] };
    await act(async () => markSeen('home'));
    await settle();
    expect(mockAccount).toMatchObject({ sent: [{ skipped: true }, { seen: ['home'] }], tour: { skipped: false, seen: ['home'] } });
  });

  it('the account knows the Skip already: nothing is told', async () => {
    await old('paused');
    mockAccount.tour = { skipped: true, seen: [] };
    await app();
    expect(mockAccount).toMatchObject({ reads: 1, sent: [] });
  });

  it('skipped there, and "Show the tips again" tapped before the account has answered: the tap is the newer word', async () => {
    await old('paused');
    mockAccount.up = false;
    await app();
    await act(async () => restartTour());
    mockAccount.up = true;
    await front();
    await settle();
    expect(mockAccount).toMatchObject({ sent: [{ restart: true }], tour: { skipped: false, seen: [] } });
  });

  it('a copy beside it: it is not of 0.5, and says nothing', async () => {
    await old('paused');
    await AsyncStorage.setItem(tourCopyKey('u1'), JSON.stringify({ skipped: false, seen: [], unsent: { restart: false, skipped: false, seen: [] } }));
    await app();
    expect(mockAccount).toMatchObject({ sent: [], tour: { skipped: false, seen: [] } });
  });
});

describe('what the account is asked', () => {
  it('again when the app comes to the front, while a tip may still come; not after that', async () => {
    await app();
    await front();
    expect(mockAccount.reads).toBe(2);
    await close();
    mockAccount.tour = { skipped: false, seen: ['story', ...TIP_IDS] };
    mockAccount.reads = 0;
    await app();
    await front();
    expect(mockAccount.reads).toBe(1);
  });

  it('again as well while only the three pages are left (TOUR-STORIES-M)', async () => {
    mockAccount.tour = { skipped: false, seen: [...TIP_IDS] };
    await app();
    await front();
    expect([mockAccount.reads, mockAsked.at(-1)]).toEqual([2, 'c1']);
  });

  it('without a coach: again while one of their own four is left, and not after that', async () => {
    mockUser = { id: 'u1' };
    mockAccount.tour = { skipped: false, seen: ['story', 'train', 'food', 'calendar'] };
    await app();
    await front();
    expect(mockAccount.reads).toBe(2);
    await close();
    mockAccount.tour = { skipped: false, seen: ['story', 'train', 'food', 'calendar', 'you'] };
    mockAccount.reads = 0;
    await app();
    await front();
    await front();
    expect(mockAccount.reads).toBe(1);
  });

  it('a coach later: asked at once and at each return to the front, and the tip of Community comes with the coach\'s name', async () => {
    mockUser = { id: 'u1' };
    mockAccount.tour = { skipped: false, seen: ['story', 'train', 'food', 'calendar', 'you'] };
    await app();
    await front();
    expect([mockAccount.reads, new Set(mockAsked)]).toEqual([1, new Set([null])]);
    mockUser = { id: 'u1', coach_id: 'c1' };
    await screen.rerender(<TourHost><Text>Home</Text></TourHost>);
    await settle();
    expect([mockAccount.reads, mockAsked.at(-1)]).toEqual([2, 'c1']);
    await front();
    expect(mockAccount.reads).toBe(3);
    await screen.rerender(<TourHost><TourTip id="community" page={area} /></TourHost>);
    expect(screen.getByText(/^This is Community\. Sam's spaces/)).toBeTruthy();
  });

  it('a coach later, and the tips skipped on another phone since this one asked: none comes', async () => {
    mockUser = { id: 'u1' };
    mockAccount.tour = { skipped: false, seen: ['story', 'train', 'food', 'calendar', 'you'] };
    await app();
    mockAccount.tour = { ...mockAccount.tour, skipped: true };
    await front();
    mockUser = { id: 'u1', coach_id: 'c1' };
    await screen.rerender(<TourHost><Text>Home</Text></TourHost>);
    await settle();
    await screen.rerender(<TourHost><TourTip id="community" page={area} /></TourHost>);
    expect([!!screen.queryByTestId('tour-tip-community'), mockAccount.sent]).toEqual([false, []]);
  });

  it('the coach\'s name only while a tip may still come', async () => {
    mockAccount.tour = { skipped: true, seen: [] };
    await app();
    expect(new Set(mockAsked)).toEqual(new Set([null]));
    await close();
    mockAccount.tour = { skipped: false, seen: [] };
    await app();
    expect(mockAsked.at(-1)).toBe('c1');
  });
});

it('hands on how the numbers are shown, once for each answer', async () => {
  await app();
  expect(mockReport).not.toHaveBeenCalled();
  mockMacros = { macro_display_mode: 'simple' };
  await screen.rerender(<TourHost><Text>Home</Text></TourHost>);
  await screen.rerender(<TourHost><Text>Home</Text></TourHost>);
  expect(mockReport.mock.calls).toEqual([[{ macro_display_mode: 'simple' }]]);
});

it('without featureFlags.clientTutorial it only passes the tabs through: no question, no tip', async () => {
  mockOn = false;
  await render(<TourHost><Text>Home</Text><TourTip id="train" page={area} /></TourHost>);
  await settle();
  expect(screen.getByText('Home')).toBeTruthy();
  expect([mockAccount.reads, useTourStore.getState().visit]).toEqual([0, null]);
});
