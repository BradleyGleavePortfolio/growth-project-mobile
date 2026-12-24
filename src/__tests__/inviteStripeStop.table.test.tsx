/**
 * INVITE-STRIPE-STOP-M (owner #DYN-D5, #DYN-E29: "no, make all coaches sign up for stripe payouts"). No coach shares a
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
import CoachSetupScreen from '../screens/coach/setup/CoachSetupScreen';
import { featureFlags } from '../config/featureFlags';

const SENTENCE = 'Finish Get paid setup to share your link.';
const LINK = 'TGP-LNKK234';
const CODE = 'TGP-FRNT234';
type Answer = 'true' | 'false' | 'missing' | 'fails' | 'never';
/** What the server says of this coach, whether its code tools are on (off: the older Codes page), and whether the coach is a member of a team. */
const server: { says: Answer; tools: boolean; rows: boolean; member: boolean } = { says: 'false', tools: true, rows: true, member: false };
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
    // A member's own link follows the member's own account, which Get paid never opens; the member's codes (no link among them) follow the head coach.
    case '/coaches/me/invite-link': return Promise.resolve({ data: { code: LINK, url: `https://app.example.test/join/${LINK}`, ...field(), ...(server.member ? { share_needs_get_paid: true } : {}) } });
    // The guard's 403 as the filter hands it on (growth-project-backend src/common/guards/no-active-sub-coach.guard.ts).
    case '/coach/connect/status': return server.member
      ? Promise.reject(Object.assign(new Error('403'), { response: { status: 403, data: { code: 'sub_coach_billing_blocked' } } }))
      : Promise.resolve({ data: { state: 'details_needed' } });
    case '/coach/codes': return server.tools
      ? Promise.resolve({ data: { codes: server.member ? [codeView()] : [linkView(), codeView()], tracking_note: 'Counts note.' } })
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
  Object.assign(server, { says: 'false', tools: true, rows: true, member: false });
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

describe.each(each)('%s', (_name, place) => {
  it('stop: one sentence, nothing to share, copy, scan or send, whatever is pressed', async () => {
    const { view, nav } = await open(place, 'true');
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
    expect(doors(view, place)).toEqual(all(place, 'gone'));
    expect(view.queryByTestId('coach-code-qr')).toBeNull();
    expect(drawn(view).filter((h) => h.type === 'Text' && h.props.selectable)).toEqual([]);
    if (place.noButton) expect(view.queryByText('Get paid')).toBeNull();
    else {
      await fireEvent.press(view.getByRole('button', { name: 'Get paid' }));
      expect(nav.dispatch).toHaveBeenCalledTimes(1);
      expect(nav.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'PUSH', payload: { name: 'CoachSetup', params: { section: 'get_paid' } } }));
    }
    await pressEverything(view);
    expect(left()).toEqual(NOTHING);
  });

  it.each(['false', 'missing'] as const)('the field %s: as today', async (says) => {
    const { view } = await open(place, says);
    expect(doors(view, place)).toEqual(all(place, 'open'));
    expect(view.queryByText(SENTENCE)).toBeNull();
    expect(asked(place.read)).toBe(1);
  });

  it('a failed first read: as today', async () => {
    const { view } = await open(place, 'fails');
    expect(doors(view, place)).toEqual(all(place, place.failsShut ? 'gone' : 'open'));
    expect(view.queryByText(SENTENCE)).toBeNull();
  });

  it('while the first read runs nothing can be shared, and no sentence is said', async () => {
    const { view } = await open(place, 'never');
    expect(doors(view, place).filter(([, how]) => how === 'open')).toEqual([]);
    expect(view.queryByText(SENTENCE)).toBeNull();
    await pressEverything(view);
    expect(left()).toEqual(NOTHING);
  });

  it('comes back from Get paid: the page is as today at once, and the other way round', async () => {
    if (place.noButton) return; // the talk has no way out to Get paid
    const { view, leave, comeBack } = await open(place, 'true');
    await leave();
    server.says = 'false';
    await comeBack();
    expect(doors(view, place)).toEqual(all(place, 'open'));
    expect(view.queryByText(SENTENCE)).toBeNull();
    await leave();
    server.says = 'true';
    await comeBack();
    expect(doors(view, place)).toEqual(all(place, 'gone'));
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
  });

  it('a later read that fails keeps the last answer, whichever it was', async () => {
    if (place.noButton) return;
    for (const [says, how] of [['true', 'gone'], ['false', 'open']] as const) {
      const { view, leave, comeBack } = await open(place, says);
      await leave();
      server.says = 'fails';
      await comeBack();
      expect(doors(view, place)).toEqual(all(place, how));
      expect(view.queryAllByText(SENTENCE)).toHaveLength(how === 'gone' ? 1 : 0);
      await view.unmount();
    }
  });
});

