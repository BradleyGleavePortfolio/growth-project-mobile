/** LS-COACH-REPORTS-M-1, attack seat: the real page, the real hook and the real API file; only HTTP is made up. */
import React from 'react';
import { Alert, Image, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPatch = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), patch: (...a: unknown[]) => mockPatch(...a), post: jest.fn(), delete: jest.fn(), put: jest.fn() },
}));
jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), setOptions: jest.fn(), isFocused: () => true }),
  useFocusEffect: () => undefined,
}));
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isConnected: true, isInternetReachable: true }), isEffectivelyOnline: () => true,
}));

import CoachCommunityModerationScreen, { reviewDueLabel } from '../CoachCommunityModerationScreen';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const HOUR = 3_600_000;
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();
const item = (n: number, over: Record<string, unknown> = {}) => ({
  id: uuid(n), workspace_id: uuid(1), target_type: 'message', target_id: uuid(n + 500), content: `SECRETWORDS ${n}`, media: null, removed: false,
  respond_by: ago(n - 100 - 24), overdue: false, author_user_id: uuid(n + 900), author_name: `SECRETNAME ${n}`, cohort_name: 'Morning Mobility',
  reason: 'spam', notes: `SECRETNOTES ${n}`, created_at: ago(n - 100), can_act: true, ...over,
});
let server: ReturnType<typeof item>[] = [];
const flaggedReads = () => mockGet.mock.calls.filter(([u]) => u === '/community/moderation/flagged').length;
const http = (status: number, data: unknown) => Object.assign(new Error('Request failed'), { isAxiosError: true, config: {}, response: { status, data } });
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, config: {} });
let flaggedAnswer: () => Promise<unknown>;
const T = (part: string, n: number) => `coach-community-flagged-${part}-${uuid(n)}`;
const YES = 'coach-community-moderation-hide-confirm-confirm';
async function page() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(<QueryClientProvider client={qc}><CoachCommunityModerationScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.queryByTestId('coach-community-moderation-loading')).toBeNull());
  return { view, qc };
}
const press = (view: RenderResult, id: string) => fireEvent.press(view.getByTestId(id));
const alerts = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
const prefetch = jest.spyOn(Image, 'prefetch').mockImplementation(async () => true);

beforeEach(() => {
  jest.clearAllMocks();
  flaggedAnswer = async () => ({ data: { items: server } });
  mockGet.mockImplementation((url: string) => {
    if (url === '/community/moderation/flagged') return flaggedAnswer();
    if (url === '/community/coach/empty-states') {
      return Promise.resolve({ data: Object.fromEntries(['home', 'inbox', 'cohorts', 'cohort_members', 'moderation'].map((n) => [`coach_community_${n}_empty`, { text: 'Nothing waits', avatar_crop: 'smile', surface_key: `coach_community_${n}_empty`, voice_variant: 'roman_v2' }])) });
    }
    return Promise.reject(http(404, {}));
  });
  mockPatch.mockResolvedValue({ data: { item: {}, member_notice: { stored: true, push: 'attempted' } } });
});

describe('what each choice sends', () => {
  it.each(['hide', 'warn', 'ban', 'dismiss'])('%s: one PATCH of this report, nothing before the question is answered', async (action) => {
    server = [item(105), item(104)];
    const { view } = await page();
    await press(view, T('open', 104));
    await press(view, T(action, 104));
    expect(mockPatch).not.toHaveBeenCalled();
    server = [server[0]];
    await press(view, YES);
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(mockPatch.mock.calls[0].slice(0, 2)).toEqual([`/community/moderation/items/${uuid(104)}`, { action }]);
    await waitFor(() => expect(view.queryByTestId(T('row', 104))).toBeNull());
    expect(view.getByTestId(T('row', 105))).toBeTruthy();
  });

  it('two taps at once on the answer: what goes out, and what the coach is told', async () => {
    server = [item(105)];
    let done: (v: unknown) => void = () => undefined;
    mockPatch.mockImplementation(() => new Promise((r) => { done = r; }));
    const { view } = await page();
    await press(view, T('open', 105));
    await press(view, T('hide', 105));
    const yes = view.getByTestId(YES);
    await act(async () => { void fireEvent.press(yes); void fireEvent.press(yes); });
    await act(async () => { await Promise.resolve(); });
    process.stdout.write(`\nLS two taps at once: ${mockPatch.mock.calls.length} PATCH, same key: ${new Set(mockPatch.mock.calls.map((c) => c[2]?.headers?.['Idempotency-Key'])).size === 1}\n`);
    expect(new Set(mockPatch.mock.calls.map((c) => JSON.stringify(c.slice(0, 2)))).size).toBe(1);
    server = [];
    await act(async () => { done({ data: { item: {}, member_notice: { stored: true, push: 'not_sent' } } }); });
    expect(alerts).not.toHaveBeenCalled();
  });
});

