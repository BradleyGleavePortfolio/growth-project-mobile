/**
 * pushTapRouter — turns a push-notification tap into a navigation.
 *
 * App.tsx installs `installNotificationResponseHandler(routePushTap)` once.
 * RootNavigator owns the NavigationContainer ref and calls
 * `attachPushNavigator(ref)` once, then `setPushSession(...)` on every auth
 * state change and `flushPendingPushTap()` on navigator ready / state change.
 *
 * Fix round (#304 audits, Sol B2/B3/C2, Opus C3):
 *  - Delivery is gated on an EXPLICIT app-ready session set by RootNavigator
 *    (`{ kind: 'app', role }`), not on a list of auth route names. While the
 *    session is bootstrapping or in onboarding (lean questions, Day-1, coach
 *    wizard, Day-1 win) a tap is held, never consumed into a navigator that
 *    does not own the destination.
 *  - A held tap is bound to the user it arrived for. Sign-out drops it; a
 *    tap that arrives while signed out is dropped, not held (so a late
 *    `getLastNotificationResponseAsync` cannot replay into the next account);
 *    a session for a different user id drops it.
 *  - Destinations are an allow-listed, role-aware table of real nested
 *    routes (client tab stacks, coach ClientsStack / SettingsStack /
 *    CommunityStack). Flag-gated routes resolve only when their flag is on.
 *    Unknown names land on the role's notification center rather than a
 *    blind root navigate.
 *  - Params are decoded to a bounded string map; the delivered-id dedupe set
 *    is bounded.
 */
import { CommonActions, type NavigationAction } from '@react-navigation/native';
import { featureFlags } from '../config/featureFlags';
import { creditPacksHidden } from '../config/purchaseSurfaces';
import { incomingLinkPath, isPublicLinkPath, publicSpaceToken, resolveAppLink, UUID } from '../navigation/incomingLinks';
import { chatTarget, openTarget } from '../navigation/coachInbox';
import { refreshMealPlanToday } from './mealPlanRefresh';
import { refreshDmReads } from './dmRefresh';
import { refreshDrafts } from './draftsRefresh';

export interface PushNavigator {
  isReady(): boolean;
  navigate(name: string, params?: object): void;
  /** The container ref's dispatch: openTarget's RESET of the Messages stack (COACH-ROW-CHAT). */
  dispatch?(action: NavigationAction): void;
  getRootState():
    | { key?: string; routeNames?: readonly string[]; routes?: readonly { name: string; state?: { routes?: readonly { name: string }[] } }[] }
    | undefined;
}

/** Open work a root link never closes: its tab opens as the client left it (NAV-FIX C1). */
const KEEP_OPEN = new Set(['ActiveWorkout', 'RoutineBuilder', 'WorkoutHistoryEdit']);

function holdsOpenWork(nav: PushNavigator, root: string): boolean {
  const tab = nav.getRootState()?.routes?.find((r) => r.name === root);
  return !!tab?.state?.routes?.some((r) => KEEP_OPEN.has(r.name));
}

export type PushRole = 'student' | 'coach';

/**
 * - `unknown`: bootstrap has not resolved yet (cold start). Taps are held.
 * - `signedOut`: auth stack. Taps are dropped.
 * - `onboarding`: signed in, but the app navigator is not mounted yet. Held.
 * - `app`: the client or coach app navigator is mounted. Taps are delivered.
 */
export type PushSession =
  | { kind: 'unknown' }
  | { kind: 'signedOut' }
  | { kind: 'onboarding'; userId: string | null }
  | { kind: 'app'; userId: string | null; role: PushRole };