describe('the places that wait are drawn while they wait', () => {
  const waiting = PLACES.filter((p) => /^[2678]/.test(p.name)).map((p): [string, Place] => [p.name, p]);
  it.each(waiting)('%s', async (_name, place) => {
    const { view } = await open(place, 'never');
    expect(doors(view, place)).toEqual(all(place, 'waits'));
  });

  it('the invite card and Your personal link wait on their own loading, as today', async () => {
    const card = await open(PLACES[0], 'never');
    expect(card.view.getByLabelText('Loading your invite link')).toBeTruthy();
    const k6 = await open(PLACES[2], 'never');
    expect(offOf(k6.view.getByTestId('k6-share'))).toBe(true);
    expect(offOf(k6.view.getByTestId('k6-copy'))).toBe(true);
  });
});

describe('2 the empty Clients page', () => {
  const place = PLACES[1];
  it('stop: the code it keeps on the phone is not shown, nor the line that asks to share', async () => {
    mockPrefs.getStringAsync.mockResolvedValue(KEPT);
    const { view } = await open(place, 'true');
    expect(view.getByText('No clients yet.')).toBeTruthy();
    expect(view.queryByText('Share your link and your first client lands here.')).toBeNull();
    expect(view.queryByText(new RegExp(`${KEPT}|${CODE}|${LINK}`))).toBeNull();
  });

  it('the kept code is not shown before the first answer either', async () => {
    mockPrefs.getStringAsync.mockResolvedValue(KEPT);
    server.says = 'never';
    const { view } = await open(place, 'never');
    expect(view.queryByText(new RegExp(`${KEPT}|${CODE}`))).toBeNull();
    expect(view.getByText('Copy code')).toBeTruthy();
  });

  it('no signal at all and a kept code: as today, the page falls back to the Codes page', async () => {
    mockPrefs.getStringAsync.mockResolvedValue(KEPT);
    mockGet.mockImplementation(() => Promise.reject(noAnswer()));
    const { view } = await open(place, 'fails');
    expect(view.getByTestId('empty-no-clients-settings-btn')).toBeTruthy();
    expect(view.getByText('Share your link and your first client lands here.')).toBeTruthy();
  });

  it('no code yet and the stop: the block, and "Open invite codes" still opens the Codes page', async () => {
    server.rows = false;
    const { view } = await open(place, 'true');
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
    expect(view.getByRole('button', { name: 'Get paid' })).toBeTruthy();
    expect(view.getByTestId('empty-no-clients-settings-btn')).toBeTruthy();
    expect(view.queryByText('Share your link and your first client lands here.')).toBeNull();
  });
});

// With the store's switches the Clients page is the client lookup (coachClientLookup). Its card shares nothing, it opens
// Codes; but the talk sends the coach here to finish Get paid, so with the stop the card draws the block.
describe('2 the Clients page as the store build shows it', () => {
  const place: Place = { name: 'lookup', page: ({ nav }) => <ClientLookupScreen navigation={nav as never} />, doors: ['lookup-share-code'], read: '/coaches/me/invite-link' };
  it('stop: the card "Add your next client" draws the block, and is as today when the coach comes back from Get paid', async () => {
    const { view, nav, leave, comeBack } = await open(place, 'true');
    expect(view.getByText('Add your next client')).toBeTruthy();
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
    expect(doors(view, place)).toEqual(all(place, 'gone'));
    expect(view.queryByText(/^Share your code or link/)).toBeNull();
    await fireEvent.press(view.getByRole('button', { name: 'Get paid' }));
    expect(nav.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'PUSH', payload: { name: 'CoachSetup', params: { section: 'get_paid' } } }));
    await leave();
    server.says = 'false';
    await comeBack();
    expect(doors(view, place)).toEqual(all(place, 'open'));
    expect(view.queryByText(SENTENCE)).toBeNull();
  });

  it.each(['false', 'missing', 'fails', 'never'] as const)('the answer %s: as today, nothing waits, because the button only opens Codes', async (says) => {
    const { view, nav } = await open(place, says);
    expect(doors(view, place)).toEqual(all(place, 'open'));
    expect(view.getByText('Share your code or link. New clients land here with a New tag for their first week.')).toBeTruthy();
    await fireEvent.press(view.getByTestId('lookup-share-code'));
    expect(nav.navigate).toHaveBeenCalledWith('InviteCodes');
  });
});

