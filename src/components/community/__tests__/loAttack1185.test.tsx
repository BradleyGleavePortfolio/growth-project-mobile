/**
 * LO lens, round 1, growth-project-mobile#1185: the store build's own switches (every store profile of eas.json, read
 * by the real switch reader), the four ways of the two switches, the Jump field, and both words on five widths.
 */
import React from 'react';
import * as path from 'path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Dimensions, StyleSheet } from 'react-native';
import { forestPop as fp } from '../../../theme/tokens';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

jest.setTimeout(300000);
const mockNavigate = jest.fn();
const mockReplace = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, replace: mockReplace, goBack: jest.fn() }),
  useRoute: () => ({ params: { cohortId: 'c-every' } }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
  SafeAreaInsetsContext: require('react').createContext(null),
}));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, size, ...rest }: { name: string; size: number }) => {
    const { View } = jest.requireActual('react-native');
    return <View {...rest} testID={`sign-${name}`} style={{ width: size, height: size }} />;
  },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
const mockFlags: Record<string, unknown> = {};
jest.mock('../../../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
const mockBuzz = jest.fn();
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => mockBuzz }) }));
const mockApi = { get: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../screens/community/CommunityChallengesScreen', () => () => null);
jest.mock('../FormerCoach', () => ({ useFormerCoach: () => null, FormerCoachEntry: () => null }));
jest.mock('../space-chat/spaceChatOutbox', () => ({ startSpaceOutbox: () => undefined }));
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
let mockRows: Array<Record<string, unknown>> = [];
jest.mock('../../../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  return {
    useCommunityMe: () => ({ data: { feature_flag_state: 'enabled', workspace_id: 'ws-1' }, isLoading: false, isError: false }),
    useCommunityCohorts: () => useQuery({ queryKey: ['community', 'cohorts'], queryFn: async () => ({ cohorts: mockRows.map((r) => ({ ...r })), locked: [] }) }),
    useCommunityWorkspace: () => ({ data: { name: "Sam's Strength Club" } }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});
const CommunityHomeScreen = require('../../../screens/community/CommunityHomeScreen').default as React.ComponentType;
const { SpaceListButton } = require('../SpaceDrawer') as typeof import('../SpaceDrawer');

// The three store profiles, found by their shape as allOnSwitches.test.ts does, read by the real reader.
type Env = Record<string, string | undefined>;
const { loadEas, resolveProfile } = require('../../../../scripts/eas-profile.js');
const eas = loadEas(path.join(__dirname, '..', '..', '..', '..')) as { build: Record<string, { extends?: string }> };
const fromStore = (n?: string): boolean => n === 'production' || (!!n && fromStore(eas.build[n].extends));
const storeBuilds = Object.keys(eas.build).filter((n) => fromStore(n));
const flagsOf = (profile: string): Record<string, unknown> => {
  const env = resolveProfile(eas, profile).env as Env;
  const saved = { ...process.env };
  let out: Record<string, unknown> = {};
  try {
    Object.assign(process.env, env, { NODE_ENV: 'production' });
    jest.isolateModules(() => { out = { ...jest.requireActual('../../../config/featureFlags').featureFlags }; });
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
  return out;
};

let client: QueryClient;
const settled = async () => {
  await waitFor(() => expect(client.isFetching()).toBe(0));
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
};
const open = async (place: string, flags: Record<string, unknown>) => {
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  Object.assign(mockFlags, flags);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(<QueryClientProvider client={client}>{place === 'home' ? <CommunityHomeScreen /> : <SpaceListButton />}</QueryClientProvider>);
  if (place === 'list') await fireEvent.press(screen.getByTestId('space-list-open'));
  await settled();
};
const keys = () => screen.queryAllByTestId(/^space-row-(?!.*-badge$)/).map((n) => String(n.props.testID).slice('space-row-'.length));
const tree = () => { const all = screen.toJSON() as unknown as Part; return all.type ? [all] : (all.children as Part[]); };
const style = (n: { props: Record<string, unknown> }) => (StyleSheet.flatten(n.props.style as object) ?? {}) as Record<string, unknown>;
const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

beforeEach(() => {
  jest.clearAllMocks();
  mockRows = [{ id: 'c-ann', name: 'Announcements', kind: 'announcement', parent_id: null, unread_count: 1 }, { id: 'c-every', name: 'Everyone', kind: 'chat', parent_id: null, unread_count: 3 },
    { id: 's-1', name: 'Spring 8-week program', kind: 'section', parent_id: null }, { id: 'c-in', name: 'Program chat', kind: 'chat', parent_id: 's-1' }];
  mockApi.get.mockImplementation(async (url: string) => ({ data: url === '/messages/unread-count' ? { total: 0 } : { name: 'Sam Carter' } }));
});
afterEach(() => client?.clear());

it('LO-0 there are at least three builds that come from the store build', () => { expect(storeBuilds.length).toBeGreaterThanOrEqual(3); });

describe.each(['home', 'list'])('%s', (place) => {
  it.each(storeBuilds)('LO-1 store switches as eas.json has them, build %#: Learn, no Classroom, no other word of lessons', async (build) => {
    const flags = flagsOf(build);
    expect([flags.communityClassroom, flags.learnHub, flags.communityHomeV2, flags.communitySpaceChat]).toEqual([true, false, true, true]);
    await open(place, flags);
    expect(keys()).toEqual(['c-ann', 'c-every', 'leaderboard', 'learn', 'c-in', 'coach']);
    const said = JSON.stringify(tree());
    expect(said).not.toMatch(/classroom|lesson|course|\bpdf\b|video/i);
    expect(said.match(/Coming soon/g)).toHaveLength(2); // drawn once, spoken once
  });

  it.each([
    [{ communityClassroom: true, learnHub: false }, 'learn'], [{ communityClassroom: true, learnHub: true }, 'classroom'], [{ communityClassroom: true }, 'learn'],
    [{ communityClassroom: false, learnHub: true }, null], [{ communityClassroom: false, learnHub: false }, null], [{ learnHub: true }, null], [{}, null],
  ])('LO-2 switches %j give %s', async (flags, want) => {
    await open(place, { communitySpaceChat: true, ...flags });
    expect(keys().filter((k) => k === 'learn' || k === 'classroom')).toEqual(want ? [want] : []);
  });

  it('LO-3 both words whole on one line at five widths and three sizes; the control row is cut where main cuts it', async () => {
    const wrong: string[] = []; const table: string[] = []; const control: string[] = [];
    for (const width of [320, 360, 375, 390, 430]) for (const fontScale of [1, 1.3, 2]) {
      const phone = { width, height: 667, scale: 2, fontScale, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
      Dimensions.set({ window: phone, screen: phone });
      await open(place, flagsOf('production'));
      const all = onPhone(tree(), phone);
      const part = (id: string) => all.find((p) => p.part.props.testID === id)!;
      const words = (id: string, text: string) => { const at = all.indexOf(part(id)); return all.slice(at + 1).find((p) => p.part.type === 'Text' && p.part.children?.[0] === text)!; };
      const free = (p: { part: Part }) => onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ ...p.part, props: { ...p.part.props, numberOfLines: undefined, style: [p.part.props.style, { flex: 0 }] } }] }], { ...phone, width: 4000 })[2];
      const row = part('space-row-learn'); const [learn, soon] = [words('space-row-learn', 'Learn'), words('space-row-learn', 'Coming soon')];
      const [a, b] = [free(learn), free(soon)];
      const at = `${width} at ${fontScale}`;
      table.push(`${at}: Learn ${a.width} in ${learn.width}, Coming soon ${b.width} in ${soon.width}, row ${row.height}`);
      if (a.width > learn.width + 0.34 || b.width > soon.width + 0.34) wrong.push(`${at} cut`);
      if (Math.abs(a.height - learn.height) > 0.34 || Math.abs(b.height - soon.height) > 0.34) wrong.push(`${at} two lines`);
      if (learn.x + learn.width > soon.x || soon.x + soon.width > row.x + row.width - 16) wrong.push(`${at} runs over`);
      if (row.height < 44) wrong.push(`${at} low`);
      const board = words('space-row-leaderboard', 'Leaderboard');
      if (free(board).width > board.width + 0.34) control.push(at);
      await screen.unmount();
    }
    console.log(`${place}\n${table.join('\n')}\ncontrol cut at: ${control.join('; ')}`);
    expect(wrong).toEqual([]);
    if (place === 'list') expect(control).toContain('320 at 1.3'); // the measure sees a cut word where the picture shows one
  });

  it('LO-4 the quiet name and the label read at 4.5 to 1 or more on their own ground', async () => {
    await open(place, flagsOf('production'));
    const row = within(screen.getByTestId('space-row-learn'));
    const ground = place === 'home' ? fp.surface : fp.deep;
    const soon = row.getByText('Coming soon');
    const got = [ratio(String(style(row.getByText('Learn')).color), ground), ratio(String(style(soon).color), String(style(soon.parent!).backgroundColor))];
    console.log(`${place} contrast ${got.map((n) => n.toFixed(2)).join(' and ')}`);
    expect(Math.min(...got)).toBeGreaterThanOrEqual(4.5);
    for (const n of [screen.getByTestId('space-row-learn')]) expect(style(n).opacity).toBeUndefined();
  });

  it('LO-5 nothing at or above the row up to the page takes a tap, and a space she left named Learn keeps its Join', async () => {
    mockRows.push({ id: 'c-left', name: 'Learn', kind: 'chat', parent_id: null, left_at: '2026-12-01T00:00:00Z', membership: 'left', left: true });
    await open(place, flagsOf('production'));
    mockBuzz.mockClear();
    let n: typeof screen.root | null = screen.getByTestId('space-row-learn') as never;
    const taking: string[] = [];
    while (n) { for (const k of ['onPress', 'onClick', 'onLongPress', 'onPressIn']) if (typeof (n as { props: Record<string, unknown> }).props[k] === 'function') taking.push(k); n = (n as { parent: never }).parent; }
    expect(taking).toEqual([]);
    await fireEvent.press(within(screen.getByTestId('space-row-learn')).getByText('Coming soon'));
    expect([mockNavigate.mock.calls.length, mockReplace.mock.calls.length, mockBuzz.mock.calls.length]).toEqual([0, 0, 0]);
    expect(keys()).toContain('learn');
  });
});

it('LO-6 Jump: learn in any case and with spaces finds it, class and coming find nothing; with learnHub on, class finds Classroom and learn finds nothing', async () => {
  const jump = async (q: string) => { await fireEvent.changeText(screen.getByTestId('space-list-jump'), q); return keys(); };
  await open('list', { communitySpaceChat: true, communityClassroom: true, learnHub: false });
  expect([await jump('  LeArN '), await jump('class'), await jump('coming')]).toEqual([['learn'], [], []]);
  await screen.unmount();
  await open('list', { communitySpaceChat: true, communityClassroom: true, learnHub: true });
  expect([await jump('class'), await jump('learn')]).toEqual([['classroom'], []]);
});
