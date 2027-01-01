/**
 * ROMAN-QUIET-M (owner #DYN-E66): nobody is alerted about what a client writes to Roman any more. The server says so
 * by the key `roman_crisis_alert` in GET /me/feature-flags: while an answer has the key, the coach is alerted for an
 * urgent or eating-disorder reply; an answer without the key means that nobody is. The app has to be true on both
 * sides of that day in the four places that speak of it. The number in a name is the point of the order.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { AppState } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authEpoch } from '../../services/accountBinding';
import { featureFlagsKeys, useFeatureFlags } from '../../hooks/useFeatureFlags';
import type { CurrentUser } from '../../hooks/useCurrentUser';
import { clearUserCache, setUserCache } from '../userCache';
import { romanPrivacyText } from '../romanCrisisSentence';
import * as copy from '../consultation/copy';

jest.mock('../../services/sentry', () => ({ captureErrorWithoutPii: jest.fn(), captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('expo-font', () => ({ isLoaded: () => true, loadAsync: jest.fn() }));
jest.mock('../../theme/ThemeProvider', () => {
  const CanonicalColors = jest.requireActual('../../constants/colors').default;
  const { lightTokens } = jest.requireActual('../../theme/tokens');
  return { useTheme: () => ({ colors: CanonicalColors, semanticColors: lightTokens }) };
});
jest.mock('../analytics', () => ({ track: jest.fn() }));
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn((url: string) =>
      url === '/v1/clients/me/coach' ? Promise.resolve({ data: { id: 'coach-1', name: 'Maya Cole' } }) : Promise.reject(new Error('offline')),
    ),
  },
}));
jest.mock('../../services/dataExportApi', () => ({ dataExportApi: { requestExport: jest.fn() } }));
jest.mock('../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), warningTap: jest.fn(), selectionTap: jest.fn() }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../utils/logger', () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn(), log: jest.fn() } }));
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../hooks/useCoachChatClosed', () => ({ readCoachChatClosed: async () => false, useCoachChatClosed: () => ({ closed: false, known: true }) }));
jest.mock('../../config/featureFlags', () => ({ featureFlags: { ...jest.requireActual('../../config/featureFlags').featureFlags, romanChat: true } }));
jest.mock('../../components/coachless/JoinCoachState', () => ({
  JOIN_A_COACH: 'Join a coach',
  ROMAN_LOCK_TITLE: 'Roman works with a coach',
  ROMAN_LOCK_BODY: 'Roman is available once you join a coach.',
  useClientNeedsCoach: () => !jest.requireActual('../userCache').readUserCacheSync()?.coach_id,
}));
jest.mock('../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => null }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (run: () => void | (() => void)) => jest.requireActual('react').useEffect(run, [run]),
}));
const mockGetFlags = jest.fn();
jest.mock('../../api/featureFlagsApi', () => ({ featureFlagsApi: { getFeatureFlags: () => mockGetFlags() } }));

const TrustCenterScreen = require('../../screens/TrustCenterScreen').default;
const RomanConversationsScreen = require('../../screens/settings/RomanConversationsScreen').default;
const RomanAiConsentScreen = require('../../screens/settings/RomanAiConsentScreen').default;
const RomanPrivacyLine = require('../../components/roman/RomanPrivacyLine').default;
const { NavigationContext } = require('@react-navigation/native');

const EXCEPTION =
  'One exception: if Roman sends you an urgent medical safety reply or an eating-disorder safety reply, your coach sees the message that prompted it, so they can check in with you.';
const TOLD =
  'If Roman sends you a crisis safety reply, your coach is told that it happened, but not what you wrote, so they can check in with you.';

const CLIENT: CurrentUser = { id: 'client-1', email: 'client@example.test', role: 'student', coach_id: 'coach-1' };
const nav = { goBack: jest.fn(), navigate: jest.fn() };
type Wrapper = React.ComponentType<{ children: React.ReactNode }>;
/** Renders the real page and returns a reader of its line: null while nothing is drawn. */
type Mount = (wrapper: Wrapper, user: CurrentUser) => Promise<() => string | null>;

