import React from 'react';
import { readFileSync, readdirSync } from 'fs';
import * as path from 'path';
import { AccessibilityInfo, Alert, Linking, Platform, StyleSheet, type AlertButton } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { drawnText, reachOut } from '../testSupport/crisisCall';
import { buildPhoneLayout, phoneLayout, removePhoneLayout } from '../testSupport/phoneLayout';

const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockWindow }) }));
const mockSupport = jest.fn();
const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { post: (...a: unknown[]) => mockPost(...a), get: (...a: unknown[]) => mockGet(...a), delete: jest.fn() },
}));
const mockDisk = new Map<string, string>();
jest.mock('../storage/mmkv', () => {
  const store = {
    getString: () => undefined, getStringAsync: async (k: string) => mockDisk.get(k), getAllKeys: async () => [...mockDisk.keys()],
    set: async (k: string, v: string) => { mockDisk.set(k, v); }, delete: async (k: string) => { mockDisk.delete(k); },
  };
  return { ...jest.requireActual('../storage/mmkv'), cacheStorage: store, prefsStorage: store };
});
jest.mock('../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => 'test-token') } }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../lib/analytics', () => ({ ...jest.requireActual('../lib/analytics'), track: jest.fn(), capture: jest.fn() }));
jest.mock('../utils/logger', () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() } }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => jest.requireActual('../lib/userCache').readUserCacheSync() }));
jest.mock('../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [] }) }));
jest.mock('../components/ai/useOpenSupport', () => ({ useOpenSupport: () => mockSupport })); // Contact support is on the page
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communityChallenges: true, clientPathCopilot: true, romanChat: true, consultTilesV2: true } };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true }),
  useRoute: () => ({ params: { challengeId: 'ch-1' } }),
  useFocusEffect: () => undefined,
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../components/SkeletonLoader', () => ({ SkeletonCard: () => null }));

import CommunityTermsGate from '../components/community/CommunityTermsGate';
import { FormerCoachSheet } from '../components/community/FormerCoach';
import SafetyMenu from '../components/community/SafetyMenu';
import JoinCoachState from '../components/coachless/JoinCoachState';
import { ReportMessageSheet } from '../components/messaging/ReportMessageSheet';
import ClientPathCopilotScreen from '../screens/client/ClientPathCopilotScreen';
import CommunityScreen from '../screens/client/CommunityScreen';
import MessagesInboxScreen from '../screens/client/MessagesInboxScreen';
import CommunityChallengeDetailScreen from '../screens/community/CommunityChallengeDetailScreen';
import CommunitySafetyScreen from '../screens/community/CommunitySafetyScreen';
import QuestionScreen from '../screens/consultation/QuestionScreen';
import { screenById } from '../lib/consultation/definitions';
import type { ScreenDef } from '../lib/consultation/types';
import { communityChallengesApi } from '../api/communityChallengesApi';
import { communityWinsApi } from '../api/communityWinsApi';
import { communitySafetyApi } from '../api/communitySafetyApi';
import { clearUserCache, setUserCache } from '../lib/userCache';
import { logger } from '../utils/logger';

/** The app's lines, pinned here on purpose: not a byte of them changes. */
const LINE = 'If you are in danger, call 911. If you are struggling emotionally, call or text 988.';
const REPORT = 'If someone is in immediate danger, call 911. To reach the 988 Suicide & Crisis Lifeline, call or text 988.';
const GUIDE = `This space is not for emergencies. ${LINE}`;
const HEALTH = 'If you ever have chest pain, trouble breathing or feel faint, call 911. If you are struggling emotionally, call or text 988.';
const REFUSED = 'This message was not posted because it appears to contain abusive or explicit language. Please rephrase it.';
const refusal = {
  isAxiosError: true, message: 'Request failed with status code 422',
  response: { status: 422, headers: {}, data: { statusCode: 422, code: 'community.content.rejected', message: REFUSED, crisis_flag: true } },
};

type View = Awaited<ReturnType<typeof render>>;
type Part = ReturnType<View['getByTestId']>;
let client: QueryClient;
const draw = (page: React.ReactElement) => render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
const press = (part: Part) => act(async () => { await fireEvent.press(part); });
const noop = () => undefined;
const signIn = (more: object) => setUserCache({ id: 'me-1', email: 'me@example.test', firstName: 'Dana', ...more } as never);
const COACHLESS = { role: 'student' };
const COACH = { role: 'coach' };