/** A resolved destination: root route, optional nested screen. */
interface Target {
  root: string;
  screen?: string;
  /**
   * false keeps the nested stack's root under the target (a Settings stack
   * opened by a push still reaches Settings, sign out and account deletion).
   */
  initial?: false;
  /** true when `screen` is its stack's root: back to the open one, never a second copy (LO-773 N4). */
  pop?: true;
  /** Fixed params for a root-only target (merged over the push's own). */
  params?: Record<string, string>;
  /** The stack routes set under `screen`, so Back walks them (TIMELINE: Timeline over Progress). */
  beneath?: string[];
  /** Runs once the navigation is sent (RENEWAL-M: open the renewal pop-up over Home). */
  after?: () => void;
}

type Resolver = () => Target | null;

let planRenewalTap: (() => void) | null = null;
let planRenewalTapWaiting = false;
const tapPlanRenewal = () => (planRenewalTap ? planRenewalTap() : void (planRenewalTapWaiting = true));
/** RENEWAL-M: Home's renewal host hears a delivered plan_renewal tap (one delivered before Home mounts waits for it). */
export function onPlanRenewalTap(listener: () => void): () => void {
  planRenewalTap = listener;
  if (planRenewalTapWaiting) { planRenewalTapWaiting = false; listener(); }
  return () => { if (planRenewalTap === listener) planRenewalTap = null; };
}

let messageTap: (() => void) | null = null;
let messageTapWaiting = false;
/**
 * A delivered tap on a new message, however it came (deliverTarget): the client's chat in front hears it and shows that
 * message. With no chat in front it waits for the one the tap brings there. A coach's goes through the inbox: not told.
 */
export function onMessageTap(listener: () => void): () => void {
  messageTap = listener;
  if (messageTapWaiting) { messageTapWaiting = false; listener(); }
  return () => { if (messageTap === listener) messageTap = null; };
}

/** Client (student) destinations. Root = ClientNavigator tab names. */
export const CLIENT_PUSH_ROUTES: Record<string, Resolver> = {
  Messages: () => ({ root: 'Home', screen: 'Messages' }),
  NotificationCenter: () => ({ root: 'Home', screen: 'NotificationCenter' }),
  // RENEWAL-M: pushNotifications maps a plan_renewal push here; Home, then the renewal pop-up over it.
  PlanRenewal: () => ({ root: 'Home', screen: 'HomeMain', pop: true, after: tapPlanRenewal }),
  // Legacy name: the Home stack's Notifications stub resolves to the center.
  Notifications: () => ({ root: 'Home', screen: 'NotificationCenter' }),
  Habits: () => ({ root: 'Home', screen: 'Habits' }),
  // TIMELINE (#TIMELINE-DOOR op 1): the Style C Timeline opens over Progress, its door; off, over You.
  Timeline: () =>
    featureFlags.clientTimelineV2
      ? { root: 'MoreTab', screen: 'Timeline', beneath: ['MoreIndex', 'Progress'] }
      : { root: 'MoreTab', screen: 'Timeline', initial: false },
  MoreIndex: () => ({ root: 'MoreTab', screen: 'MoreIndex', pop: true }),
  // Legacy Guidance notifications open Roman when available, otherwise You.
  AIGuide: () => ({
    root: 'MoreTab', screen: featureFlags.romanChat ? 'RomanChat' : 'MoreIndex', initial: false,
  }),
  Membership: () => ({ root: 'MoreTab', screen: 'Membership', initial: false }),
  Deliverables: () => ({ root: 'MoreTab', screen: 'Deliverables', initial: false }),
  UpdateCard: () => ({ root: 'MoreTab', screen: 'UpdateCard', initial: false }),
  WorkoutMain: () => ({ root: 'WorkoutTab', screen: 'WorkoutMain', pop: true }),
  // RECIPES-FOOD-M: Food's first page, and over it the pages that moved there from You.
  Log: () => ({ root: 'Log', screen: 'FoodDay', pop: true }),
  Kitchen: () => ({ root: 'Log', screen: 'Kitchen', initial: false, pop: true }),
  Recipes: () => ({ root: 'Log', screen: 'Recipes', initial: false, pop: true }),
  PrepGuide: () => ({ root: 'Log', screen: 'PrepGuide', initial: false, pop: true }),
  // S-SCHED destination for the existing actionScreen/actionParams format.
  // Backend booking delivery must supply this format before launch; registering
  // a destination does not establish an end-to-end notification transport.
  // Flag off: the tab does not exist, so land on the notification center.
  CalendarSession: () =>
    featureFlags.clientCalendar
      ? { root: 'CalendarTab', screen: 'CalendarSession', initial: false }
      : { root: 'Home', screen: 'NotificationCenter' },
  CommunityEventDetail: () =>
    featureFlags.communityTab && featureFlags.communityEvents
      ? { root: 'CommunityTab', screen: 'CommunityEventDetail', initial: false }
      : null,
  // AUDIT-09-125: a community push (kind community_*) opens the Community tab.
  Community: () => (featureFlags.communityTab ? { root: 'CommunityTab' } : null),
};

