/**
 * LS-1066 B2 (B-TEST, review only; LS lens on growth-project-mobile#1066 at 79173ba9; the PR's "Found, not fixed" 2):
 * KT-3, an action offered that the server refuses. In a closed 1:1 chat her rows still on the phone read Not sent with
 * Try again, and the server refuses every Try again while the chat is closed (offline the tap changes nothing: the row
 * waits and is drawn Not sent again). A space never draws this: it hides a closed space's stream
 * (CommunitySpaceChatScreen.tsx:510-514), and where its row knows the server cannot take the text it draws no Try again
 * (SpaceChatRow `rejected`, FR-871R6 Sol B871-2). Closed, her text and photo rows keep Not sent and Delete (nothing she
 * queued vanishes) and offer no Try again; open, Try again is as it was. The closed case is red at 79173ba9. Made-up people.
 */
import React from 'react';
import { Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockDisk = new Map<string, string>();
jest.mock('../../../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: () => undefined,
    getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => { mockDisk.set(k, v); },
    delete: async (k: string) => { mockDisk.delete(k); },
    getAllKeys: async () => [...mockDisk.keys()],
  },
}));
jest.mock('../../../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('../../../../../config/featureFlags', () => ({ featureFlags: { communityVoiceNotes: true } }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn(), getState: () => ({ routeNames: [] }) }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, right: 0, bottom: 34, left: 0 }) }));
jest.mock('../../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1' }) }));
jest.mock('../../../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: null }),
  isEffectivelyOnline: jest.requireActual('../../../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
jest.mock('../../../SafetyMenu', () => {
  const { Text } = jest.requireActual('react-native');
  return { __esModule: true, default: (p: { testID: string; trigger?: boolean }) => (p.trigger === false ? null : <Text testID={p.testID}>menu</Text>) };
});
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('../../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));

/* eslint-disable @typescript-eslint/no-var-requires */
const OneToOneChat = require('../OneToOneChat').default as typeof import('../OneToOneChat').default;
/* eslint-enable @typescript-eslint/no-var-requires */
type Props = import('../OneToOneChat').OneToOneChatProps;

const COACH = { id: 'coach-1', name: 'Sam Okafor', is_coach: true };
const ME = { id: 'me-1', name: 'Dana Reyes' };
const msg = (id: string, at: string, who: { id: string; name: string; is_coach?: boolean }) => ({
  id, cohort_id: 'dm', sender_user_id: who.id, body: `body ${id}`, kind: 'text', created_at: at, updated_at: at,
  edited: false, deleted: false, parent_message_id: null, voice_note: null,
  sender: { id: who.id, name: who.name, avatar_url: null, is_coach: !!who.is_coach },
}) as unknown as Props['messages'][number];
const PAGE = () => [msg('m3', '2026-10-22T10:05:00.000Z', COACH), msg('m2', '2026-10-22T09:30:00.000Z', ME)];
// Her rows still on the phone: a text waiting to go, a text the server refused when the chat closed, and a photo.
const waiting = { localId: 'l-1', key: 'l-1', cohortId: 'dm:t-1', body: 'Queued words', createdAt: '2026-10-22T10:10:00.000Z', state: 'waiting' as const };
const refused = { ...waiting, localId: 'l-2', key: 'l-2', body: 'Refused words', createdAt: '2026-10-22T10:11:00.000Z', state: 'failed' as const, reason: 'closed' as const };
const photo = { id: 'p-1', userId: 'me-1', cohortId: 'dm:t-1', uri: 'file:///p.jpg', width: 800, height: 600, createdAt: '2026-10-22T10:12:00.000Z', state: 'failed' as const };
const props = (over: Partial<Props> = {}): Props => ({
  chatKey: 'dm:t-1', messages: PAGE(), pending: { texts: [waiting, refused], photos: [photo] }, viewer: { id: 'me-1', name: 'Dana Reyes', isCoach: false, coachId: 'coach-1' },
  onSend: jest.fn(), place: 'dm', transport: { report: jest.fn(async () => ({})), block: jest.fn(async () => ({})) },
  list: { hasNextPage: false, isFetchingNextPage: false, pageCount: 1, fetchNextPage: jest.fn() },
  readCursor: null, readSettled: true, ...over,
});
let qc: QueryClient;
const draw = async (over: Partial<Props> = {}) => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><OneToOneChat {...props(over)} /></QueryClientProvider>);
};
const realOS = Platform.OS;
beforeEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); mockDisk.clear(); });
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); qc?.clear(); });

describe('LS-1066 B2: a closed chat offers no Try again on her rows still on the phone (KT-3)', () => {
  it('closed: her text and photo rows read Not sent and keep Delete, and none offers Try again', async () => {
    const r = await draw({ closed: true });
    expect(r.getByTestId('space-chat-no-access')).toBeTruthy();
    for (const id of ['l-1', 'l-2', 'p-1']) {
      expect(r.getByTestId(`space-chat-failed-${id}`).props.children).toBe('Not sent');
      expect(r.getByTestId(`space-chat-discard-${id}`)).toBeTruthy();
      expect(r.getByTestId(`space-chat-local-menu-${id}`)).toBeTruthy();
      expect(r.queryByTestId(`space-chat-retry-${id}`)).toBeNull();
    }
    expect(r.queryByLabelText('Try again')).toBeNull();
  });

  it('control, open: a Not sent row keeps Try again and Delete, as in a space', async () => {
    const r = await draw({ pending: { texts: [{ ...refused, reason: undefined }], photos: [photo] } });
    for (const id of ['l-2', 'p-1']) {
      expect(r.getByTestId(`space-chat-retry-${id}`)).toBeTruthy();
      expect(r.getByTestId(`space-chat-discard-${id}`)).toBeTruthy();
    }
  });
});
