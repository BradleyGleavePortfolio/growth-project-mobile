/**
 * More > Community (member wins) — App Review 1.2 (B-314-1): every other
 * member's win has Report and Block, the author can delete their own, a
 * filtered post keeps the draft with the server's reason, and load failures
 * say what happened with a retry. Also the render fix: the screen reads the
 * real feed contract (no blank cards, no "NaNd ago").
 */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CommunityScreen from '../CommunityScreen';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return {
    useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }),
  };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ size = 24, name }: { size?: number; name: string }) => require('react').createElement(require('react-native').View, { testID: name, style: { width: size, height: size } }) }));
jest.mock('../../../components/HapticPressable', () => {
  const React = require('react');
  const { Pressable } = require('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      onPress,
      testID,
    }: {
      children: React.ReactNode;
      onPress?: () => void;
      testID?: string;
    }) => React.createElement(Pressable, { onPress, testID }, children),
  };
});
jest.mock('../../../components/SkeletonLoader', () => ({
  SkeletonCard: () => null,
}));
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'u-me', coach_id: 'u-coach' }),
}));
const mockCapture = jest.fn();
jest.mock('../../../services/sentry', () => ({
  captureError: (...a: unknown[]) => mockCapture(...a),
}));

const mockGetFeed = jest.fn();
const mockPostWin = jest.fn();
const mockDeleteWin = jest.fn();
jest.mock('../../../api/communityWinsApi', () => ({
  communityWinsApi: {
    getFeed: (...a: unknown[]) => mockGetFeed(...a),
    postWin: (...a: unknown[]) => mockPostWin(...a),
    deleteWin: (...a: unknown[]) => mockDeleteWin(...a),
  },
}));
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));
const mockReport = jest.fn();
const mockBlock = jest.fn();
const mockListNotices = jest.fn();
jest.mock('../../../api/communitySafetyApi', () => {
  const actual = jest.requireActual('../../../api/communitySafetyApi');
  return {
    ...actual,
    communitySafetyApi: {
      report: (...a: unknown[]) => mockReport(...a),
      block: (...a: unknown[]) => mockBlock(...a),
      listNotices: () => mockListNotices(),
    },
  };
});

const OTHER_WIN = {
  id: 'win-other',
  userId: 'u-alice',
  displayName: 'Alice',
  title: 'Deadlift PR',
  description: '100 kg',
  createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  isMine: false,
};
const MY_WIN = {
  id: 'win-mine',
  userId: 'u-me',
  displayName: 'Sam',
  title: 'Seven day streak',
  description: 'Stretched every day',
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  isMine: true,
};

async function renderScreen() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <CommunityScreen />
    </QueryClientProvider>,
  );
}

let alertSpy: jest.SpyInstance;
beforeEach(() => {
  mockGetFeed.mockReset().mockResolvedValue([OTHER_WIN, MY_WIN]);
  mockPostWin.mockReset();
  mockDeleteWin.mockReset().mockResolvedValue(undefined);
  mockReport.mockReset().mockResolvedValue(undefined);
  mockBlock.mockReset().mockResolvedValue(undefined);
  mockCapture.mockReset();
  mockNavigate.mockReset();
  mockListNotices.mockReset().mockResolvedValue({ notices: [], unread_count: 0 });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  // SafetyMenu raises its follow-up Alerts at once on Android; on iOS it waits for the Modal's
  // onDismiss (Opus R5-B4, driven in SafetyMenu.test).
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
});
const realOS = Platform.OS;
afterEach(() => {
  alertSpy.mockRestore();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
});


const holds = (part: Part, id: string): boolean => part.props?.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
/** The smallest part that holds the title and Share a win. */
function head(part: Part): Part {
  const next = (part.children ?? []).find((c): c is Part => typeof c !== 'string' && holds(c, 'wins-share') && JSON.stringify(c).includes('Wins from your team'));
  return next ? head(next) : part;
}
const words = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : words(c))).join('');
it.each([[390, 844, 1], [375, 667, 1], [320, 568, 1], [320, 568, 1.3], [375, 667, 1.3], [390, 844, 1.3], [390, 844, 2], [320, 568, 2], [375, 667, 3.1]])('LS-1193: %i by %i, text %f: the title, the line and Share a win are whole and do not touch', async (width, height, fontScale) => {
  const view = await renderScreen();
  await view.findByText('Deadlift PR');
  const json = view.toJSON() as unknown as Part | Part[];
  const top = head(Array.isArray(json) ? { type: '', props: {}, children: json } : json);
  const all = onPhone([{ type: 'View', props: { style: { width } }, children: [top] }], { width, height, fontScale });
  const at = (test: (p: Part) => boolean) => all.find((p) => test(p.part))!;
  const share = at((p) => p.props?.testID === 'wins-share');
  const title = at((p) => p.type === 'Text' && words(p) === 'Community');
  const line = at((p) => p.type === 'Text' && words(p) === 'Wins from your team');
  const label = at((p) => p.type === 'Text' && words(p) === 'Share a win');
  // eslint-disable-next-line no-console
  console.log(`LS-1193 wins ${width} ${fontScale}`, JSON.stringify([title, line, share, label].map(({ x, y, width: w, height: h }) => [x, y, w, h].map(Math.round))));
  expect(share.x).toBeGreaterThanOrEqual(23.9);
  expect(share.x + share.width).toBeLessThanOrEqual(width - 23.9);
  expect(title.x + title.width).toBeLessThanOrEqual(width - 23.9);
  expect(line.x + line.width).toBeLessThanOrEqual(width - 23.9);
  const beside = share.x >= Math.max(title.x + title.width, line.x + line.width) - 0.5;
  const under = share.y >= line.y + line.height - 0.5;
  expect(beside || under).toBe(true);
});