const trust: Mount = async (wrapper, user) => {
  const screen = await render(<TrustCenterScreen navigation={nav} />, { wrapper });
  if (user.coach_id) await waitFor(() => expect(screen.getByText(/^Your coach — everything you log/)).toBeTruthy());
  return () => {
    const line = screen.queryByText(/^Not your coach|^Your Roman conversations/);
    return line ? String(line.props.children) : null;
  };
};
const chats: Mount = async (wrapper, user) => {
  const api = {
    list: jest.fn(async () => ({ ok: true, value: { sessions: [], nextCursor: null } })),
    deleteOne: jest.fn(),
    deleteAll: jest.fn(),
    readMessages: jest.fn(),
  };
  const screen = await render(
    <RomanConversationsScreen
      navigation={nav}
      api={api}
      sessionUserId={() => user.id}
      captureBinding={async () => ({ subject: `sub:${user.id}`, epoch: authEpoch() })}
    />,
    { wrapper },
  );
  await waitFor(() => expect(screen.getByTestId('roman-chats-empty')).toBeTruthy());
  return () => String(screen.getByTestId('roman-chats-intro').props.children);
};
const line = () => <NavigationContext.Provider value={nav}><RomanPrivacyLine /></NavigationContext.Provider>;
const romanChat: Mount = async (wrapper) => {
  const screen = await render(line(), { wrapper });
  await act(async () => { await new Promise((ok) => setTimeout(ok, 20)); }); // the coach's name is read
  return () => {
    const button = screen.queryByTestId('roman-privacy');
    if (!button) return null;
    const says = String(button.props.accessibilityLabel);
    expect(screen.getByText(says)).toBeTruthy(); // what is spoken is what is drawn
    return says;
  };
};
/** Settings > Roman and AI for a client whose live agreement is `version` with `text`. */
const agreement = (version: string, text: string): Mount => async (wrapper) => {
  const part = (t: string) => ({ text: t, sha256: 'a'.repeat(64) });
  const status = {
    granted: true, state: 'granted', version, current_version: version, needs_reconsent: false, granted_at: null, withdrawn_at: null,
    copy: { version, paragraph: part(text), box_label: part(copy.AI_CONSENT_CHECKBOX_LABEL) },
  };
  const api = { getStatus: jest.fn(async () => ({ kind: 'ok', status })), grantRoman: jest.fn(), withdrawRoman: jest.fn() };
  const screen = await render(<RomanAiConsentScreen navigation={nav} api={api} sessionUserId={() => 'client-1'} />, { wrapper });
  await waitFor(() => expect(screen.getByTestId('roman-ai-allowed')).toBeTruthy());
  return () => String(screen.getByTestId('roman-ai-paragraph').props.children);
};

const TRUST = 'Not your coach — your Roman conversations, which are kept until you delete them or your account';
const [KEPT, NEVER, GONE] = [
  'Your conversations with Roman are kept until you delete them or your account.',
  'Your coach never sees them.',
  'Deleting a conversation removes it for good.',
];
// The agreements around the promise: v4 / v6 / v8 end with it, v5 / v7 / v9 have a sentence behind it (backend texts).
const V4_PROMISE = 'Your conversations with Roman are private from your coach and are kept until you delete them or delete your account.';
const V4_HEAD = copy.AI_CONSENT_PARAGRAPH_PRE57C.slice(0, -V4_PROMISE.length - 1);
const V5_HEAD =
  "Roman may also learn your coach's methods, including from your coach's private session notes, and information about your training may help with that without identifying you. Roman never quotes those notes or shows you another client's information.";
const V5_PROMISE = 'Your coach never sees your conversations with Roman or his notes about you.';
const V5_TAIL = 'Your conversations with Roman are kept until you delete them or delete your account.';
const say = (...parts: string[]) => parts.join(' ');

