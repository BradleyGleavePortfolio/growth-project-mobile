/**
 * LO-1174-1. One event, laid out by the phone's own engine (testSupport/phoneScreen, which breaks a word that is wider than
 * its room by its letters, as a phone does): the word on each button is whole.
 * Real: the page. Stood in: the hooks' answers, the navigator, icons (a box of their size).
 */
import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => {
  const { View } = require('react-native');
  return { Ionicons: ({ size }: { size: number }) => <View style={{ width: size, height: size }} /> };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true, canGoBack: () => true, getState: () => ({ index: 1 }) }), useRoute: () => ({ key: 'k', params: { eventId: 'e-1' } }), useIsFocused: () => true, useFocusEffect: () => undefined,
}));
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: 'ws' } }) }));
let mockStatus: string | null = null;
jest.mock('../../../hooks/useCommunityEvents', () => ({
  useCommunityEvent: () => ({ isLoading: false, isError: false, refetch: jest.fn(), data: {
    id: 'e-1', workspace_id: 'ws', title: 'Sunday walk along the river', description: 'Meet at the bridge.', state: 'scheduled', starts_at: '2026-12-27T09:00:00.000Z', ends_at: null,
    external_url: 'https://example.com/map', canceled: false, viewer_rsvp_status: mockStatus, rsvp_counts: { going: 3, maybe: 1, declined: 0, attended: 0, missed: 0 },
  } }),
  useRsvpEvent: () => ({ mutate: jest.fn(), isPending: false }),
}));
import CommunityEventDetailScreen from '../CommunityEventDetailScreenOld';

const PHONES = [[320, 568, 20], [360, 640, 24], [375, 667, 20], [390, 844, 47], [402, 874, 62]] as const;
const words = (p: Part): string => (p.children ?? []).map((c) => (typeof c === 'string' ? c : words(c))).join('');
const os = Platform.OS;
afterEach(() => { Platform.OS = os; });
jest.setTimeout(120_000);
it.each([['going', 1], ['going', 1.3], ['going', 2], ['going', 3.1], ['maybe', 2], [null, 2], [null, 3.1]] as const)('answer %s, text times %s: no button breaks a word by its letters or stands past the edge', async (status, fontScale) => {
  mockStatus = status;
  const wrong: string[] = [];
  for (const [width, height, top] of PHONES) {
    const view = await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><CommunityEventDetailScreen /></SafeAreaProvider>);
    const placed = onPhone([view.toJSON() as unknown as Part], { width, height, fontScale, insets: { top, bottom: 0, left: 0, right: 0 } });
    for (const p of placed) {
      if (p.part.type !== 'Text') continue;
      const said = words(p.part), css = StyleSheet.flatten(p.part.props.style as object) as { lineHeight?: number; fontSize?: number };
      const lines = Math.round(p.height / ((css.lineHeight ?? (css.fontSize ?? 14) * 1.21) * fontScale));
      if (p.x + p.width > width + 0.5) wrong.push(`${width}: "${said}" ends at ${Math.round(p.x + p.width)}`);
      if (/^(Withdraw|Maybe|Going|Change to maybe|Can.t make it|Selected: maybe|Switch to going|Open link in browser)$/.test(said) && lines > said.split(' ').length) wrong.push(`${width}: "${said}" on ${lines} lines`);
    }
    await view.unmount();
  }
  expect(wrong).toEqual([]);
});