const challenge = async () => {
  await signIn({ role: 'client', coach_id: 'coach-7' });
  const v = await draw(<CommunityChallengeDetailScreen />);
  await waitFor(() => expect(v.getByTestId('community-challenge-composer-field')).toBeTruthy());
  await fireEvent.changeText(v.getByTestId('community-challenge-composer-field'), 'Leg day went well');
  await press(v.getByTestId('community-challenge-composer-send'));
  return v;
};

/** Each page, sheet and notice that draws a line, what it says, and the part that says it. */
const PLACES: [place: string, text: string, open: () => Promise<View>, line: (v: View) => Part | Promise<Part>][] = [
  ['Roman without a coach', REPORT, async () => { await signIn(COACHLESS); return draw(<JoinCoachState title="Roman" body="Words" roman />); },
    (v) => v.getByTestId('join-coach-state-crisis')],
  ['Your path without a coach', REPORT, async () => { await signIn(COACHLESS); return draw(<ClientPathCopilotScreen />); },
    (v) => v.getByTestId('copilot-coach-lock-crisis')],
  ['Messages without a coach', REPORT, async () => { await signIn(COACHLESS); return draw(<MessagesInboxScreen navigation={{ navigate: noop } as never} />); },
    (v) => v.getByTestId('inbox-crisis')],
  ['the report sheet of a chat', `Reports are not for emergencies. ${LINE}`, async () => {
    const v = await draw(<ReportMessageSheet visible messagePreview="Words" onSubmit={async () => undefined} onClose={noop} />);
    await press(v.getByLabelText('Violence or threats'));
    return v;
  }, (v) => v.getByTestId('report-emergency-note')],
  ['the health question', HEALTH, () => draw(
    <QuestionScreen screen={screenById('P8') as ScreenDef} answers={{ P1: 'yes' }} progress={null} ctx={{ firstName: 'Maya', coachName: 'Bradley', now: new Date('2026-10-01T12:00:00Z') }}
      now={new Date('2026-10-01T12:00:00Z')} escape={() => null} onAnswer={noop} onNext={noop} onBack={noop} onFinishLater={noop} />,
  ), (v) => v.getByText(HEALTH)],
  ['the community terms', `\u2022 ${GUIDE}`, async () => { await signIn(COACH); return draw(<CommunityTermsGate>{null}</CommunityTermsGate>); },
    (v) => v.findByText(`\u2022 ${GUIDE}`)],
  ['the former coach\'s sheet', GUIDE, async () => {
    const v = await draw(<FormerCoachSheet visible name="Maya" coachId="c-1" reportMessageId="m-1" onClose={noop} onBlocked={noop} />);
    await press(v.getByTestId('former-sheet-report'));
    return v;
  }, (v) => v.getByText(GUIDE)],
  ['the community report sheet', GUIDE, async () => {
    const v = await draw(<SafetyMenu targetType="post" targetId="p-1" authorUserId="other-1" authorName="Sam" viewerUserId="me-1" testID="sm" />);
    await press(v.getByTestId('sm'));
    await press(v.getByTestId('sm-report'));
    return v;
  }, (v) => v.getByTestId('sm-emergency')],
  ['Community safety', GUIDE, () => draw(<CommunitySafetyScreen />), (v) => v.findByText(GUIDE)],
  ['the challenge\'s banner', `${LINE}\n\n${REFUSED}`, challenge, (v) => v.findByText(`${LINE}\n\n${REFUSED}`)],
  ['the wins sheet', `${LINE}\n\n${REFUSED}`, async () => {
    await signIn({ role: 'client', coach_id: 'coach-7' });
    const v = await draw(<CommunityScreen />);
    await press(await v.findByTestId('wins-share'));
    await fireEvent.changeText(v.getByTestId('wins-title'), 'Week one');
    await fireEvent.changeText(v.getByTestId('wins-description'), 'Leg day went well');
    await press(v.getByTestId('wins-submit'));
    return v;
  }, (v) => v.findByTestId('wins-post-error')],
  ['the report sheet of a chat, Roman look, a send that failed', `Reports are not for emergencies. ${LINE}`, async () => {
    const v = await draw(<ReportMessageSheet visible look="roman" revealError messagePreview="Words" onSubmit={async () => { throw new Error('offline'); }} onClose={noop} />);
    await press(v.getByLabelText('Violence or threats'));
    await press(v.getByLabelText('Submit report'));
    await waitFor(() => expect(v.getByTestId('report-sheet-error')).toBeTruthy());
    return v;
  }, (v) => v.getByTestId('report-emergency-note')],
  ['the community report sheet of a coach, with the note card', GUIDE, async () => {
    const v = await draw(<SafetyMenu targetType="post" targetId="p-1" authorUserId="other-1" authorName="Sam" viewerUserId="me-1" testID="sm" context={{ name: 'Sam', detail: 'Words' } as never} onRemove={async () => undefined} />);
    await press(v.getByTestId('sm'));
    await press(v.getByTestId('sm-report'));
    return v;
  }, (v) => v.getByTestId('sm-emergency')],
];

