/**
 * CRISIS-LINE-CALL-M (alm-e159): wherever the app names 911 and 988, the words "call 911" and "call or text 988" can be
 * tapped, and an alert that holds the line carries the numbers as buttons. No byte of any text changes. Every page, sheet
 * and notice that draws a line is one row of PLACES, opened as the app opens it; the last block reads src, so a new place
 * without the function turns red. No call is ever made here: Linking.openURL is replaced in every test.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Linking, Platform, StyleSheet, type AlertButton } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { drawnText } from '../testSupport/crisisCall';
import { buildPhoneLayout, fromFontFile, phoneLayout, removePhoneLayout } from '../testSupport/lo1229r2Layout';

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
jest.mock('../components/ai/useOpenSupport', () => ({ useOpenSupport: () => null }));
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
const flat = (p: Any) => (StyleSheet.flatten(p.props.style as never) ?? {}) as Style;
const kids = (p: Any) => p.children.filter((c): c is Any => typeof c !== 'string');
const inset = (s: Style, side: 'Left' | 'Right' | 'Top' | 'Bottom') => {
  const axis = side === 'Left' || side === 'Right' ? 'paddingHorizontal' : 'paddingVertical';
  return Number(s[`padding${side}`] ?? s[axis] ?? s.padding ?? 0) + Number(s[`border${side}Width`] ?? s.borderWidth ?? 0);
};
/** Every letter of the two phrases, touched in its middle as drawn; what the phone finds there. */
function touch(line: Any, frame: { width: number; height: number }, size: number, os: string) {
  const style = flat(line);
  const grown = Math.min(size, Number(line.props.maxFontSizeMultiplier ?? Infinity));
  const family = /_/.test(String(style.fontFamily)) ? String(style.fontFamily) : 'Inter_400Regular';
  const font = fromFontFile(family);
  const wide = (s: string) => [...s].reduce((sum, c) => sum + font(c) * Number(style.fontSize) + Number(style.letterSpacing ?? 0), 0) * grown;
  const high = Number(style.lineHeight) * grown;
  const [left, top] = [inset(style, 'Left'), inset(style, 'Top')];
  const room = frame.width - left - inset(style, 'Right');
  const text = drawnText(line as never);
  const rows: { from: number; to: number }[] = [];
  let at = 0;
  for (const part of text.split('\n')) {
    let row = { from: at, to: at };
    rows.push(row);
    for (const m of part.matchAll(/\S+\s*/g)) {
      const from = at + (m.index as number);
      const word = m[0].trimEnd().length;
      if (row.to > row.from && wide(text.slice(row.from, from + word)) > room) { row = { from, to: from }; rows.push(row); }
      row.to = from + m[0].length;
    }
    at += part.length + 1;
  }
  const owner = (index: number): Any | null => {
    let from = 0;
    for (const child of line.children) {
      const words = typeof child === 'string' ? child : drawnText(child as never);
      if (index < from + words.length) return typeof child === 'string' ? null : child;
      from += words.length;
    }
    return null;
  };
  let tried = 0, missed = 0, wrong = 0;
  const middles: { x: number; y: number }[] = [];
  let start = 0;
  for (const child of line.children) {
    const words = typeof child === 'string' ? child : drawnText(child as never);
    if (typeof child !== 'string') {
      for (let i = start; i < start + words.length; i += 1) {
        const n = rows.findIndex((r) => i >= r.from && i < r.to);
        const row = rows[n];
        if (/\s/.test(text[i]) && text.slice(i, row.to).trim() === '') continue; // the space a row ends with is not drawn
        const x = left + wide(text.slice(row.from, i)) + wide(text[i]) / 2;
        const y = top + (n + 0.5) * high;
        if (i === start + words.length - 2) middles.push({ x, y });
        // The phone's lookup: the bare point of the finger in this Text.
        const hit = rows[Math.min(rows.length - 1, Math.floor(y / high))];
        const end = wide(text.slice(hit.from, hit.to).trimEnd());
        let found: Any | null = null;
        if (os !== 'android' || x <= end) {
          let index = hit.from;
          while (index < hit.to - 1 && wide(text.slice(hit.from, index + 1)) < x) index += 1;
          found = owner(index);
        }
        tried += 1;
        if (found === null) missed += 1; else if (found !== child) wrong += 1;
      }
    }
    start += words.length;
  }
  return { tried, missed, wrong, middles, rows: rows.length, words: Math.ceil(rows.length * high * 3) / 3 + top + inset(style, 'Bottom'), breaks: text.includes('\n') };
}
const log: string[] = [];
beforeAll(buildPhoneLayout, 300000);
afterAll(() => { removePhoneLayout(); process.stderr.write(`\nLOREPORT\n${log.join('\n')}\nEND LOREPORT\n`); });
jest.setTimeout(600_000);

