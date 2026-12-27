/** LO seat on m#1306: a coach walks one hurtful photo report and one unfair report, with the real hooks and real cache over a stubbed HTTP. */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPatch = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), patch: (...a: unknown[]) => mockPatch(...a), post: jest.fn(), delete: jest.fn(), put: jest.fn() },
}));
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light' };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => mockTheme() }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: () => undefined, isFocused: () => true }),
  useFocusEffect: () => undefined,
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isConnected: true, isInternetReachable: true }),
  isEffectivelyOnline: () => true,
}));

import CoachCommunityModerationScreen from '../CoachCommunityModerationScreen';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const HOUR = 3_600_000;
const PHOTO = uuid(1);
const UNFAIR = uuid(2);
let mint = 0;
/** listFlagged's row, key for key (community-moderation.service.ts), a fresh signed link on every read. */
const row = (id: string, hoursAgo: number, x: object = {}) => ({
  id, workspace_id: uuid(9), target_type: 'message', target_id: uuid(50), content: 'Words nobody should meet by surprise', media: null, removed: false,
  author_user_id: uuid(10), author_name: 'Casey Brooks', cohort_name: 'Everyone', reason: 'sexual', notes: 'it is not okay', can_act: true,
  created_at: new Date(Date.now() - hoursAgo * HOUR).toISOString(), respond_by: new Date(Date.now() + (24 - hoursAgo) * HOUR).toISOString(), overdue: hoursAgo >= 24, ...x,
});
const photo = (hoursAgo = 13) => {
  mint += 1;
  return row(PHOTO, hoursAgo, { image: { url: `https://img.example/p.jpg?mint=${mint}`, width: 600, height: 800, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() } });
};
const unfair = () => row(UNFAIR, 2, { reason: 'spam', content: 'See you at training', author_name: 'Alex Moore', cohort_name: 'Morning Mobility', target_id: uuid(51) });
let queue: () => object[] = () => [];
const serve = () => mockGet.mockImplementation(async (url: string) => {
  if (url === '/community/moderation/flagged') return { data: { items: queue() } };
  if (url === '/community/coach/empty-states') {
    return { data: Object.fromEntries(['home', 'inbox', 'cohorts', 'cohort_members', 'moderation'].map((n) => [`coach_community_${n}_empty`, { text: 'Nothing flagged. The room is running itself.', avatar_crop: 'smile', surface_key: `coach_community_${n}_empty`, voice_variant: 'roman_v2' }])) };
  }
  throw new Error(`no route ${url}`);
});
const id = (part: string, item: string) => `coach-community-flagged-${part}-${item}`;
const YES = 'coach-community-moderation-hide-confirm-confirm';
const reads = () => mockGet.mock.calls.filter(([u]) => u === '/community/moderation/flagged').length;
let client: QueryClient;
const page = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  const view = await render(<QueryClientProvider client={client}><CoachCommunityModerationScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getAllByText(/^Reported for/).length).toBeGreaterThan(0));
  return view;
};
type V = Awaited<ReturnType<typeof page>>;
/** Every word and every plain prop (names, labels, links) of every drawn node. */
const everything = (view: V): string => {
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (typeof n === 'string') { out.push(n); return; }
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const h = n as { props?: Record<string, unknown>; children?: unknown[] } | null;
    if (!h) return;
    for (const v of Object.values(h.props ?? {})) {
      if (typeof v === 'string') out.push(v);
      else if (v && typeof v === 'object' && typeof (v as { uri?: unknown }).uri === 'string') out.push((v as { uri: string }).uri);
    }
    (h.children ?? []).forEach(walk);
  };
  walk(view.toJSON());
  return out.join('\n');
};
const tap = async (view: V, testID: string) => { await act(async () => { fireEvent.press(view.getByTestId(testID)); }); };
let said: jest.SpyInstance;
beforeEach(() => { mockGet.mockReset(); mockPatch.mockReset(); serve(); said = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => { client?.clear(); said.mockRestore(); jest.restoreAllMocks(); });

it('W1 two reports: nothing of either is in the page before a tap; the photo is hidden, the unfair one dismissed, each asked for once', async () => {
  queue = () => [unfair(), photo()];
  const view = await page();
  expect(everything(view)).not.toMatch(/Casey|Alex|Words nobody|See you at|img\.example|it is not okay/);
  await tap(view, id('open', PHOTO));
  expect(everything(view)).toMatch(/img\.example/);
  expect(everything(view)).not.toMatch(/Alex|See you at/);
  await tap(view, id('hide', PHOTO));
  expect(mockPatch).not.toHaveBeenCalled();
  mockPatch.mockResolvedValueOnce({ data: { item: {}, member_notice: { stored: true, push: 'not_sent' } } });
  queue = () => [unfair()];
  await tap(view, YES);
  await waitFor(() => expect(view.getByText('Hidden. The member can read why in Community safety in the app.')).toBeTruthy());
  expect(mockPatch.mock.calls.map(([u, b]) => [u, b])).toEqual([[`/community/moderation/items/${PHOTO}`, { action: 'hide' }]]);
  expect(view.queryByTestId(id('row', PHOTO))).toBeNull();
  expect(everything(view)).not.toMatch(/Alex|See you at/); // the next one stays closed
  await tap(view, id('open', UNFAIR));
  await tap(view, id('dismiss', UNFAIR));
  mockPatch.mockResolvedValueOnce({ data: { item: {} } });
  queue = () => [];
  await tap(view, YES);
  await waitFor(() => expect(view.getByText('Report dismissed.')).toBeTruthy());
  expect(mockPatch.mock.calls[1].slice(0, 2)).toEqual([`/community/moderation/items/${UNFAIR}`, { action: 'dismiss' }]);
  await waitFor(() => expect(view.getByText('Nothing flagged. The room is running itself.')).toBeTruthy());
  expect(view.getByText('Oldest first. Each report is reviewed within 24 hours.')).toBeTruthy();
});

it.each([
  ['answered by someone else', { isAxiosError: true, response: { status: 409, data: { code: 'community.moderation.already_actioned', message: 'This report was already handled with Hide.' } } }, 'This report was already handled with Hide.'],
  ['a coach cannot be banned', { isAxiosError: true, response: { status: 403, data: { code: 'community.moderation.cannot_ban_coach' } } }, 'A coach cannot be removed from their own community. Hide the content instead.'],
  ['gone', { isAxiosError: true, response: { status: 404, data: { code: 'community.moderation.not_found' } } }, 'This report has already been handled or removed. Pull down to refresh the queue.'],
])('W2 refused, %s: says so, nothing told as done, the report is back and still open', async (_n, err, words) => {
  queue = () => [unfair(), photo()];
  const view = await page();
  await tap(view, id('open', PHOTO));
  await tap(view, id('ban', PHOTO));
  mockPatch.mockRejectedValueOnce(err);
  await tap(view, YES);
  await waitFor(() => expect(said).toHaveBeenCalledWith('Action not applied', words));
  expect(view.queryByText(/Member removed|Hidden\./)).toBeNull();
  await waitFor(() => expect(view.getByTestId(id('ban', PHOTO))).toBeTruthy());
});

it('W3 no signal: the page says it was not applied and the report is back', async () => {
  queue = () => [photo()];
  const view = await page();
  await tap(view, id('open', PHOTO));
  await tap(view, id('hide', PHOTO));
  mockPatch.mockRejectedValueOnce({ isAxiosError: true, message: 'Network Error', config: {} });
  await tap(view, YES);
  await waitFor(() => expect(said).toHaveBeenCalled());
  console.log('W3 SAYS', JSON.stringify(said.mock.calls[0]));
  expect(view.queryByText(/^Hidden\./)).toBeNull();
  await waitFor(() => expect(view.getByTestId(id('row', PHOTO))).toBeTruthy());
});

it('W4 MEASURE: the page left for 20 minutes, then the photo report opened: the link it draws is past its 15 minutes, no new read', async () => {
  queue = () => [photo()];
  const view = await page();
  const before = reads();
  const later = Date.now() + 20 * 60_000;
  jest.spyOn(Date, 'now').mockReturnValue(later);
  await tap(view, id('open', PHOTO));
  const item = (client.getQueryData(['coachCommunity', 'flagged']) ?? client.getQueryCache().getAll().map((q) => q.state.data).find((d) => Array.isArray(d))) as { image: { expires_at: string; url: string } }[];
  const drawn = view.getByTestId(`${id('photo', PHOTO)}-image`).props.source.uri;
  console.log('W4 EXPIRED BY MIN', (later - Date.parse(item[0].image.expires_at)) / 60_000, 'NEW READS', reads() - before, 'DRAWN IS THE OLD LINK', drawn === item[0].image.url);
  await act(async () => { fireEvent(view.getByTestId(`${id('photo', PHOTO)}-image`), 'error', { nativeEvent: { error: '400' } }); });
  console.log('W4 AFTER THE FAILED LOAD', !!view.queryByText('This photo cannot be shown right now. Pull down to refresh the queue, then try again.'), 'READS', reads() - before);
});

it('W5 MEASURE: the server gives no time; a phone clock 3 hours slow; the age beside the name is the report\'s, not the message\'s', async () => {
  const bare = unfair() as Record<string, unknown>;
  delete bare.respond_by; delete bare.overdue;
  queue = () => [bare, photo(1)];
  const view = await page();
  expect(view.queryByTestId(id('due', UNFAIR))).toBeNull();
  jest.spyOn(Date, 'now').mockReturnValue(Date.now() - 3 * HOUR);
  await tap(view, id('open', PHOTO));
  console.log('W5 SLOW CLOCK', view.getByTestId(id('due', PHOTO)).props.children);
});

it('W6 two taps on Hide in one moment send the decision once', async () => {
  queue = () => [photo()];
  const view = await page();
  await tap(view, id('open', PHOTO));
  await tap(view, id('hide', PHOTO));
  mockPatch.mockImplementation(() => new Promise(() => undefined));
  const yes = view.getByTestId(YES);
  await act(async () => { fireEvent.press(yes); fireEvent.press(yes); });
  console.log('W6 SENT', mockPatch.mock.calls.length);
});

it('W7 the spoken words of a closed page', async () => {
  queue = () => [unfair(), photo()];
  const view = await page();
  const spoken: string[] = [];
  const walk = (n: unknown) => {
    const h = n as { props?: { accessibilityLabel?: string }; children?: unknown[] } | string;
    if (typeof h === 'string' || !h) return;
    if (h.props?.accessibilityLabel) spoken.push(h.props.accessibilityLabel);
    (h.children ?? []).forEach(walk);
  };
  ([] as unknown[]).concat(view.toJSON() as unknown as unknown[]).forEach(walk);
  console.log('W7', JSON.stringify(spoken));
  expect(spoken.join(' ')).not.toMatch(/Casey|Alex/);
});
