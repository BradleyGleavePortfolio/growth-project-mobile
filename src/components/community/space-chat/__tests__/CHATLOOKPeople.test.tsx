/**
 * CHAT-LOOK-M (the owner, 12-27: "I want a swarm of agents to fix the damn slack pages first and foremost"; #DYN-E101: every
 * page is white): "who is here" as the drawings S2_c07_members and S2_s05_big have it. The client's own coach reads
 * "Your coach" with a "Message Sam" button that opens the coach's chat once the sheet has gone, and only while that
 * chat is open; the members' heading counts them without the coach and the team; from 50 people on there is a search
 * over every page and "Show all"; no sheet of the chat is #FFFFFF.
 * The real sheets, hooks and queries; HTTP stands in, answering as the server does (its order, cursor and role filter).
 */
import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { forestPop as fp } from '../../../../theme/tokens';

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 47, right: 0, bottom: 34, left: 0 }),
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', role: 'student', coach_id: 'coach-1' }) }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../../../hooks/useBlockedUsersHydration', () => ({ readBlockList: jest.fn(async () => undefined), useBlockedUsersHydration: () => undefined }));
const mockApi = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
jest.mock('../../../../services/api', () => ({ __esModule: true, default: mockApi }));

// Required here, after the stand-ins above exist.
type SpaceInfoSheetProps = import('../SpaceInfoSheet').SpaceInfoSheetProps;
const SpaceInfoSheet = require('../SpaceInfoSheet').default as React.ComponentType<SpaceInfoSheetProps>;
const SpaceMessageSheet = require('../SpaceMessageSheet').default as typeof import('../SpaceMessageSheet').default;
const SpaceChatPlus = require('../SpaceChatPlus').default as typeof import('../SpaceChatPlus').default;

const { queryClient: appClient } = require('../../../../services/queryClient') as typeof import('../../../../services/queryClient');
const { useBlockedUsersStore } = require('../../../../store/blockedUsersStore') as typeof import('../../../../store/blockedUsersStore');

type Person = { user_id: string; display_name: string; role: string };
const who = (user_id: string, display_name: string, role = 'student'): Person => ({ user_id, display_name, role });
const SAM = who('coach-1', 'Sam', 'coach');
const CASEY = who('team-1', 'Casey', 'co_coach');
const crowd = (n: number, from = 0) => Array.from({ length: n }, (_, i) => who(`u-${String(from + i).padStart(3, '0')}`, `Kim ${from + i}`));
let people: Person[] = [];
let size = 50;
let chatClosed = false;
let failPage: string | null = null;
let failRead: 'people' | 'staff' | null = null;

beforeEach(() => {
  people = [SAM, CASEY, who('me-1', 'Jordan'), ...crowd(21)];
  size = 50;
  chatClosed = false;
  failPage = null;
  failRead = null;
  appClient.clear();
  useBlockedUsersStore.setState({ blocked: [], userId: 'me-1', hydrated: true } as never);
  mockApi.get.mockReset().mockImplementation(async (url: string, cfg?: { params?: { cursor?: string; role?: string } }) => {
    if (url.startsWith('/messages')) return { data: [], headers: chatClosed ? { 'x-conversation-closed': 'true' } : {} };
    const { cursor, role } = cfg?.params ?? {};
    if ((cursor && cursor === failPage) || failRead === (role ? 'staff' : 'people')) throw Object.assign(new Error('HTTP 500'), { isAxiosError: true, response: { status: 500, data: {} } });
    const start = cursor ? Number(cursor) : 0;
    const all = people.filter((p) => !role || p.role === role);
    return { data: { members: all.slice(start, start + size), next_cursor: start + size < all.length ? String(start + size) : null } };
  });
});

