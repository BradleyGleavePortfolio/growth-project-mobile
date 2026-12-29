/**
 * CLIP-PAGE-M: the exercise's page with its clip, laid out by the phone's own engine with the app's own letters: a wide and a
 * square clip on five phones at 100 and 130 percent text. The clip is as wide as the words and as high as its shape says,
 * nothing is cut or lies over another, the whole clip is on the first screen above a long history, and full screen it fills
 * the phone.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { forgetPlayers, players } from '../../../testSupport/fakeVideo';
import { PHONES, type LinePhone } from '../../../testSupport/linePages';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { forgetFilms } from '../active-workout/line/clipFilms';
import ExerciseDetailScreen from '../ExerciseDetailScreen';

jest.mock('expo-video', () => jest.requireActual('../../../testSupport/fakeVideo').fakeVideo());
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...asked: unknown[]) => mockGet(...asked), defaults: { baseURL: 'http://test.local' } } }));
const mockNavigation = { isFocused: () => true, addListener: () => () => undefined, setOptions: () => undefined, navigate: () => undefined };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation }));

const PAGE = {
  id: 'seed:legs-013', slug: 'seed:legs-013', name: 'Dumbbell Romanian Deadlift', category: 'legs', primaryMuscle: 'hamstrings', secondaryMuscles: ['glutes', 'lower back'],
  equipment: ['dumbbell'], difficulty: '', playbackUrl: 'https://files.example/legs.mp4?token=1', gifUrl: null,
  instructions: ['Stand tall with a dumbbell in each hand, your feet as wide as your hips.', 'Push your hips back and let the dumbbells slide down along your legs.', 'Stop when your back would round, then stand up again.'],
};
/** The navigator's bar above the page: the phone's own edge and 56 points. The tabs under it: 53 points and the phone's own edge. */
const [BAR, TABS] = [56, 53];
/** Forty workouts, newest first: the page draws them all. */
const session = (n: number) => {
  const top_set = { weight_lbs: 135 - n, reps: 10 };
  return { workout_id: `w${n}`, date: new Date(Date.UTC(2026, 11, 20 - 3 * n)).toISOString().slice(0, 10), sets: 3, reps_per_set: [10, 10, 10], weight_per_set_lbs: [135 - n, 135 - n, 135 - n], rpe: null, top_set, est_1rm_lbs: null, volume_lbs: 30, coach_comments: [] };
};
const SESSIONS = Array.from({ length: 40 }, (_, n) => session(n));
const point = ({ date, top_set }: (typeof SESSIONS)[number]) => ({ date, top_set });
const LONG = { best: point(SESSIONS[0]), first: point(SESSIONS[39]), sessions: SESSIONS };
const client = new QueryClient();

beforeEach(() => {
  jest.useFakeTimers();
  forgetPlayers();
  mockGet.mockImplementation((url: string) => (url.startsWith('/exercise-catalog/') ? Promise.resolve({ data: PAGE }) : Promise.resolve({ data: LONG })));
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); });

const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
const find = (parts: Array<Part | string>, testID: string): Part | undefined => {
  for (const part of parts) {
    if (typeof part === 'string') continue;
    const found = part.props.testID === testID ? part : find(part.children ?? [], testID);
    if (found) return found;
  }
  return undefined;
};
const drawn = (testID: string) => find([screen.toJSON() as unknown as Part | Part[]].flat(), testID)!;
const by = (all: Placed[], testID: string) => all.find((one) => one.part.props.testID === testID)!;

const cases = (Object.keys(PHONES) as LinePhone[]).flatMap((phone) => [1, 1.3].flatMap((scale) => (['wide', 'square'] as const).map((shape) => [phone, scale, shape] as const)));
it.each(cases)('%s, text %s, a %s clip', async (phone, scale, shape) => {
  const [W, H, top, bottom] = PHONES[phone];
  const window = { width: W, height: H, scale: 3, fontScale: scale };
  Dimensions.set({ window, screen: window });
  const insets = { top, bottom, left: 0, right: 0 };
  await render(
    <SafeAreaProvider initialMetrics={{ insets, frame: { x: 0, y: 0, width: W, height: H } }}>
      <QueryClientProvider client={client}><ExerciseDetailScreen route={{ params: { idOrSlug: PAGE.id } } as never} navigation={mockNavigation as never} /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await act(async () => { await jest.advanceTimersByTimeAsync(1); });
  await players[0].loaded(shape === 'wide' ? 1280 : 720, 720);

  const all = onPhone([drawn('exercise-detail-screen')], { width: W, height: H - top - BAR, fontScale: scale, insets });
  const frame = by(all, 'exercise-detail-clip');
  const col = W - 48;
  expect([frame.x, frame.width]).toEqual([24, col]);
  expect(Math.abs(frame.height - col * (shape === 'wide' ? 0.6667 : 0.905))).toBeLessThanOrEqual(1);
  // The film fills its frame, and with it on the page's first screen the name stands above it.
  const film = by(all, 'clip-view');
  expect([film.x, film.y, film.width, film.height]).toEqual([frame.x, frame.y, frame.width, frame.height]);
  expect(frame.y + frame.height).toBeLessThanOrEqual(H - top - BAR - bottom - TABS);
  const rows = all.filter((one) => /^exercise-history-row-/.test(String(one.part.props.testID)));
  expect(rows).toHaveLength(40);
  const tiles = by(all, 'exercise-history-tiles');
  expect(tiles.y - frame.y - frame.height).toBeCloseTo(18, 0); // as far as every section under it
  const texts = all.filter((one) => one.part.type === 'Text');
  expect(texts.map((one) => words(one.part)).slice(0, 2)).toEqual([PAGE.name, 'Legs · Dumbbell']);
  for (const one of texts) expect([words(one.part), one.y >= 0, one.x >= 23.5, one.x + one.width <= W - 23.5]).toEqual([words(one.part), true, true, true]);
  expect(texts[1].y + texts[1].height).toBeLessThanOrEqual(frame.y);
  expect(texts[2].y).toBeGreaterThanOrEqual(frame.y + frame.height);

  // Full screen: the whole phone, and the film as large as that.
  await fireEvent.press(screen.getByTestId('clip'));
  const large = onPhone([drawn('clip-full')], { width: W, height: H, fontScale: scale, insets });
  for (const id of ['clip-full', 'clip-view']) expect([by(large, id).x, by(large, id).y, by(large, id).width, by(large, id).height]).toEqual([0, 0, W, H]);
});
