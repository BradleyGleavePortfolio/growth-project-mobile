/** AUDIT LS (attack lens): the four real pages over the real reader of the flags; only the wire is a mock. */
import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider, dehydrate } from '@tanstack/react-query';
import { authEpoch } from '../../services/accountBinding';
import { featureFlagsKeys, useFeatureFlags } from '../../hooks/useFeatureFlags';
import type { CurrentUser } from '../../hooks/useCurrentUser';
import { clearUserCache, setUserCache } from '../userCache';
import { romanPrivacyText } from '../romanCrisisSentence';
import * as copy from '../consultation/copy';
import * as cache from '../../services/queryClient';
import { sealCacheValue } from '../../services/queryCacheCrypto';
import SERVER from '../ai/__tests__/lsServer.json';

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
      url === '/me/feature-flags' ? mockWire() :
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
const mockWire = jest.fn();

const TrustCenterScreen = require('../../screens/TrustCenterScreen').default;
const RomanConversationsScreen = require('../../screens/settings/RomanConversationsScreen').default;
const RomanAiConsentScreen = require('../../screens/settings/RomanAiConsentScreen').default;
const MessagesInboxScreen = require('../../screens/client/MessagesInboxScreen').default;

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
const messages: Mount = async (wrapper) => {
  const screen = await render(<MessagesInboxScreen navigation={nav} />, { wrapper });
  await waitFor(() => expect(screen.getByTestId('inbox-privacy')).toBeTruthy());
  return () => {
    const line = String(screen.getByTestId('inbox-privacy').props.accessibilityLabel);
    expect(screen.getByText(line)).toBeTruthy(); // what is spoken is what is drawn
    return line;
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
    'Messages', messages,
    'Maya never sees this chat, with one safety exception.', 'Maya never sees this chat, with one safety exception.',
    'Maya never sees this chat.', 'Your conversations with Roman',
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


const wire = (flags: unknown, more: object = {}) => ({ data: { flags, evaluated_at: '2026-12-26T00:00:00.000Z', ...more } });
const TRUE = wire({ roman_crisis_alert: true, messaging_core_v2: false });
const FALSE = wire({ roman_crisis_alert: false, messaging_core_v2: false });
const NOKEY = wire({ messaging_core_v2: false });
/** What is no answer: each is refused by the reader of the flags. */
const BAD: [name: string, body: unknown][] = [
  ['the key is null', wire({ roman_crisis_alert: null, messaging_core_v2: false })],
  ['the key is the word "true"', wire({ roman_crisis_alert: 'true' })],
  ['the key is the word "false"', wire({ roman_crisis_alert: 'false' })],
  ['the key is missing beside an error', wire({ messaging_core_v2: false }, { error: 'flags could not be read' })],
  ['no flags at all, an error in their place', { data: { error: 'boom' } }],
  ['flags is null', wire(null)],
  ['a page of a hotel network', { data: '<html>Sign in</html>' }],
  ['an empty body', { data: '' }],
];
let qc: QueryClient;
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
const pause = (ms = 20) => act(async () => { await new Promise((ok) => setTimeout(ok, ms)); });
const settled = async (status: 'success' | 'error') => {
  await waitFor(() => expect(qc.getQueryState(featureFlagsKeys.all)?.status).toBe(status));
  await pause();
};
/** What the wire answers from now on; a promise is handed on as it is. */
const serve = (body: unknown) => mockWire.mockImplementation(() => (body instanceof Promise ? body : body instanceof Error ? Promise.reject(body) : Promise.resolve(body)));
const again = async (body: unknown) => {
  serve(body);
  await act(async () => { await qc.refetchQueries({ queryKey: featureFlagsKeys.all }); });
  await pause();
};
jest.setTimeout(120_000);
beforeEach(async () => {
  mockWire.mockReset();
  await AsyncStorage.clear();
  await setUserCache(CLIENT);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(async () => {
  qc.clear();
  await clearUserCache();
});

describe('LS pages: an answer that is none', () => {
  it.each(PLACES)('LS-P1 %s: before any good answer each bad one says neither, after a good one it says what that one allowed', async (_p, mount, _crisis, on, gone, unread) => {
    const seen: Record<string, unknown> = {};
    const want: Record<string, unknown> = {};
    for (const [name, body] of BAD) {
      qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
      serve(body);
      const read = await mount(wrapper, CLIENT);
      await settled('error');
      const line = [read()];
      await again(TRUE);
      await again(body);
      line.push(read());
      await again(NOKEY);
      await again(body);
      line.push(read());
      await again(FALSE);
      line.push(read());
      seen[name] = line;
      want[name] = [unread, on, gone, on];
      await cleanup();
      qc.clear();
    }
    expect(seen).toEqual(want);
  });

  it.each(PLACES)('LS-P2 %s: no signal, an answer, no signal, the other answer, no signal, the key back', async (_p, mount, crisis, on, gone, unread) => {
    const off = new Error('offline');
    serve(off);
    const read = await mount(wrapper, CLIENT);
    await settled('error');
    const seen = [read()];
    for (const body of [off, TRUE, off, off, TRUE, NOKEY, off, FALSE, off, NOKEY]) {
      await again(body);
      seen.push(read());
    }
    expect(seen).toEqual([unread, unread, crisis, on, on, crisis, gone, gone, on, on, gone]);
  });
});

/** The file an app of yesterday left for this account. */
const leave = async (user: string, flags: Record<string, boolean>, hoursAgo: number) => {
  const old = new QueryClient();
  const at = Date.now() - hoursAgo * 3_600_000;
  old.setQueryData(featureFlagsKeys.all, { flags, evaluated_at: new Date(at).toISOString() }, { updatedAt: at });
  const { queries } = dehydrate(old);
  const file = { buster: cache.QUERY_CACHE_BUSTER, timestamp: at, clientState: { mutations: [], queries } };
  await AsyncStorage.setItem(cache.persisterKeyForUser(user), await sealCacheValue(JSON.stringify(file)));
};
const comeBack = async (user: string) => {
  const kept = cache.createIdentityPersistence(user, { client: qc });
  const outcome = await kept.restore();
  return { kept, outcome };
};

describe('LS pages: an answer kept from yesterday, and two accounts on one phone', () => {
  afterEach(async () => { await cache.retireAndDrainIdentityPersistences(); });

  it.each(PLACES)('LS-P3 %s: the kept answer stands until the next one, also over a failed read; one older than a day is none', async (_p, mount, crisis, on, gone, unread) => {
    const seen: unknown[] = [];
    for (const [flags, hours] of [[{ roman_crisis_alert: true, messaging_core_v2: false }, 23], [{ messaging_core_v2: false }, 23], [{ messaging_core_v2: false }, 25]] as const) {
      qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
      await leave(CLIENT.id, flags as Record<string, boolean>, hours);
      const { outcome } = await comeBack(CLIENT.id);
      let fail: (e: Error) => void = () => undefined;
      serve(new Promise((_ok, no) => { fail = no; }));
      const read = await mount(wrapper, CLIENT);
      const line: unknown[] = [outcome, read()];
      await act(async () => { fail(new Error('offline')); });
      await settled('error');
      line.push(read());
      await again('roman_crisis_alert' in flags ? NOKEY : TRUE);
      line.push(read());
      seen.push(line);
      await cache.retireAndDrainIdentityPersistences();
      await cleanup();
      qc.clear();
    }
    expect(seen).toEqual([
      ['restored', crisis, on, gone],
      ['restored', gone, gone, crisis],
      [expect.not.stringMatching(/^restored$/), unread, unread, crisis],
    ]);
  });

  it.each(PLACES)('LS-P4 %s: the first account had the key, the second had none, the third nothing: none reads the answer of another', async (_p, mount, crisis, _on, gone, unread) => {
    const users: CurrentUser[] = ['client-1', 'client-2', 'client-3'].map((id) => ({ ...CLIENT, id, email: `${id}@example.test` }));
    await leave(users[0].id, { roman_crisis_alert: true, messaging_core_v2: false }, 1);
    await leave(users[1].id, { messaging_core_v2: false }, 1);
    const seen: unknown[] = [];
    for (const user of [...users, users[0]]) {
      await cache.retireAndDrainIdentityPersistences();
      await cache.settleAndClearQueryCache(qc);
      await clearUserCache();
      await setUserCache(user);
      await comeBack(user.id);
      serve(new Promise(() => undefined));
      const read = await mount(wrapper, user);
      await pause();
      seen.push(read());
      await cleanup();
    }
    expect(seen).toEqual([crisis, gone, unread, crisis]);
  });
});

describe('LS text: the function against the texts of the server', () => {
  const T = (n: number) => (SERVER.copies as Record<string, { paragraph: { text: string } }>)[`client-ai-v${n}`].paragraph.text;
  it('LS-T1 each agreement of the server reads, without the key, as the text of the server without the exception', () => {
    const got = Object.fromEntries([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((n) => [n, romanPrivacyText(T(n), 'off')]));
    expect(got).toEqual({ 4: T(4), 6: T(4), 8: T(4), 5: T(5), 7: T(5), 9: T(5), 10: T(15), 11: T(15), 15: T(15), 12: T(14), 13: T(14), 14: T(14) });
  });
  it('LS-T2 with the key the plain ones read as the ones with the exception, the others keep their own words', () => {
    const on = Object.fromEntries([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((n) => [n, romanPrivacyText(T(n), 'on')]));
    expect(on).toEqual({ 4: T(6), 5: T(7), 14: T(12), 15: T(10), ...Object.fromEntries([6, 7, 8, 9, 10, 11, 12, 13].map((n) => [n, T(n)])) });
    const crisis = Object.fromEntries([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((n) => [n, romanPrivacyText(T(n), 'crisis')]));
    expect(crisis).toEqual({ 4: T(8), 5: T(9), 14: T(13), 15: T(11), ...Object.fromEntries([6, 7, 8, 9, 10, 11, 12, 13].map((n) => [n, T(n)])) });
  });
  it('LS-T3 the exception twice, the sentences alone, in the other order: nothing of them is left without the key, nothing is added with it', () => {
    const twice = say(V4_PROMISE, EXCEPTION, TOLD, 'More.', EXCEPTION);
    expect(romanPrivacyText(twice, 'off')).toBe(say(V4_PROMISE, 'More.'));
    expect(romanPrivacyText(twice, 'unknown')).toBe('More.');
    expect(romanPrivacyText(twice, 'crisis')).toBe(twice);
    expect(romanPrivacyText(say(TOLD, EXCEPTION), 'off')).toBe('');
    expect(romanPrivacyText(say(V4_PROMISE, 'One exception: your coach may see an urgent message.'), 'off')).toBe(say(V4_PROMISE, 'One exception: your coach may see an urgent message.')); // other words: not known to the app, no text of the server has them
  });
});