describe('3 and 4 the sign-up talk', () => {
  // The last page names the page that opens next: Clients with the older tabs, held here; Home is in practiceCopy.test.ts.
  beforeEach(() => { jest.replaceProperty(featureFlags, 'coachTabsV2', false); });
  it('stop: one Continue goes on, nothing is noted as shared, Finish later stays', async () => {
    server.says = 'true';
    const props = step();
    const view = await render(<K6PersonalLink {...props} />);
    await act(async () => undefined);
    expect(view.getByText('Your personal link.')).toBeTruthy();
    expect(view.queryByText('Anyone who opens this joins your roster directly.')).toBeNull();
    expect(view.queryByText('Later')).toBeNull();
    expect(view.getByText('Finish later')).toBeTruthy();
    await fireEvent.press(view.getByRole('button', { name: 'Continue' }));
    expect(props.onNext).toHaveBeenCalledTimes(1);
    expect(props.setAnswers).not.toHaveBeenCalled();
    expect(mockPrefs.set).not.toHaveBeenCalled();
  });

  const linkRow = 'k8-link';
  const ready = async (coach: string) => {
    mockCoach = coach;
    const view = await render(<K8PracticeReady {...step()} />);
    return { link: view.getByTestId(linkRow), view };
  };
  it('stop: the page after it says the same sentence, and Roman sends the coach to Get paid on Clients', async () => {
    mockCoach = 'coach-stop';
    await open(PLACES[2], 'true');
    const { view, link } = await ready('coach-stop');
    expect(link).toHaveTextContent(`Your link${SENTENCE}`);
    expect(view.getByText('Next is your Clients page. Finish Get paid there to bring in your first client.')).toBeTruthy();
    expect(view.queryByText(/ready to share|Share your link there/)).toBeNull();
    // Another coach on the same phone, whose link this phone has not read: as today.
    const other = await ready('coach-other');
    expect(other.link).toHaveTextContent('Your linkYour link is in Settings > Invite Codes.');
  });

  it.each(['false', 'missing'] as const)('the field %s: the page after it is as today', async (says) => {
    mockCoach = `coach-${says}`;
    await open(PLACES[2], says);
    const { view, link } = await ready(`coach-${says}`);
    expect(link).toHaveTextContent('Your linkYour link is ready to share.');
    expect(view.getByText('Next is your Clients page. Share your link there to bring in your first client.')).toBeTruthy();
  });

  it('the answer is not known, because the link did not load: as today', async () => {
    mockCoach = 'coach-fails';
    await open(PLACES[2], 'fails');
    const { view, link } = await ready('coach-fails');
    expect(link).toHaveTextContent('Your linkYour link is in Settings > Invite Codes.');
    expect(view.getByText('Next is your Clients page. Share your link there to bring in your first client.')).toBeTruthy();
  });
});

describe('a member of a team (COACH-WORDS-M): Get paid is closed to a member', () => {
  const WITH_A_CODE = 'Invite clients with a code instead.';
  const HEAD_COACH = 'Your head coach needs to finish Get paid setup first.';
  const lookup: Place = { name: 'Clients, the card "Add your next client"', page: ({ nav }) => <ClientLookupScreen navigation={nav as never} />, doors: ['lookup-share-code'], read: '/coaches/me/invite-link' };
  const ofTheLink = [PLACES[0], PLACES[1], PLACES[4], PLACES[5], lookup].map((p): [string, Place] => [p.name, p]);
  const STATUS = '/coach/connect/status';
  beforeEach(() => { server.member = true; });

  // says: whether the head coach still has to finish Get paid. The member's own link stays stopped either way.
  describe.each([['not finished', 'true'], ['finished', 'false']] as const)('the head coach has %s Get paid', (_n, says) => {
    it.each(ofTheLink)('%s: codes instead of the link, and the button opens Codes', async (_name, place) => {
      const { view, nav } = await open(place, says);
      expect(view.getAllByText(WITH_A_CODE)).toHaveLength(1);
      expect(view.queryByText(SENTENCE)).toBeNull();
      expect(view.queryByRole('button', { name: 'Get paid' })).toBeNull();
      expect(doors(view, place)).toEqual(all(place, 'gone'));
      await fireEvent.press(view.getByRole('button', { name: 'Codes' }));
      expect(nav.dispatch).not.toHaveBeenCalled();
      expect(nav.navigate.mock.calls).toEqual([['ClientsStack', { screen: 'InviteCodes', initial: false, pop: true }]]);
      await pressEverything(view);
      expect(left()).toEqual(NOTHING);
    });
  });

  it('Codes, the head coach has not finished: who has to act, no button, nothing to share; then the codes share again', async () => {
    const place = { ...PLACES[3], doors: [`coach-code-share-${CODE}`, `coach-code-qr-${CODE}`] };
    const { view, leave, comeBack } = await open(place, 'true');
    expect(view.getAllByText(HEAD_COACH)).toHaveLength(1);
    expect(view.queryByText(SENTENCE)).toBeNull();
    for (const name of ['Get paid', 'Codes']) expect(view.queryByRole('button', { name })).toBeNull();
    expect(doors(view, place)).toEqual(all(place, 'gone'));
    expect(view.getByTestId(`coach-code-revoke-${CODE}`)).toBeTruthy();
    await leave();
    server.says = 'false';
    await comeBack();
    expect(view.queryByText(HEAD_COACH)).toBeNull();
    expect(doors(view, place)).toEqual(all(place, 'open'));
  });

  it('Codes, the head coach has finished: as today, and nothing is asked about Get paid', async () => {
    const place = { ...PLACES[3], doors: [`coach-code-share-${CODE}`, `coach-code-qr-${CODE}`] };
    const { view } = await open(place, 'false');
    expect(doors(view, place)).toEqual(all(place, 'open'));
    expect(view.queryByText(HEAD_COACH)).toBeNull();
    expect(asked(STATUS)).toBe(0);
  });

  it('the empty Clients page has one way to Codes, not two', async () => {
    server.rows = false;
    const { view } = await open(PLACES[1], 'true');
    expect(view.getByRole('button', { name: 'Codes' })).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Open invite codes' })).toBeNull();
  });

  it('the page after the sign-up talk sends a member to codes, not to Get paid', async () => {
    await open(PLACES[2], 'true');
    const { view } = await open({ ...PLACES[2], page: () => <K8PracticeReady {...step()} /> }, 'true');
    expect(view.getByTestId('k8-link')).toHaveTextContent(`Your link${WITH_A_CODE}`);
    expect(view.queryByText(/Get paid/)).toBeNull();
  });

  it('a coach alone: Get paid as before, asked only where the block is drawn; a question that fails changes nothing', async () => {
    server.member = false;
    for (const [, place] of ofTheLink) {
      person += 1; mockCoach = `coach-${person}`; mockGet.mockClear();
      const ready = await open(place, 'false');
      expect(asked(STATUS)).toBe(0);
      await ready.view.unmount();
      for (const fails of [false, true]) {
        mockGet.mockClear();
        mockGet.mockImplementation((url) => (url === STATUS && fails ? Promise.reject(noAnswer()) : serve(url)));
        const { view } = await open(place, 'true');
        expect(asked(STATUS)).toBeGreaterThan(0);
        expect(view.getAllByText(SENTENCE)).toHaveLength(1);
        expect(view.getByRole('button', { name: 'Get paid' })).toBeTruthy();
        expect(view.queryByRole('button', { name: 'Codes' })).toBeNull();
        await view.unmount();
      }
    }
  });

  it('a member who has left the team reads Get paid again; two people on one phone never share the word', async () => {
    const first = await open(PLACES[0], 'true');
    expect(first.view.getByText(WITH_A_CODE)).toBeTruthy();
    server.member = false;
    await first.view.unmount();
    const { view, again } = await open(PLACES[0], 'true');
    expect(view.getByText(SENTENCE)).toBeTruthy();
    server.member = true;
    mockCoach = `member-${person}`;
    await again();
    expect(view.getByText(WITH_A_CODE)).toBeTruthy();
  });
});