let client: QueryClient;
afterEach(() => client?.clear());
const sheet = async (over: Partial<SpaceInfoSheetProps> = {}) => {
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const onClose = jest.fn();
  const onMessageCoach = jest.fn();
  const r = await render(
    <QueryClientProvider client={client}>
      <SpaceInfoSheet cohortId="c-every" name="Everyone" members={`${people.length} members`} count={people.length} viewerId="me-1" coachId="coach-1"
        onMessageCoach={onMessageCoach} people="open" offline={false} onClose={onClose} {...over} />
    </QueryClientProvider>,
  );
  await r.findByTestId('space-info-people');
  return { r, onClose, onMessageCoach };
};
type R = Awaited<ReturnType<typeof sheet>>['r'];
const names = (r: R) => r.queryAllByTestId(/^space-info-person-/).map((n) => String(n.props.testID).replace('space-info-person-', ''));
const css = (el: { props: { style?: unknown } }) => StyleSheet.flatten(
  (typeof el.props.style === 'function' ? el.props.style({ pressed: false }) : el.props.style) as never,
) as Record<string, unknown>;
const pagesRead = () => mockApi.get.mock.calls.filter(([u, c]) => String(u).endsWith('/members') && !c?.params?.role).length;

describe('the coach, one tap away', () => {
  it('the client\'s own coach reads "Your coach" and has a 44 pt "Message Sam" button', async () => {
    const { r } = await sheet();
    const coach = r.getByTestId('space-info-person-coach-1');
    expect(within(coach).getByText('Your coach')).toBeTruthy();
    expect(coach.props.accessibilityLabel).toBe('Sam, your coach');
    const button = await r.findByRole('button', { name: 'Message Sam' });
    expect(css(button)).toMatchObject({ minHeight: 44, borderRadius: 12, borderColor: fp.forest });
    expect(within(coach).queryByText('Message Sam')).toBeNull(); // its own stop for a screen reader, not inside the row's label
  });

  it('Android: a tap closes the sheet, then opens the chat', async () => {
    const was = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    try {
      const { r, onClose, onMessageCoach } = await sheet();
      await fireEvent.press(await r.findByRole('button', { name: 'Message Sam' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onMessageCoach).toHaveBeenCalledTimes(1);
      expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(onMessageCoach.mock.invocationCallOrder[0]);
    } finally { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => was }); }
  });

  it('iPhone: the chat opens only once the sheet has gone', async () => {
    const { r, onClose, onMessageCoach } = await sheet();
    const modal = r.getByTestId('space-info-modal', { includeHiddenElements: true });
    await fireEvent.press(await r.findByRole('button', { name: 'Message Sam' }));
    expect(onMessageCoach).not.toHaveBeenCalled();
    await act(async () => { modal.props.onDismiss(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onMessageCoach).toHaveBeenCalledTimes(1);
  });

  it('no button while the chat is closed, whoever blocked, and none before that is known', async () => {
    chatClosed = true;
    const { r } = await sheet();
    await waitFor(() => expect(mockApi.get.mock.calls.some(([u]) => String(u).startsWith('/messages'))).toBe(true));
    await act(async () => { await new Promise((ok) => setTimeout(ok, 20)); });
    expect(r.queryByText('Message Sam')).toBeNull();
  });

  it('a block on this phone takes the button away at once', async () => {
    const { r } = await sheet();
    await r.findByRole('button', { name: 'Message Sam' });
    await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: 'coach-1', name: 'Sam' }] } as never); });
    expect(r.queryByText('Message Sam')).toBeNull();
  });

  it('never on the coach\'s side, and not for a coach who is not the viewer\'s own', async () => {
    const coachs = await sheet({ viewerId: 'coach-1', coachId: null, onMessageCoach: undefined });
    expect(coachs.r.queryByText('Your coach')).toBeNull();
    expect(coachs.r.queryByText(/^Message /)).toBeNull();
    await coachs.r.unmount();
    const other = await sheet({ coachId: 'coach-2' });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 20)); });
    expect(other.r.queryByText('Your coach')).toBeNull();
    expect(other.r.queryByText(/^Message /)).toBeNull();
  });
});

