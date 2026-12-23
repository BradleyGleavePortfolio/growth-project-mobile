/**
 * COMMUNITY-C-3-M: what a person sees of a post and its replies without a scroll, with the words of the picked drawing
 * (C6CHAT-S-V2 S2_c03: a post without a title, four replies), and where a reply's three dots stand. Laid out by the phone's
 * own engine (testSupport/pageLayout).
 *
 * Real: the page, its bar, the reply box, the hooks. Stood in: the server's answers, the signed-in person, the navigator,
 * icons (a box of their size).
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { engine, findParts, pageLayout, type Frame, type Part } from '../../../testSupport/pageLayout';

jest.mock('@expo/vector-icons', () => {
  const { View } = require('react-native');
  return { Ionicons: ({ size }: { size: number }) => <View style={{ width: size, height: size }} /> };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => true, addListener: () => () => undefined, getState: () => ({ index: 1 }) }),
  useRoute: () => ({ params: { postId: 'p-1' } }), useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', coach_id: 'coach-1' }) }));
jest.mock('../../../api/communityApi', () => ({
  ...jest.requireActual('../../../api/communityApi'),
  communityApi: { getMe: jest.fn(async () => ({ workspace_id: 'ws', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } })) },
}));
const mockTwoHoursAgo = () => new Date(Date.now() - 7_200_000).toISOString();
let mockNames: [string, string, string, string] = ['Maya', 'Noah', 'Sam', 'Jordan'];
jest.mock('../../../api/communityRemovedRows', () => ({
  ...jest.requireActual('../../../api/communityRemovedRows'),
  removedRowsApi: {
    getPost: jest.fn(async () => ({
      id: 'p-1', workspace_id: 'ws', cohort_id: null, author_user_id: 'member-0', author_name: 'Avery', title: null, body: 'Does anyone have a high-protein breakfast that is not eggs?',
      scope: 'hall', type: 'text', pinned: false, deleted: false, created_at: mockTwoHoursAgo(), updated_at: mockTwoHoursAgo(),
    })),
    listComments: jest.fn(async () => [
      ['member-1', 'Cottage cheese with fruit. Very filling.'], ['member-2', 'Smoked salmon on toast when I have time.'],
      ['coach-1', 'Both good. Watch the salt with the salmon.'], ['client-1', 'Trying the cottage cheese tomorrow.'],
    ].map(([author_user_id, body], i) => ({ id: `c-${i}`, post_id: 'p-1', author_user_id, author_name: mockNames[i], body, created_at: mockTwoHoursAgo() }))),
  },
}));

import CommunityThreadScreen from '../CommunityThreadScreen';
import Old from '../CommunityThreadScreenOld';

beforeAll(() => { engine(); }, 120_000);
jest.setTimeout(60_000);

const withId = (id: string) => (part: Part) => part.props.testID === id;
const end = (f: Frame) => f.y + f.height;
const right = (f: Frame) => f.x + f.width;

/** The page at rest on a phone with the tab bar under it, and where its parts lie. */
async function onPhone(phone: { width: number; height: number; strip: number; tabs: number }, text = 1) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const view = await render(<QueryClientProvider client={client}><CommunityThreadScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByText('Trying the cottage cheese tomorrow.')).toBeTruthy());
  await waitFor(() => expect(view.getByTestId('community-thread-composer-field')).toBeTruthy());
  const page = findParts(view.toJSON() as unknown as Part, withId('community-thread-screen'))[0].part;
  const frames = pageLayout(page, { width: phone.width, height: phone.height - phone.tabs, strip: phone.strip, text });
  await view.unmount();
  client.clear();
  const of = (part: Part) => frames.get(part) as Frame;
  return { of, part: (match: (part: Part) => boolean, inside = page) => findParts(inside, match)[0]?.part, frame: (id: string) => of(findParts(page, withId(id))[0].part) };
}


/** Of each part what a person sees, hears or touches: its kind, its own words, its style, its id and what a reader is told. */
const plain = (page: Part) => findParts(page, () => true).map(({ part }) => ({
  type: part.type, words: (part.children ?? []).filter((c) => typeof c === 'string'), style: StyleSheet.flatten(part.props.style as never),
  told: Object.fromEntries(Object.entries(part.props).filter(([k, v]) => /^(testID|accessib|aria|role|numberOfLines|placeholder|keyboard|value|size|name)/i.test(k) && typeof v !== 'function')),
}));
it.each([[390, 1], [375, 1], [360, 1.3], [320, 2]] as const)('at rest %i wide, text at %d: the same parts, words, styles and frames as before', async (width, text) => {
  const looks = [];
  for (const Page of [Old, CommunityThreadScreen]) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const view = await render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
    await waitFor(() => expect(view.getByText('Trying the cottage cheese tomorrow.')).toBeTruthy());
    await waitFor(() => expect(view.getByTestId('community-thread-composer-field')).toBeTruthy());
    const page = findParts(view.toJSON() as unknown as Part, withId('community-thread-screen'))[0].part;
    const frames = pageLayout(page, { width, height: 746, strip: 47, text });
    looks.push({ tree: plain(page), frames: findParts(page, () => true).map(({ part }) => frames.get(part)) });
    await view.unmount();
    client.clear();
  }
  expect(looks[0].frames.filter(Boolean).length).toBeGreaterThan(40);
  expect(looks[1]).toEqual(looks[0]);
});