describe('the line over the block promises nothing that the block holds back (COACH-WORDS-M)', () => {
  const setup: Place = { ...PLACES[0], name: 'Invite a client', page: ({ nav }) => <CoachSetupScreen route={{ params: { section: 'invite' } } as never} navigation={nav as never} /> };
  const JOINED = 'Clients who join with a code are connected to you.';
  const LINES: Array<[string, Place, string, string]> = [
    ['Invite a client', setup, 'Send your link, or let them scan the QR code. When they join, they appear in your client list.', 'When clients join, they appear in your client list.'],
    ['Codes', PLACES[3], 'Share a code, its link or its QR. Clients who join with it are connected to you.', JOINED],
    ['the older Codes page', PLACES[6], "Share an invite code with a new client. When they sign up using your code, they'll be linked to you as their coach automatically.", JOINED],
  ];
  it.each(LINES)('%s: only the second sentence while the coach is stopped, today\'s line as soon as the coach is ready', async (_name, place, today, stopped) => {
    const { view, leave, comeBack } = await open(place, 'true');
    expect(view.getByText(stopped)).toBeTruthy();
    expect(view.queryByText(today)).toBeNull();
    await leave();
    server.says = 'false';
    await comeBack();
    expect(view.getByText(today)).toBeTruthy();
    expect(view.queryByText(stopped)).toBeNull();
  });
  it.each(LINES)('%s: the answer is not known, today\'s line', async (_name, place, today) => {
    const { view } = await open(place, 'missing');
    expect(view.getByText(today)).toBeTruthy();
  });

  it('Codes begins with the short line when the phone knows the stop from the page before, so the top does not shrink', async () => {
    await (await open(PLACES[0], 'true')).view.unmount();
    mockGet.mockImplementation((url) => (url === '/coach/codes' ? new Promise(() => undefined) : serve(url)));
    const { view } = await open(PLACES[3], 'true');
    expect(view.getByTestId('coach-codes-entry')).toBeTruthy();
    expect(view.getByText(JOINED)).toBeTruthy();
  });
  it('but not for a member, whose codes follow the head coach', async () => {
    server.member = true;
    await (await open(PLACES[0], 'false')).view.unmount();
    mockGet.mockImplementation((url) => (url === '/coach/codes' ? new Promise(() => undefined) : serve(url)));
    const { view } = await open(PLACES[3], 'false');
    expect(view.queryByText(JOINED)).toBeNull();
  });
});

