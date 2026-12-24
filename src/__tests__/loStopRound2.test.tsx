/**
 * LO round 2 on growth-project-mobile#1199, the difference c94cb6a0..b8053e1b: a pull whose answers cross, never come or fail; the
 * QR picture that is being made while a list, another window or the stop comes in; codes turned off while a list is under way.
 * The scaffold up to NOTHING is that of inviteStripeStop.table.test.tsx, word for word but for one changeable answer of the phone.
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
jest.mock('expo-sharing', () => ({ shareAsync: () => mockShareFile(), isAvailableAsync: () => mockCanShare() }));
const mockCanShare = jest.fn(async () => true);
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

type Refresh = { props: { refreshing: boolean; onRefresh: () => Promise<void> | void } };
const spinner = (view: RenderResult) => (drawn(view).find((h) => h.props.refreshControl)!.props.refreshControl as Refresh).props;
const lookup: Place = { name: 'the Clients page as the store build shows it', page: ({ nav }) => <ClientLookupScreen navigation={nav as never} />, doors: ['lookup-share-code'], read: '/coaches/me/invite-link' };
const PULLS = [PLACES[4], PLACES[6], lookup].map((p): [string, Place] => [p.name, p]);
type Held = { url: string; answer: (says: Answer | 'broken') => Promise<void> };
/** From here on every question about the link waits until the test answers it, in the order the test wants. */
function hold(url: string) {
  const held: Held[] = [];
  mockGet.mockImplementation((asks) => {
    if (asks !== url) return serve(asks);
    return new Promise((done, no) => {
      held.push({ url, answer: (says) => act(async () => {
        if (says === 'broken') return no(noAnswer());
        server.says = says;
        void serve(url).then(done, no);
      }) });
    });
  });
  return held;
}

describe.each(PULLS)('a pull on %s', (_name, place) => {
  it('two pulls whose answers cross: the newer one stands, and it opens once', async () => {
    const { view } = await open(place, 'true');
    const held = hold(place.read);
    await act(async () => { await spinner(view).onRefresh(); });
    await act(async () => { await spinner(view).onRefresh(); });
    expect(held).toHaveLength(2);
    expect(view.getAllByText(SENTENCE)).toHaveLength(1); // while they run the stop stands
    expect(doors(view, place)).toEqual(all(place, 'gone'));
    await held[1].answer('false');
    await held[0].answer('true');
    expect(doors(view, place)).toEqual(all(place, 'open'));
    expect(view.queryByText(SENTENCE)).toBeNull();
  });

  it('a coach who did not finish: whatever the pull brings, nothing opens for a moment', async () => {
    const { view } = await open(place, 'true');
    for (const how of ['true', 'fails', 'never', 'true'] as Answer[]) {
      server.says = how;
      await act(async () => { await spinner(view).onRefresh(); });
      expect(view.getAllByText(SENTENCE)).toHaveLength(1);
      expect(doors(view, place)).toEqual(all(place, 'gone'));
    }
    await pressEverything(view);
    expect(left()).toEqual(NOTHING);
  });

  it.each(['never', 'fails', 'true', 'false'] as const)('the spinner ends when the question about the link is answered %s', async (says) => {
    const { view } = await open(place, 'true');
    server.says = says;
    await act(async () => { await spinner(view).onRefresh(); });
    await act(async () => undefined);
    expect(spinner(view).refreshing).toBe(false);
  });

  it('the spinner ends without any signal at all', async () => {
    const { view } = await open(place, 'true');
    mockGet.mockImplementation(() => Promise.reject(noAnswer()));
    await act(async () => { await spinner(view).onRefresh(); });
    await act(async () => undefined);
    expect(spinner(view).refreshing).toBe(false);
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
  });

  it('a coach who is ready: a pull whose question is still open or lost changes nothing', async () => {
    const { view } = await open(place, 'false');
    for (const how of ['never', 'fails', 'missing', 'false'] as Answer[]) {
      server.says = how;
      await act(async () => { await spinner(view).onRefresh(); });
      expect(doors(view, place)).toEqual(all(place, 'open'));
      expect(view.queryByText(SENTENCE)).toBeNull();
    }
  });

  it('after a first read that failed a pull finds the stop', async () => {
    const { view } = await open(place, 'fails');
    server.says = 'true';
    await act(async () => { await spinner(view).onRefresh(); });
    await act(async () => undefined);
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
    expect(doors(view, place)).toEqual(all(place, 'gone'));
  });
});