/** Coach destinations. Root = CoachNavigator tab names. */
export const COACH_PUSH_ROUTES: Record<string, Resolver> = {
  // COACH-CHAT-BACK: with the six tabs Messages is a stack; a message push opens its inbox, not a chat left open there.
  Messages: () => (featureFlags.coachTabsV2 ? { root: 'Messages', screen: 'MessagesInbox', pop: true } : { root: 'Messages' }),
  NotificationCenter: () => ({ root: 'ClientsStack', screen: 'NotificationCenter' }),
  Notifications: () => ({ root: 'ClientsStack', screen: 'NotificationCenter' }),
  NotificationPreferences: () => ({ root: 'ClientsStack', screen: 'NotificationPreferences' }),
  // S-SCHED: coach booking pushes open the booking inbox.
  // COACHTABS: with the six tabs the booking inbox is the Calendar tab's root.
  CoachBookingInbox: () =>
    featureFlags.coachTabsV2
      ? { root: 'CalendarStack', screen: 'CoachBookingInbox', pop: true }
      : { root: 'ClientsStack', screen: 'CoachBookingInbox' },
  // B-R1F: a Roman safety alert push or inbox row sent before 57d opens
  // Command Center > Actions.
  CoachActionQueue: () => ({ root: 'CommandCenter', params: { tab: 'action-queue' } }),
  // Owner 57d: a Roman safety alert push or inbox row opens that alert
  // ({ alertId }), Clients list kept beneath. The screen itself falls back to
  // Command Center > Actions when the alert can't be read.
  CoachSafetyAlert: () => ({ root: 'ClientsStack', screen: 'CoachSafetyAlert', initial: false }),
  // Owner 61a (backend b#943): the flagged-client join alert opens that
  // client's consultation answers ({ clientId }), Clients list kept beneath.
  ClientConsultation: () => ({ root: 'ClientsStack', screen: 'ClientConsultation', initial: false }),
  // The daily brief push (backend coach-brief.scheduler actionScreen).
  CoachBrief: () =>
    featureFlags.coachBrief
      ? { root: 'SettingsStack', screen: 'CoachBrief', initial: false }
      : null,
  // Digital AI credit top-ups are not purchasable in store builds without the
  // US link: a budget push lands on Settings, never on the checkout route
  // (whose gated wrapper would only say the packs are not sold here).
  CreditPackCheckout: () =>
    creditPacksHidden()
      ? { root: 'SettingsStack', screen: 'SettingsHome', pop: true }
      : { root: 'SettingsStack', screen: 'CreditPackCheckout', initial: false },
  CommunityEventDetail: () =>
    featureFlags.coachCommunity && featureFlags.communityEvents
      ? { root: 'CommunityStack', screen: 'CoachCommunityEvents', initial: false }
      : null,
  CoachCommunityEvents: () =>
    featureFlags.coachCommunity && featureFlags.communityEvents
      ? { root: 'CommunityStack', screen: 'CoachCommunityEvents', initial: false }
      : null,
  // COACH-OLD-PAGES-M: the coach's old list of cohorts is gone; a notice that still names it opens the one community page.
  CoachCommunityCohorts: () => (featureFlags.coachCommunity ? { root: 'CommunityStack', screen: 'CoachCommunityHome', pop: true } : null),
  // COACH-OLD-ROSTER-M: the old list of a space's members is Who has access now, for the same space.
  CoachSpaceMembers: () => (featureFlags.coachCommunity ? { root: 'CommunityStack', screen: 'CoachSpaceAccess', initial: false } : null),
};

