/**
 * ANDROID-LINKS-M: which links Android gives to the app (app.json android.intentFilters).
 *
 * Android pools the schemes, hosts and paths of one filter, and it verifies a web domain only for a filter whose
 * schemes are all web schemes (IntentFilter.handlesWebUris(true); DomainVerificationCollector lists the rule). One
 * filter with both tgp and https rows is never verified, so from Android 12 its web links open the browser.
 */
import fs from 'fs';
import path from 'path';
import { incomingLinkPath, isPublicLinkPath, publicSpaceToken, resolveAppLink } from '../incomingLinks';

jest.mock('../../config/featureFlags', () => ({ featureFlags: { communityTab: true, coachCommunity: true } }));

type Row = { scheme: string; host: string; pathPrefix?: string };
type Filter = { action: string; autoVerify?: boolean; category: string[]; data: Row[] };

const WEB = 'https://app.trygrowthproject.com';
const filters: Filter[] = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../app.json'), 'utf8')).expo.android
  .intentFilters;
const isWebRow = (row: Row) => row.scheme === 'https' || row.scheme === 'http';

/**
 * The paths iPhone gives to the app, from the server's apple-app-site-association: growth-project-backend
 * src/invite-landing/well-known.controller.ts (`paths`). Change both together.
 */
const IPHONE_PATHS = ['/join/*', '/invite/*', '/s/*', '/billing/update-card'];
const iphoneTakes = (link: string) => {
  const linkPath = new URL(link).pathname;
  return IPHONE_PATHS.some((p) => (p.endsWith('*') ? linkPath.startsWith(p.slice(0, -1)) : linkPath === p));
};

