// @ts-nocheck
/**
 * LO lens, round 1, growth-project-mobile#1285: five people through the day of the change, on the four real pages at
 * once, over the real flags client (featureFlagsApi, its schema, useFeatureFlags) and the server's own answer.
 */
import { createHash } from 'crypto';
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { dehydrate, hydrate, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authEpoch } from '../../services/accountBinding';
import { parseStatus } from '../../api/aiConsentApi';
import { featureFlagsKeys } from '../../hooks/useFeatureFlags';
import type { CurrentUser } from '../../hooks/useCurrentUser';
import { clearUserCache, setUserCache } from '../userCache';
import { resetAiLedgerWritesForTests } from '../consultation/aiConsent';

jest.mock('../../services/sentry', () => ({ captureErrorWithoutPii: jest.fn(), captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('expo-font', () => ({ isLoaded: () => true, loadAsync: jest.fn() }));
jest.mock('../../theme/ThemeProvider', () => {
  const CanonicalColors = jest.requireActual('../../constants/colors').default;
  const { lightTokens } = jest.requireActual('../../theme/tokens');
  return { useTheme: () => ({ colors: CanonicalColors, semanticColors: lightTokens }) };
});
jest.mock('../analytics', () => ({ track: jest.fn(), reset: jest.fn() }));
const mockWire = jest.fn();
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockWire(url) } }));
jest.mock('../../services/dataExportApi', () => ({ dataExportApi: { requestExport: jest.fn() } }));
jest.mock('../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), warningTap: jest.fn(), selectionTap: jest.fn() }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../utils/logger', () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn(), log: jest.fn() } }));
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../hooks/useCoachChatClosed', () => ({ readCoachChatClosed: async () => false, useCoachChatClosed: () => ({ closed: false, known: true }) }));
jest.mock('../../config/featureFlags', () => ({ featureFlags: { ...jest.requireActual('../../config/featureFlags').featureFlags, romanChat: true } }));
jest.mock('../../components/coachless/JoinCoachState', () => ({
  JOIN_A_COACH: 'Join a coach', ROMAN_LOCK_TITLE: 'Roman works with a coach', ROMAN_LOCK_BODY: 'Roman is available once you join a coach.',
  useClientNeedsCoach: () => !jest.requireActual('../userCache').readUserCacheSync()?.coach_id,
}));
jest.mock('../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => null }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (run: () => void | (() => void)) => jest.requireActual('react').useEffect(run, [run]),
}));

const TrustCenterScreen = require('../../screens/TrustCenterScreen').default;
const RomanConversationsScreen = require('../../screens/settings/RomanConversationsScreen').default;
const RomanAiConsentScreen = require('../../screens/settings/RomanAiConsentScreen').default;
const MessagesInboxScreen = require('../../screens/client/MessagesInboxScreen').default;

// ---- The server's texts, copied from growth-project-backend@7266e586 src/ai-consent and src/roman (not from the app). ----
const V4 =
  "Roman, the assistant in this app, is powered by Anthropic, a third-party AI provider. If you allow it, your information is sent to Anthropic so Roman can answer your questions and your coach can use AI drafts about your training. Only your own data is used, never another client's, and never your coach's private notes. Your conversations with Roman are private from your coach and are kept until you delete them or delete your account.";
const LAST = 'Your conversations with Roman are kept until you delete them or delete your account.';
const V5 =
  "Roman, the assistant in this app, is powered by Anthropic, a third-party AI provider. If you allow it, your information is sent to Anthropic so Roman can answer your questions and your coach can use AI drafts about your training. Roman may keep notes and summaries about your training, preferences and circumstances to personalise his replies. Deleting a chat removes its messages but not these notes; deleting your account removes them. Roman may also learn your coach's methods, including from your coach's private session notes, and information about your training may help with that without identifying you. Roman never quotes those notes or shows you another client's information. Your coach never sees your conversations with Roman or his notes about you. " + LAST;
const EXCEPTION =
  'One exception: if Roman sends you an urgent medical safety reply or an eating-disorder safety reply, your coach sees the message that prompted it, so they can check in with you.';
const TOLD =
  'If Roman sends you a crisis safety reply, your coach is told that it happened, but not what you wrote, so they can check in with you.';
const HEALTH =
  'If you allow AI help, Roman also writes short notes about your health and sleep data on your Health pages, and your coach can ask for an AI note about it.';
