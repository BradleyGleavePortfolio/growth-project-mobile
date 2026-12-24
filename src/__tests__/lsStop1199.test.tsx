/**
 * LS seat, round 1 on #1199, attacks (harness of inviteStripeStop.table.test.tsx). INVITE-STRIPE-STOP-M (owner #DYN-D5, #DYN-E29: "no, make all coaches sign up for stripe payouts"). No coach shares a
 * link, a code or a QR, and no invite is mailed, before Get paid is finished. This file walks through every place a coach
 * can share from, with the server's own answers: `share_needs_get_paid` of GET /coaches/me/invite-link and of each code of
 * GET /coach/codes (growth-project-backend#1383, src/invite-codes/share-readiness.ts, invite-codes.controller.ts linkAnswer,
 * coach-code-tools.service.ts withShare). The field is left out when the server could not work it out.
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
const mockShot = jest.fn(async () => 'file:///qr.png');
jest.mock('react-native-view-shot', () => ({ captureRef: () => mockShot() }));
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


const strings = (view: RenderResult) => {
  const out: string[] = [];
  const val = (v: unknown, depth = 0): void => {
    if (typeof v === 'string') out.push(v);
    else if (v && typeof v === 'object' && depth < 4 && !React.isValidElement(v)) Object.values(v).forEach((x) => val(x, depth + 1));
  };
  for (const h of drawn(view)) { for (const [k, v] of Object.entries(h.props)) if (typeof v !== 'function' && k !== 'data') val(v); (h.children ?? []).forEach((c) => { if (typeof c === 'string') out.push(c); }); }
  return out;
};
const lookup: Place = { name: 'lookup', page: ({ nav }) => <ClientLookupScreen navigation={nav as never} />, doors: ['lookup-share-code'], read: '/coaches/me/invite-link' };

describe('A. nothing of the link or the code is left in what is drawn or spoken with the stop', () => {
  it.each([...each, ['lookup', lookup] as [string, Place]])('%s', async (_n, place) => {
    mockPrefs.getStringAsync.mockResolvedValue(KEPT);
    const { view } = await open(place, 'true');
    const all = strings(view);
    expect(all.filter((t) => /\/join\//.test(t))).toEqual([]);
    if (!/Codes page/.test(place.name)) expect(all.filter((t) => /TGP-/.test(t))).toEqual([]);
  });
  it.each(each.filter(([, p]) => !/Codes page/.test(p.name)))('%s, while the first read runs', async (_n, place) => {
    mockPrefs.getStringAsync.mockResolvedValue(KEPT);
    const { view } = await open(place, 'never');
    expect(strings(view).filter((t) => /TGP-|\/join\//.test(t))).toEqual([]);
  });
});

it('B. the QR picture is being made when the answer turns to true: it does not leave the phone', async () => {
  const place = PLACES[3];
  const { view, leave, comeBack } = await open(place, 'false');
  await fireEvent.press(view.getByTestId(`coach-code-qr-${CODE}`));
  let made: (uri: string) => void = () => undefined;
  mockShot.mockImplementationOnce(() => new Promise((done) => { made = done; }));
  await act(async () => { void fireEvent.press(view.getByTestId('coach-code-qr-share-image')); });
  expect(mockShot).toHaveBeenCalledTimes(1);
  await leave();
  server.says = 'true';
  await comeBack();
  expect(view.queryByTestId('coach-code-qr-sheet')).toBeNull();
  await act(async () => { made('file:///qr.png'); });
  expect(left()).toEqual(NOTHING);
});

describe('C. what a pull does when Get paid is finished meanwhile (the coach stays on the page)', () => {
  const pull = async (view: RenderResult) => {
    const holder = drawn(view).find((h) => h.type === 'RCTScrollView' || (h.props as { refreshControl?: unknown }).refreshControl);
    const rc = (holder?.props as { refreshControl?: { props: { onRefresh: () => unknown } } } | undefined)?.refreshControl;
    if (!rc) return 'no pull';
    await act(async () => { await rc.props.onRefresh(); });
    return 'pulled';
  };
  it.each([...each.filter(([n]) => /^[568]/.test(n)), ['lookup', lookup] as [string, Place]])('%s', async (_n, place) => {
    const { view } = await open(place, 'true');
    server.says = 'false';
    expect(await pull(view)).toBe('pulled');
    expect(view.queryByText(SENTENCE)).toBeNull();
    expect(doors(view, place)).toEqual(all(place, 'open'));
  });
});

it('D. a stopped page asks again and the server cannot tell this time (the field left out)', async () => {
  for (const [, place] of each.filter(([, p]) => !p.noButton)) {
    const { view, leave, comeBack } = await open(place, 'true');
    await leave();
    server.says = 'missing';
    await comeBack();
    console.log(`MISSING AFTER STOP ${place.name}: ${JSON.stringify(doors(view, place).map(([, how]) => how))}`);
    await view.unmount();
    mockCoach = `coach-m-${++person}`; Object.assign(server, { says: 'false', tools: true, rows: true });
  }
});

it('E. a failed Retry, then an answer: Your personal link goes from Try again to the stop, and the card too', async () => {
  for (const i of [0, 2]) {
    mockCoach = `coach-e-${i}`;
    const { view } = await open(PLACES[i], 'fails');
    server.says = 'true';
    await fireEvent.press(view.queryByTestId('k6-retry') ?? view.getByRole('button', { name: /again|retry/i }));
    await act(async () => undefined);
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
    expect(doors(view, PLACES[i])).toEqual(all(PLACES[i], 'gone'));
    expect(left()).toEqual(NOTHING);
    await view.unmount();
  }
});

it('F. the older Codes page: a code made under the stop, or while the first read runs, is not shared either', async () => {
  for (const says of ['true', 'never'] as const) {
    mockCoach = `coach-f-${says}`;
    const { view } = await open(PLACES[6], says);
    await fireEvent.press(view.getByLabelText('Create new invite code'));
    await pressEverything(view);
    expect(left()).toEqual(NOTHING);
    expect(drawn(view).filter((h) => h.type === 'Text' && h.props.selectable)).toEqual([]);
    await view.unmount();
  }
});

it('G. a coach who is ready: every door opens with one tap and gives what it gave', async () => {
  for (const [, place] of each) {
    mockCoach = `coach-g-${++person}`; Object.assign(server, { says: 'false', tools: true, rows: true });
    share.mockClear(); mockCopy.mockClear(); mockShareFile.mockClear(); mockPost.mockClear();
    const { view } = await open(place, 'false');
    for (const id of place.doors) { const el = door(view, id); if (el) { await fireEvent.press(el); await act(async () => undefined); } }
    console.log(`READY ${place.name}: ${JSON.stringify(left())} ${JSON.stringify(share.mock.calls.map((c) => c[0]))} ${JSON.stringify(mockCopy.mock.calls)}`);
    expect(Object.values(left()).some((n) => n > 0) || /Codes page/.test(place.name)).toBe(true);
    await view.unmount();
  }
});

it('H. Invites: the stop comes in while Resend is on its way, and again after a failed one', async () => {
  const { view, leave, comeBack } = await open(PLACES[4], 'false');
  let fail: (e: Error) => void = () => undefined;
  mockPost.mockImplementation(() => new Promise((_d, no) => { fail = no; }));
  await fireEvent.press(view.getByTestId('invite-resend-i1'));
  await leave(); server.says = 'true'; await comeBack();
  await act(async () => { fail(noAnswer()); });
  expect(doors(view, PLACES[4])).toEqual(all(PLACES[4], 'gone'));
  expect(mockPost).toHaveBeenCalledTimes(1);
  await pressEverything(view);
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(mockCopy).not.toHaveBeenCalled();
});

it('I. Codes: back from Get paid, and a code is turned off before the list has come in: the page is open all the same', async () => {
  const place = PLACES[3];
  const { view, leave, comeBack } = await open(place, 'true');
  await leave();
  server.says = 'false';
  let answer: (v: { data: unknown }) => void = () => undefined;
  mockGet.mockImplementation((url) => (url === '/coach/codes' ? new Promise((done) => { answer = done; }) : serve(url)));
  await comeBack();
  mockPost.mockResolvedValue({ data: { code: codeView({ status: 'revoked', revoked_at: '2026-12-24T08:00:00Z', share_needs_get_paid: false }) } });
  await fireEvent.press(view.getByTestId(`coach-code-revoke-${CODE}`));
  await act(async () => undefined);
  await act(async () => { answer({ data: { codes: [linkView(), codeView({ status: 'revoked', share_needs_get_paid: false })], tracking_note: '' } }); });
  await act(async () => { answer({ data: { codes: [linkView(), codeView({ status: 'revoked', share_needs_get_paid: false })], tracking_note: '' } }); });
  expect(view.queryByText(SENTENCE)).toBeNull();
  expect(view.getByTestId(`coach-code-share-${LINK}`)).toBeTruthy();
});
