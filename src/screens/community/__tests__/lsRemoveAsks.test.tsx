/**
 * Review seat, LS lens, round 1 of SHEET-AFTER-SHEET-M: both "Remove" pages with the app's own hooks and query cache; only
 * the four requests and the phone behind React Native's Modal are stand-ins. Every row, name and request is read back.
 */
import React from 'react';
import { Alert } from 'react-native';
import { render, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { as, freshPhone, later, phone, say } from '../../../testSupport/phoneWindows';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ colorScheme: 'light', semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useRoute: () => ({ params: { cohortId: 'c1' } }) }));
jest.mock('../../../store/blockedUsersStore', () => ({ useBlockedUsersStore: (read: (s: object) => unknown) => read({ blocked: [] }) }));
type M = { id: string | null; user_id: string; name: string; role: string; email: null };
const person = (id: string, name: string): M => ({ id: `m-${id}`, user_id: id, name, role: 'client', email: null });
let mockServer: M[];
let mockHold: Record<string, { ok: () => void; no: () => void }>;
const mockSent: string[] = [];
jest.mock('../../../api/packagesApi', () => ({ coachPackagesApi: { list: async () => ({ data: [] }) } }));
jest.mock('../../../api/coachCommunityApi', () => {
  const real = jest.requireActual('../../../api/coachCommunityApi');
  return {
    ...real,
    coachCommunityApi: new Proxy(real.coachCommunityApi, { get: (t: object, k: string) => {
      if (k === 'getCohortDetail') return async () => ({ cohort: { id: 'c1', name: 'Spring', member_count: mockServer.length, visibility: 'clients', package_ids: [] }, members: [...mockServer] });
      if (k === 'removeMember') return (_c: string, id: string) => { mockSent.push(id); return new Promise<void>((ok, no) => { mockHold[id] = { ok: () => { mockServer = mockServer.filter((m) => m.user_id !== id); ok(); }, no: () => no({ response: { status: 500, data: {} } }) }; }); };
      if (k === 'getEmptyStates' || k === 'getEmptyState') return async () => ({});
      return Reflect.get(t, k);
    } }),
  };
});

import CohortPage from '../CoachCommunityCohortDetailScreen';
import AccessPage from '../CoachSpaceAccessScreen';

const PAGES = [
  { page: 'a cohort', Page: CohortPage, row: 'coach-community-member-row-', menu: 'coach-community-member-menu-', sheet: 'coach-community-member-menu-sheet', remove: 'coach-community-member-menu-remove', dismiss: 'coach-community-member-menu-dismiss', question: 'coach-community-cohort-detail-remove-confirm' },
  { page: 'who has access', Page: AccessPage, row: 'space-access-member-', menu: 'space-access-options-', sheet: 'space-access-menu', remove: 'space-access-remove', dismiss: 'space-access-menu-dismiss', question: 'space-access-remove-confirm' },
];
const seen = () => phone.up?.props.testID ?? 'the page';
const press = (view: RenderResult, id: string) => say(() => {
  const at = view.getByTestId(id, { includeHiddenElements: true });
  if (at.props.accessibilityState?.disabled) return;
  (at.props.onClick as (e: object) => void)({ stopPropagation: () => undefined });
});
let alerts: jest.SpyInstance;
beforeEach(() => { freshPhone(); mockServer = [person('a', 'Ana'), person('b', 'Ben'), person('c', 'Cleo')]; mockHold = {}; mockSent.length = 0; alerts = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => alerts.mockRestore());

describe.each(PAGES)('$page', ({ Page, row, menu, sheet, remove, dismiss, question }) => {
  const open = async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const view = await render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
    await later(50);
    return { view, client };
  };
  const ask = async (view: RenderResult, id: string, name: string) => {
    await press(view, menu + id); await later(600); expect(seen()).toBe(sheet);
    await press(view, remove); await later(600); expect(seen()).toBe(question);
    expect(view.getByText(`Remove ${name} from Spring? They lose access to this cohort.`)).toBeTruthy();
  };
  const rows = (view: RenderResult) => ['a', 'b', 'c'].filter((id) => view.queryByTestId(row + id, { includeHiddenElements: true }));

  it.each(['ios', 'android', 'web'])('%s: three people, one after the other: each request names the person of its question, and the page ends without them', async (os) => {
    as(os);
    const { view } = await open();
    for (const [id, name] of [['b', 'Ben'], ['a', 'Ana'], ['c', 'Cleo']]) {
      await ask(view, id, name);
      expect(mockSent).not.toContain(id);
      await press(view, `${question}-confirm`); await later(0);
      await say(() => mockHold[id].ok()); await later(700);
      expect([seen(), rows(view).includes(id)]).toEqual(['the page', false]);
    }
    expect([mockSent, rows(view), alerts.mock.calls.length]).toEqual([['b', 'a', 'c'], [], 0]);
  });

  it.each(['ios', 'android'])('%s: Ana cancelled while the removal runs, then Ben asked about: the answer fails, Ana is back, the message comes once, the question about Ben stays and only Ben is sent next', async (os) => {
    as(os);
    const { view } = await open();
    await ask(view, 'a', 'Ana');
    await press(view, `${question}-confirm`); await later(100);
    await press(view, `${question}-cancel`); await later(700);
    await ask(view, 'b', 'Ben');
    await press(view, `${question}-confirm`); await later(0); // still busy with Ana: it does nothing
    expect(mockSent).toEqual(['a']);
    await say(() => mockHold.a.no()); await later(700);
    expect([seen(), rows(view), alerts.mock.calls.length]).toEqual([question, ['a', 'b', 'c'], 1]);
    expect(view.getByText('Remove Ben from Spring? They lose access to this cohort.')).toBeTruthy();
    await press(view, `${question}-confirm`); await later(0);
    await say(() => mockHold.b.ok()); await later(700);
    expect([mockSent, rows(view), seen()]).toEqual([['a', 'b'], ['a', 'c'], 'the page']);
  });

  it('ios: the list is read again while the menu leaves, and the person is gone from it: the question still names that person and nobody else', async () => {
    phone.slide = null;
    const { view, client } = await open();
    await press(view, menu + 'a'); await later(600);
    await press(view, remove);
    mockServer = [person('b', 'Ben'), person('c', 'Cleo')];
    await say(() => { void client.invalidateQueries(); }); await later(100);
    expect(rows(view)).toEqual(['b', 'c']);
    await say(phone.word!); await later(600);
    expect([seen(), !!view.queryByText('Remove Ana from Spring? They lose access to this cohort.')]).toEqual([question, true]);
  });

  it('ios: the page is left while the menu leaves: the late word asks nothing and sends nothing', async () => {
    phone.slide = null;
    const { view } = await open();
    await press(view, menu + 'a'); await later(600);
    await press(view, remove);
    const word = phone.word!;
    await view.unmount(); await say(word); await later(1000);
    expect([phone.up, mockSent]).toEqual([null, []]);
  });

  it('ios: Dismiss and Remove in one moment, then the menu of Ben at once: no question about Ana comes later', async () => {
    const { view } = await open();
    await press(view, menu + 'a'); await later(600);
    await press(view, dismiss); await press(view, remove); await later(50);
    await press(view, menu + 'b'); await later(2000); // refused: the one before still left
    await press(view, menu + 'b'); await later(600); expect(seen()).toBe(sheet);
    await press(view, remove); await later(600);
    expect(view.getByText('Remove Ben from Spring? They lose access to this cohort.')).toBeTruthy();
    expect(view.queryByText(/Remove Ana from/)).toBeNull();
  });
});
