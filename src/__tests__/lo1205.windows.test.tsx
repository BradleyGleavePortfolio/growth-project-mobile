/** LO lens, growth-project-mobile#1205: attacks on the windows that open by themselves and on Adjust, through React Native's own Modal. */
import React, { useState } from 'react';
import { Modal, Text } from 'react-native';
import { fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { freshPhone, later, phone, say } from '../testSupport/phoneWindows';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../testSupport/phoneWindows').HOST);
let mockUser: Record<string, unknown>;
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../api/clientPaymentsApi', () => ({ clientPaymentsApi: { getEntitlement: async () => ({ ok: true, data: { active: true } }), getPackages: async () => ({ ok: true, data: [] }) } }));
jest.mock('../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../screens/join/JoinPackageScreen', () => ({ __esModule: true, default: () => null }));
const mockPlan = { id: 'copy-1', name: 'Push day', type: 'strength', exercises: [] };
let mockCopy: () => Promise<unknown>;
jest.mock('../services/api', () => ({ __esModule: true, default: { get: async () => ({ data: mockPlan }), post: () => mockCopy(), put: async () => ({ data: [] }) } }));
let mockAi = true;
jest.mock('../components/coach/ai-entry/useAiEntryStatus', () => ({ useAiEntryStatus: () => ({ visible: mockAi, status: null }) }));
const mockReads = { live: 0 }; // the lists of saved workouts that are followed now, each read again when one changes
jest.mock('../hooks/usePrograms', () => ({
  useSavedWorkouts: () => {
    jest.requireActual('react').useEffect(() => { mockReads.live += 1; return () => { mockReads.live -= 1; }; }, []);
    return { data: { pages: [{ items: [{ id: 'w1', name: 'Push day', exercise_count: 2 }] }] } };
  },
  useRefreshSavedWorkouts: () => () => undefined,
}));
jest.mock('../config/featureFlags', () => { const real = jest.requireActual('../config/featureFlags'); return { ...real, featureFlags: { ...real.featureFlags, mwbAutosave: true, iosHideNonP2PPurchases: true } }; });
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

import { EntitlementProvider, useEntitlement } from '../entitlements/EntitlementProvider';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { entitlementEvents } from '../entitlements/entitlementEvents';
import { ProtectedScreen } from '../entitlements/ProtectedScreen';
import JoinPackageHost from '../components/join/JoinPackageHost';
import { showJoin } from '../lib/joinPackage';
import { AdjustForClientEntry } from '../components/coach/ai-entry/AdjustForClient';

const touch = (view: RenderResult) => fireEvent(view.getByTestId('window-ask-again'), 'touchEnd');
const SHEET = 'a sheet of the page';
const seen = () => (phone.up ? phone.up.props.testID ?? 'the page asked for' : 'nothing');
let close: () => void;
const Sheet = () => { const [visible, set] = useState(true); close = () => set(false); return <Modal visible={visible} testID={SHEET}><Text>Sheet</Text></Modal>; };
const refuse = () => say(() => entitlementEvents.emitRequired({ status: 402, code: 'CLIENT_ENTITLEMENT_REQUIRED', message: 'Choose a plan to continue.' }));
const join = () => say(() => showJoin({ status: 'granted', package: { id: 'p1', name: 'Strength' } } as never));

beforeEach(() => { mockUser = { id: 'u1', email: 'a@example.com', role: 'student', coach_id: 'c1' }; mockAi = true; dunningLockoutStore.__resetForTests(); freshPhone(); phone.slide = 500; mockCopy = async () => ({ data: mockPlan }); });

const walk = async (ms: number) => { for (let t = 0; t < ms; t += 10) await later(10); };
const page = (what: React.ReactElement, onMessageCoach?: (code?: boolean) => void) => <EntitlementProvider onMessageCoach={onMessageCoach}>{what}</EntitlementProvider>;
const unseen = (view: RenderResult) => view.queryByTestId('window-ask-again');
const press = (view: RenderResult, id: string) => fireEvent.press(view.getByTestId(id, { includeHiddenElements: true }));
/** Refused while the sheet of a gated page goes with its page: the gate stands, the sheet that asks for a plan was refused. */
const refusedOnTheGate = async (onMessageCoach?: (code?: boolean) => void) => {
  const view = await render(page(<ProtectedScreen><Sheet /></ProtectedScreen>, onMessageCoach)); await later(0);
  await refuse(); await later(3000); expect(seen()).toBe('nothing');
  return view;
};

describe('the plan-needed page on an iPhone', () => {
  it('a client with a coach who wants to write: the first touch brings the sheet, its button goes to the coach, and nothing is left over the page', async () => {
    const went = jest.fn();
    const view = await refusedOnTheGate(went);
    await touch(view); await later(600);
    expect([seen(), went.mock.calls.length]).toEqual(['the page asked for', 0]);
    await press(view, 'paywall-message-coach'); await later(600);
    expect([seen(), went.mock.calls.length, unseen(view)]).toEqual(['nothing', 1, null]);
  });
  it('a person without a coach on the gate: "Join a coach" of the page, as a finger meets it, ends with the coach code sheet', async () => {
    mockUser = { ...mockUser, coach_id: null };
    let showCode: (on: boolean) => void = () => undefined;
    const Code = () => { const [on, set] = useState(false); showCode = set; return on ? <Modal visible testID="the coach code sheet"><Text>Code</Text></Modal> : null; };
    const view = await render(page(<><ProtectedScreen><Sheet /></ProtectedScreen><Code /></>, (code) => showCode(code === true))); await later(0);
    await refuse(); await later(3000);
    for (let taps = 0; taps < 4 && seen() !== 'the coach code sheet'; taps += 1) { // a finger meets the window, else the unseen part, else the button of the page
      if (seen() === 'the page asked for') await press(view, 'paywall-message-coach');
      else if (unseen(view)) await touch(view);
      else await press(view, 'protected-screen-message-coach');
      await later(1500);
    }
    expect(seen()).toBe('the coach code sheet');
  });
  it('the plan is active again before a finger comes: the page is free, and nothing opens', async () => {
    let check: () => Promise<boolean> = async () => false;
    const Reader = () => { check = useEntitlement().refreshEntitlement; return <Sheet />; };
    const view = await render(page(<Reader />)); await later(0);
    await refuse(); await say(() => close()); await later(2000);
    expect([seen(), !!unseen(view)]).toEqual(['nothing', true]);
    await say(() => { void check(); }); await later(0);
    expect([seen(), unseen(view)]).toEqual(['nothing', null]);
  });
  it('Not now, then the next refused request: it comes by itself, and a finger in its first second changes nothing', async () => {
    const view = await render(page(<Text>Page</Text>)); await later(0);
    for (let i = 0; i < 3; i += 1) {
      await refuse(); await later(600); expect(seen()).toBe('the page asked for');
      const first = phone.up; await touch(view); await later(100); expect(phone.up).toBe(first);
      await press(view, 'paywall-close'); await later(600);
      expect([seen(), unseen(view)]).toEqual(['nothing', null]);
    }
  });
  it('refused, brought by a finger, Not now, refused again under another window: a finger brings it again', async () => {
    const view = await refusedOnTheGate();
    await touch(view); await later(600); await press(view, 'paywall-close'); await later(600);
    expect(unseen(view)).toBeNull();
    phone.up = { props: { visible: true, testID: 'another' } };
    await refuse(); await later(100); phone.up = null; await later(2000);
    expect(seen()).toBe('nothing');
    await touch(view); await later(0); expect(seen()).toBe('the page asked for');
  });
  it('a payment lockout, and a coach: nothing lies over the page and nothing opens', async () => {
    const view = await render(page(<Text>Page</Text>)); await later(0);
    await say(() => dunningLockoutStore.reportLocked({ requestId: 'r' }));
    await refuse(); await later(1500);
    expect([seen(), unseen(view)]).toEqual(['nothing', null]);
    await view.unmount(); dunningLockoutStore.__resetForTests();
    mockUser = { ...mockUser, role: 'coach' };
    const coach = await render(page(<Text>Page</Text>)); await later(0); await refuse(); await later(1500);
    expect([seen(), unseen(coach)]).toEqual(['nothing', null]);
  });
});

describe('the page of a coach code\'s package on an iPhone', () => {
  it.each([[300, true], [390, true], [420, false], [500, false], [700, false]])('the code sheet takes %i ms to leave: the page comes without a touch: %s', async (ms, alone) => {
    phone.slide = ms;
    const view = await render(<><Sheet /><JoinPackageHost /></>);
    await join(); await say(() => close()); await walk(1500);
    expect(seen()).toBe(alone ? 'the page asked for' : 'nothing');
    if (!alone) { await touch(view); await later(0); expect(seen()).toBe('the page asked for'); }
  });
  it('a finger in the first second is lost, the next one brings the page', async () => {
    const view = await render(<><Sheet /><JoinPackageHost /></>);
    await join(); await say(() => close()); await walk(900);
    await touch(view); await later(0); expect(seen()).toBe('nothing');
    await later(600); await touch(view); await later(0); expect(seen()).toBe('the page asked for');
  });
});

describe('Adjust a saved workout', () => {
  const open = async (onOpened: (id: string) => void) => { const view = await render(<AdjustForClientEntry firstName="Sam" onOpened={onOpened} />); await press(view, 'workouts-adjust-with-ai'); await later(600); return view; };
  const pick = (view: RenderResult) => say(() => { void press(view, 'adjust-for-client-w1'); });
  it('an iPhone: closed while it copies and opened again: the answer closes the new sheet, and the page opens once that one has gone, once', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockCopy = () => new Promise((r) => { answer = r; });
    const opened: string[] = [];
    const view = await open((id) => { opened.push(id, seen()); });
    await pick(view); await later(0);
    await fireEvent.press(view.getByLabelText('Close')); await later(700);
    await press(view, 'workouts-adjust-with-ai'); await later(700);
    await say(() => answer({ data: mockPlan })); await later(400); expect(opened).toEqual([]);
    await later(200); expect(opened).toEqual(['copy-1', 'nothing']);
    await later(3000); expect(opened).toHaveLength(2);
  });
  it('an iPhone: a copy that fails leaves the sheet and its buttons, and the next try opens the page', async () => {
    mockCopy = async () => { throw new Error('offline'); };
    const opened: string[] = [];
    const view = await open((id) => { opened.push(id); });
    await pick(view); await later(700);
    expect([opened, !!phone.up]).toEqual([[], true]);
    mockCopy = async () => ({ data: mockPlan });
    await pick(view); await later(700);
    expect([opened, phone.up]).toEqual([['copy-1'], null]);
  });
  it('an iPhone: the AI answer turns off while the sheet leaves: the page with the copy still opens', async () => {
    const opened: string[] = [];
    const view = await open((id) => { opened.push(id); });
    await pick(view); await later(100);
    mockAi = false; await view.rerender(<AdjustForClientEntry firstName="Sam" onOpened={(id) => { opened.push(id); }} />);
    await later(2000);
    expect(opened).toEqual(['copy-1']);
  });
});
