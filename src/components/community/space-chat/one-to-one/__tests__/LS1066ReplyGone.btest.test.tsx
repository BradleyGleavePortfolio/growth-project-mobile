/**
 * LS-1066 B1 (B-TEST, review only; LS lens on growth-project-mobile#1066 at 79173ba9): in the 1:1 body a message's words
 * do not follow it when it goes. A space ends reply mode, reads a waiting reply's quote as "Message removed" and keeps
 * only the id in the outbox once the answered message is deleted, removed or left out of a whole read (useSpaceChat.ts
 * FR-909: isGone, pending, forget; CommunitySpaceChatScreen.test.tsx LO-909 B1, LS909-B1c, LS-909R2B B1, LO-909R2 B1).
 * The body copies reply mode and draws her rows on the phone, but knows a message as gone only while its row is still
 * in the list marked deleted, and never for a row on the phone. Each case is red at 79173ba9. Made-up people.
 */
import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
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
const PEER = { id: 'u-2', name: 'Jo Bell' };
const msg = (id: string, at: string, who: { id: string; name: string; is_coach?: boolean }, extra: Record<string, unknown> = {}) => ({
  id, cohort_id: 'dm', sender_user_id: who.id, body: `body ${id}`, kind: 'text', created_at: at, updated_at: at,
  edited: false, deleted: false, parent_message_id: null, voice_note: null,
  sender: { id: who.id, name: who.name, avatar_url: null, is_coach: !!who.is_coach }, ...extra,
}) as unknown as Props['messages'][number];
const PAGE = () => [
  msg('m3', '2026-10-22T10:05:00.000Z', COACH),
  msg('m2', '2026-10-22T09:30:00.000Z', ME),
  msg('m1', '2026-10-22T08:00:00.000Z', COACH),
];
const JO = (extra: Record<string, unknown> = {}) => msg('m7', '2026-10-22T10:15:00.000Z', PEER, extra);
// Her reply to Jo's m7, still on the phone, with the quote it was written against.
const REPLY = {
  localId: 'l-1', key: 'l-1', cohortId: 'dm:t-1', body: 'On it', createdAt: '2026-10-22T10:20:00.000Z', state: 'failed' as const,
  reply: { id: 'm7', authorLabel: 'Jo Bell', body: 'body m7', authorId: 'u-2', at: '2026-10-22T10:15:00.000Z' },
};
// The whole chat is loaded (no older page) and the server let her in on this visit.
const props = (over: Partial<Props> = {}): Props => ({
  chatKey: 'dm:t-1', messages: [JO(), ...PAGE()], pending: { texts: [] }, viewer: { id: 'me-1', name: 'Dana Reyes', isCoach: false, coachId: 'coach-1' },
  onSend: jest.fn(), place: 'dm', transport: { report: jest.fn(async () => ({})), block: jest.fn(async () => ({})) },
  list: { hasNextPage: false, isFetchingNextPage: false, pageCount: 1, fetchNextPage: jest.fn() },
  readCursor: null, readSettled: true, canPost: true, ...over,
});
let qc: QueryClient;
const draw = async (over: Partial<Props> = {}) => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const given = props(over);
  const r = await render(<QueryClientProvider client={qc}><OneToOneChat {...given} /></QueryClientProvider>);
  const redraw = async (next: Partial<Props>) => { await r.rerender(<QueryClientProvider client={qc}><OneToOneChat {...given} {...next} /></QueryClientProvider>); };
  return Object.assign(r, { redraw });
};
const realOS = Platform.OS;
beforeEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); mockDisk.clear(); });
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); qc?.clear(); });

describe('LS-1066 B1: a message\'s words follow it when it goes, as in a space (FR-909)', () => {
  it('reply mode ends when the message it answers leaves the chat (its author deleted it for both; the whole chat is loaded)', async () => {
    const r = await draw();
    await fireEvent(r.getByTestId('space-chat-row-m7'), 'longPress');
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
    expect(r.getByLabelText('Cancel reply')).toBeTruthy();
    // The next read leaves m7 out: Jo deleted it for both.
    await r.redraw({ messages: PAGE() });
    await act(async () => undefined);
    await waitFor(() => expect(r.queryByLabelText('Cancel reply')).toBeNull());
    expect(r.queryByText(/body m7/)).toBeNull();
  });

  it('a reply still on the phone reads "Message removed" once the message it answers is deleted (its row marked deleted)', async () => {
    const r = await draw({ messages: [JO({ deleted: true, body: null }), ...PAGE()], pending: { texts: [REPLY] } });
    const row = within(r.getByTestId('space-chat-row-l-1'));
    await waitFor(() => expect(row.getByText('Message removed', { includeHiddenElements: true })).toBeTruthy());
    expect(row.queryByText(/body m7/, { includeHiddenElements: true })).toBeNull();
  });

  it('a reply still on the phone reads "Message removed" once a whole read leaves the message it answers out', async () => {
    const r = await draw({ messages: PAGE(), pending: { texts: [REPLY] } });
    const row = within(r.getByTestId('space-chat-row-l-1'));
    await waitFor(() => expect(row.getByText('Message removed', { includeHiddenElements: true })).toBeTruthy());
    expect(row.queryByText(/body m7/, { includeHiddenElements: true })).toBeNull();
  });
});