describe('5 the Codes page', () => {
  const place = PLACES[3];
  it('stop: every code can still be read, replaced, turned off and looked into', async () => {
    const { view, nav } = await open(place, 'true');
    for (const code of [LINK, CODE]) {
      expect(view.getByText(code)).toBeTruthy();
      expect(view.getByTestId(`coach-code-rotate-${code}`)).toBeTruthy();
    }
    expect(view.getByTestId(`coach-code-revoke-${CODE}`)).toBeTruthy();
    expect(view.getByTestId('coach-code-create-open')).toBeTruthy();
    await fireEvent.press(view.getByTestId(`coach-code-joined-${CODE}`));
    expect(nav.navigate).toHaveBeenCalledWith('InviteCodeRedeemers', { inviteCodeId: 'row-1', code: CODE });
  });

  it('an open QR closes when the answer turns to true, and does not come up again by itself', async () => {
    const { view, leave, comeBack } = await open(place, 'false');
    await leave();
    let answer: (v: { data: unknown }) => void = () => undefined;
    mockGet.mockImplementation((url) => (url === '/coach/codes' ? new Promise((done) => { answer = done; }) : serve(url)));
    await comeBack();
    await fireEvent.press(view.getByTestId(`coach-code-qr-${CODE}`));
    expect(view.getByTestId('coach-code-qr')).toBeTruthy();
    server.says = 'true';
    await act(async () => { answer({ data: { codes: [linkView(), codeView()], tracking_note: '' } }); });
    expect(view.queryByTestId('coach-code-qr')).toBeNull();
    expect(view.queryByTestId('coach-code-qr-sheet')).toBeNull();
    await leave();
    server.says = 'false';
    mockGet.mockImplementation(serve);
    await comeBack();
    expect(doors(view, place)).toEqual(all(place, 'open'));
    expect(view.queryByTestId('coach-code-qr')).toBeNull();
  });

  it('a replaced link keeps the stop, also when its own answer left the field out', async () => {
    mockGet.mockImplementation((url) => (url === '/coach/codes' ? Promise.resolve({ data: { codes: [linkView()], tracking_note: '' } }) : serve(url)));
    const { view } = await open(place, 'true');
    const bare = { ...codeView({ id: 'coach-link', kind: 'coach_link', code: 'TGP-NEWW234', label: null }) } as Record<string, unknown>;
    delete bare.share_needs_get_paid;
    mockPost.mockResolvedValue({ data: { code: bare, previous: null, replayed: false } });
    await fireEvent.press(view.getByTestId(`coach-code-rotate-${LINK}`));
    await act(async () => { await fireEvent.press(view.getByTestId('coach-code-grace-0')); });
    expect(view.getByText('TGP-NEWW234')).toBeTruthy();
    expect(view.queryByTestId('coach-code-share-TGP-NEWW234')).toBeNull();
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
  });

  it('the list from before Get paid comes in after the one from after it: the newer one stands', async () => {
    const { view, leave, comeBack } = await open(place, 'true');
    const waiting: Array<(v: { data: unknown }) => void> = [];
    mockGet.mockImplementation((url) => (url === '/coach/codes' ? new Promise((done) => { waiting.push(done); }) : serve(url)));
    for (const _ of [1, 2]) { await leave(); await comeBack(); }
    const before = { data: { codes: [linkView(), codeView()], tracking_note: '' } };
    server.says = 'false';
    await act(async () => { waiting[1]({ data: { codes: [linkView(), codeView()], tracking_note: '' } }); });
    await act(async () => { waiting[0](before); });
    expect(doors(view, place)).toEqual(all(place, 'open'));
  });

  it('a QR picture that is being made does not leave the phone once the stop has come in', async () => {
    const { view, leave, comeBack } = await open(place, 'false');
    let made: (uri: string) => void = () => undefined;
    mockShot.mockImplementationOnce(() => new Promise((done) => { made = done; }));
    await fireEvent.press(view.getByTestId(`coach-code-qr-${CODE}`));
    await act(async () => { void fireEvent.press(view.getByTestId('coach-code-qr-share-image')); }); // the press ends with the picture
    expect(mockShot).toHaveBeenCalledTimes(1);
    await leave();
    server.says = 'true';
    await comeBack();
    expect(view.queryByTestId('coach-code-qr-sheet')).toBeNull();
    await act(async () => { made('file:///qr.png'); });
    expect(left()).toEqual(NOTHING);
  });

  it('the window closes before the picture is made and the making breaks off: the next QR opens without a line about a failure', async () => {
    const { view } = await open(place, 'false');
    let broke: (e: Error) => void = () => undefined;
    mockShot.mockImplementationOnce(() => new Promise((_done, no) => { broke = no; }));
    await fireEvent.press(view.getByTestId(`coach-code-qr-${CODE}`));
    await act(async () => { void fireEvent.press(view.getByTestId('coach-code-qr-share-image')); });
    await fireEvent.press(view.getByText('Close'));
    await act(async () => { broke(new Error('No view found with reactTag: 1')); });
    await fireEvent.press(view.getByTestId(`coach-code-qr-${LINK}`));
    expect(view.getByTestId('coach-code-qr-sheet')).toBeTruthy();
    expect(view.queryByText('The QR image could not be shared. Share the link instead.')).toBeNull();
  });

  it('a coach who is ready still shares the picture', async () => {
    const { view } = await open(place, 'false');
    await fireEvent.press(view.getByTestId(`coach-code-qr-${CODE}`));
    await act(async () => { await fireEvent.press(view.getByTestId('coach-code-qr-share-image')); });
    expect(left()).toEqual({ ...NOTHING, files: 1 });
  });

  it('a code is turned off before the list from after Get paid has come in: that list is asked for again', async () => {
    const { view, leave, comeBack } = await open(place, 'true');
    await leave();
    server.says = 'false';
    const waiting: Array<(v: { data: unknown }) => void> = [];
    mockGet.mockImplementation((url) => (url === '/coach/codes' ? new Promise((done) => { waiting.push(done); }) : serve(url)));
    await comeBack();
    mockPost.mockResolvedValue({ data: { code: codeView({ status: 'revoked' }), replayed: false } });
    await fireEvent.press(view.getByTestId(`coach-code-revoke-${CODE}`));
    await act(async () => undefined);
    await act(async () => { waiting[0]({ data: { codes: [linkView(), codeView()], tracking_note: '' } }); }); // from before the code was turned off
    expect(waiting).toHaveLength(2);
    await act(async () => { waiting[1]({ data: { codes: [linkView(), codeView({ status: 'revoked' })], tracking_note: '' } }); });
    expect(view.queryByText(SENTENCE)).toBeNull();
    expect(view.getByTestId(`coach-code-share-${LINK}`)).toBeTruthy();
    expect(view.queryByTestId(`coach-code-share-${CODE}`)).toBeNull();
  });

  it('coming back asks the list once, in silence: no spinner, no line for a failure, and a code made meanwhile stays', async () => {
    const { view, leave, comeBack } = await open(place, 'false');
    await leave();
    let answer: (v: { data: unknown }) => void = () => undefined;
    mockGet.mockImplementation((url) => (url === '/coach/codes' ? new Promise((done) => { answer = done; }) : serve(url)));
    await comeBack();
    expect((view.getByTestId('coach-codes-screen-scroll').props.refreshControl as { props: { refreshing: boolean } }).props.refreshing).toBe(false);
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    await act(async () => { await fireEvent.press(view.getByTestId('coach-code-create-submit')); });
    expect(view.getByText('TGP-NEWW234')).toBeTruthy();
    await act(async () => { answer({ data: { codes: [linkView(), codeView()], tracking_note: '' } }); }); // asked for before the new code was made
    expect(view.getByText('TGP-NEWW234')).toBeTruthy();
    await leave();
    mockGet.mockImplementation((url) => (url === '/coach/codes' ? Promise.reject(noAnswer()) : serve(url)));
    await comeBack();
    expect(view.queryByTestId('coach-codes-banner')).toBeNull();
  });
});

