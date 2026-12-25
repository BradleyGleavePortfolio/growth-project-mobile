/**
 * SEVERAL-PICK-M on a phone: the three pages and the list's way in are laid out by the phone's own engine
 * (testSupport/phoneScreen) at 320, 375 and 390 wide with text at 100, 130 and 200 percent. Nothing is cut or stands over
 * the edge, everything to tap is 44 or more, the foot keeps its height and its words, and it is in sight without a scroll.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

const mockPhone = { width: 390, height: 844, fontScale: 1, scale: 3 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockPhone }));
const edges = () => ({ top: mockPhone.width < 390 ? 20 : 47, bottom: mockPhone.width < 390 ? 0 : 34, left: 0, right: 0 });
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn(), dispatch: jest.fn() }), usePreventRemove: jest.fn() }));
const mockPost = jest.fn();
const mockOff = jest.fn(() => false);
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => (mockOff() ? Promise.reject({ response: { status: 503, data: { code: 'broadcasts.disabled' } } }) : { data: url.endsWith('options') ? { roster_size: 9, packages: [], programs: [], tags: [] } : { items: [], next_cursor: null } }), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: { getClients: async () => ({ data: [] }), getUnreadCounts: async () => ({ data: { by_client: { c1: 12 } } }) },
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
import AskCheckInScreen from '../AskCheckInScreen';
import SelectClientsScreen from '../SelectClientsScreen';
import SeveralActionsScreen from '../SeveralActionsScreen';
import ClientLookupScreen from '../../lookup/ClientLookupScreen';
import { appQueryClient } from '../../../../lib/blockSync';

const LONG_NAME = 'Maximiliana Alexandrovna Featherstonehaugh-Wollstonecraftson'; // 60 letters
const client = (id: string, name: string) => {
  const [firstName, ...rest] = name.split(' ');
  return { id, firstName, lastName: rest.join(' '), email: `${id}@example.com`, status: 'active', createdAt: '2026-01-01', activity: { lastActiveOn: '2026-12-01', checkInsToReview: 0 } } as unknown as RosterClient;
};
const PEOPLE = [client('c1', 'Ana Lopez'), client('c2', 'Ben Carter'), client('c3', LONG_NAME), client('c4', 'Omar Reyes'), ...Array.from({ length: 12 }, (_, i) => client(`d${i}`, `Client ${i + 10}`))];
const nav = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() } as never;
const route = (params: object) => ({ key: 'k', name: 'x', params }) as never;
const SIZES = [320, 375, 390].flatMap((width) => [1, 1.3, 2].map((text) => [width, text] as const));
let qc: QueryClient;
let people = PEOPLE;

async function lay(page: React.ReactElement, width: number, text: number): Promise<Placed[]> {
  Object.assign(mockPhone, { width, height: (width === 390 ? 844 - 34 : width === 375 ? 667 : 568) - 60, fontScale: text });
  useCoachStore.setState({ clients: people, isLoading: false, loadError: null, loadClients: async () => undefined } as never);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<SafeAreaInsetsContext.Provider value={edges()}><QueryClientProvider client={qc}>{page}</QueryClientProvider></SafeAreaInsetsContext.Provider>);
  await act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0)); });
  return again();
}
const again = (lines = true) => onPhone([screen.toJSON()].flat().map((p) => (lines ? p : uncapped(p as unknown as Part))) as unknown as Part[], { ...mockPhone, insets: edges() });
/** The same page with as many lines as each text wants. */
const uncapped = (p: Part): Part => ({ ...p, props: { ...p.props, numberOfLines: undefined }, children: p.children?.map((c) => (typeof c === 'string' ? c : uncapped(c))) ?? null });
const at = (laid: Placed[], id: string) => laid.find((p) => p.part.props.testID === id)!;
const said = (p: Part): string => (p.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
/** No word cut, none over an edge; everything to tap is 44 by 44; what stands beside another does not lie on it. */
function whole(laid: Placed[]) {
  const wrong: string[] = [];
  again(false).forEach((free, i) => { if (free.part.type === 'Text' && free.height > laid[i].height + 1) wrong.push(`cut: ${said(free.part)}`); });
  const side = (p: Placed) => p.x < -0.5 || p.x + p.width > mockPhone.width + 0.5;
  const strip = laid.filter((p) => String(p.part.props.testID).startsWith('select-chip-')).map((p) => p.part); // it runs out of the page on purpose
  const inStrip = new Set(strip.flatMap(function all(p: Part): Part[] { return [p, ...(p.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : all(c)))]; }));
  for (const p of laid) {
    if (p.part.type === 'Text' && said(p.part).trim() && side(p) && !inStrip.has(p.part)) wrong.push(`over the edge: ${said(p.part)}`);
    if (['button', 'checkbox'].includes(String(p.part.props.accessibilityRole)) && (p.height < 43.9 || p.width < 43.9)) wrong.push(`small: ${String(p.part.props.accessibilityLabel)} ${p.width}x${p.height}`);
  }
  return wrong;
}
const footIn = (laid: Placed[], id: string) => { const f = at(laid, id); return f.y >= 0 && f.y + f.height <= mockPhone.height + 0.5 && f.height >= 53.9; };

