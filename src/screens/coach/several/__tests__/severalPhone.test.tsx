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
const edges = () => ({ top: mockPhone.height < 700 ? 20 : 47, bottom: mockPhone.height < 700 ? 0 : 34, left: 0, right: 0 });
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn(), dispatch: jest.fn() }), usePreventRemove: jest.fn() }));
const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: url.endsWith('options') ? { roster_size: 9, packages: [], programs: [], tags: [] } : { items: [], next_cursor: null } }), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: { getClients: async () => ({ data: [] }), getUnreadCounts: async () => ({ data: { by_client: { c1: 12 } } }) },
}));
jest.mock('../../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: async () => ({ data: { blocked: [] } }) } }));
jest.mock('../../home-v11/planEndedData', () => ({ ...jest.requireActual('../../home-v11/planEndedData'), readPlanEnded: async () => null }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import { useCoachStore } from '../../../../store/coachStore';
import type { RosterClient } from '../../../../utils/coach/clientRoster';
import BroadcastComposerScreen from '../../broadcasts/BroadcastComposerScreen';
import AskCheckInScreen from '../AskCheckInScreen';
import SelectClientsScreen from '../SelectClientsScreen';
import SeveralActionsScreen from '../SeveralActionsScreen';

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

async function lay(page: React.ReactElement, width: number, text: number): Promise<Placed[]> {
  Object.assign(mockPhone, { width, height: width === 390 ? 844 : width === 375 ? 667 : 568, fontScale: text });
  useCoachStore.setState({ clients: PEOPLE, isLoading: false, loadError: null });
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

afterEach(async () => { await cleanup(); qc?.clear(); jest.clearAllMocks(); });
beforeEach(() => mockPost.mockResolvedValue({ data: { recipient_count: 2, excluded_blocked_count: 1, roster_size: 16, client_ids: [], blocked_client_ids: ['c3'], not_on_list_ids: ['c2'] } }));

describe.each(SIZES)('%s wide, text at %s', (width, text) => {
  it('the picking: nobody picked, then picked and out of sight', async () => {
    let laid = await lay(<SelectClientsScreen navigation={nav} route={route({ from: { filter: null, query: '' } })} />, width, text);
    expect(whole(laid)).toEqual([]);
    expect(footIn(laid, 'select-next')).toBe(true);
    await fireEvent.press(screen.getByTestId('select-all'));
    await fireEvent.changeText(screen.getByTestId('select-search'), 'ana');
    laid = again();
    expect(whole(laid)).toEqual([]);
    expect([footIn(laid, 'select-next'), at(laid, 'select-hidden').y < at(laid, 'select-row-c1').y]).toEqual([true, true]);
    const row = at(laid, 'select-row-c1');
    expect(row.height).toBeGreaterThanOrEqual(60);
  });

  it('what to do', async () => {
    const laid = await lay(<SeveralActionsScreen navigation={nav} route={route({ ids: ['c1', 'c2', 'c3', 'c4'] })} />, width, text);
    await waitFor(() => screen.getByTestId('several-message'));
    expect(whole(laid)).toEqual([]);
  });

  it('the message to the picked, two of them left out, with an answer over the button', async () => {
    await lay(<BroadcastComposerScreen route={{ params: { ids: ['c1', 'c2', 'c3', 'c4'] } }} />, width, text);
    await waitFor(() => screen.getByText(/does not get it/));
    await fireEvent.press(screen.getByTestId('composer-send'));
    const laid = again();
    expect(whole(laid)).toEqual([]);
    expect(footIn(laid, 'composer-send')).toBe(true);
    const error = at(laid, 'composer-error');
    if (text < 2) { // the reason stands in sight before the press, without a scroll
      const why = laid.find((p) => p.part.type === 'Text' && /does not get it/.test(said(p.part)))!;
      if (width > 320) expect(why.y + why.height).toBeLessThanOrEqual(at(laid, 'composer-send').y);
    }
    expect(error.y >= 0 && error.y + error.height <= at(laid, 'composer-send').y).toBe(true);
  });

  it('the check-in, two left out', async () => {
    await lay(<AskCheckInScreen navigation={nav} route={route({ ids: ['c1', 'c2', 'c3', 'c4'] })} />, width, text);
    await waitFor(() => screen.getByText(/does not get it/));
    await fireEvent.changeText(screen.getByTestId('ask-body'), ' ');
    await fireEvent.press(screen.getByTestId('ask-send'));
    const laid = again();
    expect(whole(laid)).toEqual([]);
    expect(footIn(laid, 'ask-send') && at(laid, 'ask-error').y + at(laid, 'ask-error').height <= at(laid, 'ask-send').y).toBe(true);
  });

  it('the composer as Broadcasts opens it', async () => {
    const laid = await lay(<BroadcastComposerScreen />, width, text);
    expect(whole(laid)).toEqual([]);
    expect(footIn(laid, 'composer-send')).toBe(true);
  });
});

it('a picked row has the gold ring, and its round keeps its place', async () => {
  await lay(<SelectClientsScreen navigation={nav} route={route({ ids: ['c1'] })} />, 390, 1);
  const round = (id: string) => { const kids = screen.getByTestId(id).children; return StyleSheet.flatten((kids[kids.length - 1] as unknown as Part).props.style as never) as { width: number; borderWidth: number }; };
  expect([round('select-row-c1').width, round('select-row-c1').borderWidth]).toEqual([28, 2]);
  expect([round('select-row-c2').width, round('select-row-c2').borderWidth]).toEqual([28, 1.5]);
});