const BOX = "Optional: I allow Roman and my coach's AI tools to use my information, processed by Anthropic.";
const PURPOSE = 'and your coach can use AI drafts about your training.';
const notes = (t: string) => t.replace(PURPOSE, `${PURPOSE} ${HEALTH}`);
const mid = (add: string) => `${V5.slice(0, -LAST.length)}${add} ${LAST}`;
const TEXT: Record<number, string> = {
  4: V4, 5: V5, 6: `${V4} ${EXCEPTION}`, 7: mid(EXCEPTION), 8: `${V4} ${EXCEPTION} ${TOLD}`, 9: mid(`${EXCEPTION} ${TOLD}`),
  10: notes(mid(EXCEPTION)), 11: notes(mid(`${EXCEPTION} ${TOLD}`)), 12: notes(`${V4} ${EXCEPTION}`), 13: notes(`${V4} ${EXCEPTION} ${TOLD}`),
  14: notes(V4), 15: notes(V5),
};
const sha = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');
const pin = (n: number) => sha(`${TEXT[n]}\n\n${BOX}`);
const isMemory = (n: number) => [5, 7, 9, 10, 11, 15].includes(n);
const copyOf = (n: number) => ({
  version: `client-ai-v${n}`, processor: 'anthropic', sha256: pin(n),
  paragraph: { text: TEXT[n], sha256: sha(TEXT[n]) }, box_label: { text: BOX, sha256: sha(BOX) },
});

type Day = 'alerts, crisis on' | 'alerts, crisis off' | 'stopped';
const world = { day: 'alerts, crisis on' as Day, signal: true, coachName: 'Maya Cole' as string | null };

/** GET /me/feature-flags, the nine keys of feature-flags.dto.ts at 7266e586; the key goes with the last alert. */
const flagsBody = () => ({
  flags: {
    community_search: false, coach_community_wearable_prompts: false, community_classroom: false, community_events: true, coachless_home: false,
    messaging_core_v2: false, messaging_space_rows_off: false, coach_payment_actions: false,
    ...(world.day === 'stopped' ? {} : { roman_crisis_alert: world.day === 'alerts, crisis on' }),
  },
  evaluated_at: '2026-12-26T09:00:00.000Z',
});
const wire = async (url: string) => {
  if (!world.signal) throw new Error('Network Error');
  if (url === '/me/feature-flags') return { data: flagsBody() };
  if (url === '/v1/clients/me/coach') return { data: { id: 'coach-1', name: world.coachName } };
  if (url === '/messages/unread-count') return { data: { total: 0 } };
  throw Object.assign(new Error('not here'), { response: { status: 500 } });
};

/** The ledger: toStatus of ai-consent.service.ts at 7266e586 for a client with a coach; `stopped` as ROMAN-QUIET-M.txt says it will be. */
function ledger(held: number | null) {
  let row: { n: number; grant: boolean } | null = held ? { n: held, grant: true } : null;
  const sent: { version: string; copy_sha256?: string }[] = [];
  const status = (ask?: { healthNotes?: boolean; crisis?: boolean }) => {
    const on = world.day === 'alerts, crisis on';
    const stopped = world.day === 'stopped';
    const granted = !!row?.grant;
    const askHealth = !!ask?.healthNotes;
    const asked: [number, number] = stopped ? (askHealth ? [14, 15] : [4, 5]) : askHealth ? (on ? [13, 11] : [12, 10]) : ask?.crisis && on ? [8, 9] : [6, 7];
    const own = (n: number): [number, number] => {
      if (stopped) return n >= 10 ? asked : [4, 5];
      if (n <= 5) return [4, 5];
      if (n <= 7 || (n <= 9 && !on)) return [6, 7];
      if (n <= 9) return [8, 9];
      if (n === 14 || n === 15) return [14, 15];
      return (n === 11 || n === 13) && on ? [13, 11] : [12, 10];
    };
    const memory = granted && isMemory(row!.n);
    const family = granted ? own(row!.n) : asked;
    const now = family[memory ? 1 : 0];
    const body = {
      purpose: 'client_ai_processing', processor: 'anthropic', granted, state: granted ? 'granted' : row ? 'withdrawn' : 'not_granted',
      version: granted ? (stopped ? `client-ai-v${now}` : `client-ai-v${row!.n}`) : null, granted_at: null, withdrawn_at: null,
      current_version: `client-ai-v${now}`, needs_reconsent: false, copy: copyOf(now), scope: granted ? (memory ? 'memory' : 'base') : null,
      upgrade: null, memory_on: true, memory_copy: memory ? null : copyOf(asked[1]),
    };
    return { kind: 'ok' as const, status: parseStatus(body)! };
  };
  const down = () => ({ kind: 'error' as const, status: null });
  return {
    sent,
    api: {
      getStatus: async (ask?: object) => (world.signal ? status(ask) : down()),
      grantRoman: async (body: { version: string; copy_sha256?: string }, ask?: object) => {
        const n = Number(body.version.replace('client-ai-v', ''));
        if (!TEXT[n] || body.copy_sha256 !== pin(n)) return { kind: 'version_mismatch' as const };
        sent.push(body);
        row = { n, grant: true };
        return status(ask);
      },
      withdrawRoman: async (ask?: object) => { row = row && { ...row, grant: false }; return status(ask); },
    },
  };
}

