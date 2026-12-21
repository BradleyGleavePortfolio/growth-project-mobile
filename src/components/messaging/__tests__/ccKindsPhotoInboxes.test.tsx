/**
 * DM-PARITY-CC-KINDS-M (203-D67): both inbox rows say "Photo" for a photo with no caption.
 * The client's Messages tab (MessagesInboxScreen previewOf) and the coach inbox
 * (CoachInboxV2 inboxPreview) both read inboxLine, so the word and the "You: " prefix
 * come out the same on both sides. A text last message reads as before.
 */
import React from 'react';
import { Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: new Proxy({}, { get: () => '#000000' }),
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
  }),
  ThemeColors: {},
}));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));
jest.mock('../../../tutorial/tutorialEvents', () => ({
  emitTutorialSignal: jest.fn(),
}));
jest.mock('../../../screens/coach/broadcasts/BroadcastsEntry', () => ({
  BroadcastsEntry: () => null,
}));
jest.mock('../../../screens/coach/CommunityReportsEntry', () => ({
  CommunityReportsEntry: () => null,
}));
jest.mock('../../../services/realtime', () => ({
  ...jest.requireActual('../../../services/realtime'),
  subscribeToMessages: () => () => undefined,
}));
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'coach-1' }),
}));
jest.mock('../../../store/coachStore', () => ({
  useCoachStore: () => ({
    clients: [{ id: 'client-1', firstName: 'Ana', lastName: 'Ruiz', status: 'active' }],
    loadClients: jest.fn(),
  }),
}));
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ navigate: jest.fn() }),
    useFocusEffect: (cb: () => void | (() => void)) => {
      const R = jest.requireActual('react');
      R.useEffect(() => cb(), [cb]);
    },
  };
});

import api from '../../../services/api';
import type { InboxThread } from '../../../api/messagingV2Api';
import { featureFlags } from '../../../config/featureFlags';
import CoachInboxV2, { inboxPreview } from '../../../screens/coach/CoachInboxV2';
import { previewOf } from '../../../screens/client/MessagesInboxScreen';

jest.replaceProperty(featureFlags, 'coachTabsV2', false);
const http = api as unknown as Record<'get', jest.Mock>;

// A captionless photo as the server sends it once CC-PHOTO-BE lands: kind stays 'text', preview '' and has_image true.
function photoThread(over: { is_mine: boolean; preview?: string; has_image?: unknown }): InboxThread {
  return {
    thread_id: 'coach-1:client-1',
    kind: 'coach_client',
    coach_id: 'coach-1',
    client_id: 'client-1',
    counterpart: { user_id: 'client-1', display_name: 'Ana Ruiz' },
    last_message: {
      id: 'm-1',
      sender_id: over.is_mine ? 'coach-1' : 'client-1',
      is_mine: over.is_mine,
      kind: 'text',
      preview: over.preview ?? '',
      created_at: '2026-12-03T10:00:00.000Z',
      edited: false,
      ...('has_image' in over ? { has_image: over.has_image } : { has_image: true }),
    },
    unread_count: 0,
    muted: false,
    muted_until: null,
    pinned: false,
    blocked_by_me: false,
    last_activity_at: '2026-12-03T10:00:00.000Z',
  } as InboxThread;
}

const originalOS = Platform.OS;
beforeAll(() =>
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    get: () => 'android',
  }),
);
afterAll(() =>
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    get: () => originalOS,
  }),
);
beforeEach(() => http.get.mockReset());

describe('client Messages tab row (previewOf)', () => {
  it('a photo with no caption reads "Photo", and "You: Photo" when I sent it', () => {
    expect(previewOf(photoThread({ is_mine: false }))).toBe('Photo');
    expect(previewOf(photoThread({ is_mine: true }))).toBe('You: Photo');
  });
  it('a captioned photo and a text message read their words, as before', () => {
    expect(previewOf(photoThread({ is_mine: false, preview: 'Lunch' }))).toBe('Lunch');
    expect(
      previewOf(
        photoThread({
          is_mine: true,
          preview: 'See you Monday',
          has_image: undefined,
        }),
      ),
    ).toBe('You: See you Monday');
    expect(previewOf(photoThread({ is_mine: false, has_image: undefined }))).toBe('Message');
  });
});

describe('coach inbox row (inboxPreview and the rendered row)', () => {
  it('a photo with no caption reads "Photo", and "You: Photo" when I sent it', () => {
    expect(inboxPreview(photoThread({ is_mine: false }))).toBe('Photo');
    expect(inboxPreview(photoThread({ is_mine: true }))).toBe('You: Photo');
  });
  it('the row on screen shows "You: Photo" from the wire', async () => {
    http.get.mockResolvedValue({
      data: {
        items: [photoThread({ is_mine: true })],
        next_cursor: null,
        total_unread: 0,
      },
    });
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    const utils = await render(
      <QueryClientProvider client={qc}>
        <CoachInboxV2 onFeatureDisabled={jest.fn()} />
      </QueryClientProvider>,
    );
    expect(await utils.findByText('Ana Ruiz')).toBeTruthy();
    expect(utils.getByText('You: Photo')).toBeTruthy();
  });
});