/** The root route each role's navigator always mounts (readiness anchor). */
const ROLE_ANCHOR: Record<PushRole, string> = { student: 'Home', coach: 'ClientsStack' };
const ROLE_ROUTES: Record<PushRole, Record<string, Resolver>> = {
  student: CLIENT_PUSH_ROUTES,
  coach: COACH_PUSH_ROUTES,
};

export const MAX_SEEN_IDS = 200;
const MAX_PARAMS = 8;
const PARAM_KEY = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const MAX_PARAM_VALUE = 200;
const SCREEN_NAME = /^[A-Za-z][A-Za-z0-9]{0,63}$/;

interface PendingTap {
  screen: string;
  params?: Record<string, string>;
  path?: string;
  waitForSignIn?: boolean;
  /** The signed-in user the tap belongs to; null while bootstrap is unknown. */
  ownerUserId: string | null;
  /** PUBLIC-SPACE-JOIN-M: a stranger's Join at p4, held with its link to sign-in and spent with it (memory only). */
  join?: true;
}

let navigator: PushNavigator | null = null;
let pending: PendingTap | null = null;
let session: PushSession = { kind: 'unknown' };
const seen = new Set<string>();

/** Runtime decoder for untrusted push params: string values only, bounded. */
export function decodePushParams(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= MAX_PARAMS) break;
    if (!PARAM_KEY.test(k)) continue;
    if (typeof v === 'string' && v.length <= MAX_PARAM_VALUE) {
      out[k] = v;
      n += 1;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = String(v);
      n += 1;
    }
  }
  return n > 0 ? out : undefined;
}

function rememberId(id: string): void {
  seen.add(id);
  while (seen.size > MAX_SEEN_IDS) {
    const oldest = seen.values().next().value;
    if (oldest === undefined) break;
    seen.delete(oldest);
  }
}

function sessionUserId(s: PushSession): string | null {
  return s.kind === 'app' || s.kind === 'onboarding' ? s.userId : null;
}

/**
 * Map RootNavigator's auth state to a push session. Only the mounted client
 * (`student`, `package_prompt`) or coach (`coach`) navigator may receive a
 * tap; every onboarding root (LeanQ1-6, Day-1, CoachWizardStep1-6, Day-1 win)
 * holds it.
 */
export function pushSessionFor(authState: string, userId: string | null | undefined): PushSession {
  const uid = typeof userId === 'string' && userId ? userId : null;
  switch (authState) {
    case 'loading':
      return { kind: 'unknown' };
    case 'unauthenticated':
      return { kind: 'signedOut' };
    case 'student':
    case 'package_prompt':
      return { kind: 'app', userId: uid, role: 'student' };
    case 'coach':
      return { kind: 'app', userId: uid, role: 'coach' };
    default:
      return { kind: 'onboarding', userId: uid };
  }
}

export function attachPushNavigator(nav: PushNavigator): () => void {
  navigator = nav;
  return () => {
    if (navigator === nav) navigator = null;
  };
}

/**
 * RootNavigator reports every auth transition here. Sign-out drops a held
 * tap; a different signed-in user drops it; a tap held during bootstrap is
 * bound to the first signed-in user.
 */
export function setPushSession(next: PushSession): void {
  session = next;
  if (next.kind === 'signedOut') messageTapWaiting = false;
  if (!pending) return;
  if (next.kind === 'signedOut' && !pending.waitForSignIn) {
    pending = null;
    return;
  }
  if (next.kind === 'unknown' || next.kind === 'signedOut') return;
  const uid = next.userId;
  if (pending.ownerUserId === null) {
    pending.ownerUserId = uid;
  } else if (uid !== null && uid !== pending.ownerUserId) {
    pending = null;
    return;
  }
  if (uid !== null) pending.waitForSignIn = false;
  flushPendingPushTap();
}

