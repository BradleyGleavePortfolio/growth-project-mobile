import React from 'react';
import { AccessibilityInfo, Alert, Linking, Platform, StyleSheet, type AlertButton } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { drawnText } from '../testSupport/crisisCall';
import { buildPhoneLayout, fromFontFile, phoneLayout, removePhoneLayout, untold } from '../testSupport/ls1229r3Layout';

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
jest.mock('../components/ai/useOpenSupport', () => ({ useOpenSupport: () => () => undefined }));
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
jest.mock('@expo/vector-icons', () => { const { View: Box } = jest.requireActual('react-native'); return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> }; });
const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockWindow }) }));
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
  ['the report sheet of a chat, Roman look', `Reports are not for emergencies. ${LINE}`, async () => {
    const v = await draw(<ReportMessageSheet visible look="roman" messagePreview="Words" onSubmit={async () => undefined} onClose={noop} />);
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
  ['Community safety, no mail app', GUIDE, async () => {
    const v = await draw(<CommunitySafetyScreen />);
    openURL.mockRejectedValueOnce(new Error('no mail app'));
    await press(await v.findByTestId('community-safety-email'));
    await v.findByTestId('community-safety-email-fallback-copy');
    return v;
  }, (v) => v.findByText(GUIDE)],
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
];

const realOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const clock = Date.now;
let ahead = 0; // every test starts a while after the one before, so a tap is never the second of a quick two
let openURL: jest.SpyInstance;
let alert: jest.SpyInstance;
const opened = () => openURL.mock.calls.map(([url]) => url);
const buttons = (call: number) => alert.mock.calls[call][2] as AlertButton[];
const tap = (call: number, text: string) => buttons(call).find((b) => b.text === text)?.onPress?.();
const dial = () => require('../lib/crisisDial') as {
  crisisWords: (text: string) => { children: React.ReactNode; accessibilityLabel?: string };
  crisisAlert: (title: string, message: string) => void;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockDisk.clear();
  ahead += 60_000;
  jest.spyOn(Date, 'now').mockImplementation(() => clock() + ahead);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  mockGet.mockReset().mockRejectedValue(new Error('offline'));
  mockPost.mockReset().mockRejectedValue(refusal);
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(communitySafetyApi, 'getSafetyInfo').mockRejectedValue(new Error('offline'));
  jest.spyOn(communitySafetyApi, 'listBlocks').mockResolvedValue([]);
  jest.spyOn(communitySafetyApi, 'listNotices').mockResolvedValue({ notices: [], unread_count: 0 });
  jest.spyOn(communityWinsApi, 'getFeed').mockResolvedValue([]);
  jest.spyOn(communityChallengesApi, 'listComments').mockResolvedValue({ comments: [], next_cursor: null });
  jest.spyOn(communityChallengesApi, 'getLeaderboard').mockResolvedValue({ available: true, opted_in: false, rows: [], next_cursor: null });
  jest.spyOn(communityChallengesApi, 'getChallenge').mockResolvedValue({
    challenge: {
      id: 'ch-1', workspace_id: 'w-1', cohort_id: 'co-1', created_by_user_id: 'coach-7', title: 'March step challenge', description: 'Walk.',
      status: 'active', starts_at: null, ends_at: null, metric_key: 'steps', target_value: 100, unit: 'steps', leaderboard_enabled: false,
      created_at: '2026-11-10T12:00:00.000Z', updated_at: '2026-11-10T12:00:00.000Z', archived: false,
    },
    participation: {
      challenge_id: 'ch-1', user_id: 'me-1', progress_value: 25, target_value: 100, progress_fraction: 0.25, completed: false, completed_at: null,
      last_logged_at: '2026-11-10T12:00:00.000Z', leaderboard_opted_in: false,
    },
  } as never);
});
afterEach(async () => {
  setOS(realOS);
  jest.restoreAllMocks();
  await clearUserCache();
});

type Any = { type?: unknown; props: Record<string, unknown>; children: (Any | string)[]; parent?: Any | null };
type Style = Record<string, number | string | undefined>;
type Box = { x: number; y: number; width: number; height: number };
const flat = (p: Any) => (StyleSheet.flatten(p.props.style as never) ?? {}) as Style;
const kids = (p: Any) => p.children.filter((c): c is Any => typeof c !== 'string');
const slop = (p: Any) => {
  const h = p.props.hitSlop as number | { top?: number; bottom?: number; left?: number; right?: number } | undefined;
  return typeof h === 'object' && h ? { top: h.top ?? 0, bottom: h.bottom ?? 0, left: h.left ?? 0, right: h.right ?? 0 } : { top: Number(h ?? 0), bottom: Number(h ?? 0), left: Number(h ?? 0), right: Number(h ?? 0) };
};
const within2 = (f: Box, x: number, y: number, s = { top: 0, bottom: 0, left: 0, right: 0 }) => x >= f.x - s.left && x < f.x + f.width + s.right && y >= f.y - s.top && y < f.y + f.height + s.bottom;
const zOf = (p: Any) => Number(flat(p).zIndex ?? 0);
const takesPress = (p: Any) => typeof p.props.onClick === 'function' || typeof p.props.onStartShouldSetResponder === 'function';
const name = (p: Any | null) => (p ? `${String(p.type)} ${String(p.props.testID ?? p.props.accessibilityLabel ?? '')}`.trim() : 'nothing');

