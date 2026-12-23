/**
 * Review LS round 3 of growth-project-mobile#1144: "Who can see your data" on Trust & Privacy, open under its tab, against what
 * the server knows. The account is the real one (useCurrentUser over the real user cache). Every order of up to five steps.
 */
import React from 'react';
import { writeFileSync } from 'fs';
import { act, render } from '@testing-library/react-native';
import TrustCenterScreen from '../../TrustCenterScreen';
import { readCoachSharing } from '../../../api/coachSharingApi';
import { clearUserCache, patchUserCache, setUserCache } from '../../../lib/userCache';
import { authEvents } from '../../../utils/authEvents';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
let mockFlags: Record<string, boolean> = {};
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: mockFlags }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => { throw new Error('off'); }), post: jest.fn() } }));
jest.mock('../../../api/coachSharingApi', () => ({ readCoachSharing: jest.fn() }));

const COACH = /^Your coach — everything you log/;
const ROMAN_COACH = /^Not your coach — your Roman conversations/;
const ROMAN_ALONE = 'Your Roman conversations are kept until you delete them or your account';
const settle = () => act(async () => { for (let i = 0; i < 3; i += 1) await new Promise((done) => setTimeout(done, 0)); });
const focus = new Set<() => void>();
const navigation = { goBack: jest.fn(), navigate: jest.fn(), getState: () => ({ type: 'stack' }), getParent: () => undefined, addListener: (_: string, cb: () => void) => { focus.add(cb); return () => focus.delete(cb); } };
const back = async () => { await act(async () => { focus.forEach((cb) => cb()); }); await settle(); };

let server: string | null = null; // the coach the server holds
let signal = true;
let reads = 0;
beforeEach(() => {
  focus.clear(); server = null; signal = true; reads = 0; mockFlags = {};
  jest.mocked(readCoachSharing).mockImplementation(async () => { reads += 1; return (!signal ? { kind: 'error' } : server ? { kind: 'ok', state: { coachId: server } } : { kind: 'no_coach' }) as never; });
});
const ALEX = { id: 'u', email: 'alex@example.com', role: 'student' };

const STEPS: Record<string, () => Promise<void>> = {
  'join on Home': async () => { server = 'c'; await act(async () => { await patchUserCache({ coach_id: 'c' }); }); }, // CoachCodeSheet, joinPackage, learnServerCoach
  'join in Settings': async () => { server = 'c'; await act(async () => { await patchUserCache({ coach_id: 'c' }); authEvents.emit('login'); }); await settle(); }, // AddCoachCodeScreen
  'left': async () => { server = null; }, // on the server alone; nothing on the phone hears of it
  'the phone hears it (cached account alone)': async () => { await act(async () => { await patchUserCache({ coach_id: '' }); }); },
  'the phone hears it (told to everybody)': async () => { await act(async () => { await patchUserCache({ coach_id: '' }); authEvents.emit('login'); }); await settle(); },
  'back': async () => { signal = true; await back(); },
  'back, no signal': async () => { signal = false; await back(); signal = true; },
};
const named = (ui: Awaited<ReturnType<typeof render>>) => ({ coach: !!ui.queryByText(COACH), romanCoach: !!ui.queryByText(ROMAN_COACH), roman: !!ui.queryByText(ROMAN_ALONE) });

it('every order of up to five steps, opened with a coach and without one', async () => {
  const out: Record<string, unknown> = {};
  const names = Object.keys(STEPS);
  const orders: string[][] = [[]];
  for (let from = 0, n = 0; n < 5; n += 1) { const end = orders.length; for (; from < end; from += 1) for (const s of names) orders.push([...orders[from], s]); }
  for (const start of ['c', null]) for (const order of orders.filter((o) => o.length && /^back/.test(o[o.length - 1]))) {
    // no step without a sense: a join with a coach there already, a leave with none
    let has = start; let fits = true;
    for (const s of order) { if (/^join/.test(s)) { if (has) fits = false; has = 'c'; } if (s === 'left') { if (!has) fits = false; has = null; } if (/^the phone hears/.test(s) && (has || !order.slice(0, order.indexOf(s)).includes('left'))) fits = false; }
    if (!fits) continue;
    focus.clear(); server = start; signal = true; reads = 0;
    await clearUserCache(); await setUserCache({ ...ALEX, coach_id: start ?? '' });
    const ui = await render(<TrustCenterScreen navigation={navigation as never} />);
    await settle();
    for (const s of order) await STEPS[s]();
    out[`${start ? 'coach' : 'none'} > ${order.join(' > ')}`] = { ...named(ui), server: !!server, reads };
    await ui.unmount();
  }
  if (process.env.LS_OUT) writeFileSync(process.env.LS_OUT, JSON.stringify(out, null, 1));
  expect(Object.keys(out).length).toBeGreaterThan(50);
}, 900000);
