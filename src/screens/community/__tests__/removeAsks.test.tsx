/** SHEET-AFTER-SHEET-M: "Remove from cohort" and a space's "Remove" always bring their question, through React Native's own Modal. */
import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { phone } from '../../../testSupport/phoneWindows';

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
const realOS = Platform.OS;
const as = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const say = (what: () => void) => act(async () => { what(); });
const later = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
/** A tap; also one that meets a window an iPhone still draws while it leaves. */
const tap = (view: RenderResult, id: string) => say(() => (view.getByTestId(id, { includeHiddenElements: true }).props.onClick as (e: object) => void)({ stopPropagation: () => undefined }));
const seen = () => phone.up?.props.testID ?? 'the page';
beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  Object.assign(phone, { up: null, word: null, slide: 300 });
  mockMembers = [person('a', 'Ana'), person('b', 'Ben')]; mockRemove.mockClear(); as('ios');
});
afterEach(() => { jest.useRealTimers(); as(realOS); });

describe.each(PAGES)('$page', ({ Page, menu, sheet, remove, dismiss, question }) => {
  const open = async (id = 'a') => { const view = await render(<Page />); await tap(view, menu + id); await later(600); expect(seen()).toBe(sheet); return view; };
  const asks = (view: RenderResult, name: string) => { expect(seen()).toBe(question); expect(view.getByText(`Remove ${name} from Spring? They lose access to this cohort.`)).toBeTruthy(); expect(mockRemove).not.toHaveBeenCalled(); };

  it.each(['ios', 'android', 'web'])('%s: Remove, then the question with the name, every time; Cancel removes nobody', async (os) => {
    as(os);
    const view = await open();
    for (const [id, name] of [['a', 'Ana'], ['b', 'Ben'], ['b', 'Ben']]) {
      if (seen() === 'the page') { await tap(view, menu + id); await later(600); }
      await tap(view, remove); await later(os === 'ios' ? 300 : 0);
      asks(view, name);
      await tap(view, `${question}-cancel`); await later(600);
      expect(seen()).toBe('the page');
    }
  });

  it.each(['ios', 'android'])('%s: the menu of one, dismissed, then that of another: the question names the second', async (os) => {
    as(os);
    const view = await open();
    await tap(view, dismiss); await later(600);
    await tap(view, menu + 'b'); await later(600);
    await tap(view, remove); await later(300);
    asks(view, 'Ben');
  });

  it('the word late, and the person out of the list meanwhile: the menu leaves as it was, then the question about that person; a second word does nothing', async () => {
    phone.slide = null;
    const view = await open();
    const label = () => view.getByTestId(remove, { includeHiddenElements: true }).props.accessibilityLabel;
    const was = label();
    await tap(view, remove); await later(60_000);
    expect([seen(), label()]).toEqual([sheet, was]);
    mockMembers = [person('b', 'Ben')]; await view.rerender(<Page />);
    const word = phone.word!; await say(word);
    asks(view, 'Ana');
    await tap(view, `${question}-cancel`); await say(phone.word!); await say(word);
    expect(seen()).toBe('the page');
  });

  it('the word never comes: the page is free, the next try works, and the word of the first opens nothing for the second', async () => {
    phone.slide = null;
    const view = await open();
    await tap(view, remove);
    const late = phone.word!; phone.up = null;
    await tap(view, menu + 'b'); await later(600); await say(late);
    expect(seen()).toBe(sheet);
    await tap(view, remove); await say(phone.word!);
    asks(view, 'Ben');
  });

  it('a second tap while the menu leaves: Dismiss does not take the question back, Remove after Dismiss or Back asks nothing', async () => {
    const view = await open();
    await tap(view, remove); await later(100); await tap(view, dismiss); await tap(view, remove); await later(300);
    asks(view, 'Ana');
    await tap(view, `${question}-cancel`); await later(600);
    for (const leave of [() => tap(view, dismiss), () => say(() => (phone.up!.props as unknown as { onRequestClose: () => void }).onRequestClose())]) {
      await tap(view, menu + 'a'); await later(600); await leave(); await later(100); await tap(view, remove); await later(600);
      expect(seen()).toBe('the page');
    }
  });

  it('two fast taps on the way in: the menu stands', async () => {
    const view = await render(<Page />);
    await tap(view, menu + 'a'); await later(60); await tap(view, menu + 'a'); await later(600);
    expect(seen()).toBe(sheet);
  });

  it('a question that the iPhone refused, because another window stood there, comes with the next try', async () => {
    phone.slide = null;
    const view = await open();
    await tap(view, remove);
    const other = { props: { visible: true, testID: 'another window' } };
    const word = phone.word!; phone.up = other; await say(word); phone.up = null;
    phone.slide = 300;
    await tap(view, menu + 'b'); await later(600); expect(seen()).toBe(sheet);
    await tap(view, remove); await later(300);
    asks(view, 'Ben');
  });

  it('a removal that fails is tried again; cancelled while it runs, its answer does not take the next question away', async () => {
    const view = await open();
    await tap(view, remove); await later(300); await tap(view, `${question}-confirm`);
    await say(() => mockRemove.mock.calls[0][1].onSettled()); await later(600);
    await tap(view, menu + 'a'); await later(600); await tap(view, remove); await later(300); await tap(view, `${question}-confirm`);
    expect(mockRemove.mock.calls.map(([id]) => id)).toEqual(['a', 'a']);
    await tap(view, `${question}-cancel`); await later(600);
    await tap(view, menu + 'b'); await later(600); await tap(view, remove); await later(300);
    await say(() => mockRemove.mock.calls[1][1].onSettled()); await later(600);
    expect(seen()).toBe(question);
    expect(view.getByText(/^Remove Ben from Spring/)).toBeTruthy();
  });
});
