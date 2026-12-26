/**
 * TOUR-STORIES-M, LS round 1, B1: the second of two quick taps on Start belongs to nobody. The pages are gone with the first
 * one, so what lies under that finger then is Home, and on a phone of 375 by 667 its button "+ 8 oz".
 * The same for quick taps through the pages, and for "Skip tips". The real host, pages and store, laid out as on the phone. What takes the tap is the last part drawn at that place.
 */
import React from 'react';
import { Dimensions, Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

jest.mock('../../../config/featureFlags', () => ({
  featureFlags: { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientTutorial: true, romanChat: true },
}));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const mockUser = { id: 'u1', firstName: 'Jordan', coach_id: 'c1' };
jest.mock('../../../hooks/useCommunity', () => ({ useMyCoachName: () => ({ name: 'Sam', settled: true }) }));
jest.mock('../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
const mockTour = { skipped: false, seen: [] as string[] };
jest.mock('../../../services/api', () => {
  type Sent = { tour: { skipped?: boolean; seen?: string[] } };
  return {
    __esModule: true,
    default: {
      get: async () => ({ data: { tour: { ...mockTour } } }),
      patch: async (_path: string, { tour }: Sent) => { Object.assign(mockTour, { skipped: mockTour.skipped || !!tour.skipped, seen: [...mockTour.seen, ...(tour.seen ?? [])] }); return { data: { tour: { ...mockTour } } }; },
    },
  };
});

import TourHost from '../TourHost';
import { useTourStore } from '../../../tour/tourStore';

const PHONES = [
  { width: 375, height: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { width: 390, height: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
];
const HIDDEN = { includeHiddenElements: true };
const wait = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

beforeEach(async () => {
  await AsyncStorage.clear();
  Object.assign(mockTour, { skipped: false, seen: [] });
  useTourStore.setState(useTourStore.getInitialState(), true);
});
afterEach(cleanup);

/** The parts a finger goes through: pointerEvents none with all in it, and box-none alone. */
function untouched(part: Part | string, none = false, found = new Set<Part>()): Set<Part> {
  if (typeof part === 'string') return found;
  const how = part.props.pointerEvents;
  if (none || how === 'none' || how === 'box-none') found.add(part);
  (part.children ?? []).forEach((child) => untouched(child, none || how === 'none', found));
  return found;
}

/** Home behind the pages, laid out as on the phone. `under`: what a finger at this place would press. */
async function stand(glass: (typeof PHONES)[number]) {
  const window = { width: glass.width, height: glass.height, scale: 2, fontScale: 1 };
  Dimensions.set({ window, screen: window });
  const view = await render(
    <SafeAreaInsetsContext.Provider value={glass.insets}>
      <View style={{ flex: 1 }}>
        <TourHost><Pressable testID="on-home" accessibilityLabel="Add 8 oz" onPress={() => undefined} style={{ flex: 1 }} /></TourHost>
      </View>
    </SafeAreaInsetsContext.Provider>,
  );
  await wait(20);
  const laid = () => onPhone(view.container.children as unknown as Part[], { width: glass.width, height: glass.height, fontScale: 1 });
  const under = (x: number, y: number) => {
    const through = new Set((view.container.children as unknown as Part[]).flatMap((part) => [...untouched(part)]));
    return laid().filter((p) => !through.has(p.part) && x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height).at(-1)?.part.props.testID;
  };
  const button = laid().find((p) => p.part.props.testID === 'tour-story-next')!; // at the same place on each page
  return { under, finger: [button.x + button.width * 0.75, button.y + button.height / 2] as const };
}
const tap = async (words: string) => { await wait(450); await fireEvent.press(screen.getByText(words)); };

it.each(PHONES)('$width by $height: the second of two quick taps on Start reaches nothing on Home; a moment later Home answers', async (glass) => {
  const { under, finger } = await stand(glass);
  await tap('Next');
  await tap('Next');
  await wait(450);
  expect(under(...finger)).not.toBe('on-home');
  await fireEvent.press(screen.getByText('Start'));
  expect(screen.queryByTestId('tour-story')).toBeNull();
  await wait(120); // the same finger again
  expect(under(...finger)).not.toBe('on-home');
  await wait(600);
  expect(under(...finger)).toBe('on-home');
});

it('a finger that taps one place five times a second, through the pages and three times more, reaches nothing on Home until it rests', async () => {
  const { under, finger } = await stand(PHONES[0]);
  let more = 0;
  for (let i = 0; i < 40 && more < 3; i++) {
    await wait(200);
    expect(under(...finger)).not.toBe('on-home');
    const next = screen.queryByTestId('tour-story-next');
    if (next) await fireEvent.press(next);
    else { more += 1; await fireEvent(screen.getByTestId('tour-rest', HIDDEN), 'touchStart'); }
  }
  expect(more).toBe(3);
  await wait(600);
  expect(under(...finger)).toBe('on-home');
});

it('"Skip tips": the second of two quick taps reaches nothing on Home either', async () => {
  const { under } = await stand(PHONES[0]);
  const places = [40, 187, 335].flatMap((x) => [400, 520, 640].map((y) => [x, y] as const)); // the sheet stood there
  await tap('Skip');
  await tap('Skip tips');
  expect(screen.queryByTestId('tour-story')).toBeNull();
  await wait(120);
  expect(places.filter((place) => under(...place) === 'on-home')).toEqual([]);
  await wait(600);
  expect(places.filter((place) => under(...place) !== 'on-home')).toEqual([]);
});

it('a screen reader finds Home at once, and nothing of what takes that tap', async () => {
  await stand(PHONES[1]);
  await tap('Next');
  await tap('Next');
  await tap('Start');
  expect(screen.getByTestId('tour-rest', HIDDEN).props.accessible).toBeUndefined();
  expect([screen.queryByTestId('tour-rest'), !!screen.getByLabelText('Add 8 oz')]).toEqual([null, true]);
});
