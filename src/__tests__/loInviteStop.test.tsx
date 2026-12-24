/**
 * LO lens, round 1 on growth-project-mobile#1199 @ c94cb6a0. A coach on the first evening, and a coach who is ready, past the
 * cases of inviteStripeStop.table. The answers are the server's (growth-project-backend#1383, share-readiness.ts).
 */
import React from 'react';
import { Alert, AppState, Share } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import type { CoachStepProps } from '../screens/coach/consultation/types';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../components/roman/RomanAvatar', () => () => null);
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), selection: jest.fn(), success: jest.fn(), error: jest.fn() } }));
const mockCopy = jest.fn(async (_text: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (text: string) => mockCopy(text) }));
const mockShareFile = jest.fn(async () => undefined);
jest.mock('expo-sharing', () => ({ shareAsync: () => mockShareFile(), isAvailableAsync: async () => true }));
jest.mock('react-native-view-shot', () => ({ captureRef: async () => 'file:///qr.png' }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: async () => ({ canceled: true }) }));
const KEPT = 'TGP-KEPT234';
const mockPrefs = { getStringAsync: jest.fn(async (_key: string): Promise<string | null> => null), set: jest.fn(async () => undefined) };
jest.mock('../storage/mmkv', () => ({
  prefsStorage: { getString: () => undefined, getStringAsync: (key: string) => mockPrefs.getStringAsync(key), set: (...a: []) => mockPrefs.set(...a), delete: async () => undefined },
  cacheStorage: { getStringAsync: async () => undefined, set: async () => undefined },
}));
// What the client lookup reads beside the clients.
jest.mock('../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: async () => ({ data: [] }) } }));
jest.mock('../services/commandCenterApi', () => ({ ...jest.requireActual('../services/commandCenterApi'), commandCenterApi: { getActionQueue: async () => ({ data: [] }) } }));
jest.mock('../components/home/PushPermissionCard', () => () => null);
jest.mock('../screens/coach/broadcasts/BroadcastsEntry', () => ({ BroadcastsEntry: () => null }));
jest.mock('../screens/coach/lookup/ClientPeekSheet', () => () => null);
let mockCoach: string | undefined; // another one in each case: the app keeps the last word on each coach
let person = 0;
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => (mockCoach ? { id: mockCoach, role: 'coach' } : null) }));

const mockGet = jest.fn((_url: string): Promise<{ data: unknown }> => new Promise(() => undefined));
const mockPost = jest.fn(async (_url: string, _body?: unknown): Promise<{ data: unknown }> => ({ data: {} }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: (url: string) => mockGet(url), post: (url: string, body?: unknown) => mockPost(url, body), delete: async () => ({ data: {} }) },
  coachApi: {
    listInviteCodes: () => mockGet('/coach/invite-codes'),
    createInviteCode: (body: unknown) => mockPost('/coach/invite-codes', body),
    revokeInviteCode: async () => ({ data: {} }),
    getClients: async () => ({ data: [] }),
    getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }),
  },
}));

import InviteShareCard from '../components/coach/setup/InviteShareCard';
import { EmptyStateNoClients } from '../ui/empty-states/EmptyStateNoClients';
import K6PersonalLink from '../screens/coach/consultation/steps/K6PersonalLink';
import K8PracticeReady from '../screens/coach/consultation/steps/K8PracticeReady';
import CoachCodesEntry from '../screens/coach/CoachCodesEntry';
import CoachInvitesScreen from '../screens/coach/CoachInvitesScreen';
import BulkInviteScreen from '../screens/coach/BulkInviteScreen';
import ClientLookupScreen from '../screens/coach/lookup/ClientLookupScreen';

