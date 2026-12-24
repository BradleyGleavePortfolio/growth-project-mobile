/** LO lens, growth-project-mobile#1205: attacks on both "Remove" questions, through React Native's own Modal. */
import React from 'react';
import { render, type RenderResult } from '@testing-library/react-native';
import { as, freshPhone, later, phone, say } from '../../../testSupport/phoneWindows';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ colorScheme: 'light', semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useRoute: () => ({ params: { cohortId: 'c1' } }) }));
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQuery: () => ({ data: [] }) }));
jest.mock('../../../store/blockedUsersStore', () => ({ useBlockedUsersStore: (read: (s: object) => unknown) => read({ blocked: [] }) }));
type Answer = { onError: (err: unknown) => void; onSettled: () => void };
let mockMembers: { id: string; user_id: string; name: string; role: string; email: null }[];
const mockRemove = jest.fn((_id: string, _answer: Answer) => undefined);
jest.mock('../../../hooks/useCoachCommunity', () => ({
  ...jest.requireActual('../../../hooks/useCoachCommunity'),
  useCoachCohortDetail: () => ({ data: { cohort: { name: 'Spring', member_count: 2, visibility: 'clients' }, members: mockMembers } }),
  useInviteMember: () => ({}), useRemoveMember: () => ({ mutate: mockRemove }), useCoachEmptyStatePayload: () => ({ status: 'loading' }),
}));

import CohortPage from '../CoachCommunityCohortDetailScreen';
import AccessPage from '../CoachSpaceAccessScreen';

const person = (id: string, name: string) => ({ id: `m-${id}`, user_id: id, name, role: 'client', email: null });
const PAGES = [
  { page: 'a cohort', Page: CohortPage, menu: 'coach-community-member-menu-', sheet: 'coach-community-member-menu-sheet', remove: 'coach-community-member-menu-remove', dismiss: 'coach-community-member-menu-dismiss', question: 'coach-community-cohort-detail-remove-confirm' },
  { page: 'who has access', Page: AccessPage, menu: 'space-access-options-', sheet: 'space-access-menu', remove: 'space-access-remove', dismiss: 'space-access-menu-dismiss', question: 'space-access-remove-confirm' },
];
/** A tap, also on a window that an iPhone still draws while it leaves. */
const tap = (view: RenderResult, id: string) => say(() => (view.getByTestId(id, { includeHiddenElements: true }).props.onClick as (e: object) => void)({ stopPropagation: () => undefined }));
const seen = () => phone.up?.props.testID ?? 'the page';
beforeEach(() => { freshPhone(); mockMembers = [person('a', 'Ana'), person('b', 'Ben')]; mockRemove.mockClear(); });

describe.each(PAGES)('$page', ({ Page, menu, sheet, remove, dismiss, question }) => {
  const openMenu = async (view: RenderResult, id: string) => { await tap(view, menu + id); await later(600); expect(seen()).toBe(sheet); };
  const open = async () => { const view = await render(<Page />); await openMenu(view, 'a'); return view; };
  const asks = (view: RenderResult, name: string) => { expect(seen()).toBe(question); expect(view.getByText(`Remove ${name} from Spring? They lose access to this cohort.`)).toBeTruthy(); };
  const back = () => say(() => (phone.up!.props as unknown as { onRequestClose: () => void }).onRequestClose());

  it('an iPhone: a coach closes one menu and taps the next person at once, then again and again: how many taps until the menu stands', async () => {
    const view = await render(<Page />);
    await openMenu(view, 'a'); await tap(view, dismiss);
    const stood: string[] = [];
    for (const wait of [50, 350, 350, 350]) { await later(wait); if (seen() === sheet) break; const before = seen(); await tap(view, menu + 'b'); const now = seen(); await later(20); stood.push(`${wait}: ${before}, ${now}, ${seen()}`); }
    await later(600);
    expect([...stood, seen()]).toEqual([`50: ${sheet}, ${sheet}, ${sheet}`, '350: the page, the page, the page', `350: the page, ${sheet}, ${sheet}`, sheet]); // refused; dropped, a menu was asked for; the third one comes
    await tap(view, remove); await later(300); asks(view, 'Ben');
  });

  it('an iPhone: a tap once the first menu has gone is never lost', async () => {
    const view = await render(<Page />);
    for (const id of ['a', 'b', 'a', 'b']) { await tap(view, menu + id); await later(320); expect(seen()).toBe(sheet); await tap(view, dismiss); await later(301); expect(seen()).toBe('the page'); }
  });

  it('Back of the phone on the menu, on the question, and on both at once', async () => {
    for (const os of ['android', 'ios']) {
      as(os);
      const view = await render(<Page />);
      await openMenu(view, 'a'); await back(); await later(600); expect(seen()).toBe('the page');
      await openMenu(view, 'b'); await tap(view, remove); await later(400); asks(view, 'Ben');
      await back(); await later(600); expect(seen()).toBe('the page');
      await openMenu(view, 'a'); await tap(view, remove); await later(400); asks(view, 'Ana');
      expect(mockRemove).not.toHaveBeenCalled();
      await view.unmount(); freshPhone();
    }
  });

  it('the page goes away while it waits: the late word does nothing and throws nothing', async () => {
    phone.slide = null;
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await render(<Page />);
    await openMenu(view, 'a'); await tap(view, remove);
    const late = phone.word!;
    await view.unmount(); await say(late);
    expect([mockRemove.mock.calls.length, error.mock.calls.length]).toEqual([0, 0]);
    error.mockRestore();
  });

  it('the list is read again under the question, with new rows: Remove goes out once, for the person of the question', async () => {
    const view = await render(<Page />);
    await openMenu(view, 'b'); await tap(view, remove); await later(300);
    mockMembers = [person('b', 'Benedict'), person('a', 'Ana')]; await view.rerender(<Page />);
    asks(view, 'Ben');
    await tap(view, `${question}-confirm`);
    expect(mockRemove.mock.calls.map(([id]) => id)).toEqual(['b']);
    await say(() => mockRemove.mock.calls[0][1].onSettled()); await later(600);
    expect(seen()).toBe('the page');
  });

  it('Android: menu, Remove, Cancel, the next menu, with no time between them', async () => {
    as('android');
    const view = await render(<Page />);
    for (const [id, name] of [['a', 'Ana'], ['b', 'Ben'], ['a', 'Ana']]) {
      await tap(view, menu + id); expect(seen()).toBe(sheet); await tap(view, remove); asks(view, name); await tap(view, `${question}-cancel`); expect(seen()).toBe('the page');
    }
  });

  it('an iPhone: the question that leaves after Cancel, and the next menu tapped too soon: the tap after it brings the menu, and no old question', async () => {
    const view = await render(<Page />);
    await openMenu(view, 'a'); await tap(view, remove); await later(300); await tap(view, `${question}-cancel`);
    await later(100); await tap(view, menu + 'b'); await later(800);
    await openMenu(view, 'b'); await tap(view, remove); await later(300); asks(view, 'Ben');
  });
});
