import { featureFlags } from '../config/featureFlags';
import { isValidPackageShareToken } from '../utils/packageShare';

/** The authority in a custom URL is a route segment, not a web host. */
export function incomingLinkPath(url: string): string | null {
  const match = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)([?#].*)?$/i.exec(url);
  if (!match || /[\s\\]/.test(url)) return null;
  const [, rawScheme, host, path, suffix = ''] = match;
  const scheme = rawScheme.toLowerCase();
  if (scheme === 'https') {
    if (host.toLowerCase() !== 'app.trygrowthproject.com') return null;
    return path.replace(/^\/+/, '') + suffix;
  }
  if (scheme !== 'tgp' && scheme !== 'com.growthproject.app') return null;
  if (/[@:%]/.test(host)) return null;
  return (host + path).replace(/^\/+/, '') + suffix;
}

/** Only the auth stack is handled by React Navigation's native receiver. */
export function isPublicLinkPath(path: string): boolean {
  return /^(?:welcome|login|auth\/callback|verified|join(?:\/[^/?#]*)?|invite\/accept\/[^/?#]+|reset-password)(?:[?#]|$)/i.test(path);
}

export interface AppLinkTarget {
  root: string;
  screen?: string;
  initial?: false;
  pop?: true;
  params?: Record<string, string>;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nested = (root: string, screen: string, params?: Record<string, string>): AppLinkTarget =>
  ({ root, screen, params, initial: false });

/**
 * LS-938R2 B1: the server's space link (tgp://community/cohorts/:id; replies and alerts add ?message=:id) opens that
 * space chat at the message, only with the space chat on.
 */
function spaceChatParams(path: string, segments: string[]): Record<string, string> | null {
  if (!featureFlags.communitySpaceChat || segments.length !== 3 || segments[0] !== 'community'
    || segments[1] !== 'cohorts' || !UUID.test(segments[2])) return null;
  const message = new URLSearchParams(path.split('?')[1]?.split('#')[0]).get('message');
  return message && UUID.test(message) ? { cohortId: segments[2], messageId: message } : { cohortId: segments[2] };
}

/**
 * PUBLIC-SPACE-JOIN-M: a coach's public space link, s/<token> (b#1285 CONTRACT 7442354208; the token is b#1271's). The
 * token as the link gives it, or null for any other path; the preview refuses a malformed one (one F10).
 */
export function publicSpaceToken(path: string): string | null {
  try {
    const segments = path.split(/[?#]/, 1)[0].replace(/\/$/, '').split('/').map(decodeURIComponent);
    return segments.length === 2 && segments[0] === 's' && segments[1] ? segments[1] : null;
  } catch {
    return null;
  }
}

/** Existing screens only; never infer a route name or role from an external URL. */
export function resolveAppLink(path: string, role: 'student' | 'coach'): AppLinkTarget | null {
  let segments: string[];
  try {
    segments = path.split(/[?#]/, 1)[0].replace(/\/$/, '').split('/').map(decodeURIComponent);
  } catch {
    return null;
  }
  const [first, id] = segments;
  const plain = segments.join('/');
  const pair = segments.length === 2;
  const uuidPair = pair && UUID.test(id);
  const space = spaceChatParams(path, segments);
  if (role === 'student') {
    if (first === 'meal-plan' && uuidPair) return nested('MoreTab', 'ClientDailyMealPlan', { assignmentId: id });
    if (first === 'workouts' && uuidPair) return nested('MoreTab', 'WorkoutAssignmentDetail', { assignmentId: id });
    // A tab's root carries pop: back to the open one, never a second copy (TRAIN-ROOT-RETURN).
    if (plain === 'workouts') return { ...nested('WorkoutTab', 'WorkoutMain'), pop: true };
    if (plain === 'home') return { ...nested('Home', 'HomeMain'), pop: true };
    if (plain === 'plan') return nested('MoreTab', 'ClientDailyMealPlan');
    if (plain === 'weight') return nested('MoreTab', 'Progress');
    if (plain === 'timeline') return nested('MoreTab', 'Timeline');
    if (plain === 'checkin/today') return nested('Home', 'Habits', { initialTab: 'checkin' });
    if (plain === 'messages' || (first === 'messages' && uuidPair)) return nested('Home', 'Messages');
    if (plain === 'billing/update' || plain === 'billing/update-card') return nested('MoreTab', 'UpdateCard');
    if (first === 'p' && pair && isValidPackageShareToken(id)) return nested('MoreTab', 'PackageCheckout', { shareToken: id });
    const query = new URLSearchParams(path.split('?')[1]?.split('#')[0]);
    if (plain === 'wearables/connected') {
      const params: Record<string, string> = {};
      for (const key of ['status', 'provider', 'ticket']) {
        const value = query.get(key);
        if (value !== null && value.length <= 200) params[key] = value;
      }
      return nested('MoreTab', 'Connections', params);
    }
    if (first === 'checkout' && pair && (id === 'success' || id === 'cancel')) {
      const params: Record<string, string> = { outcome: id };
      const sessionId = query.get('session_id');
      if (sessionId && /^[A-Za-z0-9_]{1,200}$/.test(sessionId)) params.session_id = sessionId;
      return nested('MoreTab', 'CheckoutReturn', params);
    }
    if (featureFlags.clientCalendar) {
      const sessionId = first === 'sessions' && uuidPair ? id
        : segments.length === 3 && first === 'client' && id === 'sessions' && UUID.test(segments[2]) ? segments[2] : null;
      if (sessionId) return nested('CalendarTab', 'CalendarSession', { sessionId });
    }
    if (featureFlags.communityTab) {
      if (plain === 'community' || plain === 'community/home') return { root: 'CommunityTab' };
      // PUBLIC-SPACE-JOIN-M: a public space link opens its preview (memory only); for a coach, see below.
      if (first === 's' && pair && id) return nested('CommunityTab', 'PublicSpacePreview', { token: id });
      if (space) return nested('CommunityTab', 'CommunitySpaceChat', space);
      if (segments.length === 3 && first === 'community' && UUID.test(segments[2])) {
        if (id === 'thread') return nested('CommunityTab', 'CommunityThread', { postId: segments[2] });
        if (id === 'dm') return nested('CommunityTab', 'CommunityDmThread', { recipientId: segments[2] });
      }
    }
    return null;
  }
  // COACH-DM-M (b#1243 CONTRACT 6763103674): a coach's DM link names the client; their thread in the coach Community stack.
  if (first === 'community' && id === 'dm' && segments.length === 3 && UUID.test(segments[2]) && featureFlags.coachCommunity &&
      featureFlags.communityDm) {
    return nested('CommunityStack', 'CommunityDmThread', { recipientId: segments[2] });
  }
  if (plain === 'messages' || (first === 'messages' && uuidPair)) {
    return featureFlags.coachTabsV2 ? { root: 'Messages', screen: 'MessagesInbox', pop: true } : { root: 'Messages' };
  }
  if (space && featureFlags.coachCommunity) return nested('CommunityStack', 'CommunitySpaceChat', space);
  // FIX-1104-1: a public space link opens a coach's Community as they left it (its token is not used), or their Home
  // without that tab. An invite link opens their own codes, over whatever is open in Clients (RootNavigator asks).
  if (first === 's' && pair && id) return { root: featureFlags.coachCommunity ? 'CommunityStack' : 'CommandCenter' };
  if (first !== 'coach') return null;
  if (plain === 'coach/invite-codes') return nested('ClientsStack', 'InviteCodes');
  if (id === 'clients' && UUID.test(segments[2] ?? '') &&
      (segments.length === 3 || (segments.length === 4 && segments[3] === 'checkins'))) {
    return nested('ClientsStack', 'ClientDetail', { clientId: segments[2], clientName: '' });
  }
  if (id === 'sessions' && segments.length === 3 && UUID.test(segments[2])) {
    // COACH-SESSION-C-M: the page of that session, over the Calendar. A page left open there stays beneath it.
    return nested(featureFlags.coachTabsV2 ? 'CalendarStack' : 'ClientsStack', 'CoachSession', { sessionId: segments[2] });
  }
  if (plain === 'coach/brief/today' && featureFlags.coachBrief) return nested('SettingsStack', 'CoachBrief');
  if (plain === 'coach/alerts') return { root: 'CommandCenter', params: { tab: 'action-queue' } };
  // COACH-REQUEST-PUSH-M: a client's request waits for a yes among Roman's drafts.
  if (plain === 'coach/roman-drafts') return nested('ClientsStack', 'PendingAiDrafts');
  // PAYOUT-ALERT-LINK-M (b#1304 LO C2): the server's coach money alert links open the Money screen each belongs to.
  if (plain === 'coach/billing/transfers' || plain === 'coach/money') return coachMoneyTarget('CoachMoney');
  if (plain === 'coach/billing/refunds') return coachMoneyTarget('CoachMoneyCharges', { filter: 'refunded' });
  if (plain === 'coach/billing/disputes') return coachMoneyTarget('CoachMoneyCharges', { filter: 'disputed' });
  // The charge page's id is the purchase id (GET /v1/coach/money/charges/:id; another coach's is a 404).
  if (id === 'purchases' && segments.length === 3 && UUID.test(segments[2])) {
    return coachMoneyTarget('CoachMoneyCharge', { chargeId: segments[2] });
  }
  return null;
}

/**
 * PAYOUT-ALERT-LINK-M: a coach Money screen. With the six tabs it is in the Money tab, whose root is Money (a tap
 * returns to the open one; a screen over it keeps Money beneath); off, in the Settings stack over its root.
 */
function coachMoneyTarget(screen: string, params?: Record<string, string>): AppLinkTarget {
  if (!featureFlags.coachTabsV2) return nested('SettingsStack', screen, params);
  return screen === 'CoachMoney' ? { root: 'MoneyStack', screen, pop: true } : nested('MoneyStack', screen, params);
}