const SENTENCE = 'Finish Get paid setup to share your link.';
const LINK = 'TGP-LNKK234';
const CODE = 'TGP-FRNT234';
type Answer = 'true' | 'false' | 'missing' | 'fails' | 'never';
/** What the server says of this coach, and whether its code tools are on (off: the older Codes page). */
const server: { says: Answer; tools: boolean; rows: boolean } = { says: 'false', tools: true, rows: true };
const field = () => (server.says === 'missing' ? {} : { share_needs_get_paid: server.says === 'true' });
const codeView = (over: object = {}) => ({
  id: 'row-1', kind: 'invite_code', code: CODE, label: 'Front desk', status: 'active', issued_by_user_id: 'coach-1',
  join_url: `https://app.example.test/join/${CODE}`, qr_payload: `https://app.example.test/join/${CODE}`, created_at: '2026-10-01T10:00:00Z',
  expires_at: null, revoked_at: null, max_uses: null, used_count: 2, signups_total: 2, signups_7d: 1, package: null, grant_mode: 'none',
  rotated_from: null, rotated_to: null, ...field(), ...over,
});
const linkView = () => codeView({ id: 'coach-link', kind: 'coach_link', code: LINK, label: null, signups_total: 0, join_url: `https://app.example.test/join/${LINK}`, qr_payload: `https://app.example.test/join/${LINK}` });
const inviteRow = { id: 'i1', code: CODE, client_email: 'amy@example.org', created_at: '2026-12-20T10:00:00Z', expires_at: null, max_uses: null, used_count: 0, revoked: false };
const noAnswer = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
function serve(url: string): Promise<{ data: unknown }> {
  const readiness = url === '/coaches/me/invite-link' || (url === '/coach/codes' && server.tools);
  if (readiness && server.says === 'never') return new Promise(() => undefined);
  if (readiness && server.says === 'fails') return Promise.reject(noAnswer());
  switch (url) {
    case '/coaches/me/invite-link': return Promise.resolve({ data: { code: LINK, url: `https://app.example.test/join/${LINK}`, ...field() } });
    case '/coach/codes': return server.tools
      ? Promise.resolve({ data: { codes: [linkView(), codeView()], tracking_note: 'Counts note.' } })
      : Promise.reject(Object.assign(new Error('off'), { response: { status: 404, data: { code: 'coach_code_tools_disabled' } } }));
    case '/coach/codes/signups': return Promise.resolve({ data: { timezone: 'UTC', from: '', to: '', total: 0, today: 0, days: [], by_code: [] } });
    case '/coach/invite-codes': return Promise.resolve({ data: server.rows ? [inviteRow] : [] });
    default: return Promise.reject(new Error(`no answer for ${url}`));
  }
}
const asked = (url: string) => mockGet.mock.calls.filter(([u]) => u === url).length;

/** A page's navigation, whose coming to the front and going behind another page a test can fire. */
function makeNav() {
  const on: Record<string, Array<() => void>> = { focus: [], blur: [] };
  let front = true;
  const nav = {
    navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => front, getParent: () => undefined,
    getState: () => ({ type: 'stack', index: 0, routes: [], routeNames: [] }),
    addListener: (name: string, run: () => void) => { on[name]?.push(run); return () => { on[name] = on[name]?.filter((r) => r !== run); }; },
  };
  const fire = (name: 'focus' | 'blur') => act(async () => { front = name === 'focus'; [...on[name]].forEach((run) => run()); });
  /** The coach went to Get paid (or anywhere) and came Back. */
  return { nav, leave: () => fire('blur'), comeBack: () => fire('focus') };
}
type Nav = ReturnType<typeof makeNav>;
const step = (over: Partial<CoachStepProps> = {}): CoachStepProps => ({
  answers: {}, setAnswers: jest.fn(), onNext: jest.fn(), onBack: jest.fn(), onFinishLater: jest.fn(), progress: null, eyebrow: 'Your practice', firstName: 'Jordan', completing: false, ...over,
} as CoachStepProps);