describe('who is here, counted and found', () => {
  it('24 people: "22 members" without the coach and the team, everybody listed, no search field', async () => {
    const { r } = await sheet();
    expect(r.getByText('22 members')).toBeTruthy();
    expect(names(r)).toHaveLength(24);
    expect(names(r).slice(0, 3)).toEqual(['coach-1', 'team-1', 'me-1']);
    expect(r.queryByTestId('space-info-search')).toBeNull();
    expect(r.queryByTestId('space-info-more')).toBeNull();
  });

  // LO C2, LS C3 (round 1): the server leaves out a person this viewer blocked, the space's own number does not.
  it('someone left out by a block: the number over the members is the number of names under it', async () => {
    people = people.filter((p) => p.user_id !== 'u-004');
    const { r } = await sheet({ count: 24, members: '24 members' });
    expect(await r.findByText('21 members')).toBeTruthy();
    expect(names(r)).toHaveLength(23);
    await r.unmount();
    size = 40;
    people = [who('me-1', 'Jordan'), ...crowd(96), CASEY, SAM];
    const big = await sheet({ count: 100, members: '100 members' });
    await fireEvent.press(await big.r.findByText('Show all 98'));
    await waitFor(() => expect(names(big.r)).toHaveLength(99));
    expect(big.r.getByText('97 members')).toBeTruthy();
  });

  it('one member reads "1 member"', async () => {
    people = [SAM, who('me-1', 'Jordan')];
    const { r } = await sheet();
    expect(r.getByText('1 member')).toBeTruthy();
  });

  it('100 people: the field, the first five and "Show all 98", which lists every page once', async () => {
    // The server lists by id: here the coach and the team member come on the last page.
    size = 40;
    people = [who('me-1', 'Jordan'), ...crowd(97), CASEY, SAM];
    const { r } = await sheet();
    expect(await r.findByText('98 members')).toBeTruthy();
    expect(r.getByPlaceholderText('Search 100 members')).toBeTruthy();
    expect(names(r)).toEqual(['coach-1', 'team-1', 'me-1', 'u-000', 'u-001', 'u-002', 'u-003']);
    const all = r.getByTestId('space-info-more');
    expect(within(all).getByText('Show all 98')).toBeTruthy();
    expect(css(all)).toMatchObject({ minHeight: 44, borderRadius: 12 });
    await fireEvent.press(all);
    await waitFor(() => expect(names(r)).toHaveLength(100));
    expect(new Set(names(r)).size).toBe(100);
    expect(pagesRead()).toBe(3);
    expect(r.queryByTestId('space-info-more')).toBeNull();
  });

  it('a search for "Maya" finds the name on page 3, and an empty field brings the list back', async () => {
    size = 40;
    people = [SAM, CASEY, who('me-1', 'Jordan'), ...crowd(96), who('z-1', 'Maya')];
    const { r } = await sheet();
    await r.findByText('98 members');
    expect(pagesRead()).toBe(1);
    const field = r.getByTestId('space-info-search');
    await fireEvent.changeText(field, 'may');
    await waitFor(() => expect(names(r)).toEqual(['z-1']));
    expect(r.queryByText('98 members')).toBeNull(); // a number over one found name would be wrong
    expect(r.queryByTestId('space-info-more')).toBeNull();
    await fireEvent.press(r.getByLabelText('Clear search'));
    expect(names(r)).toHaveLength(7);
  });

  it('nobody by that name: one line says so once every page is read', async () => {
    size = 40;
    people = [SAM, who('me-1', 'Jordan'), ...crowd(98)];
    const { r } = await sheet();
    await fireEvent.changeText(await r.findByTestId('space-info-search'), 'Zed');
    expect(await r.findByText('No one called "Zed" can read Everyone.')).toBeTruthy();
    expect(pagesRead()).toBe(3);
    expect(names(r)).toEqual([]);
  });

  it('a page that does not load while searching: the line with Try again, which reads on', async () => {
    size = 40;
    people = [SAM, CASEY, who('me-1', 'Jordan'), ...crowd(96), who('z-1', 'Maya')];
    failPage = '40';
    const { r } = await sheet();
    await fireEvent.changeText(await r.findByTestId('space-info-search'), 'Maya');
    const again = await r.findByTestId('space-info-more-error-retry');
    expect(pagesRead()).toBe(2); // asked once, not over and over
    expect(r.queryByText(/^No one called/)).toBeNull();
    failPage = null;
    await fireEvent.press(again);
    await waitFor(() => expect(names(r)).toEqual(['z-1']));
  });

  // LS C2 (round 1): the circle never ended there, and nothing said why.
  it.each(['a search', '"Show all"'])('people kept from before, and reading them again fails: %s says so with Try again, which reads on', async (how) => {
    size = 40;
    people = [SAM, CASEY, who('me-1', 'Jordan'), ...crowd(97)];
    const { r } = await sheet();
    const all = await r.findByText('Show all 98');
    failRead = 'people';
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-members'] }); });
    if (how === 'a search') await fireEvent.changeText(r.getByTestId('space-info-search'), 'Kim 9');
    else if (r.queryByText('Show all 98')) await fireEvent.press(all);
    const again = await r.findByTestId('space-info-more-error-retry');
    expect(r.queryByTestId('space-info-reading')).toBeNull();
    failRead = null;
    await fireEvent.press(again);
    if (how !== 'a search') await fireEvent.press(await r.findByText('Show all 98'));
    await waitFor(() => expect(names(r)).toHaveLength(how === 'a search' ? 8 : 100)); // Kim 9 and Kim 90 to 96
    expect(r.queryByTestId('space-info-more-error')).toBeNull();
  });

  it('the coach and the team cannot be asked for: the line says so with Try again, which brings them to the top', async () => {
    size = 40;
    people = [who('me-1', 'Jordan'), ...crowd(97), CASEY, SAM];
    failRead = 'staff';
    const { r } = await sheet();
    const again = await r.findByTestId('space-info-more-error-retry');
    expect(names(r)).toEqual(['me-1', 'u-000', 'u-001', 'u-002', 'u-003']);
    failRead = null;
    await fireEvent.press(again);
    expect(await r.findByText('Show all 98')).toBeTruthy();
    expect(names(r).slice(0, 2)).toEqual(['coach-1', 'team-1']);
  });
});