const nav = { goBack: jest.fn(), navigate: jest.fn() } as never;
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
const settle = () => act(async () => { await new Promise((ok) => setTimeout(ok, 60)); });

interface Seen { trust: string | null; chats: string; messages: string | null; settings: string | null }
async function openAll(qc: QueryClient, user: CurrentUser, book = ledger(4)) {
  const heard = (AppState.addEventListener as jest.Mock).mock;
  const from = heard.calls.length;
  const chats = { list: async () => ({ ok: true, value: { sessions: [], nextCursor: null } }), deleteOne: jest.fn(), deleteAll: jest.fn(), readMessages: jest.fn() };
  const coachAccount = user.role === 'coach';
  const s = await render(
    <QueryClientProvider client={qc}>
      <TrustCenterScreen navigation={nav} />
      <RomanConversationsScreen navigation={nav} api={chats as never} sessionUserId={() => user.id} captureBinding={async () => ({ subject: `sub:${user.id}`, epoch: authEpoch() })} />
      {coachAccount ? null : <MessagesInboxScreen navigation={nav} />}
      {coachAccount ? null : <RomanAiConsentScreen navigation={nav} api={book.api as never} sessionUserId={() => user.id} />}
    </QueryClientProvider>,
  );
  await settle();
  const read = (): Seen => {
    const line = s.queryByText(/^Not your coach|^Your Roman conversations/);
    const inbox = s.queryByTestId('inbox-privacy');
    const label = inbox ? String(inbox.props.accessibilityLabel) : null;
    if (label) expect(s.getAllByText(label).length).toBeGreaterThan(0);
    const para = s.queryByTestId('roman-ai-paragraph');
    return {
      trust: line ? String(line.props.children) : null,
      chats: String(s.getByTestId('roman-chats-intro').props.children),
      messages: label,
      settings: para ? String(para.props.children) : null,
    };
  };
  const front = async () => {
    await act(async () => { for (const [type, tell] of heard.calls.slice(from)) if (type === 'change') tell('active'); });
    await settle();
  };
  return { s, read, front };
}
const retry = async (app: { s: any }) => { const again = app.s.queryByTestId('roman-ai-retry'); if (again) await fireEvent.press(again); };
/** The app is closed and started again: only what the saved cache holds comes back. */
const restart = async (qc: QueryClient) => {
  const saved = JSON.parse(JSON.stringify(dehydrate(qc, { shouldDehydrateQuery: (q) => q.state.status !== 'pending' })));
  await cleanup();
  const next = newClient();
  hydrate(next, saved);
  return next;
};

const PROMISE = /never sees (them|this chat|your conversations)|private from your coach|^Not your coach/;
const EXCEPT = /One exception: if Roman|with one safety exception/;
type Said = 'neither' | 'both' | 'both, crisis' | 'promise';
const saidOf = (t: string | null): string => {
  const p = !!t && PROMISE.test(t);
  const e = !!t && EXCEPT.test(t);
  const c = !!t && t.includes(TOLD);
  return p && e ? (c ? 'both, crisis' : 'both') : p ? 'promise' : e || c ? 'EXCEPTION ALONE' : 'neither';
};
/** The same on all four pages. Messages has no room for the crisis sentence, so there it reads 'both'. */
const allSay = (seen: Seen, want: Said) =>
  expect({ trust: saidOf(seen.trust), chats: saidOf(seen.chats), messages: saidOf(seen.messages), settings: saidOf(seen.settings) }).toEqual({
    trust: want, chats: want, messages: want === 'both, crisis' ? 'both' : want, settings: want,
  });