interface Place {
  name: string;
  page: (n: Nav) => React.ReactElement;
  /** What a coach who is ready can share with here. */
  doors: string[];
  /** The one read this place takes the answer from. */
  read: string;
  ready?: () => void;
  /** What the coach does before the page is held to the rule. */
  before?: (view: RenderResult) => Promise<unknown>;
  /** With a failed first read there is nothing to share here in any case (today's own error). */
  failsShut?: boolean;
  noButton?: boolean;
}
const bulk = async (view: RenderResult) => { await fireEvent.changeText(view.getByTestId('bulk-paste-input'), 'amy@example.org, Amy\nbea@example.org'); };
const PLACES: Place[] = [
  { name: '1 the invite card', page: () => <InviteShareCard testID="card" />, doors: ['card-share', 'card-copy', 'card-qr-toggle'], read: '/coaches/me/invite-link', failsShut: true },
  { name: '2 the empty Clients page', page: () => <EmptyStateNoClients onInvite={jest.fn()} />, doors: ['share-code-btn', 'copy-code-btn'], read: '/coaches/me/invite-link' },
  { name: '3 Your personal link', page: () => <K6PersonalLink {...step()} />, doors: ['k6-share', 'k6-copy'], read: '/coaches/me/invite-link', failsShut: true, noButton: true },
  { name: '5 the Codes page', page: ({ nav }) => <CoachCodesEntry navigation={nav as never} />, doors: [`coach-code-share-${LINK}`, `coach-code-qr-${LINK}`, `coach-code-share-${CODE}`, `coach-code-qr-${CODE}`], read: '/coach/codes', failsShut: true },
  { name: '6 Invites', page: ({ nav }) => <CoachInvitesScreen navigation={nav as never} />, doors: ['invite-resend-i1', 'invite-copy-i1'], read: '/coaches/me/invite-link' },
  { name: '7 Invite by email', page: () => <BulkInviteScreen />, doors: ['bulk-submit'], read: '/coaches/me/invite-link', before: bulk },
  { name: '8 the older Codes page', page: ({ nav }) => <CoachCodesEntry navigation={nav as never} />, doors: [`Share code ${CODE}`], read: '/coaches/me/invite-link', ready: () => { server.tools = false; } },
];
const each = PLACES.map((p): [string, Place] => [p.name, p]);

async function open(place: Place, says: Answer) {
  server.says = says;
  place.ready?.();
  const n = makeNav();
  const el = () => <NavigationContext.Provider value={n.nav as never}>{place.page(n)}</NavigationContext.Provider>;
  const view = await render(el());
  await act(async () => undefined);
  await place.before?.(view);
  return { ...n, view, again: async () => { await view.rerender(el()); await act(async () => undefined); } };
}
const door = (view: RenderResult, id: string) => view.queryByTestId(id) ?? view.queryByLabelText(id);
const offOf = (el: { props: { accessibilityState?: { disabled?: boolean }; 'aria-disabled'?: boolean } }) => !!el.props.accessibilityState?.disabled || !!el.props['aria-disabled'];
/** Each door: drawn and to be tapped, drawn and waiting, or not there. */
const doors = (view: RenderResult, place: Place) => place.doors.map((id) => { const el = door(view, id); return [id, !el ? 'gone' : offOf(el) ? 'waits' : 'open']; });
const all = (place: Place, how: string) => place.doors.map((id) => [id, how]);
type Host = { type: string; props: Record<string, unknown>; children: Array<Host | string> | null };
const hosts = (p: Host | string | null): Host[] => (!p || typeof p === 'string' ? [] : [p, ...(p.children ?? []).flatMap(hosts)]);
const drawn = (view: RenderResult) => { const t = view.toJSON() as unknown as Host | Host[] | null; return (Array.isArray(t) ? t : [t]).flatMap(hosts); };

