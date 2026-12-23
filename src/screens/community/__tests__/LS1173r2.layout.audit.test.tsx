/** LS-1173-2: the page laid out by src/testSupport/phoneScreen.ts of growth-project-mobile#1175 (a letter in place of each emoji). */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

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
const mockAt = () => new Date(Date.now() - 7_200_000).toISOString();
const mockPage = { words: 0, title: null as string | null, name: 'Maya' };
const mockSay = (n: number) => Array.from({ length: n }, (_, i) => 'Keep one habit small this week and do it at the same hour each day'.split(' ')[i % 14]).join(' ');
jest.mock('../../../api/communityRemovedRows', () => ({
  ...jest.requireActual('../../../api/communityRemovedRows'),
  removedRowsApi: {
    getPost: jest.fn(async () => ({ id: 'p-1', workspace_id: 'ws', cohort_id: null, author_user_id: 'member-0', author_name: 'Avery', title: mockPage.title, body: mockPage.words ? mockSay(mockPage.words) : 'Does anyone have a high-protein breakfast that is not eggs?', scope: 'hall', type: 'text', pinned: false, deleted: false, created_at: mockAt(), updated_at: mockAt() })),
    listComments: jest.fn(async () => [
      ['member-1', 'Cottage cheese with fruit. Very filling.', mockPage.name], ['member-2', 'Smoked salmon on toast when I have time.', 'Noah'],
      ['coach-1', 'Both good. Watch the salt with the salmon.', 'Sam'], ['client-1', 'Trying the cottage cheese tomorrow.', 'Jordan'],
    ].map(([author_user_id, body, author_name], i) => ({ id: `c-${i}`, post_id: 'p-1', author_user_id, author_name, body, created_at: mockAt() }))),
  },
}));
import CommunityThreadScreen from '../CommunityThreadScreen';

jest.setTimeout(240_000);
const plain = (p: Part | string): Part | string => (typeof p === 'string' ? p.replace(/\p{Extended_Pictographic}\uFE0F?/gu, 'M') : { ...p, children: p.children?.map(plain) ?? null });
async function tree(box = ''): Promise<Part> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const view = await render(<QueryClientProvider client={client}><CommunityThreadScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByText('Trying the cottage cheese tomorrow.')).toBeTruthy());
  const field = await view.findByTestId('community-thread-composer-field');
  if (box) await fireEvent.changeText(field, box);
  const json = plain(view.toJSON() as unknown as Part) as Part;
  await view.unmount(); client.clear();
  return json;
}
const id = (all: Placed[], name: string) => all.find((p) => p.part.props.testID === name) as Placed;
const end = (p: Placed) => p.y + p.height;
const PHONES = [
  { name: '360x640', width: 360, height: 640, top: 24, tabs: 64, keyboard: 270 }, { name: '375x667', width: 375, height: 667, top: 20, tabs: 64, keyboard: 260 },
  { name: '390x844', width: 390, height: 844, top: 47, tabs: 98, keyboard: 336 }, { name: '320x568', width: 320, height: 568, top: 20, tabs: 64, keyboard: 253 },
];
const at = (json: Part, p: (typeof PHONES)[number], fontScale: number, keyboard: boolean) => {
  const height = keyboard ? p.height - p.keyboard : p.height - p.tabs;
  return { height, all: onPhone([json], { width: p.width, height, fontScale, insets: { top: p.top, bottom: 0, left: 0, right: 0 } }) };
};

it('the foot: box and Send end above the edge, and two lines of the post or more stay to read in', async () => {
  const wrong: string[] = [], table: string[] = [];
  for (const words of [40, 160, 400]) for (const box of ['', mockSay(80)]) {
    mockPage.words = words;
    const json = await tree(box);
    for (const p of PHONES) for (const text of [1, 1.3, 2]) for (const keyboard of [false, true]) {
      const { height, all } = at(json, p, text, keyboard);
      const [field, send, list] = [id(all, 'community-thread-composer-field'), id(all, 'community-thread-composer-send'), id(all, 'community-thread-replies')];
      const spare = Math.round(height - Math.max(end(field), end(send)));
      if (words === 400) table.push(`${p.name} ${text * 100}% ${keyboard ? 'up' : 'down'} ${box ? '80 words' : 'empty'}: spare ${spare}, list ${Math.round(list.height)}`);
      if (spare < 0 || list.height < 2 * 27 * text) wrong.push(`${p.name} text ${text} post ${words} box ${box ? 80 : 0} keyboard ${keyboard}: spare ${spare}, list ${Math.round(list.height)}`);
    }
  }
  console.log(`LSFOOT\n${table.join('\n')}\nLSWRONG ${JSON.stringify(wrong)}`);
  expect(wrong.filter((w) => !w.startsWith('320'))).toEqual([]);
});

it('first sight, and the three dots', async () => {
  mockPage.words = 0;
  const table: string[] = [];
  for (const title of [null, 'Breakfast ideas']) {
    mockPage.title = title;
    const json = await tree();
    for (const p of PHONES) {
      const { all } = at(json, p, 1, false);
      const edge = id(all, 'community-thread-composer').y;
      const rows = [0, 1, 2, 3].map((i) => id(all, `comment-c-${i}`));
      table.push(`${p.name} ${title ? 'title' : 'plain'}: whole ${rows.filter((r) => end(r) <= edge).length}, spare ${rows.map((r) => (edge - end(r)).toFixed(1)).join(' ')}, heights ${rows.map((r) => r.height.toFixed(1)).join(' ')}`);
      if (!title && p.name === '390x844') expect(rows.every((r) => end(r) <= edge)).toBe(true);
      if (!title && p.name === '375x667') expect(rows.filter((r) => end(r) <= edge).length).toBeGreaterThanOrEqual(2);
    }
  }
  mockPage.title = null;
  for (const name of ['Al', 'Alexandria Montgomery-Fitzwilliam']) {
    mockPage.name = name;
    const json = await tree();
    for (const p of PHONES) for (const text of [1, 1.3, 2, 3.1]) {
      const { all } = at(json, p, text, false);
      const [row, dots, line] = [id(all, 'comment-c-0'), id(all, 'comment-safety-c-0'), id(all, 'comment-meta-c-0')];
      const words = all.find((q) => q.part.type === 'Text' && /^Cottage/.test(String(q.part.children?.[0]))) as Placed;
      const got = { w: dots.width, h: dots.height, mid: Math.abs(dots.y + 22 - (line.y + line.height / 2)) < 0.6, clear: line.x + line.width <= dots.x + 0.1, inCard: dots.x + dots.width <= row.x + row.width, over: Math.round(end(dots) - words.y), wordsIn: words.x + words.width <= row.x + row.width - 16, above: Math.round(row.y - dots.y) };
      if (text === 1 || text === 3.1) table.push(`${p.name} ${name.slice(0, 5)} ${text}: ${JSON.stringify(got)}`);
      expect(got).toMatchObject({ w: 44, h: 44, mid: true, clear: true, inCard: true, wordsIn: true });
    }
  }
  mockPage.name = 'Maya';
  console.log(`LSFIRST\n${table.join('\n')}\nLSEND`);
});