beforeEach(() => {
  mockWire.mockReset().mockImplementation(wire);
  Object.assign(world, { day: 'alerts, crisis on', signal: true, coachName: 'Maya Cole' });
  resetAiLedgerWritesForTests();
});
afterEach(async () => {
  await cleanup();
  await clearUserCache();
});

const CLIENT: CurrentUser = { id: 'client-1', email: 'client@example.test', role: 'student', coach_id: 'coach-1' };

describe('LO: a client with a coach, through the day', () => {
  it.each([
    ['one coach', 'Maya Cole', 'Maya'],
    ['no first name on file', null, 'Your coach'],
    ['an email address where the name should be', 'maya@example.test', 'Your coach'],
    ['a team, the coach named with a title and a full stop', 'J. R. Okafor', 'J.'],
  ])('LO-1 %s: first start without a signal, signal, no signal, the hour, the front, a new start', async (_who, name, first) => {
    world.coachName = name;
    await setUserCache(CLIENT);
    world.signal = false;
    let qc = newClient();
    let app = await openAll(qc, CLIENT);
    allSay(app.read(), 'neither');
    expect(app.read().messages).toBe('Your conversations with Roman');
    expect(app.read().trust).toBeNull();

    world.signal = true;
    await app.front();
    // The settings page read nothing without a signal; it is opened again as a person would.
    await fireEvent.press(app.s.getByTestId('roman-ai-retry'));
    await settle();
    allSay(app.read(), 'both, crisis');

    world.signal = false;
    await app.front();
    allSay(app.read(), 'both');

    // Closed and started again without a signal, still before the day.
    qc = await restart(qc);
    world.signal = false;
    app = await openAll(qc, CLIENT);
    allSay(app.read(), 'both');

    // And once more with a signal: the coach's name is read, the crisis sentence is back.
    qc = await restart(qc);
    world.signal = true;
    app = await openAll(qc, CLIENT);
    allSay(app.read(), 'both, crisis');
    expect(app.read().messages).toBe(`${first} never sees this chat, with one safety exception.`);

    // The hour: the server stops. The phone lies open; it has asked nothing yet.
    world.day = 'stopped';
    await settle();
    const lying = app.read();
    allSay(lying, 'both, crisis');
    await app.front();
    const after = app.read();
    allSay(after, 'promise');
    expect(after.messages).toBe(`${first} never sees this chat.`);
    expect(after.trust).toBe('Not your coach — your Roman conversations, which are kept until you delete them or your account');
    expect(after.chats).toBe('Your conversations with Roman are kept until you delete them or your account. Your coach never sees them. Deleting a conversation removes it for good.');
    expect(after.settings).toBe(V4);

    // No signal after the day, then a new start without a signal: the last answer stands.
    world.signal = false;
    await app.front();
    allSay(app.read(), 'promise');
    qc = await restart(qc);
    app = await openAll(qc, CLIENT);
    const cold = app.read();
    expect([saidOf(cold.trust), saidOf(cold.chats)]).toEqual(['promise', 'promise']);
    expect(EXCEPT.test(JSON.stringify(cold))).toBe(false);

    // The server is taken back to a release that alerts: the next answer has the key, and the exception is back.
    world.signal = true;
    world.day = 'alerts, crisis off';
    await app.front();
    await retry(app);
    await settle();
    allSay(app.read(), 'both');
  });

  it('LO-2 a page opened after the hour with an answer older than five minutes asks again by itself', async () => {
    await setUserCache(CLIENT);
    const qc = newClient();
    qc.setQueryData(featureFlagsKeys.all, flagsBody(), { updatedAt: Date.now() - 6 * 60_000 });
    world.day = 'stopped';
    const app = await openAll(qc, CLIENT, ledger(15));
    allSay(app.read(), 'promise');
    expect(app.read().settings).toBe(TEXT[15]);
  });

  it('LO-3 an answer that is no answer (error page, half a body, other types) never reads as "nobody is alerted"', async () => {
    await setUserCache(CLIENT);
    for (const bad of ['<html>portal</html>', {}, { flags: null, evaluated_at: 'x' }, { flags: {} }, { flags: { roman_crisis_alert: 'true' }, evaluated_at: '2026-12-26T09:00:00.000Z' }, null]) {
      mockWire.mockImplementation(async (url: string) => (url === '/me/feature-flags' ? { data: bad } : wire(url)));
      const app = await openAll(newClient(), CLIENT);
      allSay(app.read(), 'neither');
      await cleanup();
    }
    mockWire.mockImplementation(async (url: string) => { if (url === '/me/feature-flags') throw Object.assign(new Error('x'), { isAxiosError: true, response: { status: 403 } }); return wire(url); });
    const app = await openAll(newClient(), CLIENT);
    allSay(app.read(), 'neither');
  });

  it('LO-4 no page ever draws the promise without the exception while the server alerts, frame by frame from the first', async () => {
    await setUserCache(CLIENT);
    let answer: (v: unknown) => void = () => undefined;
    mockWire.mockImplementation(async (url: string) => (url === '/me/feature-flags' ? new Promise((ok) => { answer = ok; }) : wire(url)));
    const frames: Seen[] = [];
    const app = await openAll(newClient(), CLIENT);
    frames.push(app.read());
    await act(async () => { answer({ data: flagsBody() }); });
    for (let i = 0; i < 5; i += 1) { frames.push(app.read()); await act(async () => { await Promise.resolve(); }); }
    await settle();
    frames.push(app.read());
    for (const f of frames) for (const t of Object.values(f)) expect(saidOf(t)).not.toMatch(/^promise$|ALONE/);
    allSay(frames[frames.length - 1], 'both, crisis');
  });
});