/** [place, mount, key there and true, key there and false, key not there, no answer yet] */
type Place = [place: string, mount: Mount, crisis: string, on: string, gone: string, unread: string | null];
const PLACES: Place[] = [
  ['Trust Center, Who can see your data', trust, say(`${TRUST}.`, EXCEPTION, TOLD), say(`${TRUST}.`, EXCEPTION), TRUST, null],
  ['Your conversations with Roman', chats, say(KEPT, NEVER, EXCEPTION, TOLD, GONE), say(KEPT, NEVER, EXCEPTION, GONE), say(KEPT, NEVER, GONE), say(KEPT, GONE)],
  [
    "Roman's chat, before the first question", romanChat,
    'Maya never sees this chat, with one safety exception.', 'Maya never sees this chat, with one safety exception.',
    'Maya never sees this chat.', null,
  ],
  [
    'Settings > Roman and AI, v4', agreement('client-ai-v4', copy.AI_CONSENT_PARAGRAPH_PRE57C),
    say(V4_HEAD, V4_PROMISE, EXCEPTION, TOLD), say(V4_HEAD, V4_PROMISE, EXCEPTION), say(V4_HEAD, V4_PROMISE), V4_HEAD,
  ],
  [
    'Settings > Roman and AI, v5', agreement('client-ai-v5', say(V5_HEAD, V5_PROMISE, V5_TAIL)),
    say(V5_HEAD, V5_PROMISE, EXCEPTION, TOLD, V5_TAIL), say(V5_HEAD, V5_PROMISE, EXCEPTION, V5_TAIL), say(V5_HEAD, V5_PROMISE, V5_TAIL), say(V5_HEAD, V5_TAIL),
  ],
  // An agreement the app itself holds with the sentences in it: its own words while the key is there, as today.
  [
    'Settings > Roman and AI, v8 (an old agreement with both sentences)', agreement('client-ai-v8', copy.AI_CONSENT_PARAGRAPH_CRISIS),
    copy.AI_CONSENT_PARAGRAPH_CRISIS, copy.AI_CONSENT_PARAGRAPH_CRISIS, copy.AI_CONSENT_PARAGRAPH_PRE57C, V4_HEAD,
  ],
  [
    'Settings > Roman and AI, v7 (an old agreement with the exception)', agreement('client-ai-v7', say(V5_HEAD, V5_PROMISE, EXCEPTION, V5_TAIL)),
    say(V5_HEAD, V5_PROMISE, EXCEPTION, V5_TAIL), say(V5_HEAD, V5_PROMISE, EXCEPTION, V5_TAIL), say(V5_HEAD, V5_PROMISE, V5_TAIL), say(V5_HEAD, V5_TAIL),
  ],
];

const answer = (flags: Record<string, boolean>) => ({ flags, evaluated_at: '2026-12-25T00:00:00.000Z' });
const THERE = (on: boolean) => answer({ roman_crisis_alert: on, messaging_core_v2: false });
const NOT_THERE = answer({ messaging_core_v2: false });
let qc: QueryClient;
/** Home stays open under each of the four pages and reads the flags too. */
const Beneath = () => {
  useFeatureFlags();
  return null;
};
const wrapper: Wrapper = ({ children }) => (
  <QueryClientProvider client={qc}>
    <Beneath />
    {children}
  </QueryClientProvider>
);
/** The read has this result, and every page has been told (the query client tells them a tick later). */
const answered = async (status: 'success' | 'error') => {
  await waitFor(() => expect(qc.getQueryState(featureFlagsKeys.all)?.status).toBe(status));
  await act(async () => {
    await new Promise((ok) => setTimeout(ok, 20));
  });
};