let now = Date.now();
let openURL: jest.SpyInstance;
beforeAll(buildPhoneLayout, 300000);
afterAll(removePhoneLayout);
beforeEach(() => {
  jest.clearAllMocks();
  mockDisk.clear();
  now += 60_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  mockGet.mockReset().mockRejectedValue(new Error('offline'));
  mockPost.mockReset().mockRejectedValue(refusal);
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(communitySafetyApi, 'getSafetyInfo').mockResolvedValue({ contact_email: 'a@example.test', report_reasons: [], guidelines: ['Be kind', GUIDE], response_commitment: 'Soon.' } as never);
  jest.spyOn(communitySafetyApi, 'listBlocks').mockResolvedValue([{ user_id: 'b-1', name: 'Alex' }] as never);
  jest.spyOn(communitySafetyApi, 'listNotices').mockResolvedValue({ notices: [{ id: 'n-1', action: 'warn', message: 'Words', read: true, created_at: '2026-11-10T12:00:00.000Z' }], unread_count: 0 } as never);
  jest.spyOn(communityWinsApi, 'getFeed').mockResolvedValue([{ id: 'w-1', userId: 'other-1', displayName: 'Sam', title: 'A win', description: 'Words', createdAt: '2026-11-10T12:00:00.000Z' }] as never);
  jest.spyOn(communityChallengesApi, 'listComments').mockResolvedValue({ comments: [{ id: 'c-1', challenge_id: 'ch-1', author_user_id: 'other-1', body: 'Go on', created_at: '2026-11-10T12:00:00.000Z' }], next_cursor: null } as never);
  jest.spyOn(communityChallengesApi, 'getLeaderboard').mockResolvedValue({ available: true, opted_in: true, rows: [{ user_id: 'other-1', rank: 1, progress_value: 30, is_self: false }], next_cursor: 'more' } as never);
  jest.spyOn(communityChallengesApi, 'getChallenge').mockResolvedValue({
    challenge: {
      id: 'ch-1', workspace_id: 'w-1', cohort_id: 'co-1', created_by_user_id: 'coach-7', title: 'March step challenge', description: 'Walk.',
      status: 'active', starts_at: null, ends_at: null, metric_key: 'steps', target_value: 100, unit: 'steps', leaderboard_enabled: true,
      created_at: '2026-11-10T12:00:00.000Z', updated_at: '2026-11-10T12:00:00.000Z', archived: false,
    },
    participation: {
      challenge_id: 'ch-1', user_id: 'me-1', progress_value: 25, target_value: 100, progress_fraction: 0.25, completed: false, completed_at: null,
      last_logged_at: '2026-11-10T12:00:00.000Z', leaderboard_opted_in: true,
    },
  } as never);
});
afterEach(async () => {
  jest.restoreAllMocks();
  await clearUserCache();
});

const flat = (p: any) => (StyleSheet.flatten(p.props.style) ?? {}) as Record<string, any>;
const name = (p: any) => String(p.props.testID ?? p.props.accessibilityLabel ?? p.type);