describe('LO: people without a coach, and a coach', () => {
  const NONE = {
    trust: 'Your Roman conversations are kept until you delete them or your account',
    chats: 'Your conversations with Roman are kept until you delete them or your account. Deleting a conversation removes it for good.',
  };
  const SOLO: CurrentUser = { id: 'client-2', email: 'solo@example.test', role: 'student' };
  const COACH: CurrentUser = { id: 'coach-1', email: 'coach@example.test', role: 'coach' };
  it.each([['a client with no coach', SOLO], ['a coach', COACH]] as const)('LO-5 %s reads the same at every moment', async (_who, user) => {
    await setUserCache(user);
    world.signal = false;
    let qc = newClient();
    let app = await openAll(qc, user);
    const same = () => expect({ trust: app.read().trust, chats: app.read().chats }).toEqual(NONE);
    same();
    for (const [day, signal] of [['alerts, crisis on', true], ['alerts, crisis off', true], ['alerts, crisis off', false], ['stopped', true], ['stopped', false]] as const) {
      Object.assign(world, { day, signal });
      await app.front();
      same();
      if (user === SOLO) {
        expect(app.s.getByTestId('roman-ai-no-access')).toBeTruthy();
        expect(app.s.queryByTestId('inbox-privacy')).toBeNull();
      }
    }
    qc = await restart(qc);
    app = await openAll(qc, user);
    same();
  });

  // An account that became a coach and still has a coach of its own on file (coach_id stays on the user row).
  it.each(['crisis on', 'crisis off', 'stopped', 'no answer'] as const)('LO-6 a coach account with a coach_id, %s: what the two pages say', async (state) => {
    const both: CurrentUser = { ...COACH, coach_id: 'coach-9' };
    await setUserCache(both);
    if (state === 'no answer') world.signal = false;
    else world.day = state === 'stopped' ? 'stopped' : (`alerts, ${state}` as Day);
    const app = await openAll(newClient(), both);
    const seen = app.read();
    expect(seen.trust).toBe(NONE.trust);
    expect(saidOf(seen.chats)).toBe({ 'crisis on': 'both', 'crisis off': 'both', stopped: 'promise', 'no answer': 'neither' }[state]);
  });
});