export function routePushTap(
  actionScreen?: string,
  actionParams?: unknown,
  notificationId?: string,
  deepLink?: string,
): void {
  if (deepLink !== undefined) {
    const path = incomingLinkPath(deepLink);
    if (path === null) return;
    // Specific action screens (safety alerts, bookings) retain their richer
    // params. A generic inbox fallback must not swallow a real app link.
    if (!actionScreen || actionScreen === 'NotificationCenter') {
      routeAppLink(path, false, notificationId);
      return;
    }
    // LS-938R2 B1: a space link is richer than its kind's generic Community screen: the link first, and that screen
    // when this build cannot open it (the space chat off, another role).
    if (actionScreen === 'Community' && /^community\/cohorts\//.test(path)) {
      if (session.kind === 'signedOut') return;
      if (notificationId) {
        if (seen.has(notificationId)) return;
        rememberId(notificationId);
      }
      pending = { screen: actionScreen, params: decodePushParams(actionParams), path, ownerUserId: sessionUserId(session) };
      flushPendingPushTap();
      return;
    }
  }
  if (!actionScreen || typeof actionScreen !== 'string' || !SCREEN_NAME.test(actionScreen)) return;
  if (notificationId) {
    if (seen.has(notificationId)) return;
    rememberId(notificationId);
  }
  // Signed out: drop, never hold (Opus C3). The next account must not
  // receive this tap.
  if (session.kind === 'signedOut') return;
  pending = {
    screen: actionScreen,
    params: decodePushParams(actionParams),
    ownerUserId: sessionUserId(session),
    ...coachDmLink(actionScreen, deepLink, sessionUserId(session)),
  };
  flushPendingPushTap();
}

/** Shared queue for cold-start URLs, foreground opens and push URL payloads. */
export function routeAppLink(path: string, waitForSignIn = true, notificationId?: string): void {
  if (isPublicLinkPath(path)) return;
  if (!waitForSignIn && session.kind === 'signedOut') return;
  if (notificationId) {
    if (seen.has(notificationId)) return;
    rememberId(notificationId);
  }
  pending = {
    screen: waitForSignIn ? '' : 'NotificationCenter', path, ownerUserId: sessionUserId(session),
    waitForSignIn: waitForSignIn && (session.kind === 'unknown' || session.kind === 'signedOut'),
  };
  flushPendingPushTap();
}

/** Resolve a destination for a role. Unknown or unavailable → notification center. */
export function resolvePushTarget(role: PushRole, screen: string): Target {
  const routes = ROLE_ROUTES[role];
  const resolver = Object.prototype.hasOwnProperty.call(routes, screen) ? routes[screen] : undefined;
  const t = resolver ? resolver() : null;
  return t ?? (routes.NotificationCenter() as Target);
}

/**
 * REFINE-966 (B1, read only): where a tap on this push would land now, for the role whose navigator is the mounted
 * root (its ROLE_ANCHOR, as flushPendingPushTap checks it): the route it opens and the params it passes, following
 * routePushTap's link rule, flushPendingPushTap and deliver without routing (no navigate, hold, dedupe or after()).
 * null when the tap opens nothing. A root that keeps open work (pop) still answers its screen: no exact match there.
 * MERGEUP-966: a community DM link is followed through coachDmLink, as flushPendingPushTap does (COACH-DM-CLIENT-M:
 * for either role).
 */