beforeEach(() => {
  mockGetFlags.mockReset();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(async () => {
  qc.clear();
  await clearUserCache();
});

describe('point 1: what a client with a coach reads, by the last answer of the flags', () => {
  beforeEach(() => setUserCache(CLIENT));

  it.each(PLACES)('1: %s', async (_place, mount, crisis, on, gone, unread) => {
    // No answer yet: neither the promise nor the exception.
    let say1: (a: unknown) => void = () => undefined;
    mockGetFlags.mockReturnValueOnce(new Promise((ok) => { say1 = ok; }));
    const read = await mount(wrapper, CLIENT);
    const seen: Record<string, string | null> = { 'no answer yet': read() };
    const then = async (name: string, next?: unknown) => {
      if (next) mockGetFlags.mockResolvedValueOnce(next);
      await act(async () => {
        if (next) await qc.refetchQueries({ queryKey: featureFlagsKeys.all });
        else say1(THERE(false));
      });
      await answered('success');
      seen[name] = read();
    };
    await then('key there, false');
    await then('key there, true', THERE(true));
    await then('key not there', NOT_THERE);
    expect(seen).toEqual({ 'no answer yet': unread, 'key there, false': on, 'key there, true': crisis, 'key not there': gone });
  });

  it.each(PLACES)('1: %s, when the first read fails: as before any answer', async (_place, mount, _crisis, _on, _gone, unread) => {
    mockGetFlags.mockRejectedValue(new Error('offline'));
    const read = await mount(wrapper, CLIENT);
    await answered('error');
    expect(read()).toBe(unread);
  });
});

describe('point 2: after an answer', () => {
  beforeEach(() => setUserCache(CLIENT));
  const refresh = () => act(async () => qc.refetchQueries({ queryKey: featureFlagsKeys.all }));

  it.each(PLACES)('2: %s, a later failed read keeps what the answer said about the exception', async (_place, mount, _crisis, on, gone) => {
    mockGetFlags.mockResolvedValueOnce(THERE(true)).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(NOT_THERE).mockRejectedValue(new Error('offline'));
    const read = await mount(wrapper, CLIENT);
    await answered('success');
    const seen: (string | null)[] = [];
    for (const status of ['error', 'success', 'error'] as const) {
      await refresh();
      await answered(status);
      seen.push(read());
    }
    // Failed after "there" (the crisis sentence waits for a good read), then "not there", then failed again.
    expect(seen).toEqual([on, gone, gone]);
  });

  it.each(PLACES)('2: %s, the change shows when the app comes back to the front', async (_place, mount, _crisis, on, gone) => {
    const heard = (AppState.addEventListener as jest.Mock).mock; // the jest preset's own mock
    const before = heard.calls.length;
    mockGetFlags.mockResolvedValueOnce(THERE(false)).mockResolvedValue(NOT_THERE);
    const read = await mount(wrapper, CLIENT);
    await waitFor(() => expect(read()).toBe(on));
    await act(async () => {
      for (const [type, tell] of heard.calls.slice(before)) if (type === 'change') tell('active');
    });
    await waitFor(() => expect(read()).toBe(gone));
  });

  it("2: in Roman's chat a name with a full stop in it stays whole", () => {
    const line = 'J. never sees this chat.';
    const said = (['crisis', 'on', 'off', 'unknown'] as const).map((alert) => romanPrivacyText(line, alert));
    expect(said).toEqual(['J. never sees this chat, with one safety exception.', 'J. never sees this chat, with one safety exception.', line, '']);
  });
});

describe('point 4: nothing changes for an account without a coach', () => {
  const SOLO: CurrentUser = { id: 'client-2', email: 'solo@example.test', role: 'student' };
  const COACH: CurrentUser = { id: 'coach-1', email: 'coach@example.test', role: 'coach' };
  const STATES: [state: string, first: () => Promise<unknown>][] = [
    ['no answer yet', () => new Promise(() => undefined)],
    ['key there', async () => THERE(true)],
    ['key not there', async () => NOT_THERE],
  ];
  const rows = STATES.flatMap(([state, first]) => [[state, 'a client with no coach', first, SOLO], [state, "a coach's own account", first, COACH]] as const);

  it.each(rows)('4: %s, %s reads what it read before', async (state, _who, first, user) => {
    await setUserCache(user);
    mockGetFlags.mockImplementation(first);
    const [trustLine, intro] = [await trust(wrapper, user), await chats(wrapper, user)];
    if (state !== 'no answer yet') await answered('success');
    expect(trustLine()).toBe('Your Roman conversations are kept until you delete them or your account');
    expect(intro()).toBe(say(KEPT, GONE));
  });

  it.each(STATES)("4: %s, Roman's chat and Settings > Roman and AI tell a client with no coach nothing about one", async (_state, first) => {
    await setUserCache(SOLO);
    mockGetFlags.mockImplementation(first);
    expect((await romanChat(wrapper, SOLO))()).toBeNull();
    const ai = await render(<RomanAiConsentScreen navigation={nav} sessionUserId={() => SOLO.id} />, { wrapper });
    expect(ai.getByTestId('roman-ai-no-access')).toBeTruthy();
    expect(ai.queryByTestId('roman-ai-paragraph')).toBeNull();
  });
});

const SRC = path.resolve(__dirname, '../..');
const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? (d.name === '__tests__' ? [] : walk(path.join(dir, d.name))) : [path.join(dir, d.name)],
  );
const filesWith = (words: RegExp) =>
  walk(SRC)
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && words.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(SRC, f).split(path.sep).join('/'))
    .sort();

describe('point 3: the exception stands in one place', () => {
  it("3: the exception, the crisis sentence and the words in Roman's chat stand in src/lib/romanCrisisSentence.ts alone", () => {
    const one = ['lib/romanCrisisSentence.ts'];
    expect(filesWith(/sees the message that prompted it/)).toEqual(one);
    expect(filesWith(/your coach is told that it happened/)).toEqual(one);
    expect(filesWith(/with one safety exception/)).toEqual(one);
  });

  it('3: beside that file only the agreements kept in copy.ts are built from it', () => {
    expect(filesWith(/ROMAN_SAFETY_EXCEPTION|ROMAN_CRISIS_TOLD_SENTENCE|AI_CONSENT_SAFETY_EXCEPTION/)).toEqual(['lib/consultation/copy.ts', 'lib/romanCrisisSentence.ts']);
  });
});