describe('LO: the agreement a person reads, and the digest that is recorded', () => {
  const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  beforeEach(() => alertSpy.mockClear());
  const lastAlert = () => alertSpy.mock.calls[alertSpy.mock.calls.length - 1] as unknown as [string, string, { onPress?: () => void }[]];

  it('LO-7 the texts of this file have the digests the app pins', () => {
    const copy = require('../consultation/copy');
    expect([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(pin)).toEqual([
      copy.AI_CONSENT_PRE57C_COPY_SHA256, copy.AI_CONSENT_PRE57C_MEMORY_COPY_SHA256, copy.AI_CONSENT_COPY_SHA256, copy.AI_CONSENT_MEMORY_COPY_SHA256,
      copy.AI_CONSENT_CRISIS_COPY_SHA256, copy.AI_CONSENT_CRISIS_MEMORY_COPY_SHA256, copy.AI_CONSENT_HEALTH_MEMORY_COPY_SHA256, copy.AI_CONSENT_HEALTH_CRISIS_MEMORY_COPY_SHA256,
      copy.AI_CONSENT_HEALTH_COPY_SHA256, copy.AI_CONSENT_HEALTH_CRISIS_COPY_SHA256, copy.AI_CONSENT_HEALTH_QUIET_COPY_SHA256, copy.AI_CONSENT_HEALTH_QUIET_MEMORY_COPY_SHA256,
    ]);
  });

  // With the crisis switch off today's server names another copy than the one on file for v8, v9, v11 and v13: not this change.
  const DAYS: [Day, number[]][] = [['alerts, crisis on', [4, 5, 6, 7, 8, 9, 10, 11, 12, 13]], ['alerts, crisis off', [4, 5, 6, 7, 10, 12]], ['stopped', [4, 5, 6, 7, 8, 9, 10, 11, 12, 13]]];
  it.each(DAYS.flatMap(([day, ns]) => ns.map((n) => [day, n] as const)))('LO-8 %s, client-ai-v%s on file: read true, and memory off / on records what was read', async (day, n) => {
    await setUserCache(CLIENT);
    world.day = day;
    const book = ledger(n);
    const app = await openAll(newClient(), CLIENT, book);
    const seen = app.read();
    // While alerts go out: promise and exception. After: the promise alone. Always Allowed, never "update the app".
    expect(saidOf(seen.settings)).toMatch(day === 'stopped' ? /^promise$/ : /^both/);
    expect(app.s.getByTestId('roman-ai-allowed')).toBeTruthy();
    const sw = app.s.queryByTestId('roman-ai-memory-switch');
    expect(sw).toBeTruthy();
    const off = isMemory(n);
    await fireEvent(sw!, 'valueChange', !off);
    const [, text, buttons] = lastAlert();
    const words = off ? text.split('\n\n')[1] : text;
    await act(async () => { buttons[1].onPress?.(); });
    await settle();
    expect(book.sent).toHaveLength(1);
    expect(book.sent[0].copy_sha256).toBe(sha(`${words}\n\n${BOX}`));
    expect(EXCEPT.test(words)).toBe(day !== 'stopped');
    if (n === 5 && day === 'stopped') expect(book.sent[0].version).toBe('client-ai-v4');
for (const t of Object.values(app.read())) expect(saidOf(t)).toMatch(day === 'stopped' ? /^promise$/ : /^both/);
  });

  it.each(['alerts, crisis on', 'alerts, crisis off', 'stopped'] as Day[])('LO-10 %s, nothing on file: Allow records the text on the page, and Withdraw keeps the page true', async (day) => {
    await setUserCache(CLIENT);
    world.day = day;
    const book = ledger(null);
    const app = await openAll(newClient(), CLIENT, book);
    const words = app.read().settings;
    expect(saidOf(words)).toMatch(day === 'stopped' ? /^promise$/ : /^both/);
    await fireEvent.press(app.s.getByTestId('roman-ai-allow'));
    await act(async () => { lastAlert()[2][1].onPress?.(); });
    await settle();
    expect(book.sent).toHaveLength(1);
    expect(book.sent[0].copy_sha256).toBe(sha(`${words}\n\n${BOX}`));
    for (const t of Object.values(app.read())) expect(saidOf(t)).toMatch(day === 'stopped' ? /^promise$/ : /^both/);
    await fireEvent.press(app.s.getByTestId('roman-ai-withdraw'));
    await settle();
    await act(async () => { lastAlert()[2][1].onPress?.(); });
    await settle();
    for (const t of Object.values(app.read())) expect(saidOf(t)).toMatch(day === 'stopped' ? /^promise$/ : /^both/);
  });

  it('LO-9 the server has stopped, the phone still holds an answer one minute old: what Settings adds to v14', async () => {
    await setUserCache(CLIENT);
    const qc = newClient();
    qc.setQueryData(featureFlagsKeys.all, flagsBody(), { updatedAt: Date.now() - 60_000 });
    world.day = 'stopped';
    const app = await openAll(qc, CLIENT, ledger(14));
    allSay(app.read(), 'both, crisis'); // still the old words, the same on all four, until the next answer
    await app.front();
    allSay(app.read(), 'promise');
  });
});
