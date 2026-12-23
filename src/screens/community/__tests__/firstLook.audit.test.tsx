/** LO lens, round 2 of #1173: the first look and the reply box, measured with phoneScreen.ts of #1175 (a letter in place of each emoji). */
import React from 'react';
import { View as RNView } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => { const { View } = require('react-native'); return { Ionicons: ({ size }: { size: number }) => <View testID="icon" style={{ width: size, height: size }} /> }; });
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => true, addListener: () => () => undefined, getState: () => ({ index: 1 }) }),
  useRoute: () => ({ params: { postId: 'p-1' } }), useIsFocused: () => true, useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', coach_id: 'coach-1' }) }));
jest.mock('../../../api/communityApi', () => ({ ...jest.requireActual('../../../api/communityApi'), communityApi: { getMe: jest.fn(async () => ({ workspace_id: 'ws', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } })) } }));
const mockAt = () => new Date(Date.now() - 7_200_000).toISOString();
const mockPage = { title: null as string | null, body: '', names: ['Maya', 'Noah', 'Sam', 'Jordan'] };
jest.mock('../../../api/communityRemovedRows', () => ({
  ...jest.requireActual('../../../api/communityRemovedRows'),
  removedRowsApi: {
    getPost: jest.fn(async () => ({ id: 'p-1', workspace_id: 'ws', cohort_id: null, author_user_id: 'member-0', author_name: 'Avery', title: mockPage.title, body: mockPage.body, scope: 'hall', type: 'text', pinned: false, deleted: false, created_at: mockAt(), updated_at: mockAt() })),
    listComments: jest.fn(async () => [['member-1', 'Cottage cheese with fruit. Very filling.'], ['member-2', 'Smoked salmon on toast when I have time.'], ['coach-1', 'Both good. Watch the salt with the salmon.'], ['client-1', 'Trying the cottage cheese tomorrow.']]
      .map(([author_user_id, body], i) => ({ id: `c-${i}`, post_id: 'p-1', author_user_id, author_name: mockPage.names[i], body, created_at: mockAt() }))),
  },
}));
import CommunityThreadScreen from '../CommunityThreadScreen';
jest.setTimeout(180_000);

const DRAWN = 'Does anyone have a high-protein breakfast that is not eggs?';
const plain = (part: Part): Part => ({ ...part, props: { ...part.props }, children: part.children?.map((c) => (typeof c === 'string' ? c.replace(/\p{Extended_Pictographic}\uFE0F?/gu, 'M').replace(/[\u00B7\u2026]/g, '.').replace(/\u00A0/g, 'i') : plain(c))) ?? null });
async function lay(width: number, height: number, top: number, fontScale: number): Promise<Placed[]> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const view = await render(<QueryClientProvider client={client}><CommunityThreadScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByText('Trying the cottage cheese tomorrow.')).toBeTruthy());
  await waitFor(() => expect(view.getByTestId('community-thread-composer-field')).toBeTruthy());
  const tree = plain(view.toJSON() as unknown as Part);
  await view.unmount(); client.clear();
  return onPhone([tree], { width, height, fontScale, insets: { top, bottom: 0, left: 0, right: 0 } });
}
const at = (all: Placed[], id: string) => all.find((p) => p.part.props.testID === id) as Placed;
const end = (p: Placed) => p.y + p.height;
const inside = (outer: Placed, p: Placed) => p.x >= outer.x - 0.01 && p.x + p.width <= outer.x + outer.width + 0.01 && p.y >= outer.y - 0.01 && end(p) <= end(outer) + 0.01;
const PHONES = [[360, 640, 24, 64, 260], [375, 667, 20, 64, 260], [390, 844, 47, 98, 336]] as const;
const out: string[] = [];
afterAll(() => { process.stdout.write(`\n${out.map((l) => `LOOK ${l}`).join('\n')}\n`); });

it('first look with the words of the drawing', async () => {
  for (const title of [null, 'Plan the week before it starts']) for (const [w, h, top, tabs] of PHONES) {
    Object.assign(mockPage, { title, body: DRAWN, names: ['Maya', 'Noah', 'Sam', 'Jordan'] });
    const all = await lay(w, h - tabs, top, 1);
    const edge = at(all, 'community-thread-composer').y;
    const left = [0, 1, 2, 3].map((i) => Math.round((edge - end(at(all, `comment-c-${i}`))) * 10) / 10);
    out.push(`${w}x${h} title=${title ? 'yes' : 'no'} whole=${left.filter((n) => n >= 0).length} room under each reply=${left.join(' ')} heights=${[0, 1, 2, 3].map((i) => at(all, `comment-c-${i}`).height).join(' ')}`);
    if (!title && w >= 375) expect(left.filter((n) => n >= 0).length).toBeGreaterThanOrEqual(w === 390 ? 4 : 2);
  }
});

it('the three dots, the name and the words', async () => {
  for (const names of [['Maya', 'Noah', 'Sam', 'Jordan'], ['Al', 'Alexandria Montgomery-Fitzwilliam', 'Bartholomew Featherstonehaugh', 'Jo']]) for (const width of [320, 360, 390]) for (const text of [1, 1.3, 2, 3.1]) {
    Object.assign(mockPage, { title: null, body: DRAWN, names });
    const all = await lay(width, 746, 47, text);
    for (const i of [0, 1, 2]) {
      const [row, dots, name] = [at(all, `comment-c-${i}`), at(all, `comment-safety-c-${i}`), at(all, `comment-meta-c-${i}`)];
      const words = all.find((p) => p.part.type === 'Text' && /^(Cottage|Smoked|Both)/.test(String(p.part.children?.[0])) && inside(row, p)) as Placed;
      const sign = all.find((p) => p.part.props.testID === 'icon' && inside(dots, p)) as Placed;
      const say = `${names[i]} ${width} ${text}: dots ${dots.width}x${dots.height} sign ends ${(words.y - end(sign)).toFixed(1)} over the words, field ${(end(dots) - words.y).toFixed(1)} into them, over the row's top ${(row.y - dots.y).toFixed(1)}, name to dots ${(dots.x - name.x - name.width).toFixed(1)}`;
      if (text === 1 || i === 1) out.push(say);
      expect([say, dots.width, dots.height, end(sign) <= words.y + 0.01, name.x + name.width <= dots.x + 0.01, dots.x + dots.width <= row.x + row.width]).toEqual([say, 44, 44, true, true, true]);
    }
  }
});

it('the reply box and Send in sight', async () => {
  const many = 'Morning everyone and thank you for a strong week of training together today I want to share how to plan your meals before a long walk'.split(' ');
  let least = 1e9;
  for (const words of [40, 160, 400]) for (const [w, h, top, tabs, keys] of PHONES) for (const text of [1, 1.3, 2]) for (const up of [false, true]) {
    Object.assign(mockPage, { title: 'Plan the week before it starts', body: Array.from({ length: words }, (_, i) => many[i % many.length]).join(' '), names: ['Maya', 'Noah', 'Sam', 'Jordan'] });
    const room = up ? h - keys : h - tabs;
    const all = await lay(w, room, top, text);
    const [field, send, list] = ['community-thread-composer-field', 'community-thread-composer-send', 'community-thread-replies'].map((id) => at(all, id));
    least = Math.min(least, list.height);
    expect([words, w, text, up, end(field) <= room, end(send) <= room, list.height > 54 * text]).toEqual([words, w, text, up, true, true, true]);
  }
  out.push(`54 cases, box and Send over the edge in all; least room for the list ${least}`);
  expect(RNView).toBeTruthy();
});