let ask: jest.SpyInstance; let share: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  person += 1;
  mockCoach = `coach-${person}`;
  Object.assign(server, { says: 'false', tools: true, rows: true });
  mockGet.mockImplementation(serve);
  mockPost.mockImplementation(async (url) => ({ data: url.startsWith('/coach/codes') ? { code: codeView({ id: 'row-9', code: 'TGP-NEWW234' }), previous: null, replayed: false } : { id: 'n1', code: 'TGP-NEWW234', expires_at: null, max_uses: null, used_count: 0, revoked: false, results: [] } }));
  mockPrefs.getStringAsync.mockResolvedValue(null);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.dismissedAction } as never);
  // A window that asks is answered with its last button, the one that goes on.
  ask = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.[buttons.length - 1]?.onPress?.(); });
});
afterEach(() => jest.restoreAllMocks());

/** Presses all there is to press, then all that came up by it; nothing may leave the phone. */
async function pressEverything(view: RenderResult) {
  for (let round = 0; round < 3; round += 1) {
    for (const button of view.queryAllByRole('button')) {
      if (view.queryAllByRole('button').includes(button)) await fireEvent.press(button); // not one that an earlier press took away
      await act(async () => undefined);
    }
  }
}
const left = () => ({
  shared: share.mock.calls.length, copied: mockCopy.mock.calls.length, files: mockShareFile.mock.calls.length,
  mailed: mockPost.mock.calls.filter(([url]) => /\/bulk$|\/send$|\/single$/.test(url)).length,
});
const NOTHING = { shared: 0, copied: 0, files: 0, mailed: 0 };


const SHAPES = (needs: boolean) => ({ data: { code: LINK, url: 'https://app.example.test/join/x', share_needs_get_paid: needs } });

it('Codes: a pull that was asked before Get paid and answered after it does not bring the stop back', async () => {
  const place = PLACES[3];
  const { view, leave, comeBack } = await open(place, 'true');
  const waiting: Array<(v: { data: unknown }) => void> = [];
  mockGet.mockImplementation((url) => (url === '/coach/codes' ? new Promise((done) => { waiting.push(done); }) : serve(url)));
  await act(async () => { void (view.getByTestId('coach-codes-screen-scroll').props.refreshControl as { props: { onRefresh: () => Promise<void> } }).props.onRefresh(); });
  const before = { data: { codes: [linkView(), codeView()], tracking_note: '' } };
  await leave();
  server.says = 'false';
  await comeBack();
  expect(waiting).toHaveLength(2);
  await act(async () => { waiting[1]({ data: { codes: [linkView(), codeView()], tracking_note: '' } }); });
  await act(async () => { waiting[0](before); });
  expect(doors(view, place)).toEqual(all(place, 'open'));
});

it('the talk: the answer comes while the page after Your personal link is already drawn', async () => {
  let answer: (v: { data: unknown }) => void = () => undefined;
  mockGet.mockImplementation(() => new Promise((done) => { answer = done; }));
  const k6 = await render(<K6PersonalLink {...step()} />);
  await fireEvent.press(k6.getByTestId('k6-later'));
  await k6.unmount();
  const view = await render(<K8PracticeReady {...step()} />);
  await act(async () => { answer(SHAPES(true)); });
  expect(view.queryByText('Next is your Clients page. Share your link there to bring in your first client.')).toBeNull();
});

it('Invite by email: typed before Get paid, sent after it: one mail run with the rows as typed', async () => {
  const place = PLACES[5];
  const { view, leave, comeBack } = await open(place, 'true');
  await leave();
  server.says = 'false';
  await comeBack();
  await act(async () => { await fireEvent.press(view.getByTestId('bulk-submit')); });
  const bulkRuns = mockPost.mock.calls.filter(([url]) => /\/bulk$/.test(url));
  expect(bulkRuns).toHaveLength(1);
  expect(JSON.stringify(bulkRuns[0][1])).toContain('amy@example.org');
  expect(JSON.stringify(bulkRuns[0][1])).toContain('bea@example.org');
});