describe('the sheets of the chat are the page\'s white', () => {
  // LO C3 (round 1): at the largest letters the coach's rows were taller than the phone and nothing scrolled.
  it('the hold sheet never passes the top of the phone: its rows scroll, Cancel stays under them', async () => {
    const rows = { onReply: jest.fn(), onCopy: jest.fn(), onMuteThread: jest.fn(), onLeaveThread: jest.fn(), onReport: jest.fn(), onBlock: jest.fn(), blockName: 'Ana', onRemove: jest.fn() };
    const r = await render(<SpaceMessageSheet {...rows} onClose={jest.fn()} />);
    const box = r.getByTestId('space-chat-sheet');
    expect(css(box).maxHeight).toBe('92%');
    const list = r.getByTestId('space-chat-sheet-rows');
    expect(within(list).getAllByRole('button')).toHaveLength(7);
    expect(within(list).queryByLabelText('Cancel')).toBeNull();
    expect(within(box).getByLabelText('Cancel')).toBeTruthy();
  });

  it('who is here, the hold sheet and the plus sheet: #FFFDF8 with 24 corners, none #FFFFFF', async () => {
    const { r } = await sheet();
    expect(css(r.getByTestId('space-info-sheet'))).toMatchObject({ backgroundColor: fp.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24 });
    await r.unmount();
    const hold = await render(<SpaceMessageSheet onClose={jest.fn()} onReply={jest.fn()} />);
    expect(css(hold.getByTestId('space-chat-sheet')).backgroundColor).toBe(fp.surface);
    await hold.unmount();
    const plus = await render(<SpaceChatPlus onPick={jest.fn()} />);
    await fireEvent.press(plus.getByTestId('space-chat-plus'));
    expect(css(plus.getByTestId('space-chat-add-sheet')).backgroundColor).toBe(fp.surface);
  });
});
