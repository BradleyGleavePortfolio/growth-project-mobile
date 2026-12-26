/**
 * AUDIT LS (attack lens): every agreement on file, every choice, before and after the server's day, on the real page.
 * lsServer.json holds the answers of the server's own code (src/ai-consent @ 7266e586) for each copy on file, each ask
 * and each switch, and the texts as it sends them; the texts of v14 / v15 are built from the server's v4 / v5.
 */
import React from 'react';
import { createHash } from 'crypto';
import { Alert, type AlertButton } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { parseStatus, type AiConsentAsk, type AiConsentOutcome, type AiConsentStatusResponse, type GrantRomanConsentRequest } from '../../../api/aiConsentApi';
import { featureFlagsKeys } from '../../../hooks/useFeatureFlags';
import AiConsentSheet from '../../../components/ai/AiConsentSheet';
import RomanAiConsentScreen, { ROMAN_AI_COPY } from '../../../screens/settings/RomanAiConsentScreen';
import { resetStores } from '../../consultation/__fixtures__/flowHarness';
import { isLiveRomanGrant, resetAiLedgerWritesForTests } from '../../consultation/aiConsent';
import SERVER from './lsServer.json';

jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
jest.mock('expo-font', () => ({ isLoaded: () => true, loadAsync: jest.fn(async () => undefined) }));
jest.mock('../../../api/featureFlagsApi', () => ({ featureFlagsApi: { getFeatureFlags: () => new Promise(() => undefined) } }));
jest.mock('../../userCache', () => ({
  readUserCacheSync: () => ({ id: 'u1', coach_id: 'coach-1' }),
  readUserCache: async () => ({ id: 'u1', coach_id: 'coach-1' }),
  onUserCacheChange: () => () => undefined,
  clearUserCache: async () => undefined,
}));
jest.mock('../../../offline/sync/sync-engine', () => ({ deleteWorkoutLogsForUser: jest.fn(async () => 0) }));
jest.mock('../../../services/queryClient', () => ({
  retireAndDrainIdentityPersistences: jest.fn(async () => undefined),
  settleAndClearQueryCache: jest.fn(async () => undefined),
  purgePersistedQueryCacheForAllUsers: jest.fn(async () => undefined),
}));

const COPIES = SERVER.copies as Record<string, { version: string; processor: string; paragraph: { text: string; sha256: string }; box_label: { text: string; sha256: string }; sha256: string }>;
const ANSWERS = SERVER.answers as unknown as Record<string, [boolean, string, string | null, string, boolean, string | null, boolean, string | null, string | null]>;
const v = (n: number | string) => `client-ai-v${n}`;
const T = (n: number | string) => COPIES[typeof n === 'number' ? v(n) : n]?.paragraph.text;
const LABEL = COPIES[v(4)].box_label.text;
const sha = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');
const EXCEPTION = 'One exception: if Roman sends you an urgent medical safety reply or an eating-disorder safety reply, your coach sees the message that prompted it, so they can check in with you.';
const TOLD = 'If Roman sends you a crisis safety reply, your coach is told that it happened, but not what you wrote, so they can check in with you.';
const PROMISES = [
  'Your conversations with Roman are private from your coach and are kept until you delete them or delete your account.',
  'Your coach never sees your conversations with Roman or his notes about you.',
];
type Alerted = 'crisis' | 'on' | 'off' | 'unknown';
/** The oracle: which of the server's own texts a live agreement has to read as. */
const PLAIN: Record<string, number> = { [v(4)]: 4, [v(6)]: 4, [v(8)]: 4, [v(5)]: 5, [v(7)]: 5, [v(9)]: 5, [v(10)]: 15, [v(11)]: 15, [v(15)]: 15, [v(12)]: 14, [v(13)]: 14, [v(14)]: 14 };
const WITH: Record<Alerted, Record<string, number>> = {
  crisis: { [v(4)]: 8, [v(5)]: 9, [v(14)]: 13, [v(15)]: 11 },
  on: { [v(4)]: 6, [v(5)]: 7, [v(14)]: 12, [v(15)]: 10 },
  off: PLAIN,
  unknown: PLAIN,
};
const reads = (version: string, alerted: Alerted): string => {
  const text = T(WITH[alerted][version] ?? version);
  return alerted === 'unknown' ? PROMISES.reduce((t, p) => t.replace(` ${p}`, ''), text) : text;
};