describe('Codes: the picture of a QR that is being made', () => {
  const place = PLACES[3];
  const make = async (view: RenderResult) => {
    let made: (uri: string) => void = () => undefined;
    mockShot.mockImplementationOnce(() => new Promise((done) => { made = done; }));
    await act(async () => { void fireEvent.press(view.getByTestId('coach-code-qr-share-image')); });
    return () => act(async () => { made('file:///qr.png'); });
  };

  it('a coach who is ready: the list is read anew meanwhile, and the picture still goes to the share sheet, once', async () => {
    const { view, leave, comeBack } = await open(place, 'false');
    await fireEvent.press(view.getByTestId(`coach-code-qr-${CODE}`));
    const made = await make(view);
    await leave(); await comeBack(); // every row is a new one now
    expect(view.getByTestId('coach-code-qr-sheet')).toBeTruthy();
    await made();
    expect(left()).toEqual({ ...NOTHING, files: 1 });
  });

  it('the window is closed and opened for another code: the first picture stays here, the second one goes', async () => {
    const { view } = await open(place, 'false');
    await fireEvent.press(view.getByTestId(`coach-code-qr-${CODE}`));
    const made = await make(view);
    await fireEvent.press(view.getByRole('button', { name: 'Close' }));
    await fireEvent.press(view.getByTestId(`coach-code-qr-${LINK}`));
    await made();
    expect(left()).toEqual(NOTHING);
    await act(async () => { await fireEvent.press(view.getByTestId('coach-code-qr-share-image')); });
    expect(left()).toEqual({ ...NOTHING, files: 1 });
  });

  it('the stop comes in after the picture, while the phone is asked whether it can share', async () => {
    const { view, leave, comeBack } = await open(place, 'false');
    let can: (yes: boolean) => void = () => undefined;
    mockCanShare.mockImplementationOnce(() => new Promise((done) => { can = done; }));
    await fireEvent.press(view.getByTestId(`coach-code-qr-${CODE}`));
    await act(async () => { void fireEvent.press(view.getByTestId('coach-code-qr-share-image')); });
    await leave();
    server.says = 'true';
    await comeBack();
    await act(async () => { can(true); });
    expect(left()).toEqual(NOTHING);
  });
});

describe('Codes: a code is turned off while a list is under way', () => {
  const place = PLACES[3];
  const OTHER = 'TGP-OTHR234';
  const off = new Set<string>();
  const rows = () => [linkView(), ...[['row-1', CODE], ['row-2', OTHER]].map(([id, code]) => codeView({ id, code, status: off.has(id) ? 'revoked' : 'active' }))];
  async function start() {
    off.clear();
    const lists: Array<{ rows: object[]; done: (v: { data: unknown }) => void; no: (e: Error) => void }> = [];
    let wait = false;
    mockGet.mockImplementation((url) => {
      if (url !== '/coach/codes') return serve(url);
      const now = rows(); // what the server knows when it is asked
      return wait ? new Promise((done, no) => { lists.push({ rows: now, done, no }); }) : Promise.resolve({ data: { codes: now, tracking_note: '' } });
    });
    mockPost.mockImplementation(async (url) => {
      const id = url.includes('row-2') ? 'row-2' : 'row-1';
      off.add(id);
      return { data: { code: codeView({ id, code: id === 'row-2' ? OTHER : CODE, status: 'revoked' }), replayed: false } };
    });
    server.says = 'true';
    const n = await openAs();
    wait = true;
    const turnOff = async (code: string) => { await fireEvent.press(n.view.getByTestId(`coach-code-revoke-${code}`)); await act(async () => undefined); };
    const answer = (i: number) => act(async () => { lists[i].done({ data: { codes: lists[i].rows, tracking_note: '' } }); });
    return { ...n, lists, turnOff, answer };
  }
  async function openAs() {
    const n = makeNav();
    const view = await render(<NavigationContext.Provider value={n.nav as never}>{place.page(n)}</NavigationContext.Provider>);
    await act(async () => undefined);
    return { ...n, view };
  }

  it('two codes, one after the other, each before the list has come in: both stay off, the page opens, and the asking ends', async () => {
    const { view, leave, comeBack, lists, turnOff, answer } = await start();
    await leave();
    server.says = 'false';
    await comeBack();
    await turnOff(CODE);
    await answer(0);
    expect(lists).toHaveLength(2);
    await turnOff(OTHER);
    await answer(1);
    expect(lists).toHaveLength(3);
    await answer(2);
    expect(lists).toHaveLength(3);
    expect(view.queryByText(SENTENCE)).toBeNull();
    expect(view.getByTestId(`coach-code-share-${LINK}`)).toBeTruthy();
    for (const code of [CODE, OTHER]) {
      expect(view.queryByTestId(`coach-code-share-${code}`)).toBeNull();
      expect(view.queryByTestId(`coach-code-revoke-${code}`)).toBeNull();
    }
  });

  it('the list that is asked for again is lost: the stop stands without a line, and a pull puts it right', async () => {
    const { view, leave, comeBack, lists, turnOff, answer } = await start();
    await leave();
    server.says = 'false';
    await comeBack();
    await turnOff(CODE);
    await answer(0);
    await act(async () => { lists[1].no(noAnswer()); });
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
    expect(view.queryByTestId('coach-codes-banner')).toBeNull();
    await act(async () => { void spinner(view).onRefresh(); });
    expect(spinner(view).refreshing).toBe(true);
    await answer(2);
    expect(spinner(view).refreshing).toBe(false);
    expect(view.queryByText(SENTENCE)).toBeNull();
    expect(view.queryByTestId(`coach-code-share-${CODE}`)).toBeNull();
  });

  it('a pull and a silent list cross: the spinner ends with the pull', async () => {
    const { view, leave, comeBack, lists, answer } = await start();
    await leave();
    server.says = 'false';
    await comeBack();
    await act(async () => { void spinner(view).onRefresh(); });
    expect(lists).toHaveLength(2);
    await answer(1);
    expect(spinner(view).refreshing).toBe(false);
    expect(view.queryByText(SENTENCE)).toBeNull();
    await answer(0); // the older silent one: dropped, asked for once more
    expect(lists).toHaveLength(3);
    await answer(2);
    expect(lists).toHaveLength(3);
    expect(spinner(view).refreshing).toBe(false);
    expect(view.queryByText(SENTENCE)).toBeNull();
  });
});
