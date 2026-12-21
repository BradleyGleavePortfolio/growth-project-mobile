/**
 * CLIENT-NAME-M (t1, t3): the client's Messages inbox names the coach from GET /v1/clients/me/coach. The server can
 * save a coach's email address as the name (a Google or Apple sign-up with no name). An address is never drawn: the
 * coach card keeps its own no-name words ("Message your coach", "Your coach", the person icon). A real name is
 * unchanged. Mounted with the mocks of MessagesInboxScreen.goal935.test.tsx. Made-up addresses on a reserved example
 * domain.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import type { InboxThread } from '../../../api/messagingV2Api';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false } }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
  tokens: jest.requireActual('../../../theme/tokens').default,
}) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (u: string) => mockGet(u) } }));
const mockInbox = jest.fn();
jest.mock('../../../api/messagingV2Api', () => ({ messagingV2Api: { getClientInbox: () => mockInbox() } }));
jest.mock('../../../api/romanChatsApi', () => ({
  ROMAN_CHATS_MAX_LIMIT: 100,
  romanChatsApi: { list: jest.fn(async () => ({ ok: false, failure: { reason: 'offline' } })), readMessages: jest.fn() },
}));
jest.mock('../../../services/accountBinding', () => ({
  captureAccountBinding: async () => ({ subject: 'client-1', epoch: 1 }),
  bindingIsCurrent: () => true,
}));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: true } }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => null }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({
  JOIN_A_COACH: 'Join a coach',
  ROMAN_LOCK_TITLE: 'Roman works with a coach',
  ROMAN_LOCK_BODY: 'Roman opens with a coach.',
  useClientNeedsCoach: () => false,
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (cb: () => void | (() => void)) => jest.requireActual('react').useEffect(() => cb(), [cb]),
}));

import MessagesInboxScreen from '../MessagesInboxScreen';

const ADDRESS = 'coach.sam@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';
const thread = (name: string): InboxThread => ({
  thread_id: 't1', kind: 'coach_client', coach_id: 'coach-9', client_id: 'client-1',
  counterpart: { user_id: 'coach-9', display_name: name },
  last_message: null,
  unread_count: 0, muted: false, muted_until: null, pinned: false, blocked_by_me: false, last_activity_at: '2026-12-21T18:03:00.000Z',
} as unknown as InboxThread);
async function show(name: string) {
  const routes: Record<string, unknown> = { '/v1/clients/me/coach': { id: 'coach-9', name }, '/messages/unread-count': { total: 0 } };
  mockGet.mockImplementation(async (u: string) => {
    if (!(u in routes)) throw Object.assign(new Error(`GET ${u} failed`), { response: { status: 404 } });
    return { data: routes[u] };
  });
  mockInbox.mockResolvedValue({ items: [thread(name)], next_cursor: null, total_unread: 0 });
  const u = await render(<MessagesInboxScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() } as never} />);
  await act(async () => { await Promise.resolve(); });
  await u.findByTestId('inbox-coach');
  return u;
}

beforeEach(() => jest.clearAllMocks());

describe('t1: the inbox never names a coach address', () => {
  it.each([ADDRESS, RELAY])('a coach saved as "%s" gets the card\'s no-name words', async (name) => {
    const u = await show(name);
    expect(u.getByText('Message your coach')).toBeTruthy();
    expect(u.getByTestId('icon-person-outline')).toBeTruthy();
    expect(u.getByTestId('inbox-coach').props.accessibilityLabel).toMatch(/^Your coach(\.|$)/);
    expect(JSON.stringify(u.toJSON())).not.toMatch(/@|coach\.sam|x7k2q9/);
  });
});

describe('t3: a real coach name is unchanged', () => {
  it('names the first word of the saved name', async () => {
    const u = await show('Sam Carter');
    expect(u.getByText('Sam')).toBeTruthy();
    expect(u.getByTestId('inbox-coach').props.accessibilityLabel).toMatch(/^Sam, your coach(\.|$)/);
    expect(u.queryByText('Message your coach')).toBeNull();
  });
});
