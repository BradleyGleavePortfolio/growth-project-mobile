/**
 * SHEET-AFTER-SHEET-M, through React Native's own Modal: the page that says a plan is needed and the page of a coach
 * code's package open by themselves, so an iPhone can refuse them; "Adjust a saved workout" opens a page with a sheet of
 * its own. (Both "Remove" questions: screens/community/__tests__/removeAsks.test.tsx.)
 */
import React, { useState } from 'react';
import { Modal, Platform, Text } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { phone } from '../testSupport/phoneWindows';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../testSupport/phoneWindows').HOST);
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', email: 'a@example.com', role: 'student', coach_id: 'c1' }) }));
jest.mock('../api/clientPaymentsApi', () => ({ clientPaymentsApi: { getEntitlement: async () => ({ ok: true, data: { active: true } }), getPackages: async () => ({ ok: true, data: [] }) } }));
jest.mock('../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../screens/join/JoinPackageScreen', () => ({ __esModule: true, default: () => null }));
const mockPlan = { id: 'copy-1', name: 'Push day', type: 'strength', exercises: [] };
let mockCopy: () => Promise<unknown>;
jest.mock('../services/api', () => ({ __esModule: true, default: { get: async () => ({ data: mockPlan }), post: () => mockCopy(), put: async () => ({ data: [] }) } }));
jest.mock('../components/coach/ai-entry/useAiEntryStatus', () => ({ useAiEntryStatus: () => ({ visible: true, status: null }) }));
jest.mock('../hooks/usePrograms', () => ({ useSavedWorkouts: () => ({ data: { pages: [{ items: [{ id: 'w1', name: 'Push day', exercise_count: 2 }] }] } }), useRefreshSavedWorkouts: () => () => undefined }));
jest.mock('../config/featureFlags', () => { const real = jest.requireActual('../config/featureFlags'); return { ...real, featureFlags: { ...real.featureFlags, mwbAutosave: true } }; });
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

import { EntitlementProvider } from '../entitlements/EntitlementProvider';
import { entitlementEvents } from '../entitlements/entitlementEvents';
import { ProtectedScreen } from '../entitlements/ProtectedScreen';
import JoinPackageHost from '../components/join/JoinPackageHost';
import { showJoin } from '../lib/joinPackage';
import { AdjustForClientEntry } from '../components/coach/ai-entry/AdjustForClient';

const realOS = Platform.OS;
const as = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const say = (what: () => void) => act(async () => { what(); });
const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const touch = (view: RenderResult) => fireEvent(view.getByTestId('window-ask-again'), 'touchEnd');
const SHEET = 'a sheet of the page';
const seen = () => (phone.up ? phone.up.props.testID ?? 'the page asked for' : 'nothing');
let close: () => void;
const Sheet = () => { const [visible, set] = useState(true); close = () => set(false); return <Modal visible={visible} testID={SHEET}><Text>Sheet</Text></Modal>; };
const refuse = () => say(() => entitlementEvents.emitRequired({ status: 402, code: 'CLIENT_ENTITLEMENT_REQUIRED', message: 'Choose a plan to continue.' }));
const join = () => say(() => showJoin({ status: 'granted', package: { id: 'p1', name: 'Strength' } } as never));

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  Object.assign(phone, { up: null, word: null, slide: 500 }); as('ios');
  mockCopy = async () => ({ data: mockPlan });
});
afterEach(() => { jest.useRealTimers(); as(realOS); });

describe('the page that says a plan is needed', () => {
  const open = async (page: React.ReactElement) => { const view = await render(<EntitlementProvider>{page}</EntitlementProvider>); await later(0); return view; };
  it.each([['stands and is closed later', <Sheet key="s" />], ['goes with its page in the same moment', <ProtectedScreen key="p"><Sheet /></ProtectedScreen>]])('an iPhone, asked for while a sheet %s: refused, and lost for the next refused request too; the first touch on the page brings it', async (_how, page) => {
    const view = await open(page);
    expect(seen()).toBe(SHEET);
    await refuse(); await later(100);
    expect(seen()).toBe(SHEET);
    await say(() => close()); await later(2000); await refuse(); await later(2000);
    expect(seen()).toBe('nothing');
    await touch(view); await later(0);
    expect(seen()).toBe('the page asked for');
    expect(view.queryByTestId('window-ask-again')).toBeNull(); // once: the page is never kept from a person
  });
  it('an iPhone, with no other window: it comes by itself, a finger in the first second changes nothing, and Not now leaves the page free', async () => {
    const view = await open(<Text>Page</Text>);
    await refuse(); const first = phone.up;
    await later(400); await touch(view);
    expect([seen(), phone.up === first]).toEqual(['the page asked for', true]);
    await fireEvent.press(view.getByTestId('paywall-close')); await later(600);
    expect([seen(), view.queryByTestId('window-ask-again')]).toEqual(['nothing', null]);
  });
  it.each(['android', 'web'])('%s: it comes over any window, and nothing lies over the page', async (os) => {
    as(os);
    const view = await open(<Sheet />);
    await refuse();
    expect([seen(), view.queryByTestId('window-ask-again')]).toEqual(['the page asked for', null]);
  });
});

describe('the page of a coach code\'s package', () => {
  it('an iPhone whose code sheet still leaves: refused, also when it is asked for again; the first touch brings it', async () => {
    const view = await render(<><Sheet /><JoinPackageHost /></>);
    await join(); await say(() => close()); await later(2000); await join(); await later(2000);
    expect(seen()).toBe('nothing');
    await touch(view); await later(0);
    expect(seen()).toBe('the page asked for');
  });
  it('a sheet that is gone in time: it comes by itself', async () => {
    phone.slide = 300;
    await render(<><Sheet /><JoinPackageHost /></>);
    await join(); await say(() => close()); await later(400);
    expect(seen()).toBe('the page asked for');
  });
});

describe('Adjust a saved workout: the page with Ask AI opens once its sheet has gone', () => {
  const pick = async (onOpened: (id: string) => void) => {
    const view = await render(<AdjustForClientEntry firstName="Sam" onOpened={onOpened} />);
    await fireEvent.press(view.getByTestId('workouts-adjust-with-ai')); await later(600);
    await say(() => { void fireEvent.press(view.getByTestId('adjust-for-client-w1')); }); await later(0);
    return view;
  };
  it.each([['ios', 'nothing', 500], ['android', 'nothing', 0]])('%s', async (os, then, ms) => {
    as(os);
    const opened: string[] = [];
    await pick((id) => opened.push(id, seen()));
    if (ms) { expect(opened).toEqual([]); await later(ms); }
    expect(opened).toEqual(['copy-1', then]);
  });
  it('closed by the coach while it copies: the page opens with the answer, as before', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockCopy = () => new Promise((r) => { answer = r; });
    const onOpened = jest.fn();
    const view = await pick(onOpened);
    await fireEvent.press(view.getByLabelText('Close')); await later(600);
    await say(() => answer({ data: mockPlan })); await later(0);
    expect(onOpened).toHaveBeenCalledWith('copy-1');
  });
});