export function pushTapLanding(
  routeNames: readonly string[],
  actionScreen?: string,
  actionParams?: unknown,
  deepLink?: string,
): { name: string; params?: Record<string, string> } | null {
  const roles = (['student', 'coach'] as const).filter((r) => routeNames.includes(ROLE_ANCHOR[r]));
  if (roles.length !== 1) return null;
  const role: PushRole = roles[0];
  const land = (t: Target, params?: Record<string, string>) => (routeNames.includes(t.root)
    ? { name: t.screen ?? t.root, params: t.screen || !t.params ? params : { ...params, ...t.params } }
    : null);
  const onScreen = (screen: string, params?: Record<string, string>) => {
    let rest = params;
    if (screen === 'Messages' && params && 'clientId' in params && 'clientName' in params) {
      const { clientId, clientName, ...others } = params;
      const chat = chatTarget(clientId, clientName);
      if (role === 'coach' && UUID.test(clientId ?? '') && clientName?.trim() && routeNames.includes(chat.tab)) {
        return { name: chat.params.screen, params: { clientId } };
      }
      rest = Object.keys(others).length > 0 ? others : undefined;
    }
    const booked = coachSessionTarget(role, screen, params);
    if (booked && routeNames.includes(booked.root)) return land(booked, booked.params);
    const target = resolvePushTarget(role, screen);
    return land(routeNames.includes(target.root) ? target : resolvePushTarget(role, 'NotificationCenter'), rest);
  };
  if (deepLink !== undefined) {
    const path = incomingLinkPath(deepLink);
    if (path === null) return null;
    if (!actionScreen || actionScreen === 'NotificationCenter') {
      if (isPublicLinkPath(path)) return null;
      const target = resolveAppLink(path, role);
      return target ? land(target, target.params) : onScreen('NotificationCenter');
    }
  }
  if (!actionScreen || !SCREEN_NAME.test(actionScreen)) return null;
  const dm = coachDmLink(actionScreen, deepLink, sessionUserId(session));
  if (dm.path !== undefined) {
    const target = resolveAppLink(dm.path, role);
    if (target) return land(target, target.params);
  }
  return onScreen(actionScreen, decodePushParams(actionParams));
}

/** COACH-SESSION-C-M: a booking notice of a coach that names its session opens that session, as its link does; without a uuid it stays the list. */
const coachSessionTarget = (role: PushRole, screen: string, params?: Record<string, string>) =>
  (role === 'coach' && screen === 'CoachBookingInbox' && UUID.test(params?.sessionId ?? '') ? resolveAppLink(`coach/sessions/${params?.sessionId}`, role) : null);

/** Returns true when a pending tap was delivered. */
export function flushPendingPushTap(): boolean {
  if (!pending || !navigator || !navigator.isReady()) return false;
  // PUBLIC-SPACE-JOIN-M: signed out, a held public space link opens its preview over the auth stack; it stays held.
  if (session.kind === 'signedOut') return openSignedOutPreview(navigator, pending);
  if (session.kind !== 'app') return false;
  if (pending.ownerUserId !== null && session.userId !== null && pending.ownerUserId !== session.userId) {
    pending = null;
    return false;
  }
  const routeNames = navigator.getRootState()?.routeNames ?? [];
  // The role's navigator must actually be the mounted root (guards the
  // frame between an auth-state change and the navigator commit).
  if (!routeNames.includes(ROLE_ANCHOR[session.role])) return false;

  const { screen, params, path, join } = pending;
  pending = null;
  if (path !== undefined) {
    const target = resolveAppLink(path, session.role);
    // A trusted but unsupported push URL keeps its existing inbox fallback.
    // URL opens have no fallback, and untrusted origins never enter the queue.
    if (!target) return screen ? deliver(navigator, session.role, routeNames, screen, params) : false;
    if (!routeNames.includes(target.root)) return false;
    // MEAL-PLAN-REFRESH-M: at delivery, after a cold start's cache restore, so the plan the tap opens is read anew.
    if (target.screen === 'ClientDailyMealPlan') refreshMealPlanToday();
    // REFINE-985 B1: a DM tap re-reads the thread, which may be the one already in front (the navigate keeps that route).
    if (target.screen === 'CommunityDmThread') refreshDmReads();
    if (target.screen === 'PendingAiDrafts') refreshDrafts(); // COACH-REQUEST-PUSH-M: with the request the push told of
    return deliverTarget(navigator, target, join ? { ...target.params, join: '1' } : target.params);
  }
  // Unroutable target: dropped rather than crashing (deliver returns false).
  deliver(navigator, session.role, routeNames, screen, params);
  return true;
}