it('Invites: Resend and Copy work after Get paid, and the stop in between sent nothing', async () => {
  const { view, leave, comeBack } = await open(PLACES[4], 'true');
  expect(left()).toEqual(NOTHING);
  await leave();
  server.says = 'false';
  await comeBack();
  await act(async () => { await fireEvent.press(view.getByTestId('invite-resend-i1')); });
  await act(async () => { await fireEvent.press(view.getByTestId('invite-copy-i1')); });
  expect(left()).toMatchObject({ copied: 1, mailed: 1 });
});

it('the field null, a word or a number is not the server saying true: nothing is stopped', async () => {
  for (const odd of [null, 'true', 1]) {
    mockGet.mockImplementation((url) => (url === '/coaches/me/invite-link' ? Promise.resolve({ data: { code: LINK, url: 'https://app.example.test/join/x', share_needs_get_paid: odd } }) : serve(url)));
    const { view } = await open(PLACES[4], 'false');
    expect(doors(view, PLACES[4])).toEqual(all(PLACES[4], 'open'));
    await view.unmount();
  }
});

it('Codes: one code that needs Get paid stops every code, also when the others say false', async () => {
  const place = PLACES[3];
  mockGet.mockImplementation((url) => (url === '/coach/codes' ? Promise.resolve({ data: { codes: [linkView(), codeView({ share_needs_get_paid: false, status: 'revoked' })], tracking_note: '' } }) : serve(url)));
  const { view } = await open(place, 'true');
  expect(view.getAllByText(SENTENCE)).toHaveLength(1);
  await pressEverything(view);
  expect(left()).toEqual(NOTHING);
});

it('a page goes and comes often: one reader of the app state and of the page each, none left over', async () => {
  const heard = new Set<unknown>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, run: unknown) => { heard.add(run); return { remove: () => { heard.delete(run); } }; }) as never);
  const { view, leave, comeBack, again } = await open(PLACES[4], 'true');
  for (let i = 0; i < 5; i += 1) { await leave(); await comeBack(); await again(); }
  expect(heard.size).toBe(1);
  await view.unmount();
  expect(heard.size).toBe(0);
});

it('stop: what a screen reader meets in the block is the sentence, then one button "Get paid"', async () => {
  for (const place of PLACES.filter((p) => !p.noButton)) {
    const { view } = await open(place, 'true');
    const block = view.getByTestId('share-needs-get-paid');
    const texts = hosts(block as unknown as Host).filter((h) => h.type === 'Text').map((h) => (h.children ?? []).join(''));
    expect(texts).toEqual([SENTENCE, 'Get paid']);
    expect(view.getAllByRole('button', { name: 'Get paid' })).toHaveLength(1);
    await view.unmount();
  }
});

/** Get paid is finished, but the one read on the way Back is lost (a lift, a bad signal). The coach does what one does then: pulls the page down. */
const LOOKUP: Place = { name: 'the Clients page of the store build', page: ({ nav }) => <ClientLookupScreen navigation={nav as never} />, doors: ['lookup-share-code'], read: '/coaches/me/invite-link' };
it.each([['5 the Codes page', PLACES[3]], ['6 Invites', PLACES[4]], ['8 the older Codes page', PLACES[6]], [LOOKUP.name, LOOKUP]] as Array<[string, Place]>)('%s: after Get paid, with the read on the way Back lost, a pull asks again', async (_name, place) => {
  const { view, leave, comeBack } = await open(place, 'true');
  await leave();
  server.says = 'fails';
  await comeBack();
  expect(view.getAllByText(SENTENCE)).toHaveLength(1);
  server.says = 'false'; // the signal is back, Get paid is finished
  const pulls = drawn(view).filter((h) => h.props.refreshControl).map((h) => (h.props.refreshControl as { props: { onRefresh: () => Promise<void> } }).props.onRefresh);
  expect(pulls.length).toBeGreaterThan(0);
  await act(async () => { await pulls[0](); });
  expect(view.queryByText(SENTENCE)).toBeNull();
  expect(doors(view, place)).toEqual(all(place, 'open'));
});