describe('richer pages: anything that can lie over the line, wider than the builder\'s rule', () => {
  it.each(PLACES)('%s', async (place, text, open, find) => {
    const v = await open();
    const line: any = await find(v);
    expect(drawnText(line)).toBe(text);
    const seen = { later: 0, press: [] as string[] };
    const over: string[] = [], inARoll: string[] = [], before: string[] = [], tight: string[] = [];
    const odd = (p: any) => {
      const st = flat(p);
      const back = Object.entries(st).filter(([k, x]) => /^(margin|top$|bottom$|left$|right$|start$|end$|inset)/.test(k) && Number(x) < 0).map(([k, x]) => `${k} ${x}`);
      const moved = (Array.isArray(st.transform) ? st.transform : []).filter((t: any) => Object.entries(t).some(([k, x]) => (/^translate/.test(k) && Number(x) !== 0) || (/^scale/.test(k) && Number(x) > 1)));
      return [p.props.hitSlop && `hitSlop ${JSON.stringify(p.props.hitSlop)}`, st.position === 'absolute' && 'absolute', ...back, moved.length && `transform ${JSON.stringify(moved)}`, st.zIndex && `zIndex ${st.zIndex}`].filter(Boolean).join(', ');
    };
    const look = (p: any, roll: boolean) => {
      if (typeof p === 'string') return;
      seen.later += 1;
      if (p.props.onClick || p.props.onResponderGrant || p.props.accessibilityRole === 'button') seen.press.push(name(p));
      const o = odd(p);
      if (o) (roll ? inARoll : over).push(`${name(p)}: ${o}`);
      p.children.forEach((c: any) => look(c, roll || p.type === 'RCTScrollView' || flat(p).overflow === 'hidden'));
    };
    const early = (p: any) => {
      if (typeof p === 'string') return;
      if (Number(flat(p).zIndex) > 0) before.push(name(p));
      p.children.forEach(early);
    };
    await waitFor(() => {
      over.length = inARoll.length = before.length = tight.length = seen.press.length = 0; seen.later = 0;
      for (let at = line; at.parent; at = at.parent) {
        const kids = at.parent.children, i = kids.indexOf(at);
        expect(i).toBeGreaterThanOrEqual(0);
        kids.slice(i + 1).forEach((c: any) => look(c, false));
        kids.slice(0, i).forEach(early);
        const st = flat(at);
        if (st.height !== undefined || (st.maxHeight !== undefined) || st.flexShrink) tight.push(`${name(at)}: ${JSON.stringify({ height: st.height, maxHeight: st.maxHeight, flexShrink: st.flexShrink })}`);
      }
      expect(over.filter((o) => o.includes('absolute') && !o.includes('hitSlop'))).toEqual([]);
    });
    console.log(`PLACE ${place} | later parts ${seen.later}, that can be pressed: ${seen.press.join(', ')} | over: ${over.join(' ; ') || 'none'} | in a roll: ${inARoll.join(' ; ') || 'none'} | before with zIndex: ${before.join(', ') || 'none'} | tight: ${tight.join(' ; ') || 'none'}`);
    expect(before).toEqual([]);
    expect(over.map((o) => o.split(':')[0])).toEqual(reachOut(line)); // the builder's rule sees all that mine sees
  });
});

/** The page as the phone lays it out; `edit` changes the style of one part. */
const copy = (p: any, edit: Record<string, object>): any => ({
  type: p.type, props: edit[p.props.testID] ? { ...p.props, style: [p.props.style, edit[p.props.testID]] } : p.props,
  children: p.children.map((c: any) => (typeof c === 'string' ? c : copy(c, edit))),
});
const partOf = (p: any, id: string): any => (typeof p === 'string' ? null : p.props.testID === id ? p : p.children.reduce((f: any, c: any) => f ?? partOf(c, id), null));
let cum: Record<string, number[]> = {};
const widths = (text: string, style: any) => (cum[`${text}${style.fontFamily}${style.fontSize}`] ??= [0, ...[...text].map((_c, i) => {
  const part = { type: 'Text', props: { style }, children: [text.slice(0, i + 1)] };
  return phoneLayout(part, 1).get(part)!.needs as number;
})]);