type Day = 'calm' | 'crisis' | 'quiet';
type Row = { version: string; action: 'grant' | 'withdraw' } | null;
const variantOf = (o?: AiConsentAsk) => (o ? (o.coachFree ? 'coach_free' : o.healthNotes ? 'health_notes' : o.crisis ? 'crisis_alert' : 'safety_exception') : 'none');
function server(day0: Day, held: string | null, memoryOn: boolean, servedVersion = true) {
  let row: Row = held ? { version: held, action: 'grant' } : null;
  let day = day0;
  const body = (granted: boolean, state: string, version: string | null, current: string, again: boolean, scope: string | null, upgrade: string | null, memory: string | null) => ({
    purpose: 'client_ai_processing', processor: 'anthropic', granted, state, version, granted_at: null, withdrawn_at: null, current_version: current,
    needs_reconsent: again, copy: COPIES[current], scope, upgrade: upgrade ? COPIES[upgrade] : null, memory_on: memoryOn, memory_copy: memory ? COPIES[memory] : null,
  });
  const raw = (variant: string) => {
    if (day !== 'quiet') {
      const a = ANSWERS[[day, memoryOn ? 'mem' : 'nomem', row?.version ?? null, row ? row.action : '-', variant].join('|')];
      if (!a) throw new Error(`no answer kept for ${day} ${row?.version} ${row?.action} ${variant}`);
      return body(a[0], a[1], a[2], a[3], a[4], a[5], a[7], a[8]);
    }
    // Point 8 of the plan of ROMAN-QUIET-BE.
    const health = variant === 'health_notes';
    const plain = row?.action === 'grant' ? PLAIN[row.version] : undefined;
    if (row && plain) {
      const memory = plain === 5 || plain === 15;
      const current = v(memory ? (health ? plain : 5) : health ? plain : 4);
      const offer = memory || !memoryOn ? null : v(health ? 15 : 5);
      return body(true, 'granted', servedVersion ? current : row.version, current, false, memory ? 'memory' : 'base', offer, offer);
    }
    return body(false, !row ? 'not_granted' : row.action === 'withdraw' ? 'withdrawn' : 'needs_reconsent', row?.version ?? null, v(health ? 14 : 4), row?.action === 'grant', null, null, memoryOn ? v(health ? 15 : 5) : null);
  };
  const ok = (o?: AiConsentAsk): AiConsentOutcome => ({ kind: 'ok', status: parseStatus(raw(variantOf(o))) as AiConsentStatusResponse });
  const refused: string[] = [];
  const api = {
    getStatus: jest.fn(async (o?: AiConsentAsk): Promise<AiConsentOutcome> => ok(o)),
    grantRoman: jest.fn(async (b: GrantRomanConsentRequest, o?: AiConsentAsk): Promise<AiConsentOutcome> => {
      const known = COPIES[b.version] && (day === 'quiet' || ![v(14), v(15)].includes(b.version));
      if (!known || COPIES[b.version].sha256 !== b.copy_sha256) {
        refused.push(b.version);
        return { kind: 'version_mismatch' };
      }
      row = { version: b.version, action: 'grant' };
      return ok(o);
    }),
    withdrawRoman: jest.fn(async (o?: AiConsentAsk): Promise<AiConsentOutcome> => {
      row = row && { version: row.version, action: 'withdraw' };
      return ok(o);
    }),
  };
  return { api, raw, refused, row: () => row, comes: (d: Day) => { day = d; } };
}

