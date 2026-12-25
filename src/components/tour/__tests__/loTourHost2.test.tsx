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

/** Second look of audit LO: attacks, not for the pull request. */
const again = async (user: typeof mockUser) => { mockUser = user; await screen.rerender(<TourHost><Text>Home</Text></TourHost>); await settle(); };
const DONE = ['train', 'food', 'calendar', 'you'];

it('no coach, the four done: drawn again and again nobody is asked; the coach comes: one question, and none for each drawing after it', async () => {
  mockUser = { id: 'u1' };
  mockAccount.tour = { skipped: false, seen: DONE };
  await app();
  for (let i = 0; i < 3; i++) { await again({ id: 'u1' }); await front(); }
  expect(mockAccount.reads).toBe(1);
  await again({ id: 'u1', coach_id: 'c1' });
  for (let i = 0; i < 3; i++) await again({ id: 'u1', coach_id: 'c1' });
  mockCoach = 'Kim Lee';
  await again({ id: 'u1', coach_id: 'c2' });
  expect(mockAccount.reads).toBe(2);
});

it('the coach comes when all six are done: no question', async () => {
  mockUser = { id: 'u1' };
  mockAccount.tour = { skipped: false, seen: [...TIP_IDS] };
  await app();
  await again({ id: 'u1', coach_id: 'c1' });
  await front();
  expect(mockAccount.reads).toBe(1);
});

it('the coach comes while there is no connection: asked again at the next return, and the skip of the other phone holds', async () => {
  mockUser = { id: 'u1' };
  mockAccount.tour = { skipped: false, seen: DONE };
  await app();
  mockAccount.up = false;
  mockAccount.tour = { skipped: true, seen: DONE };
  await again({ id: 'u1', coach_id: 'c1' });
  mockAccount.up = true;
  await front();
  await screen.rerender(<TourHost><TourTip id="community" page={area} /></TourHost>);
  expect([mockAccount.reads, !!screen.queryByTestId('tour-tip-community')]).toEqual([3, false]);
});

it('a skip said by a client without a coach stays when the coach comes', async () => {
  mockUser = { id: 'u1' };
  mockAccount.tour = { skipped: true, seen: ['train'] };
  await app();
  await front();
  await again({ id: 'u1', coach_id: 'c1' });
  await screen.rerender(<TourHost><TourTip id="community" page={area} /></TourHost>);
  expect([mockAccount.reads, !!screen.queryByTestId('tour-tip-community')]).toEqual([1, false]);
});
void [markSeen, restartTour, tourCopyKey, old, close, mockReport];