/** The phone's own way: the part drawn last first, its box and its reach, a cut box only inside itself. */
function finder(frames: Map<unknown, unknown>, more: (p: Any) => number = () => 0) {
  const find = (p: Any, x: number, y: number, open: boolean): Any | null => {
    const f = frames.get(p) as Box | undefined;
    if (!f || p.props.pointerEvents === 'none') return null;
    const cut = !open && (flat(p).overflow === 'hidden' || /ScrollView/.test(String(p.type)));
    if (!cut || within2(f, x, y)) {
      const order = kids(p).map((c, i) => ({ c, i })).sort((a, b) => zOf(b.c) - zOf(a.c) || b.i - a.i);
      for (const { c } of order) { const d = find(c, x, y, false); if (d) return d; }
    }
    if (p.props.pointerEvents === 'box-none') return null;
    const s = slop(p);
    return within2(f, x, y, { ...s, top: s.top + more(p) }) ? p : null;
  };
  return find;
}
const upTo = (p: Any | null, ok: (p: Any) => boolean): Any | null => { let at = p; while (at && !ok(at)) at = at.parent ?? null; return at; };

/** Where each letter of the two phrases is drawn. */
function letters(line: Any, frame: Box, size: number) {
  const style = flat(line);
  const grown = Math.min(size, Number(line.props.maxFontSizeMultiplier ?? Infinity));
  const font = fromFontFile(/_/.test(String(style.fontFamily)) ? String(style.fontFamily) : 'Inter_400Regular');
  const wide = (s: string) => [...s].reduce((sum, c) => sum + font(c) * Number(style.fontSize) + Number(style.letterSpacing ?? 0), 0) * grown;
  const high = Number(style.lineHeight ?? Number(style.fontSize) * 1.21) * grown;
  const text = drawnText(line as never);
  const rows: { from: number; to: number }[] = [];
  let at = 0;
  for (const part of text.split('\n')) {
    let row = { from: at, to: at };
    rows.push(row);
    for (const m of part.matchAll(/\S+\s*/g)) {
      const from = at + (m.index as number);
      if (row.to > row.from && wide(text.slice(row.from, from + m[0].trimEnd().length)) > frame.width + 0.01) { row = { from, to: from }; rows.push(row); }
      row.to = from + m[0].length;
    }
    at += part.length + 1;
  }
  const center = style.textAlign === 'center';
  const out: { letter: string; x: [number, number]; y: [number, number] }[] = [];
  for (const m of text.matchAll(/call 911|call or text 988/gi)) {
    for (let i = m.index as number; i < (m.index as number) + m[0].length; i += 1) {
      if (text[i] === ' ') continue;
      const n = rows.findIndex((r) => i >= r.from && i < r.to);
      const row = rows[n];
      const left = frame.x + (center ? (frame.width - wide(text.slice(row.from, row.to).trimEnd())) / 2 : 0);
      out.push({ letter: text[i], x: [left + wide(text.slice(row.from, i)), left + wide(text.slice(row.from, i + 1))], y: [frame.y + n * high, frame.y + (n + 1) * high] });
    }
  }
  return { out, bottom: frame.y + rows.length * high, wide, high };
}

const log: string[] = [];
beforeAll(buildPhoneLayout, 300000);
afterAll(() => { removePhoneLayout(); process.stderr.write(`\nLSREPORT\n${log.join('\n')}\nnot told to the engine: ${[...untold].join(' ; ')}\nEND LSREPORT\n`); });
jest.setTimeout(600_000);
const WINDOWS = [[320, 568], [360, 640], [390, 844], [440, 956]] as const;