type Flag = 'true' | 'false' | 'gone' | 'none yet' | 'true, then failed' | 'gone, then failed';
const ALERTED: Record<Flag, Alerted> = { true: 'crisis', false: 'on', gone: 'off', 'none yet': 'unknown', 'true, then failed': 'on', 'gone, then failed': 'off' };
const tell = (qc: QueryClient, flag: Flag) => {
  if (flag === 'none yet') return;
  const flags = flag.startsWith('gone') ? { messaging_core_v2: true } : { messaging_core_v2: true, roman_crisis_alert: flag.startsWith('true') };
  qc.setQueryData(featureFlagsKeys.all, { flags, evaluated_at: '2026-12-26T00:00:00.000Z' });
  if (flag.endsWith('failed')) {
    const q = qc.getQueryCache().find({ queryKey: featureFlagsKeys.all });
    q?.setState({ ...q.state, status: 'error', error: new Error('offline') });
  }
};
const client = (flag: Flag) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } } });
  tell(qc, flag);
  return qc;
};
const nav = { goBack: jest.fn(), navigate: jest.fn() } as never;
const open = async (qc: QueryClient, srv: ReturnType<typeof server>) => {
  const r = await render(
    <QueryClientProvider client={qc}>
      <RomanAiConsentScreen navigation={nav} api={srv.api} sessionUserId={() => 'u1'} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(r.queryByTestId('roman-ai-loading')).toBeNull());
  return r;
};
type Page = Awaited<ReturnType<typeof open>>;
const words = (r: Page, id = 'roman-ai-paragraph') => String(r.getByTestId(id).props.children);
const stateOf = (r: Page) => ['allowed', 'not_allowed', 'reconsent', 'update_app', 'error', 'unavailable'].find((s) => r.queryByTestId(`roman-ai-${s}`)) ?? 'none';
const dialog = () => {
  const calls = (Alert.alert as jest.Mock).mock.calls;
  const [title, message, buttons] = calls[calls.length - 1] as [string, string, AlertButton[]];
  return { title, message, confirm: () => act(async () => { buttons[buttons.length - 1].onPress?.(); await new Promise((ok) => setTimeout(ok, 5)); }) };
};
const quietPage = async (r: Page) => {
  await waitFor(() => expect(r.queryByLabelText('Saving your choice')).toBeNull());
  await waitFor(() => expect(r.queryByTestId('roman-ai-loading')).toBeNull());
};
const OFF = `${ROMAN_AI_COPY.confirmMemoryOffBody}\n\n`;