/** Android's match for these rows (IntentFilter.matchData): the scheme, the host and the path are each looked up alone. */
function takes(filter: Filter, link: string): boolean {
  const [, scheme, host, linkPath] = /^([^:]+):\/\/([^/?#]*)([^?#]*)/.exec(link) as RegExpExecArray;
  const prefixes = filter.data.flatMap((row) => row.pathPrefix ?? []);
  return filter.data.some((row) => row.scheme === scheme) && filter.data.some((row) => row.host === host)
    && (prefixes.length === 0 || prefixes.some((prefix) => linkPath.startsWith(prefix)));
}
const androidTakes = (link: string) => filters.some((filter) => takes(filter, link));

/** The app has a screen for the link, signed out or as a client. */
function appOpens(link: string): boolean {
  const linkPath = incomingLinkPath(link);
  return linkPath !== null && (isPublicLinkPath(linkPath) || resolveAppLink(linkPath, 'student') !== null);
}

const SIGN_IN_SIDE = 'the sign-in side'; // signed in: RootNavigator keeps an invite code, or signs out for an accept link
const AFTER_SIGN_IN = 'held until sign-in';
type Who = 'signed out' | 'client' | 'coach';
/** What answers the link for each person. A coach's invite link is asked for as coach/invite-codes (RootNavigator). */
function opensFor(link: string, who: Who): string | null {
  const linkPath = incomingLinkPath(link) as string;
  const asked = who === 'coach' ? linkPath.replace(/^join\/.+/, 'coach/invite-codes') : linkPath;
  if (isPublicLinkPath(asked)) return SIGN_IN_SIDE;
  if (who === 'signed out') return publicSpaceToken(asked) ? 'PublicSpacePreview' : AFTER_SIGN_IN;
  const target = resolveAppLink(asked, who === 'coach' ? 'coach' : 'student');
  return target && (target.screen ?? target.root);
}

it('no filter mixes web and app schemes', () => {
  expect(filters.filter((filter) => filter.data.some(isWebRow) && !filter.data.every(isWebRow))).toEqual([]);
});

it('asks Android to verify the web filter, and no app filter', () => {
  expect(filters.map(({ action, autoVerify = false, category, data }) => (
    { web: data.every(isWebRow), action, autoVerify, category: [...category].sort() }
  ))).toEqual([
    { web: false, action: 'VIEW', autoVerify: false, category: ['BROWSABLE', 'DEFAULT'] },
    { web: true, action: 'VIEW', autoVerify: true, category: ['BROWSABLE', 'DEFAULT'] },
  ]);
});

/** One row per iPhone path. /invite/* is narrower here: the app has a screen only for /invite/accept/<token>. */
const WEB_ROWS: Record<string, { pathPrefix: string; link: string; opens: Record<Who, string | null> }> = {
  '/join/*': {
    pathPrefix: '/join', link: `${WEB}/join/GP-A1B2C3`,
    opens: { 'signed out': SIGN_IN_SIDE, client: SIGN_IN_SIDE, coach: 'InviteCodes' },
  },
  '/invite/*': {
    pathPrefix: '/invite/accept', link: `${WEB}/invite/accept/tok_1`,
    opens: { 'signed out': SIGN_IN_SIDE, client: SIGN_IN_SIDE, coach: SIGN_IN_SIDE },
  },
  '/s/*': {
    pathPrefix: '/s/', link: `${WEB}/s/tok_1`,
    opens: { 'signed out': 'PublicSpacePreview', client: 'PublicSpacePreview', coach: 'CommunityStack' },
  },
  '/billing/update-card': {
    pathPrefix: '/billing/update-card', link: `${WEB}/billing/update-card?from=email`,
    opens: { 'signed out': AFTER_SIGN_IN, client: 'UpdateCard', coach: null }, // only a client is sent it
  },
};

it('the web rows are the iPhone paths, one row each and nothing else', () => {
  expect(Object.keys(WEB_ROWS)).toEqual(IPHONE_PATHS);
  const rows = filters.flatMap((filter) => filter.data).filter(isWebRow);
  expect(rows.map((row) => row.pathPrefix).sort()).toEqual(Object.values(WEB_ROWS).map((row) => row.pathPrefix).sort());
  rows.forEach((row) => expect(row).toEqual({ scheme: 'https', host: new URL(WEB).host, pathPrefix: row.pathPrefix }));
});

it.each(Object.values(WEB_ROWS))('$link goes to the app on both phones, and the app has a screen for it', ({ link }) => {
  expect({ android: androidTakes(link), iphone: iphoneTakes(link), opens: appOpens(link) })
    .toEqual({ android: true, iphone: true, opens: true });
});

it.each(Object.values(WEB_ROWS).flatMap(({ link, opens }) => (Object.keys(opens) as Who[]).map((who) => [link, who, opens[who]] as const)))(
  '%s, tried as %s, opens %s', (link, who, opens) => {
    expect(opensFor(link, who)).toBe(opens);
  },
);

it.each([
  ['a package link (the web pay page)', '/p/abc-123_DEF'],
  ['the confirm link in a web buyer\'s email', '/p/abc-123_DEF?confirmed=1'],
  ['the page after a web payment', '/p/abc-123_DEF/done?redirect_status=succeeded'],
  ['a coach landing page', '/p/coach-one/summer-plan'],
  ['a password reset (the email sends tgp://reset-password)', '/reset-password'],
  ['the credit pack result page', '/billing/success'],
  ['the web sign-up page', '/signup/GP-A1B2C3'],
  ['the email confirmed page', '/verified'],
])('%s stays on the web on both phones: %s', (_name, linkPath) => {
  expect({ android: androidTakes(WEB + linkPath), iphone: iphoneTakes(WEB + linkPath) })
    .toEqual({ android: false, iphone: false });
});

it('/invite/<code> stays on the web, where the server has a page and the app has no screen', () => {
  expect(androidTakes(`${WEB}/invite/GP-A1B2C3`)).toBe(false);
  expect(appOpens(`${WEB}/invite/GP-A1B2C3`)).toBe(false);
});

// The bare `scheme` list in app.json takes these as well (Expo writes it as its own filter); this pins the named rows.
it.each([
  'tgp://join/GP-A1B2C3',
  'tgp://invite/accept/tok_1',
  'tgp://reset-password#access_token=A&refresh_token=B&type=recovery',
  'tgp://p/abc-123_DEF',
  'tgp://billing/update-card',
  'tgp://billing/update',
  'tgp://s/tok_1',
])('%s is taken by the app filter, and the app has a screen for it', (link) => {
  expect({ android: androidTakes(link), opens: appOpens(link) }).toEqual({ android: true, opens: true });
});