describe.each(PLACES)('LS3 %s', (place, text, open, find) => {
  it('every letter answers for itself, from its top edge to its foot, and no press on a neighbour lands on the words', async () => {
    const bad: string[] = [];
    let missed = 0, tried = 0, beside = 0, wrongBefore = 0, wrongSeven = 0;
    const seen = new Set<string>();
    for (const [width, height] of WINDOWS) {
      for (const size of [1, 1.15, 1.3, 2, 3.1]) {
        ahead += 60_000;
        Object.assign(mockWindow, { width, height, fontScale: size });
        const v = await open();
        const line = (await find(v)) as unknown as Any;
        if (/health/.test(place)) await waitFor(() => expect(v.queryAllByTestId('consult-settling', { includeHiddenElements: true })).toEqual([]));
        const say = `${place} ${width}x${height} ${size}`;
        expect(drawnText(line as never)).toBe(text);
        const root = (() => { let r = line; while (r.parent && typeof r.parent.type === 'string' && !/Modal/.test(r.parent.type)) r = r.parent; return r; })();
        const scroll = upTo(line, (p) => /ScrollView/.test(String(p.type)));
        const measure = (taken: number, count: boolean) => {
          const strip = new Map<Any, Any>();
          // `taken`: points taken out of the space over the link that reaches over its own edge
          const clone = (p: Any, parent: Any | null): Any => {
            const id = String(p.props.testID ?? '');
            const cut = taken && (id === 'copilot-coach-lock-support' || id === 'join-coach-state-help');
            const c: Any = { type: p.type, props: cut ? { ...p.props, style: { ...flat(p), marginTop: Number(flat(p).marginTop ?? 0) - taken } } : p.props, children: [], parent };
            c.children = p.children.map((k) => (typeof k === 'string' ? k : clone(k, c)));
            strip.set(p, c);
            return c;
          };
          const page = clone(root, null);
          const mine = strip.get(line) as Any;
          const frames = phoneLayout(page as never, size, undefined, { width, height }) as Map<unknown, unknown>;
          const frame = frames.get(mine) as Box;
          const top = scroll ? (strip.get(scroll) as Any) : page;
          const hit = finder(frames);
          const { out, bottom } = letters(mine, frame, size);
          let wrong = 0;
          if (count && Math.abs(bottom - (frame.y + frame.height)) > 0.7) bad.push(`${say}: the words end at ${bottom}, the Text at ${frame.y + frame.height}`);
          if (count && out.length !== 20) bad.push(`${say}: ${out.length} letters`);
          for (const { letter, x, y } of out) {
            for (const px of [x[0] + 0.1, (x[0] + x[1]) / 2, x[1] - 0.1]) {
              for (const py of [y[0] + 0.05, (y[0] + y[1]) / 2, y[0] + (y[1] - y[0]) * 0.8, y[1] - 0.35]) {
                const got = hit(top, px, py, true);
                if (count) tried += 1;
                if (got !== mine) { wrong += 1; if (count && bad.length < 12) bad.push(`${say}: ${letter} at ${px.toFixed(1)},${py.toFixed(1)} goes to ${name(upTo(got, takesPress))}, not to the words`); }
              }
            }
          }
          if (count) {
            // the other way: every part that takes a press, a net of points over its own box
            const all: Any[] = [];
            const walk = (p: Any) => { all.push(p); kids(p).forEach(walk); };
            walk(page);
            for (const p of all) {
              if (!takesPress(p) || p.type === 'Text') continue;
              const f = frames.get(p) as Box | undefined;
              if (!f || !f.width || !f.height) continue;
              const holds = upTo(mine, (q) => q === p) !== null;
              const same = scroll ? upTo(p, (q) => q === top) !== null : true;
              seen.add(`${String(p.props.testID ?? p.props.accessibilityLabel ?? p.type)}${holds ? ' (holds the line)' : ''}${p.props.hitSlop ? ` reach ${JSON.stringify(p.props.hitSlop)}` : ''}${same ? '' : ' (outside what rolls)'}`);
              if (holds) continue;
              if (!same) { // it stands still while the line rolls. Drawn before what rolls it never comes first; drawn after, its reach may not lie over that window
                if (all.indexOf(p) < all.indexOf(top)) continue;
                const w = frames.get(top) as Box, s = slop(p);
                const over = Math.min(f.y + f.height + s.bottom, w.y + w.height) - Math.max(f.y - s.top, w.y);
                if (over > 0.01 && Math.min(f.x + f.width, w.x + w.width) - Math.max(f.x, w.x) > 0) bad.push(`${say}: ${name(p)} reaches ${over.toFixed(1)} over what rolls (box ${JSON.stringify(f)}, window ${JSON.stringify(w)})`);
                continue;
              }
              for (let i = 0; i <= 10; i += 1) {
                for (let j = 0; j <= 10; j += 1) {
                  const got = hit(top, f.x + 0.05 + ((f.width - 0.1) * i) / 10, f.y + 0.05 + ((f.height - 0.1) * j) / 10, true);
                  beside += 1;
                  if (got === mine) { bad.push(`${say}: a press on ${name(p)} lands on the words`); i = 11; break; }
                }
              }
            }
          }
          return wrong;
        };
        missed += measure(0, true);
        if (measure(8, false) > 0) wrongBefore += 1;
        if (measure(1, false) > 0) wrongSeven += 1;
        await v.unmount();
        await clearUserCache();
      }
    }
    log.push(`${place}: touches that miss the words ${missed}; letters tried ${tried}, neighbour points ${beside}, sizes wrong with 8 points out ${wrongBefore} of 20, with 1 point out ${wrongSeven} of 20`);
    log.push(`   takes a press: ${[...seen].join(' ; ')}`);
    expect(bad).toEqual([]);
  });
});
