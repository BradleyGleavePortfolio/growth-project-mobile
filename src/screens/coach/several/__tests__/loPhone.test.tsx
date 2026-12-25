/** LO round 1: the pages with the tab bar under them, and the client list's way in, on the phone's own layout engine. */
import React from 'react';
import { appendFileSync } from 'fs';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

const mockPhone = { width: 390, height: 844, fontScale: 1, scale: 3 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockPhone }));
let bar = 0; // the tab bar under the page
const edges = () => ({ top: mockPhone.height < 700 ? 20 : 47, bottom: 0, left: 0, right: 0 });
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn(), dispatch: jest.fn(), navigate: jest.fn(), getParent: () => undefined, getState: () => undefined }), usePreventRemove: jest.fn(), useIsFocused: () => true, useFocusEffect: () => undefined }));
const mockPost = jest.fn();
let mockRows: unknown[] = [];
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: url.endsWith('options') ? { roster_size: 9, packages: [], programs: [], tags: [] } : { items: [], next_cursor: null } }), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: { getClients: async (status: string) => ({ data: status === 'archived' ? [] : mockRows }), getUnreadCounts: async () => ({ data: { by_client: { c1: 12 }, closed_client_ids: [] } }) },
}));
jest.mock('../../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: async () => ({ data: { blocked: [] } }) } }));
jest.mock('../../home-v11/planEndedData', () => ({ ...jest.requireActual('../../home-v11/planEndedData'), readPlanEnded: async () => null }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import { useCoachStore } from '../../../../store/coachStore';
import type { RosterClient } from '../../../../utils/coach/clientRoster';
import BroadcastComposerScreen from '../../broadcasts/BroadcastComposerScreen';
import ClientLookupScreen from '../../lookup/ClientLookupScreen';
import AskCheckInScreen from '../AskCheckInScreen';
import SelectClientsScreen from '../SelectClientsScreen';
import SeveralActionsScreen from '../SeveralActionsScreen';

const note = (what: string, v: unknown) => appendFileSync('/tmp/lo-seen.txt', `${what} => ${typeof v === 'string' ? v : JSON.stringify(v)}\n`);
const LONG_NAME = 'Maximiliana Alexandrovna Featherstonehaugh-Wollstonecraftson';
const wire = (id: string, name: string) => ({ id, name, email: `${id}@example.com`, created_at: '2026-01-01T10:00:00.000Z', activity: { last_active_on: '2026-12-01', check_ins_to_review: 0 } });
const client = (id: string, name: string) => {
  const [firstName, ...rest] = name.split(' ');
  return { id, firstName, lastName: rest.join(' '), email: `${id}@example.com`, status: 'active', createdAt: '2026-01-01', activity: { lastActiveOn: '2026-12-01', checkInsToReview: 0 } } as unknown as RosterClient;
};
const people = (n: number) => ['Ana Lopez', 'Ben Carter', LONG_NAME, 'Omar Reyes', ...Array.from({ length: n - 4 }, (_, i) => `Client ${i + 100}`)].map((name, i) => [`c${i + 1}`, name] as const);
const nav = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(), isFocused: () => true, addListener: () => () => undefined, getParent: () => undefined } as never;
const route = (params: object) => ({ key: 'k', name: 'x', params }) as never;
const SIZES = [[320, 568], [375, 667], [390, 844]].flatMap(([w, h]) => [1, 1.3, 2].map((t) => [w, h, t] as const));
let qc: QueryClient;

async function lay(page: React.ReactElement, width: number, height: number, text: number, n = 16, tabs = 60): Promise<Placed[]> {
  bar = tabs;
  Object.assign(mockPhone, { width, height, fontScale: text });
  mockRows = people(n).map(([id, name]) => wire(id, name));
  useCoachStore.setState({ clients: people(n).map(([id, name]) => client(id, name)), isLoading: false, loadError: null, filterStatus: 'active' });
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<SafeAreaInsetsContext.Provider value={edges()}><QueryClientProvider client={qc}>{page}</QueryClientProvider></SafeAreaInsetsContext.Provider>);
  await act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0)); });
  return again();
}
const uncapped = (p: Part): Part => ({ ...p, props: { ...p.props, numberOfLines: undefined }, children: p.children?.map((c) => (typeof c === 'string' ? c : uncapped(c))) ?? null });
const again = (lines = true) => onPhone([screen.toJSON()].flat().map((p) => (lines ? p : uncapped(p as unknown as Part))) as unknown as Part[], { width: mockPhone.width, height: mockPhone.height - bar, fontScale: mockPhone.fontScale, insets: edges() });
const at = (laid: Placed[], id: string) => laid.find((p) => p.part.props.testID === id)!;
const said = (p: Part): string => (p.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
const all = (p: Part): Part[] => [p, ...(p.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : all(c)))];
function wrong(laid: Placed[], skip: RegExp = /^select-chip-/) {
  const out: string[] = [];
  again(false).forEach((free, i) => { if (free.part.type === 'Text' && free.height > laid[i].height + 1) out.push(`cut: ${said(free.part)}`); });
  const strip = new Set(laid.filter((p) => skip.test(String(p.part.props.testID))).flatMap((p) => all(p.part)));
  for (const p of laid) {
    if (p.part.type === 'Text' && said(p.part).trim() && (p.x < -0.5 || p.x + p.width > mockPhone.width + 0.5) && !strip.has(p.part)) out.push(`edge: ${said(p.part)}`);
    if (['button', 'checkbox'].includes(String(p.part.props.accessibilityRole)) && (p.height < 43.9 || p.width < 43.9)) out.push(`small: ${String(p.part.props.accessibilityLabel)} ${p.width}x${p.height}`);
  }
  return out;
}
const r = Math.round;
afterEach(async () => { await cleanup(); qc?.clear(); jest.clearAllMocks(); });
const answer = (blocked: string[], gone: string[], n: number) => mockPost.mockResolvedValue({ data: { recipient_count: n, excluded_blocked_count: blocked.length, roster_size: 16, client_ids: [], blocked_client_ids: blocked, not_on_list_ids: gone } });