/** Every letter of both phrases, at five points of its box: who gets the finger, as RCTViewComponentView and TouchTargetHelper decide it. */
function touch(root: any, id: string, width: number, textSize: number) {
  const frames = phoneLayout(root, textSize, undefined, { width, height: 6000 });
  const line = partOf(root, `${id}-crisis`);
  const f = frames.get(line)!, style = flat(line), text = drawnText(line), w = widths(text, style), high = style.lineHeight * textSize;
  const rows: number[] = [0];
  for (const m of text.matchAll(/\S+/g)) { const from = rows[rows.length - 1]; if (m.index! > from && (w[m.index! + m[0].length] - w[from]) * textSize > f.width + 0.01) rows.push(m.index!); }
  expect(Math.abs(rows.length * high - f.height)).toBeLessThan(0.4);
  const at = (p: any, x: number, y: number): any => {
    const box = frames.get(p);
    if (!box) return null;
    const h = p.props.hitSlop, s = typeof h === 'number' ? { top: h, left: h, right: h, bottom: h } : { top: 0, left: 0, right: 0, bottom: 0, ...h };
    const inside = x >= box.x - s.left && x < box.x + box.width + s.right && y >= box.y - s.top && y < box.y + box.height + s.bottom;
    if (!inside && (p.type === 'RCTScrollView' || flat(p).overflow === 'hidden')) return null;
    for (const c of [...p.children].reverse()) { const hit = typeof c === 'string' ? null : at(c, x, y); if (hit) return hit; }
    return inside ? p : null;
  };
  const lost: string[] = [];
  let touched = 0;
  for (const phrase of ['call 911', 'call or text 988']) {
    const start = text.indexOf(phrase);
    expect(start).toBeGreaterThan(0);
    for (let i = start; i < start + phrase.length; i++) {
      if (text[i] === ' ') continue;
      const row = rows.filter((r) => r <= i).length - 1;
      const [l, r] = [w[i] - w[rows[row]], w[i + 1] - w[rows[row]]].map((x) => f.x + x * textSize), t = f.y + row * high;
      for (const [x, y] of [[l + 0.1, t + 0.1], [r - 0.1, t + 0.1], [(l + r) / 2, t + high / 2], [l + 0.1, t + high - 0.1], [r - 0.1, t + high - 0.1]]) {
        touched += 1;
        const hit = at(root, x, y);
        if (hit !== line) lost.push(`${width}/${textSize} "${phrase}"[${i - start}] -> ${hit ? name(hit) : 'nothing'}`);
      }
    }
  }
  return { touched, lost };
}
const WIDE = [320, 344, 360, 375, 390, 393, 402, 412, 430, 440], TEXT = [0.82, 1, 1.12, 1.3, 1.5, 2, 2.35, 3.1];

