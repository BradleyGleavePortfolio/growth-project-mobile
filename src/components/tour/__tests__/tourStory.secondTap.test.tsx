/**
 * TOUR-STORIES-M, LS round 1, B1: the second of two quick taps on Start belongs to nobody. The pages are gone with the first
 * one, so what lies under that finger then is Home, and on a phone of 375 by 667 its button "+ 8 oz".
 * The real host, pages and store, laid out as on the phone. What takes the tap is the last part drawn at that place.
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
  return {
    __esModule: true,
    default: {
      get: async () => ({ data: { tour: { ...mockTour } } }),
      patch: async (_path: string, sent: { tour: { seen?: string[] } }) => { mockTour.seen = [...mockTour.seen, ...(sent.tour.seen ?? [])]; return { data: { tour: { ...mockTour } } }; },
    },
  };
});

import TourHost from '../TourHost';
import { useTourStore } from '../../../tour/tourStore';

const PHONES = [
  { width: 375, height: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { width: 390, height: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
];
const wait = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

beforeEach(async () => {
  await AsyncStorage.clear();
  mockTour.seen = [];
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

it.each(PHONES)('$width by $height: the second of two quick taps on Start reaches nothing on Home; a moment later Home answers', async (glass) => {
  const window = { width: glass.width, height: glass.height, scale: 2, fontScale: 1 };
  Dimensions.set({ window, screen: window });
  const view = await render(
    <SafeAreaInsetsContext.Provider value={glass.insets}>
      <View style={{ flex: 1 }}>
        <TourHost><Pressable testID="on-home" accessibilityLabel="Add 8 oz" onPress={() => undefined} style={{ flex: 1 }} /></TourHost>
      </View>
    </SafeAreaInsetsContext.Provider>,
  );
  const laid = () => onPhone(view.container.children as unknown as Part[], { width: glass.width, height: glass.height, fontScale: 1 });
  /** What a finger at this place would press. */
  const under = (x: number, y: number) => {
    const through = new Set((view.container.children as unknown as Part[]).flatMap((part) => [...untouched(part)]));
    return laid().filter((p) => !through.has(p.part) && x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height).at(-1)?.part.props.testID;
  };
  await wait(20);
  await wait(450);
  await fireEvent.press(screen.getByText('Next'));
  await wait(450);
  await fireEvent.press(screen.getByText('Next'));
  await wait(450);
  const start = laid().find((p) => p.part.props.testID === 'tour-story-next')!;
  const finger = [start.x + start.width * 0.75, start.y + start.height / 2] as const;
  expect(under(...finger)).not.toBe('on-home');
  await fireEvent.press(screen.getByText('Start'));
  expect(screen.queryByTestId('tour-story')).toBeNull();
  await wait(120); // the same finger again
  expect(under(...finger)).not.toBe('on-home');
  await wait(600);
  expect(under(...finger)).toBe('on-home');
});