describe('a choice that fails', () => {
  const decide = async (view: RenderResult, action: string, n: number) => {
    await press(view, T('open', n)); await press(view, T(action, n)); await press(view, YES);
  };
  const said = (view: RenderResult) => /Hidden\.|Member removed|Warning saved|Report dismissed/.test(JSON.stringify(view.toJSON()));

  it('no signal: nothing is told as done, the coach is told, the report is not lost', async () => {
    server = [item(105), item(104)];
    const { view, qc } = await page();
    mockPatch.mockRejectedValue(offline());
    flaggedAnswer = () => Promise.reject(offline());
    await decide(view, 'ban', 105);
    await waitFor(() => expect(alerts).toHaveBeenCalledTimes(1));
    process.stdout.write(`\nLS offline alert: ${JSON.stringify(alerts.mock.calls[0].slice(0, 2))}\n`);
    expect(alerts.mock.calls[0][0]).toBe('Action not applied');
    expect(said(view)).toBe(false);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    process.stdout.write(`\nLS offline page after: error=${!!view.queryByTestId('coach-community-moderation-error')} row=${!!view.queryByTestId(T('row', 105))}\n`);
    expect((qc.getQueryData(['community', 'coach', 'flagged']) as unknown[] | undefined) ?? qc.getQueryCache().getAll().find((q) => q.queryKey.includes('flagged'))?.state.data).toHaveLength(2);
    flaggedAnswer = async () => ({ data: { items: server } });
    if (view.queryByText('Try again')) { await fireEvent.press(view.getByText('Try again')); }
    await waitFor(() => expect(view.getByTestId(T('row', 105))).toBeTruthy());
  });

  it.each([
    [409, { code: 'community.moderation.already_actioned', message: 'This report was already handled with Ban. Refresh the queue.' }],
    [404, { code: 'community.moderation.not_found', message: 'x' }],
    [403, { code: 'community.moderation.cannot_ban_coach', message: 'x' }],
    [500, {}],
  ])('answered by someone else or refused (%s): told as not applied, then the queue is read again', async (status, body) => {
    server = [item(105), item(104)];
    const { view } = await page();
    const before = flaggedReads();
    mockPatch.mockRejectedValue(http(status, body));
    if (status !== 403 && status !== 500) server = [server[1]];
    await decide(view, 'hide', 105);
    await waitFor(() => expect(alerts).toHaveBeenCalledTimes(1));
    process.stdout.write(`\nLS ${status}: ${JSON.stringify(alerts.mock.calls[0].slice(0, 2))}\n`);
    expect(said(view)).toBe(false);
    await waitFor(() => expect(flaggedReads()).toBeGreaterThan(before));
    await waitFor(() => expect(!!view.queryByTestId(T('row', 105))).toBe(status === 403 || status === 500));
    if (status === 500) expect(view.getByText('SECRETWORDS 105')).toBeTruthy(); // comes back open
  });

  it('a late failure of the first does not touch the second one, open and asked about', async () => {
    server = [item(105), item(104)];
    let fail: (e: unknown) => void = () => undefined;
    mockPatch.mockImplementationOnce(() => new Promise((_, r) => { fail = r; }));
    const { view } = await page();
    await decide(view, 'hide', 105);
    await press(view, 'coach-community-moderation-hide-confirm-cancel');
    await press(view, T('open', 104));
    await press(view, T('dismiss', 104));
    await press(view, YES); // busy: must not go out yet
    expect(mockPatch).toHaveBeenCalledTimes(1);
    await act(async () => { fail(http(500, {})); });
    await waitFor(() => expect(alerts).toHaveBeenCalledTimes(1));
    expect(view.getByText('Close the report on this message from SECRETNAME 104 without taking action?')).toBeTruthy();
    expect(view.getByText('SECRETWORDS 104')).toBeTruthy();
    expect(view.queryByText('SECRETWORDS 105')).toBeNull();
  });
});