describe('each letter, to the edge of its row', () => {
  it('Your path: all letters are the line\'s own; without the 8 points they are not', async () => {
    await signIn(COACHLESS);
    const v = await draw(<ClientPathCopilotScreen />);
    const scroll = v.getByTestId('copilot-coach-lock-scroll');
    const sum = (edit: Record<string, object>) => WIDE.flatMap((wide) => TEXT.map((t) => touch(copy(scroll, edit), 'copilot-coach-lock', wide, t)))
      .reduce((a, b) => ({ touched: a.touched + b.touched, lost: [...a.lost, ...b.lost] }), { touched: 0, lost: [] as string[] });
    const nowLost = sum({}), old = sum({ 'copilot-coach-lock-support': { marginTop: 0 } }), seven = sum({ 'copilot-coach-lock-support': { marginTop: 7 } });
    console.log(`PATH now ${nowLost.touched} touched, ${nowLost.lost.length} lost | as before ${old.lost.length} lost, e.g. ${old.lost.slice(0, 2).join(' ; ')} | with 7 points ${seven.lost.length} lost`);
    expect(nowLost.lost).toEqual([]);
    expect(old.lost.length).toBeGreaterThan(0);
    expect(seven.lost.length).toBeGreaterThan(0);
  }, 240000);

  it('Your path in sight: the line never stands lower than without the 8 points, and is whole in sight wherever it was', async () => {
    await signIn(COACHLESS);
    const v = await draw(<ClientPathCopilotScreen />);
    const scroll = v.getByTestId('copilot-coach-lock-scroll');
    const bad: string[] = [];
    let wholeBefore = 0, wholeNow = 0, cases = 0, supportOut = 0;
    for (const wide of [320, 360, 375, 390, 440]) for (const t of [1, 1.3, 2, 3.1]) for (let high = 300; high <= 880; high += 20) {
      const [was, is] = [{ marginTop: 0 }, {}].map((st) => {
        const root = copy(scroll, { 'copilot-coach-lock-support': st });
        const fr = phoneLayout(root, t, undefined, { width: wide, height: high });
        const l = fr.get(partOf(root, 'copilot-coach-lock-crisis'))!, s = fr.get(partOf(root, 'copilot-coach-lock-support'))!;
        return { y: l.y, whole: l.y >= 0 && l.y + l.height <= high, support: s.y + s.height <= high };
      });
      cases += 1; wholeBefore += Number(was.whole); wholeNow += Number(is.whole); supportOut += Number(was.support && !is.support);
      if (is.y > was.y + 0.01 || (was.whole && !is.whole)) bad.push(`${wide}x${high} text ${t}: ${was.y} to ${is.y}`);
    }
    console.log(`SIGHT ${cases} cases, line whole in sight before ${wholeBefore}, now ${wholeNow}, Contact support no longer whole in sight in ${supportOut}, bad ${bad.length}`);
    expect(bad).toEqual([]);
  }, 240000);

  it('Roman without a coach in each arrangement of its page', async () => {
    const real = { ...mockWindow };
    const out: string[] = [], lost: string[] = [];
    try {
      for (const [wide, high, t] of [[390, 844, 1], [390, 844, 1.3], [360, 640, 1], [375, 667, 1.12], [360, 640, 1.3], [390, 844, 2], [320, 568, 1.3], [390, 844, 3.1]]) {
        Object.assign(mockWindow, { width: wide, height: high, fontScale: t });
        await signIn(COACHLESS);
        const v = await draw(<JoinCoachState title="Roman" body="Roman reads your plan and a coach's guidance, so he is available once you join a coach." roman />);
        const scroll = v.getByTestId('join-coach-state-scroll');
        const joinInside = !!partOf(scroll, 'join-coach-state-join');
        const got = touch(copy(scroll, {}), 'join-coach-state', wide, t);
        out.push(`${wide}x${high}@${t} join ${joinInside ? 'rolls' : 'fixed'} ${got.touched}/${got.lost.length}`);
        lost.push(...got.lost);
        await v.unmount();
      }
    } finally { Object.assign(mockWindow, real); }
    console.log(`ROMAN ${out.join(' | ')}`);
    expect(lost).toEqual([]);
  }, 240000);

  it('the two links open what they say', async () => {
    await signIn(COACHLESS);
    const v = await draw(<ClientPathCopilotScreen />);
    const links = within(v.getByTestId('copilot-coach-lock-crisis')).getAllByRole('link');
    await press(links[0]);
    expect(openURL.mock.calls).toEqual([['tel:911']]);
    await press(links[1]);
    expect((Alert.alert as jest.Mock).mock.calls.map(([, , b]) => b.map((x: any) => x.text))).toEqual([['Call 988', 'Text 988', 'Cancel']]);
    expect(mockSupport).not.toHaveBeenCalled();
    await press(v.getByTestId('copilot-coach-lock-support'));
    expect(mockSupport).toHaveBeenCalledTimes(1);
  });
});

it('LIMITS of the builder\'s rule, for the next place', () => {
  const tree = (kids: any[]) => { const root: any = { type: 'View', props: {}, parent: null, children: kids }; kids.forEach((k) => { k.parent = root; }); return root; };
  const part = (props: any) => ({ type: 'View', props, children: [], parent: null }) as any;
  const ask = (before: any[], after: any[]) => { const line = part({ testID: 'line' }); tree([...before, line, ...after]); return reachOut(line).length; };
  console.log(`LIMITS hitSlop ${ask([], [part({ hitSlop: 8 })])}, margin ${ask([], [part({ style: { marginTop: -8 } })])}, transform ${ask([], [part({ style: { transform: [{ translateY: -8 }] } })])}, earlier zIndex with a reach ${ask([part({ hitSlop: 8, style: { zIndex: 1 } })], [])}, left ${ask([], [part({ style: { left: -8 } })])}`);
});