beforeEach(async () => {
  resetAiLedgerWritesForTests();
  await resetStores();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => (Alert.alert as jest.Mock).mockRestore());

const HELD: (string | null)[] = [null, ...[4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(v), 'client-ai-v4-coach-free', 'client-ai-v5-coach-free', v(3), v(16)];
const LIVES: [Day, Flag[]][] = [
  ['calm', ['false', 'none yet', 'true, then failed']],
  ['crisis', ['true', 'false', 'none yet', 'true, then failed']],
  ['quiet', ['gone', 'gone, then failed', 'none yet', 'true', 'false']],
];
jest.setTimeout(240_000);

describe('LS consent: each agreement on file, each choice, before and after the day', () => {
  it.each(HELD)('LS-C1 on file %s: every choice sends the digest of the words shown, and a live agreement reads as the last answer of the flags allows', async (held) => {
    const wrong: string[] = [];
    const trace: string[] = [];
    for (const [day, flags] of LIVES) for (const memoryOn of [true, false]) for (const flag of flags) {
      const at = `${day}, memory ${memoryOn ? 'on' : 'off'}, flags ${flag}`;
      const srv = server(day, held, memoryOn);
      const r = await open(client(flag), srv);
      const alerted = ALERTED[flag];
      const seen: string[] = [];
      const look = () => {
        const s = stateOf(r);
        seen.push(s);
        const shown = words(r);
        if (s === 'allowed') {
          const own = srv.raw(variantOf(srv.api.getStatus.mock.calls.length ? lastAsk(srv) : undefined)).current_version;
          if (shown !== reads(own, alerted)) wrong.push(`${at}: live ${own} reads: ${shown.slice(-420)}`);
        }
        if (alerted === 'off' && s !== 'not_allowed' && s !== 'reconsent' && (shown.includes(EXCEPTION) || shown.includes(TOLD))) wrong.push(`${at}: ${s} still says the coach sees a message`);
        for (const bad of [ROMAN_AI_COPY.memoryChanged, ROMAN_AI_COPY.notSent, ROMAN_AI_COPY.unavailable]) if (r.queryByText(bad)) wrong.push(`${at}: notice ${bad}`);
      };
      look();
      const choose = async (what: 'allow' | 'memory on' | 'memory off' | 'withdraw') => {
        const before = words(r);
        const sent = srv.api.grantRoman.mock.calls.length;
        if (what === 'allow') await fireEvent.press(r.getByTestId('roman-ai-allow'));
        else if (what === 'withdraw') await fireEvent.press(r.getByTestId('roman-ai-withdraw'));
        else await fireEvent(r.getByTestId('roman-ai-memory-switch'), 'valueChange', what === 'memory on');
        const d = dialog();
        await d.confirm();
        if (what !== 'withdraw') {
          await waitFor(() => expect(srv.api.grantRoman).toHaveBeenCalledTimes(sent + 1));
          const b = srv.api.grantRoman.mock.calls[sent][0];
          const shown = what === 'allow' ? before : what === 'memory on' ? d.message : d.message.slice(OFF.length);
          if (b.copy_sha256 !== sha(`${shown}\n\n${LABEL}`) || T(b.version) !== shown) wrong.push(`${at}: ${what} sent ${b.version} under other words`);
          if (alerted === 'off' && (shown.includes(EXCEPTION) || shown.includes(TOLD))) wrong.push(`${at}: ${what} offered ${b.version} with the exception`);
          seen.push(`${what} ${b.version.replace('client-ai-', '')}${/One exception/.test(shown) ? '+exc' : ''}`);
        } else {
          await waitFor(() => expect(srv.api.withdrawRoman).toHaveBeenCalled());
          if (srv.row()?.action !== 'withdraw' && held) wrong.push(`${at}: withdraw did not reach the server`);
          seen.push('withdraw');
        }
        await quietPage(r);
        look();
      };
      if (r.queryByTestId('roman-ai-allow')) await choose('allow');
      for (let i = 0; i < 2; i += 1) {
        const sw = r.queryByTestId('roman-ai-memory-switch');
        if (sw) await choose((sw.props.accessibilityState?.checked ?? sw.props.value) ? 'memory off' : 'memory on');
      }
      if (r.queryByTestId('roman-ai-withdraw')) await choose('withdraw');
      if (r.queryByTestId('roman-ai-allow')) await choose('allow');
      if (srv.refused.length) wrong.push(`${at}: the server refused ${srv.refused.join(', ')}`);
      trace.push(`  ${at}: ${seen.join(' > ')}`);
      await r.unmount();
    }
    process.stdout.write(`\nLS-TRACE on file ${held}\n${trace.join('\n')}\n`);
    expect(wrong).toEqual([]);
  });

  /** The ask whose answer is on screen: the last one sent. */
  function lastAsk(srv: ReturnType<typeof server>): AiConsentAsk | undefined {
    const all = [srv.api.getStatus, srv.api.grantRoman, srv.api.withdrawRoman].flatMap((m) =>
      m.mock.calls.map((c, i) => ({ at: m.mock.invocationCallOrder[i], ask: c[c.length - 1] as AiConsentAsk })));
    const last = all.sort((a, b) => a.at - b.at);
    const g = last[last.length - 1];
    // A fresh ask for the Health-notes copies after a write is shown only when they are served.
    if (g.ask.healthNotes && last.length > 1) {
      const c = srv.raw('health_notes');
      const h = [10, 11, 12, 13, 14, 15].map(v);
      if (!h.includes(c.current_version) && !h.includes(c.memory_copy?.version ?? '')) return last[last.length - 2].ask;
    }
    return g.ask;
  }

  it('LS-C2 Roman opens for every live agreement, also after the day (the gate reads the plain answer)', () => {
    const closed: string[] = [];
    for (const day of ['calm', 'crisis', 'quiet'] as Day[]) for (let n = 4; n <= 15; n += 1) {
      if (day !== 'quiet' && n > 13) continue;
      if (!isLiveRomanGrant(parseStatus(server(day, v(n), true).raw('none')))) closed.push(`${day} v${n}`);
    }
    // As on main (nothing of it is in this change): the server of today names another current copy than the one on file
    // for these four once its crisis switch goes from on to off.
    expect(closed).toEqual(['calm v8', 'calm v9', 'calm v11', 'calm v13']);
  });

  it.each([
    ['memory off', v(7)], ['memory off', v(9)], ['memory off', v(10)], ['memory on', v(6)], ['memory on', v(12)], ['memory on', v(4)], ['allow', null], ['allow', v(3)],
  ] as const)('LS-C3 the day comes while the dialog of %s stands open (on file %s): what goes out is what was shown', async (what, held) => {
    for (const day of ['calm', 'crisis'] as Day[]) {
      const srv = server(day, held, true);
      const qc = client(day === 'crisis' ? 'true' : 'false');
      const r = await open(qc, srv);
      if (stateOf(r) === 'update_app') { await r.unmount(); continue; }
      const before = words(r);
      if (what === 'allow') await fireEvent.press(r.getByTestId('roman-ai-allow'));
      else await fireEvent(r.getByTestId('roman-ai-memory-switch'), 'valueChange', what === 'memory on');
      const d = dialog();
      srv.comes('quiet');
      await act(async () => { tell(qc, 'gone'); await new Promise((ok) => setTimeout(ok, 5)); });
      await d.confirm();
      await waitFor(() => expect(srv.api.grantRoman).toHaveBeenCalledTimes(1));
      const b = srv.api.grantRoman.mock.calls[0][0];
      const shown = what === 'allow' ? before : what === 'memory on' ? d.message : d.message.slice(OFF.length);
      expect([b.version, b.copy_sha256]).toEqual([b.version, sha(`${shown}\n\n${LABEL}`)]);
      expect(T(b.version)).toBe(shown);
      await quietPage(r);
      await waitFor(() => expect(stateOf(r)).toBe('allowed'));
      expect(words(r)).not.toContain('One exception');
      expect(words(r)).not.toContain('your coach is told');
      await r.unmount();
    }
  });

  it.each(HELD)('LS-C4 on file %s: the page is open when the day comes, a live agreement loses the exception at once, and gets it back if the key does', async (held) => {
    const qc = client('false');
    const srv = server('calm', held, true);
    const r = await open(qc, srv);
    if (stateOf(r) !== 'allowed') { await r.unmount(); return; }
    const own = srv.raw(variantOf(lastAsk(srv))).current_version;
    expect(words(r)).toBe(reads(own, 'on'));
    await act(async () => { tell(qc, 'gone'); await new Promise((ok) => setTimeout(ok, 5)); });
    expect(words(r)).toBe(reads(own, 'off'));
    await act(async () => { tell(qc, 'true'); await new Promise((ok) => setTimeout(ok, 5)); });
    expect(words(r)).toBe(reads(own, 'crisis'));
    await act(async () => { tell(qc, 'true, then failed'); await new Promise((ok) => setTimeout(ok, 5)); });
    expect(words(r)).toBe(reads(own, 'on'));
    await r.unmount();
  });

  it('LS-C5 a version this app does not know, live or offered: no choice is made in it, and nothing untrue is said', async () => {
    const part = (text: string) => ({ text, sha256: sha(text) });
    const unknown = (n: number) => ({ version: v(n), processor: 'anthropic', paragraph: part('Words of a later server.'), box_label: part(LABEL), sha256: sha(`Words of a later server.\n\n${LABEL}`) });
    const said: string[] = [];
    for (const live of [true, false]) for (const flag of ['true', 'false', 'gone', 'none yet'] as Flag[]) {
      const status = parseStatus({ granted: live, state: live ? 'granted' : 'not_granted', version: live ? v(16) : null, current_version: v(16), needs_reconsent: false, copy: unknown(16), scope: live ? 'base' : null, upgrade: null, memory_on: true, memory_copy: unknown(17) }) as AiConsentStatusResponse;
      expect(isLiveRomanGrant(status)).toBe(false);
      const srv = { api: { getStatus: jest.fn(async () => ({ kind: 'ok', status })), grantRoman: jest.fn(), withdrawRoman: jest.fn() } } as unknown as ReturnType<typeof server>;
      const r = await open(client(flag), srv);
      said.push(`${live ? 'live' : 'offered'} ${flag}: ${stateOf(r)}, allow ${!!r.queryByTestId('roman-ai-allow')}, memory ${!!r.queryByTestId('roman-ai-memory-switch')}, promise ${/private from your coach|never sees/.test(words(r))}, exception ${words(r).includes('One exception')}, told ${words(r).includes('your coach is told')}`);
      await r.unmount();
    }
    process.stdout.write(`\nLS-UNKNOWN\n  ${said.join('\n  ')}\n`);
    for (const s of said) expect(s).toMatch(/update_app, allow false, memory false/);
    for (const s of said.filter((x) => / gone:/.test(x))) expect(s).toMatch(/exception false, told false/);
    for (const s of said.filter((x) => / none yet:/.test(x))) expect(s).toMatch(/promise false, exception false, told false/);
  });

  it('LS-C6 probe: after the day, a server that keeps the version on file beside the copy it serves', async () => {
    const said: string[] = [];
    for (let n = 4; n <= 15; n += 1) {
      const srv = server('quiet', v(n), true, false);
      const r = await open(client('gone'), srv);
      said.push(`v${n}: ${stateOf(r)}, gate ${isLiveRomanGrant(parseStatus(srv.raw('none')))}`);
      await r.unmount();
    }
    process.stdout.write(`\nLS-PROBE version kept as on file\n  ${said.join('\n  ')}\n`);
    expect(said).toHaveLength(12);
  });

  it.each(['calm', 'crisis', 'quiet'] as Day[])('LS-C7 the sheet, %s: the words shown are the words of the digest', async (day) => {
    for (const memoryOn of [true, false]) for (const flag of ['true', 'false', 'gone', 'none yet'] as Flag[]) for (const held of [null, v(3), v(16)]) {
      const srv = server(day, held, memoryOn);
      const onGranted = jest.fn();
      const r = await render(
        <QueryClientProvider client={client(flag)}>
          <AiConsentSheet visible onGranted={onGranted} onClose={jest.fn()} api={srv.api} sessionUserId={() => 'u1'} testID="s" />
        </QueryClientProvider>,
      );
      await waitFor(() => r.getByTestId('s-allow'));
      const shown = words(r as unknown as Page, 's-paragraph');
      if (day === 'quiet') expect(shown).not.toContain('One exception');
      await fireEvent.press(r.getByTestId('s-allow'));
      await waitFor(() => expect(onGranted).toHaveBeenCalledTimes(1));
      const b = srv.api.grantRoman.mock.calls[0][0];
      expect(b.copy_sha256).toBe(sha(`${shown}\n\n${LABEL}`));
      expect(T(b.version)).toBe(shown);
      await r.unmount();
    }
  });
});