describe('6 Invites', () => {
  it('stop: an invite can still be turned off', async () => {
    const { view } = await open(PLACES[4], 'true');
    expect(view.getByTestId('invite-revoke-i1')).toBeTruthy();
    expect(view.getByText('amy@example.org')).toBeTruthy();
  });
});

describe('7 Invite by email', () => {
  const place = PLACES[5];
  const many = Array.from({ length: 51 }, (_, i) => `u${i}@example.org`).join('\n');
  it('stop: the block stands in the foot from the moment the page opens; what was typed is still there after Get paid', async () => {
    const { view, leave, comeBack } = await open({ ...place, before: undefined }, 'true');
    expect(view.getAllByText(SENTENCE)).toHaveLength(1);
    await bulk(view);
    await fireEvent.changeText(view.getByTestId('bulk-message-input'), 'See you soon');
    await leave();
    server.says = 'false';
    await comeBack();
    expect(view.getByTestId('bulk-paste-input').props.value).toBe('amy@example.org, Amy\nbea@example.org');
    expect(view.getByTestId('bulk-message-input').props.value).toBe('See you soon');
    expect(view.getByLabelText('Send 2 invites')).toBeTruthy();
  });

  it('the answer turns to true while the page asks "Send 51 invites?": the yes sends nothing, and the list stays typed', async () => {
    const { view, leave, comeBack } = await open(place, 'false');
    await fireEvent.changeText(view.getByTestId('bulk-paste-input'), many);
    ask.mockImplementation(() => undefined);
    await fireEvent.press(view.getByTestId('bulk-submit'));
    const yes = (ask.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>).find((b) => b.text === 'Send')!;
    await leave();
    server.says = 'true';
    await comeBack();
    await act(async () => { yes.onPress!(); });
    expect(left()).toEqual(NOTHING);
    expect(view.getByTestId('bulk-paste-input').props.value).toBe(many);
  });

  it('"Retry failed" waits too', async () => {
    const { view, leave, comeBack } = await open(place, 'false');
    mockPost.mockResolvedValue({ data: { total: 1, created: [], rejected: [{ email: 'amy@example.org', reason: 'x' }] } });
    await act(async () => { await fireEvent.press(view.getByTestId('bulk-submit')); });
    expect(offOf(view.getByTestId('bulk-retry-failed'))).toBe(false);
    await leave();
    server.says = 'true';
    await comeBack();
    expect(offOf(view.getByTestId('bulk-retry-failed'))).toBe(true);
    await fireEvent.press(view.getByTestId('bulk-retry-failed'));
    expect(view.getByTestId('bulk-results')).toBeTruthy();
    expect(view.getByTestId('bulk-paste-input').props.value).toBe('');
  });
});