function deliver(
  nav: PushNavigator,
  role: PushRole,
  routeNames: readonly string[],
  screen: string,
  params: Record<string, string> | undefined,
): boolean {
  let rest = params;
  if (screen === 'Messages' && params && 'clientId' in params && 'clientName' in params) {
    const { clientId, clientName, ...others } = params;
    // COACH-ROW-CHAT (owner 203-D4): a coach's message naming its client (a message row, notificationsApi
    // messageChatParams) opens that client's chat as the inbox row does (chatTarget through openTarget: over the inbox,
    // Back to it, another chat open there replaced). The pair is this rule's: any other Messages target (the client's
    // Home > Messages, the coach inbox) gets the params it got before.
    if (role === 'coach' && UUID.test(clientId ?? '') && clientName?.trim()) {
      const chat = chatTarget(clientId, clientName);
      if (routeNames.includes(chat.tab)) return openChat(nav, chat);
    }
    rest = Object.keys(others).length > 0 ? others : undefined;
  }
  const booked = coachSessionTarget(role, screen, params);
  if (booked && routeNames.includes(booked.root)) return deliverTarget(nav, booked, booked.params);
  let target = resolvePushTarget(role, screen);
  if (!routeNames.includes(target.root)) {
    target = resolvePushTarget(role, 'NotificationCenter');
  }
  return deliverTarget(nav, target, rest);
}

/** openTarget over the container ref: the coach tabs are the root navigator, so its state is what openTarget walks. */
function openChat(nav: PushNavigator, chat: ReturnType<typeof chatTarget>): boolean {
  try {
    openTarget({
      navigate: (name, params) => nav.navigate(name, params),
      dispatch: (action) => nav.dispatch?.(action),
      getState: () => nav.getRootState() as ReturnType<NonNullable<Parameters<typeof openTarget>[0]['getState']>>,
    }, chat);
    return true;
  } catch {
    return false;
  }
}

/**
 * COMMUNITY-C-M: said to the tab bar itself, by its key. The client's Community tab and that tab's first page are both
 * named CommunityTab, so with the tab in front an unaddressed navigate stayed in its own stack: from Community home a
 * notice opened nothing, and from a page over it a second home slid in.
 */
function toTab(nav: PushNavigator, name: string, params: object): void {
  const tabs = nav.getRootState()?.key;
  if (tabs && nav.dispatch) nav.dispatch({ ...CommonActions.navigate(name, params), target: tabs });
  else nav.navigate(name, params);
}

