/**
 * LO seat, mobile#1326 round 1, C2: a clip on a page of the workout, drawn by the page's own frame: it moves by itself, without sound, over and
 * over, next to the client's music, and only while the page is in front. Only the phone's video part is faked.
 */
import React from 'react';
import { AppState, StyleSheet, type AppStateStatus } from 'react-native';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Exercise } from '../../../../../api/exerciseLibraryApi';
import { forgetPlayers, players } from '../../../../../testSupport/fakeVideo';
import { forgetFilms } from '../clipFilms';
import { useClipSlot } from '../clipSlot';
import { LinePage, type LineDraw } from '../LinePage';

jest.mock('expo-video', () => jest.requireActual('../../../../../testSupport/fakeVideo').fakeVideo());
jest.mock('../../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: jest.fn(async () => { throw new Error('no signal'); }) } }));
let mockStill = false;
jest.mock('../../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockStill }));
let mockFront = true;
let mockHere: string[] = [];
const mockHeard: Record<string, Set<() => void>> = { focus: new Set(), blur: new Set() };
const mockNavigation = {
  navigate: jest.fn(), getState: () => ({ routeNames: mockHere }), isFocused: () => mockFront,
  addListener: (name: string, fn: () => void) => { mockHeard[name].add(fn); return () => { mockHeard[name].delete(fn); }; },
};
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation }));
/** Another page comes over this one, or goes away again. */
const front = (yes: boolean) => act(async () => { mockFront = yes; mockHeard[yes ? 'focus' : 'blur'].forEach((fn) => fn()); });

const GOBLET = 'seed:legs-027';
const link = 'https://files.example/legs-027.mp4?token=1';
let client: QueryClient;
let state: (next: AppStateStatus) => void = () => undefined;

const NUMBERS: LineDraw[] = [{ kind: 'name', text: 'Goblet Squat' }, { kind: 'lead', text: '35 lb, 10 times' }];
let type: (yes: boolean) => void = () => undefined;
function Page({ dark }: { dark?: boolean }) {
  const [typing, setTyping] = React.useState(false);
  type = setTyping;
  const clip = useClipSlot({ exerciseId: GOBLET, exerciseName: 'Goblet Squat' });
  return <LinePage page="now" typing={typing} dark={dark} top="dots" onTop={() => undefined} button={{ label: 'Done', onPress: () => undefined }} groups={clip ? [[clip], NUMBERS] : [NUMBERS]} />;
}
const tree = (dark = false) => (
  <QueryClientProvider client={client}>
    <SafeAreaProvider initialMetrics={{ insets: { top: 59, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 393, height: 852 } }}><Page dark={dark} /></SafeAreaProvider>
  </QueryClientProvider>
);
/** The page, with the clip in hand but its first picture not yet there. */
const open = async (dark = false) => {
  await render(tree(dark));
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
};
const has = (url: string | null) => client.setQueryData(['exercises', 'by-id', GOBLET], { id: GOBLET, video_url: url } as unknown as Exercise);
const hidden = { includeHiddenElements: true };
const view = () => screen.getByTestId('clip-view', hidden).props;
const cover = () => screen.queryByTestId('clip-cover', hidden);
/** The first picture of the clip stands on the page. */
const firstPicture = () => act(async () => { (view().onFirstFrameRender as () => void)(); });

beforeEach(() => {
  jest.useFakeTimers();
  [mockStill, mockFront, mockHere] = [false, true, ['WorkoutMain', 'ActiveWorkout', 'ExerciseDetail']];
  mockNavigation.navigate.mockClear();
  forgetPlayers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  has(link);
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((name, fn) => {
    if (name === 'change') state = (next) => { AppState.currentState = next; (fn as (to: AppStateStatus) => void)(next); };
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

it('while the client types a number the clip is not drawn, and does not play unseen', async () => {
  await open();
  await players[0].loaded();
  await firstPicture();
  expect(players[0].playing).toBe(true);
  await act(async () => type(true));
  expect(screen.queryByTestId('clip-view', hidden)).toBeNull();
  expect(players[0].playing).toBe(false);
});