describe('the coach waits on the page while Stripe checks, and pulls it down', () => {
  const lookup: Place = { name: 'the Clients page as the store build shows it', page: ({ nav }) => <ClientLookupScreen navigation={nav as never} />, doors: ['lookup-share-code'], read: '/coaches/me/invite-link' };
  it.each([PLACES[3], PLACES[4], PLACES[6], lookup].map((p): [string, Place] => [p.name, p]))('%s: a pull asks again whether the coach may share', async (_name, place) => {
    const { view } = await open(place, 'true');
    const pull = () => act(async () => {
      const page = drawn(view).find((h) => h.props.refreshControl)!;
      await (page.props.refreshControl as { props: { onRefresh: () => Promise<void> } }).props.onRefresh();
    });
    server.says = 'fails';
    await pull();
    expect(view.getAllByText(SENTENCE)).toHaveLength(1); // a pull that fails keeps the last answer
    server.says = 'false';
    const reads = asked(place.read);
    await pull();
    expect(asked(place.read)).toBe(reads + 1);
    expect(view.queryByText(SENTENCE)).toBeNull();
    expect(doors(view, place)).toEqual(all(place, 'open'));
  });
});

describe('the last word on a coach', () => {
  const reading = each.filter(([, p]) => p.read === '/coaches/me/invite-link');
  it.each(reading)('%s: opened by a coach who was stopped a moment ago it begins so, also without a signal', async (_name, place) => {
    const before = await open(PLACES[4], 'true');
    await before.view.unmount();
    for (const says of ['never', 'fails'] as const) {
      const { view } = await open(place, says);
      expect(doors(view, place)).toEqual(all(place, 'gone'));
      expect(view.getAllByText(SENTENCE)).toHaveLength(1);
      await view.unmount();
    }
    const { view } = await open(place, 'false'); // Get paid is finished by now
    expect(doors(view, place)).toEqual(all(place, 'open'));
    expect(view.queryByText(SENTENCE)).toBeNull();
  });

  it('the coach goes on from Your personal link before its answer is there: the page after it still knows', async () => {
    let answer: (v: { data: unknown }) => void = () => undefined;
    mockGet.mockImplementation(() => new Promise((done) => { answer = done; }));
    const k6 = await render(<K6PersonalLink {...step()} />);
    await k6.unmount();
    await act(async () => { answer({ data: { code: LINK, url: 'https://app.example.test/join/x', share_needs_get_paid: true } }); });
    const view = await render(<K8PracticeReady {...step()} />);
    expect(view.getByText(SENTENCE)).toBeTruthy();
  });
});

describe('the coach is known only after the answer (a phone reads who that is from its own disk)', () => {
  it('the page after Your personal link still knows the stop', async () => {
    const coach = mockCoach;
    mockCoach = undefined;
    const page = await open(PLACES[2], 'true');
    mockCoach = coach;
    await page.again();
    await page.view.unmount();
    const view = await render(<K8PracticeReady {...step()} />);
    expect(view.getByText(SENTENCE)).toBeTruthy();
    expect(asked('/coaches/me/invite-link')).toBe(1);
  });
});

describe('the app comes back to the front', () => {
  const pages = each.filter(([, p]) => !p.noButton);
  it.each(pages)('%s: the page in front reads again; a page behind another one does not', async (_name, place) => {
    const heard: Array<(state: string) => void> = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_event: string, run: (state: string) => void) => { heard.push(run); return { remove: () => { heard.splice(heard.indexOf(run), 1); } }; }) as never);
    const { view, leave } = await open(place, 'true');
    const reads = asked(place.read);
    server.says = 'false';
    await act(async () => { [...heard].forEach((run) => run('background')); });
    expect(asked(place.read)).toBe(reads);
    await act(async () => { [...heard].forEach((run) => run('active')); });
    expect(asked(place.read)).toBe(reads + 1);
    expect(doors(view, place)).toEqual(all(place, 'open'));
    await leave();
    await act(async () => { [...heard].forEach((run) => run('active')); });
    expect(asked(place.read)).toBe(reads + 1);
    await view.unmount();
    expect(heard).toEqual([]);
  });
});

