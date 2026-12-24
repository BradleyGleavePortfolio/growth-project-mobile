/**
 * LS round 2 on growth-project-mobile#1199, the difference c94cb6a0..b8053e1b. The first part, down to NOTHING, is the builder's
 * own table (inviteStripeStop.table.test.tsx) to the letter: the server's answers, the places and their doors.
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


const CODES = PLACES[3];
const lookup: Place = { name: 'Clients', page: ({ nav }) => <ClientLookupScreen navigation={nav as never} />, doors: ['lookup-share-code'], read: '/coaches/me/invite-link' };
const control = (view: RenderResult) => drawn(view).find((h) => h.props.refreshControl)!.props.refreshControl as { props: { refreshing: boolean; onRefresh: () => Promise<void> } };

describe('a pull', () => {
  const pages = [PLACES[4], PLACES[6], lookup].map((p): [string, Place] => [p.name, p]);

  it.each(pages)('%s: the question about Get paid gets no answer: the spinner stops, nothing opens', async (_n, place) => {
    const { view } = await open(place, 'true');
    server.says = 'never';
    await act(async () => { await control(view).props.onRefresh(); });
    expect(control(view).props.refreshing).toBe(false);
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
    expect(doors(view, place)).toEqual(all(place, 'gone'));
  });

  it.each(pages)('%s: four quick pulls whose answers cross: the newest one stands', async (_n, place) => {
    const { view } = await open(place, 'true');
    const waiting: Array<(v: { data: unknown }) => void> = [];
    mockGet.mockImplementation((url) => (url === '/coaches/me/invite-link' ? new Promise((done) => { waiting.push(done); }) : serve(url)));
    for (let i = 0; i < 4; i += 1) await act(async () => { await control(view).props.onRefresh(); });
    const says = (needs: boolean) => ({ data: { code: LINK, url: `https://app.example.test/join/${LINK}`, share_needs_get_paid: needs } });
    await act(async () => { waiting[3](says(true)); });
    await act(async () => { waiting[1](says(false)); waiting[0](says(false)); waiting[2](says(false)); });
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
    expect(doors(view, place)).toEqual(all(place, 'gone'));
  });

  it.each(pages)('%s: a coach who is ready pulls: what shares stays to be tapped all the while', async (_n, place) => {
    const { view } = await open(place, 'false');
    server.says = 'never';
    await act(async () => { await control(view).props.onRefresh(); });
    expect(doors(view, place)).toEqual(all(place, 'open'));
    server.says = 'fails';
    await act(async () => { await control(view).props.onRefresh(); });
    expect(doors(view, place)).toEqual(all(place, 'open'));
  });

  it.each(pages)('%s: pulled for one coach, answered when another one is signed in: no word on the second', async (_n, place) => {
    const { view, again } = await open(place, 'true');
    const waiting: Array<(v: { data: unknown }) => void> = [];
    mockGet.mockImplementation((url) => (url === '/coaches/me/invite-link' ? new Promise((done) => { waiting.push(done); }) : serve(url)));
    await act(async () => { await control(view).props.onRefresh(); });
    mockCoach = `other-${person}`;
    await again();
    const says = (needs: boolean) => ({ data: { code: LINK, url: `https://app.example.test/join/${LINK}`, share_needs_get_paid: needs } });
    await act(async () => { waiting[waiting.length - 1](says(true)); });
    await act(async () => { waiting[0](says(false)); });
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
    expect(doors(view, place)).toEqual(all(place, 'gone'));
  });
});

describe('Codes: the picture of a QR', () => {
  const start = async () => {
    const o = await open(CODES, 'false');
    let made: (uri: string) => void = () => undefined; let broke: (e: Error) => void = () => undefined;
    mockShot.mockImplementationOnce(() => new Promise((done, no) => { made = done; broke = no; }));
    await fireEvent.press(o.view.getByTestId(`coach-code-qr-${CODE}`));
    await act(async () => { void fireEvent.press(o.view.getByTestId('coach-code-qr-share-image')); });
    return { ...o, made: (u: string) => made(u), broke: (e: Error) => broke(e) };
  };

  it('the list is read anew while the picture is made and the coach is ready: it still goes out, once', async () => {
    const { leave, comeBack, made, view } = await start();
    await leave(); await comeBack();
    expect(view.getByTestId('coach-code-qr-sheet')).toBeTruthy();
    await act(async () => { made('file:///qr.png'); });
    expect(left()).toEqual({ ...NOTHING, files: 1 });
  });

  it('a coach who is ready closes the window while the picture is made: nothing opens over the page, and the next tap shares', async () => {
    const { made, view } = await start();
    await fireEvent.press(view.getByText('Close'));
    await act(async () => { made('file:///qr.png'); });
    expect(left()).toEqual(NOTHING);
    await fireEvent.press(view.getByTestId(`coach-code-qr-${CODE}`));
    await act(async () => { await fireEvent.press(view.getByTestId('coach-code-qr-share-image')); });
    expect(left()).toEqual({ ...NOTHING, files: 1 });
  });

  it('another code is opened while the first picture is made: the first one does not go out in its place', async () => {
    const { made, view } = await start();
    await fireEvent.press(view.getByText('Close'));
    await fireEvent.press(view.getByTestId(`coach-code-qr-${LINK}`));
    await act(async () => { made('file:///qr.png'); });
    expect(left()).toEqual(NOTHING);
  });

  it('the window closes before the picture is made and the making breaks off: the next QR opens without a line about a failure', async () => {
    const { broke, view } = await start();
    await fireEvent.press(view.getByText('Close'));
    await act(async () => { broke(new Error('No view found with reactTag: 1')); });
    await fireEvent.press(view.getByTestId(`coach-code-qr-${LINK}`));
    expect(view.getByTestId('coach-code-qr-sheet')).toBeTruthy();
    expect(view.queryByText('The QR image could not be shared. Share the link instead.')).toBeNull();
  });
});

describe('Codes: a list that a change has overtaken', () => {
  const row = (over: object = {}) => ({ data: { codes: [linkView(), codeView(over)], tracking_note: '' } });
  const setup = async () => {
    const o = await open(CODES, 'true');
    await o.leave();
    server.says = 'false';
    const waiting: Array<{ done: (v: { data: unknown }) => void; no: (e: Error) => void }> = [];
    mockGet.mockImplementation((url) => (url === '/coach/codes' ? new Promise((done, no) => { waiting.push({ done, no }); }) : serve(url)));
    await o.comeBack();
    mockPost.mockResolvedValue({ data: { code: codeView({ status: 'revoked' }), replayed: false } });
    const off = async () => { await fireEvent.press(o.view.getByTestId(`coach-code-revoke-${CODE}`)); await act(async () => undefined); };
    return { ...o, waiting, off };
  };

  it('the code turned off stays off whichever way the lists land, and the asking comes to an end', async () => {
    const { view, waiting, off, leave, comeBack } = await setup();
    await off();
    await leave(); await comeBack(); // a second silent read beside the first
    expect(waiting).toHaveLength(2);
    await act(async () => { waiting[0].done(row()); }); // from before: dropped, asked again
    expect(waiting).toHaveLength(3);
    expect(view.queryByTestId(`coach-code-revoke-${CODE}`)).toBeNull();
    await act(async () => { waiting[2].done(row({ status: 'revoked' })); });
    await act(async () => { waiting[1].done(row({ status: 'revoked' })); }); // older than the one shown: asked once more
    expect(waiting).toHaveLength(4);
    await act(async () => { waiting[3].done(row({ status: 'revoked' })); });
    expect(waiting).toHaveLength(4);
    expect(view.queryByTestId(`coach-code-share-${CODE}`)).toBeNull();
    expect(view.getByTestId(`coach-code-share-${LINK}`)).toBeTruthy();
  });

  it('the second asking fails: the page stays as it is, without a line and without a spinner', async () => {
    const { view, waiting, off } = await setup();
    await off();
    await act(async () => { waiting[0].done(row()); });
    await act(async () => { waiting[1].no(noAnswer()); });
    expect(control(view).props.refreshing).toBe(false);
    expect(view.queryByTestId('coach-codes-banner')).toBeNull();
    expect(view.queryByTestId(`coach-code-revoke-${CODE}`)).toBeNull();
  });

  it('a press that fails meanwhile keeps its line when the list asked for again comes in', async () => {
    const { view, waiting, off } = await setup();
    await off();
    await act(async () => { waiting[0].done(row()); });
    mockPost.mockRejectedValue(noAnswer());
    await fireEvent.press(view.getByTestId(`coach-code-rotate-${LINK}`));
    await act(async () => { await fireEvent.press(view.getByTestId('coach-code-grace-0')); });
    expect(view.getByTestId('coach-codes-banner')).toBeTruthy();
    await act(async () => { waiting[1].done(row({ status: 'revoked' })); });
    expect(view.getByTestId('coach-codes-banner')).toBeTruthy();
  });

  it('a pull (not in silence) that was asked before the code was turned off and answered after it', async () => {
    const { view } = await open(CODES, 'false');
    const waiting: Array<(v: { data: unknown }) => void> = [];
    mockGet.mockImplementation((url) => (url === '/coach/codes' ? new Promise((done) => { waiting.push(done); }) : serve(url)));
    await act(async () => { void control(view).props.onRefresh(); });
    mockPost.mockResolvedValue({ data: { code: codeView({ status: 'revoked' }), replayed: false } });
    await fireEvent.press(view.getByTestId(`coach-code-revoke-${CODE}`));
    await act(async () => undefined);
    expect(view.queryByTestId(`coach-code-share-${CODE}`)).toBeNull();
    await act(async () => { waiting[0](row()); });
    expect(view.queryByTestId(`coach-code-share-${CODE}`)).toBeNull();
  });
});
