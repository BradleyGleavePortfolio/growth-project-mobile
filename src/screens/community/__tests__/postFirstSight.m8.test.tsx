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

import CommunityThreadScreen from '../CommunityThreadScreen.m8';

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

it.each([
  ['390 by 844', { width: 390, height: 844, strip: 47, tabs: 98 }, 4],
  ['375 by 667', { width: 375, height: 667, strip: 20, tabs: 64 }, 2],
])('at %s the post and the first replies stand whole over the reply box, as many as the drawing has room for', async (_name, phone, whole) => {
  const { frame } = await onPhone(phone);
  const edge = frame('community-thread-composer').y;
  expect([0, 1, 2, 3].filter((i) => end(frame(`comment-c-${i}`)) <= edge).length).toBeGreaterThanOrEqual(whole);
});

it.each([320, 360, 390].flatMap((width) => [1, 1.3, 2].map((text) => [width, text] as const)))('%i wide, text at %d: a reply\'s three dots stand on the line of its name, 44 by 44, and its words run under them', async (width, text) => {
  mockNames = ['Maya', 'Alexandria Montgomery-Fitzwilliam', 'Sam', 'Jordan'];
  const { of, part, frame } = await onPhone({ width, height: 844, strip: 47, tabs: 98 }, text);
  for (const i of [0, 1, 2]) { // the fourth is the person's own and has none
    const row = part(withId(`comment-c-${i}`)) as Part;
    const [card, dots, name] = [of(row), frame(`comment-safety-c-${i}`), frame(`comment-meta-c-${i}`)];
    const words = of(part((p) => p.type === 'Text' && /^(Cottage|Smoked|Both)/.test(String(p.children?.[0])), row) as Part);
    expect(dots).toMatchObject({ width: 44, height: 44 });
    expect(Math.abs(dots.y + 22 - (name.y + name.height / 2))).toBeLessThanOrEqual(0.5); // on that line
    expect(right(name)).toBeLessThanOrEqual(dots.x + 0.01); // never over the name
    expect(right(dots)).toBeLessThanOrEqual(right(card));
    expect(words.y - end(name)).toBeLessThanOrEqual(0.5); // and it is no higher for them
    expect(right(card) - right(words)).toBeCloseTo(17, 0); // the card's own 16, and its line
  }
  mockNames = ['Maya', 'Noah', 'Sam', 'Jordan'];
});

it('a finger on the dots meets the dots: they lie over the words, which begin under their lower edge', async () => {
  const { part } = await onPhone({ width: 390, height: 844, strip: 47, tabs: 98 });
  const row = part(withId('comment-c-0')) as Part;
  const beside = findParts(row, withId('comment-meta-c-0'))[0].inside; // the parts the name stands in, nearest first
  const line = beside.find((p) => findParts(p, withId('comment-safety-c-0')).length > 0) as Part;
  expect(findParts(line, (p) => /^Cottage/.test(String(p.children?.[0])))).toHaveLength(0);
  expect((StyleSheet.flatten(line.props.style as never) as { zIndex?: number }).zIndex).toBe(1);
});