describe('a closed report', () => {
  const photo = { image: { url: 'https://img.example/SECRETPHOTO.jpg', width: 600, height: 800, expires_at: ago(-0.2) }, content: '' };
  const voice = { target_type: 'voice_note', content: 'Voice note, 0:42', media: { kind: 'voice_note', url: 'https://audio.example/SECRETSOUND.m4a', duration_ms: 42_000, mime_type: 'audio/mp4' } };
  it('hands the phone no name, word, note, picture or sound, spoken or drawn, and asks the picture cache for nothing', async () => {
    server = [item(108), item(107, photo), item(106, voice), item(105, { target_type: 'post' }), item(104, { target_type: 'win', cohort_name: null }), item(103, { removed: true, content: 'Removed' })];
    const { view } = await page();
    const all = JSON.stringify(view.toJSON());
    expect(all).not.toMatch(/SECRET|Voice note|Removed|https?:/);
    expect(prefetch).not.toHaveBeenCalled();
    expect(view.root.queryAll((n) => n.type === 'Image')).toHaveLength(0);
    // read again: still closed
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await press(view, T('open', 107));
    expect(JSON.stringify(view.toJSON())).toMatch(/SECRETPHOTO/);
    expect(JSON.stringify(view.toJSON())).not.toMatch(/SECRETSOUND|SECRETWORDS|SECRETNOTES/);
    await press(view, T('open', 106));
    expect(JSON.stringify(view.toJSON())).not.toMatch(/SECRETPHOTO/);
    await press(view, T('open', 106));
    expect(JSON.stringify(view.toJSON())).not.toMatch(/SECRET/);
  });

  it('a voice note stands in a live region (Android reads the whole box again at each change in it)', async () => {
    server = [item(106, voice)];
    const { view } = await page();
    await press(view, T('open', 106));
    let n: { parent: unknown; props: Record<string, unknown> } | null = view.getByTestId(T('player', 106)) as never;
    const live: unknown[] = [];
    while (n) { if (n.props?.accessibilityLiveRegion) live.push(n.props.accessibilityLiveRegion); n = n.parent as never; }
    process.stdout.write(`\nLS live regions over the player: ${JSON.stringify(live)}\n`);
  });
});

describe('time', () => {
  it('a phone clock that is wrong, and a server that says nothing', () => {
    const now = Date.parse('2026-12-27T18:00:00Z');
    const r = { respond_by: '2026-12-28T10:00:00.000Z', overdue: false };
    const out = {
      right: reviewDueLabel(r, now), slow40h: reviewDueLabel(r, now - 40 * HOUR), fast20h: reviewDueLabel(r, now + 20 * HOUR),
      none: reviewDueLabel({ respond_by: undefined, overdue: undefined }, now), lateNoTime: reviewDueLabel({ respond_by: undefined, overdue: true }, now),
      offset: reviewDueLabel({ respond_by: '2026-12-28T05:00:00.000-05:00', overdue: false }, now), junk: reviewDueLabel({ respond_by: 'x', overdue: true }, now),
    };
    process.stdout.write(`\nLS time: ${JSON.stringify(out)}\n`);
    expect(out.right).toBe('Review within 16h');
    expect(out.offset).toBe('Review within 16h');
    expect(out.none).toBe('');
  });

  it('beside the name stands when it was reported, not when it was written (server: created_at of the report)', async () => {
    server = [item(104)];
    const { view } = await page();
    await press(view, T('open', 104));
    expect(within(view.getByTestId(T('row', 104))).getByText('4h')).toBeTruthy();
  });
});

describe('huge and broken', () => {
  it('200 reports, 20,000 letters, a reason nobody knows, a time nobody can read', async () => {
    server = Array.from({ length: 200 }, (_, i) => item(300 - i, i === 0 ? { content: 'w'.repeat(20_000), author_name: 'N'.repeat(300), reason: 'some_new_reason' } : i === 5 ? { created_at: 'nonsense' } : {}));
    const { view } = await page();
    const rows = view.getAllByTestId(/^coach-community-flagged-row-/);
    expect(String(rows[0].props.testID)).toContain(uuid(295));
    expect(view.getByText('Reported for: some_new_reason')).toBeTruthy();
    await press(view, T('open', 300));
    expect(view.getByText('w'.repeat(20_000))).toBeTruthy();
    expect(StyleSheet.flatten(view.getByTestId(T('ban', 300)).props.style)).toMatchObject({ minHeight: 44 });
  });

  it('the queue is read again while a report is open: taken down meanwhile, then gone', async () => {
    server = [item(105), item(104)];
    const { view, qc } = await page();
    await press(view, T('open', 105));
    server = [{ ...server[0], content: 'Removed', removed: true }, server[1]];
    await act(async () => { await qc.invalidateQueries(); });
    await waitFor(() => expect(view.getByText('Removed')).toBeTruthy());
    server = [server[1]];
    await act(async () => { await qc.invalidateQueries(); });
    await waitFor(() => expect(view.queryByTestId(T('row', 105))).toBeNull());
    expect(JSON.stringify(view.toJSON())).not.toMatch(/SECRET/); // the next one is closed
  });
});