function deliverTarget(nav: PushNavigator, target: Target, params?: Record<string, string>): boolean {
  try {
    if (target.pop && holdsOpenWork(nav, target.root)) {
      nav.navigate(target.root);
    } else if (target.screen && target.beneath) {
      nav.navigate(target.root, {
        state: { routes: [...target.beneath.map((name) => ({ name })), { name: target.screen, params }] },
      });
    } else if (target.screen) {
      toTab(nav, target.root, {
        screen: target.screen,
        params,
        ...(target.initial === false ? { initial: false } : {}),
        ...(target.pop ? { pop: true } : {}),
      });
    } else {
      nav.navigate(target.root, target.params ? { ...params, ...target.params } : params);
    }
    target.after?.();
    if (target.root === 'Home' && target.screen === 'Messages') {
      if (messageTap) messageTap();
      else messageTapWaiting = true;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * S-SCHED-2: route a notification-center tap through the same role-aware,
 * allow-listed table as a push tap (e.g. a client booking row opens
 * Calendar > session, a coach row opens the booking inbox). Returns false
 * when the app navigator is not ready or the screen name is not routable, so
 * the caller can fall back. Never holds or replays the tap.
 */
export function routeInAppNotification(actionScreen: string | undefined, actionParams?: unknown): boolean {
  if (!actionScreen || typeof actionScreen !== 'string' || !SCREEN_NAME.test(actionScreen)) return false;
  if (session.kind !== 'app' || !navigator || !navigator.isReady()) return false;
  const routeNames = navigator.getRootState()?.routeNames ?? [];
  if (!routeNames.includes(ROLE_ANCHOR[session.role])) return false;
  return deliver(navigator, session.role, routeNames, actionScreen, decodePushParams(actionParams));
}

/** PUBLIC-SPACE-JOIN-M: the held link the auth stack's preview was opened for, so each is opened once. */
let shownPreview: PendingTap | null = null;

/** Signed out: the held s/<token> link's preview over the auth stack (never one held with its Join: p4 is open). */
function openSignedOutPreview(nav: PushNavigator, held: PendingTap): boolean {
  const token = held.path !== undefined && !held.join ? publicSpaceToken(held.path) : null;
  if (token === null || held === shownPreview || !nav.getRootState()?.routeNames?.includes('PublicSpacePreview')) return false;
  shownPreview = held;
  nav.navigate('PublicSpacePreview', { token });
  return false;
}

/**
 * PUBLIC-SPACE-JOIN-M (p4, S2_p4_join): a stranger's Create account or Sign in holds the link with its Join until
 * sign-in. It is the held tap itself, so it reaches only the account it is held for (setPushSession) and sign-out
 * drops it; an external link can never carry a Join.
 */
export function holdPublicSpaceJoin(token: string): void {
  if (session.kind === 'app') return;
  pending = { screen: '', path: `s/${encodeURIComponent(token)}`, ownerUserId: sessionUserId(session), waitForSignIn: true, join: true };
}

/**
 * FIX-1072-1 (F2): the stranger left p4's straight path another way (p4 or the signed-out preview removed, or p4 shown
 * again after sign-up or sign-in was left): drop this link's held Join, and nothing else (clearPendingPushTap drops any).
 */
export function dropPublicSpaceJoin(token: string): void {
  if (pending?.join && pending.path === `s/${encodeURIComponent(token)}`) pending = null;
}

/** Drop a held tap (kept for callers; setPushSession signedOut does this). */
export function clearPendingPushTap(): void {
  pending = null;
}

/** Test-only reset. */
export function __resetPushTapRouterForTests(): void {
  navigator = null;
  pending = null;
  shownPreview = null;
  messageTap = null;
  messageTapWaiting = false;
  session = { kind: 'unknown' };
  seen.clear();
}

/**
 * COACH-DM-M (b#1243 CONTRACT 6763103674): a community DM row's link names the other person, tgp://community/dm/<id>.
 * Rows stored before b#1243 keep tgp://community/dms/<workspace>:<lo>:<hi>: read as the id that is not the signed-in
 * user's, and when neither is, nothing is guessed. COACH-DM-CLIENT-M: one rule for both roles; the role known at
 * delivery picks the thread (resolveAppLink: a client's Community tab, a coach's Community stack). A build whose
 * switches cannot open the thread (resolveAppLink answers null) keeps the kind's own screen.
 */
function coachDmLink(screen: string, deepLink: string | undefined, userId: string | null): Pick<PendingTap, 'path'> {
  const path = screen === 'Community' && deepLink !== undefined ? incomingLinkPath(deepLink)?.split(/[?#]/, 1)[0] : null;
  if (!path) return {};
  if (/^community\/dm\/[^/]+$/.test(path)) return { path };
  const pair = /^community\/dms\/[^/:]+:([^/:]+):([^/:]+)$/.exec(path);
  const other = pair && userId ? (pair[1] === userId ? pair[2] : pair[2] === userId ? pair[1] : null) : null;
  return other ? { path: `community/dm/${other}` } : {};
}