describe.each(SIZES)('%s by %s, text %s', (w, h, t) => {
  const tag = `P ${w}x${h}@${t}`;
  it('240 clients: Select all, the foot that says no, and 239 out of sight', async () => {
    let laid = await lay(<SelectClientsScreen navigation={nav} route={route({ from: { filter: 'quiet', query: '' } })} />, w, h, t, 240);
    const a = wrong(laid);
    await fireEvent.press(screen.getByTestId('select-all'));
    laid = again();
    const b = wrong(laid);
    const foot = at(laid, 'select-next');
    await fireEvent.changeText(screen.getByTestId('select-search'), 'ana');
    laid = again();
    const c = wrong(laid);
    const row = at(laid, 'select-row-c1');
    note(`${tag} picking`, { a, b, c, foot: [r(foot.y), r(foot.height), h - 60], firstResultY: r(row.y), rowH: r(row.height), footTop: r(at(laid, 'select-clients-footer').y), footH: r(at(laid, 'select-clients-footer').height) });
    expect([a, b, c]).toEqual([[], [], []]);
  });

  it('the client list, long and short, with Select and the line after sending', async () => {
    const seen: Record<string, unknown> = {};
    for (const n of [24, 9]) {
      const laid = await lay(<ClientLookupScreen navigation={nav} route={route({ said: 'Planned for Mon, Jan 18, 9:00 AM.' })} />, w, h, t, n);
      await waitFor(() => screen.getByTestId('lookup-select'));
      const now = again();
      const line = at(now, 'lookup-said');
      const sel = at(now, 'lookup-select');
      const head = n === 24 ? at(now, 'lookup-everyone') : at(now, 'lookup-sentence');
      seen[n] = { wrong: wrong(now, /^lookup-(row|az|index)/).filter((x) => /Select|Planned|Everyone|A to Z|need|steady/.test(x)), line: [r(line.y), r(line.y + line.height)], ends: h - 60, select: [r(sel.x), r(sel.y), r(sel.width), r(sel.height)], head: [r(head.x), r(head.y), r(head.width), r(head.height)], n: laid.length > 0 };
      await cleanup();
    }
    note(`${tag} list`, seen);
  });

  it('who is left out and the answer, with the tab bar under the page', async () => {
    const seen: Record<string, unknown> = {};
    answer(['c3'], [], 3);
    await lay(<BroadcastComposerScreen route={{ params: { ids: ['c1', 'c2', 'c3', 'c4'] } }} />, w, h, t);
    await waitFor(() => screen.getByText(/does not get it/));
    let laid = again();
    const why = () => laid.filter((p) => p.part.type === 'Text' && /not get it|not on your list/.test(said(p.part))).map((p) => r(p.y + p.height));
    seen.message = { why: why(), foot: r(at(laid, 'broadcast-composer-footer').y), wrong: wrong(laid) };
    await fireEvent.press(screen.getByTestId('composer-send'));
    laid = again();
    seen.messageAnswer = [r(at(laid, 'composer-error').y), r(at(laid, 'composer-send').y)];
    await cleanup();
    answer(['c3'], [], 3);
    await lay(<AskCheckInScreen navigation={nav} route={route({ ids: ['c1', 'c2', 'c3', 'c4'] })} />, w, h, t);
    await waitFor(() => screen.getByText(/does not get it/));
    laid = again();
    seen.ask = { why: why(), foot: r(at(laid, 'ask-check-in-footer').y), wrong: wrong(laid) };
    await cleanup();
    laid = await lay(<SeveralActionsScreen navigation={nav} route={route({ ids: ['c3'] })} />, w, h, t);
    await waitFor(() => screen.getByTestId('several-message'));
    laid = again();
    seen.one = { wrong: wrong(laid), lastRow: r(at(laid, 'several-check-in').y + at(laid, 'several-check-in').height) };
    note(`${tag} pages`, seen);
  });
});