describe('two coaches on one phone', () => {
  const reading = each.filter(([, p]) => p.read === '/coaches/me/invite-link' && !p.noButton);
  it.each(reading)('%s: the second coach never meets the answer of the first', async (_name, place) => {
    const page = await open(place, 'false');
    expect(doors(page.view, place)).toEqual(all(place, 'open'));
    mockCoach = undefined; // signed out
    server.says = 'never';
    const reads = asked(place.read);
    await page.again();
    await page.leave();
    await page.comeBack();
    expect(asked(place.read)).toBe(reads); // nobody is asked for
    expect(doors(page.view, place).filter(([, how]) => how === 'open')).toEqual([]);
    mockCoach = `other-${person}`;
    server.says = 'true';
    await page.again();
    expect(doors(page.view, place)).toEqual(all(place, 'gone'));
    expect(page.view.getAllByText(SENTENCE)).toHaveLength(1);
  });

  it('an answer that was asked for the first coach and comes in late is dropped', async () => {
    let first: (v: { data: unknown }) => void = () => undefined;
    mockGet.mockImplementation((url) => (url === '/coaches/me/invite-link' ? new Promise((done) => { first = done; }) : serve(url)));
    const page = await open(PLACES[4], 'false');
    const late = first;
    mockCoach = `other-${person}`;
    await page.again();
    expect(first).not.toBe(late);
    await act(async () => { late({ data: { code: LINK, url: 'https://app.example.test/join/x', share_needs_get_paid: false } }); });
    expect(doors(page.view, PLACES[4])).toEqual(all(PLACES[4], 'waits'));
    await act(async () => { first({ data: { code: LINK, url: 'https://app.example.test/join/x', share_needs_get_paid: true } }); });
    expect(doors(page.view, PLACES[4])).toEqual(all(PLACES[4], 'gone'));
  });

  it('an answer that was asked for the first coach is no word on the second one', async () => {
    const waiting: Array<{ done: (v: { data: unknown }) => void; fail: (e: Error) => void }> = [];
    mockGet.mockImplementation((url) => (url === '/coaches/me/invite-link' ? new Promise((done, fail) => { waiting.push({ done, fail }); }) : serve(url)));
    const page = await open(PLACES[4], 'false');
    mockCoach = `other-${person}`;
    await page.again();
    await act(async () => { waiting[0].done({ data: { code: LINK, url: 'https://app.example.test/join/x', share_needs_get_paid: true } }); });
    await act(async () => { waiting[1].fail(noAnswer()); });
    expect(doors(page.view, PLACES[4])).toEqual(all(PLACES[4], 'open'));
  });

  it('the phone tells who the coach is a moment after the page opened: that is one read, not two', async () => {
    const coach = mockCoach;
    mockCoach = undefined;
    const page = await open(PLACES[4], 'true');
    mockCoach = coach;
    await page.again();
    expect(asked('/coaches/me/invite-link')).toBe(1);
    expect(doors(page.view, PLACES[4])).toEqual(all(PLACES[4], 'gone'));
  });
});

describe('answers that cross', () => {
  it('the read from before Get paid comes in after the one from after it: the newer one stands', async () => {
    const waiting: Array<(v: { data: unknown }) => void> = [];
    mockGet.mockImplementation((url) => (url === '/coaches/me/invite-link' ? new Promise((done) => { waiting.push(done); }) : serve(url)));
    const { view, leave, comeBack } = await open(PLACES[4], 'false');
    await leave();
    await comeBack();
    expect(waiting).toHaveLength(2);
    const says = (needs: boolean) => ({ data: { code: LINK, url: 'https://app.example.test/join/x', share_needs_get_paid: needs } });
    await act(async () => { waiting[1](says(false)); });
    await act(async () => { waiting[0](says(true)); });
    expect(doors(view, PLACES[4])).toEqual(all(PLACES[4], 'open'));
  });

  it('the first read fails while the second is on its way: nothing opens before that one has answered', async () => {
    const waiting: Array<{ done: (v: { data: unknown }) => void; fail: (e: Error) => void }> = [];
    mockGet.mockImplementation((url) => (url === '/coaches/me/invite-link' ? new Promise((done, fail) => { waiting.push({ done, fail }); }) : serve(url)));
    const { view, leave, comeBack } = await open(PLACES[4], 'false');
    await leave();
    await comeBack();
    await act(async () => { waiting[0].fail(noAnswer()); });
    expect(doors(view, PLACES[4])).toEqual(all(PLACES[4], 'waits'));
    await act(async () => { waiting[1].done({ data: { code: LINK, url: 'https://app.example.test/join/x', share_needs_get_paid: true } }); });
    expect(doors(view, PLACES[4])).toEqual(all(PLACES[4], 'gone'));
  });

  it.each([[0, 1], [1, 0]])('of two reads one says true and the other fails, in the order %i, %i: the stop stands', async (...order) => {
    const waiting: Array<{ done: (v: { data: unknown }) => void; fail: (e: Error) => void }> = [];
    mockGet.mockImplementation((url) => (url === '/coaches/me/invite-link' ? new Promise((done, fail) => { waiting.push({ done, fail }); }) : serve(url)));
    const { view, leave, comeBack } = await open(PLACES[4], 'false');
    await leave();
    await comeBack();
    for (const i of order) {
      await act(async () => {
        if (i === 0) waiting[0].done({ data: { code: LINK, url: 'https://app.example.test/join/x', share_needs_get_paid: true } });
        else waiting[1].fail(noAnswer());
      });
    }
    expect(doors(view, PLACES[4])).toEqual(all(PLACES[4], 'gone'));
  });
});