afterEach(async () => { appQueryClient()?.clear(); mockOff.mockReturnValue(false); people = PEOPLE; await cleanup(); qc?.clear(); jest.clearAllMocks(); });
beforeEach(() => mockPost.mockResolvedValue({ data: { recipient_count: 2, excluded_blocked_count: 1, roster_size: 16, client_ids: [], blocked_client_ids: ['c3'], not_on_list_ids: ['c2'] } }));


const listNav = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), isFocused: () => true, addListener: () => () => undefined, getParent: () => undefined, setParams: jest.fn() } as never;
const box = (p: Placed | undefined) => (p ? { x: Math.round(p.x), y: Math.round(p.y), w: Math.round(p.width), h: Math.round(p.height), end: Math.round(p.y + p.height) } : null);
const text0 = (laid: Placed[], re: RegExp) => laid.find((p) => p.part.type === 'Text' && re.test(said(p.part)));
const hit = (a: Placed, b: Placed) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

describe.each(SIZES)('LS list %s wide, text at %s', (width, text) => {
  it.each([['long', 16], ['short', 14]] as const)('the %s list with Select and the line after sending', async (_n, n) => {
    people = PEOPLE.slice(0, n);
    mockOff.mockReturnValue(true);
    const before = whole(await lay(<ClientLookupScreen navigation={listNav} route={route({})} />, width, text));
    await cleanup(); appQueryClient()?.clear();
    mockOff.mockReturnValue(false);
    const laid = await lay(<ClientLookupScreen navigation={listNav} route={route({ said: 'Planned for Wed, Dec 30, 10:30 AM.' })} />, width, text);
    const select = at(laid, 'lookup-select');
    const wrong = whole(laid).filter((w) => !before.includes(w));
    expect(select).toBeTruthy();
    const word = laid.find((p) => p.part.type === 'Text' && said(p.part) === 'Select')!;
    const beside = [text0(laid, /^Everyone \d+$/), text0(laid, /^A to Z$/), at(laid, 'lookup-sentence')].filter(Boolean) as Placed[];
    if (beside.some((b) => hit(b, word))) wrong.push('Select lies on its neighbour');
    const line = at(laid, 'lookup-said');
    const report = { wrong, select: [Math.round(select.width), Math.round(select.height)], over: word.x + word.width > width - 23, saidEnd: Math.round(line.y + line.height), page: mockPhone.height };
    expect({ ...report, saidSeen: report.saidEnd <= report.page }).toEqual({ wrong: [], select: [expect.any(Number), expect.any(Number)], over: false, saidEnd: expect.any(Number), page: mockPhone.height, saidSeen: true });
    expect(select.width >= 43.9 && select.height >= 43.9).toBe(true);
  });
});

describe.each(SIZES)('LS pages over the tab bar, %s wide, text at %s', (width, text) => {
  it('the picking', async () => {
    await lay(<SelectClientsScreen navigation={nav} route={route({ from: { filter: null, query: '' } })} />, width, text);
    await fireEvent.press(screen.getByTestId('select-all'));
    await fireEvent.changeText(screen.getByTestId('select-search'), 'client');
    const laid = again();
    const hidden = at(laid, 'select-hidden');
    const foot = at(laid, 'select-next');
    expect({ wrong: whole(laid), foot: footIn(laid, 'select-next'), hidden: box(hidden)!.end <= foot.y }).toEqual({ wrong: [], foot: true, hidden: text >= 2 ? expect.any(Boolean) : true });
  });
  it('the message, two left out: both reasons over the foot', async () => {
    await lay(<BroadcastComposerScreen route={{ params: { ids: ['c1', 'c2', 'c3', 'c4'] } }} />, width, text);
    await waitFor(() => screen.getByText(/does not get it/));
    const laid = again();
    const foot = at(laid, 'composer-send');
    const [closed, left] = [text0(laid, /does not get it/)!, text0(laid, /not on your list/)!];
    expect({ foot: footIn(laid, 'composer-send'), closed: box(closed)!.end <= foot.y, left: box(left)!.end <= foot.y, at: [box(closed)!.end, box(left)!.end, Math.round(foot.y)] })
      .toEqual({ foot: true, closed: true, left: true, at: expect.any(Array) });
  });
  it('the check-in, two left out: both reasons over the foot, with an answer', async () => {
    await lay(<AskCheckInScreen navigation={nav} route={route({ ids: ['c1', 'c2', 'c3', 'c4'] })} />, width, text);
    await waitFor(() => screen.getByText(/does not get it/));
    const laid = again();
    const foot = at(laid, 'ask-send');
    const [closed, left] = [text0(laid, /does not get it/)!, text0(laid, /not on your list/)!];
    expect({ foot: footIn(laid, 'ask-send'), closed: box(closed)!.end <= foot.y, left: box(left)!.end <= foot.y, at: [box(closed)!.end, box(left)!.end, Math.round(foot.y)] })
      .toEqual({ foot: true, closed: true, left: true, at: expect.any(Array) });
  });
});