describe.each(PLACES)('LO2 %s', (place, text, open, find) => {
  it.each(['ios', 'android'])('%s: finger and words, parents, the page before beside the page now, 360 to 440 wide, 100 to 310 percent', async (os) => {
    const bad: string[] = [];
    for (const width of [360, 390, 440]) {
      for (const size of [1, 1.3, 2, 3.1]) {
        ahead += 60_000;
        Object.assign(mockWindow, { width, height: 844, fontScale: size });
        setOS(os);
        const v = await open();
        const line = (await find(v)) as unknown as Any;
        const say = `${place} ${os} ${width} ${size}`;
        if (drawnText(line as never) !== text) bad.push(`${say}: other words`);
        // Up to the page, or to what stands in the Modal.
        let root = line;
        const up: Any[] = [];
        while (root.parent && typeof root.parent.type === 'string' && !/Modal/.test(root.parent.type)) { root = root.parent; up.push(root); }
        for (const p of up) {
          const told = ['pointerEvents', 'accessible', 'accessibilityElementsHidden', 'importantForAccessibility', 'onStartShouldSetResponderCapture', 'keyboardShouldPersistTaps', 'aria-hidden']
            .filter((n) => p.props[n] !== undefined && p.props[n] !== false).map((n) => `${n}=${typeof p.props[n] === 'function' ? 'fn' : String(p.props[n])}`);
          if (told.length && width === 390 && size === 1) log.push(`PARENT ${say}: ${String(p.type)} ${String(p.props.testID ?? '')} ${told.join(' ')}`);
        }
        const now = phoneLayout(root as never, size, undefined, { width, height: 844 });
        const frame = now.get(line) as { x: number; y: number; width: number; height: number };
        const box = line.parent as Any;
        const boxed = inset(flat(box), 'Left') > 0 && kids(box).length === 1 && (flat(box).borderLeftWidth !== undefined || flat(box).borderRadius === 16) && !/community terms|Community safety/.test(place);
        const got = touch(line, frame, size, os);
        if (got.missed || got.wrong || got.tried < 17) bad.push(`${say}: ${JSON.stringify(got)}`);
        if (!got.breaks && Math.abs(got.words - frame.height) > 0.7) bad.push(`${say}: the Text is ${frame.height} high, its words ${got.words}`);
        const styleNow = flat(line);
        for (const n of Object.keys(styleNow)) if (/^(padding|border|height|minHeight|flexGrow|transform|textAlignVertical|verticalAlign|top|left)/.test(n)) bad.push(`${say}: ${n} on the Text`);
        // What stands over the digits: the last drawn part there, inside what rolls with the line.
        const scroll = up.find((p) => /ScrollView/.test(String(p.type))) ?? root;
        const deepest = (p: Any, x: number, y: number): Any | null => {
          if (p === line) { const f = now.get(p) as typeof frame; return x >= f.x && x < f.x + f.width && y >= f.y && y < f.y + f.height ? p : null; }
          for (const child of [...kids(p)].reverse()) { const d = deepest(child, x, y); if (d) return d; }
          const f = now.get(p) as typeof frame | undefined;
          return f && p.props.pointerEvents !== 'none' && p.props.pointerEvents !== 'box-none' && x >= f.x && x < f.x + f.width && y >= f.y && y < f.y + f.height ? p : null;
        };
        for (const m of got.middles) {
          const top = deepest(scroll, frame.x + m.x, frame.y + m.y);
          if (top !== line) (got.breaks ? log : bad).push(`${say}: over the digits stands ${String(top?.type)} ${String(top?.props.testID ?? '')}`);
        }
        let control = '';
        if (boxed) {
          const old = new Map<Any, Any>();
          const clone = (p: Any): Any => {
            const c: Any = p === box
              ? { type: 'Text', props: { ...line.props, style: { ...flat(line), ...flat(box) } }, children: line.children }
              : { type: p.type, props: p.props, children: p.children.map((x) => (typeof x === 'string' ? x : clone(x))) };
            old.set(p, c);
            return c;
          };
          const before = phoneLayout(clone(root) as never, size, undefined, { width, height: 844 });
          let moved = 0, most = 0;
          for (const [p, f] of now) {
            const c = old.get(p as Any);
            if (!c) continue;
            const b = before.get(c) as typeof frame, a = f as typeof frame;
            const by = Math.max(...['x', 'y', 'width', 'height'].map((k) => Math.abs(a[k as 'x'] - b[k as 'x']))); if (by > 0.01) most = Math.max(most, by);
            if (by > (p === box ? 0.34 : 0.01)) { moved += 1; if (moved < 3) bad.push(`${say}: ${String((p as Any).type)} ${String((p as Any).props.testID ?? '')} moved ${JSON.stringify([b, a])}`); }
          }
          const was = touch(old.get(box) as Any, before.get(old.get(box)) as typeof frame, size, os);
          control = ` | before: ${was.missed} missed, ${was.wrong} other number, of ${was.tried}; parts compared ${old.size}, moved ${moved}, most ${most.toFixed(2)}`;
        }
        log.push(`${say}: line ${frame.width.toFixed(1)} x ${frame.height.toFixed(1)} rows ${got.rows} letters ${got.tried} missed ${got.missed} other ${got.wrong}${boxed ? ' boxed' : ''}${control}`);
        if (size === 3.1 && width === 360) {
          alert.mockClear(); openURL.mockClear();
          const links = within(line as never).getAllByRole('link');
          for (const l of links) await press(l);
          if (JSON.stringify([opened(), alert.mock.calls.map((c) => (c[2] as AlertButton[]).map((b) => b.text))]) !== JSON.stringify([['tel:911'], [['Call 988', 'Text 988', 'Cancel']]])) bad.push(`${say}: a press opens ${JSON.stringify(opened())}`);
        }
        await v.unmount();
        await clearUserCache();
      }
    }
    expect(bad).toEqual([]);
  });
});
