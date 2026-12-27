/**
 * EDGES-C-M, fix round 1: the pages at the edges of the app in a person's hands. A short phone, larger text, a slow line, a
 * second tap. The first six cases are the red ones of the review (btest/LS-1149-r1), under plain names.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockWindow }) }));
let mockGate = 'locked';
const mockUnlock = jest.fn();
jest.mock('../../../hooks/useBiometricGate', () => {
  const real = jest.requireActual('../../../hooks/useBiometricGate');
  // A press waits for what its handler returns, and Face ID answers later here: the real retry is called and not returned.
  const own = () => { const gate = real.useBiometricGate(); return { ...gate, retry: () => { gate.retry(); } }; };
  return { ...real, useBiometricGate: () => (mockGate === 'the real one' ? own() : { status: mockGate, retry: mockUnlock }) };
});
const mockFaceId = jest.fn();
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => 'true' }));
jest.mock('expo-local-authentication', () => ({ hasHardwareAsync: async () => true, isEnrolledAsync: async () => true, authenticateAsync: () => mockFaceId() }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => true }));
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
const mockCapture = jest.fn();
jest.mock('../../../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => undefined };
let mockParams: object = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
}));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientBillingV2: true } };
});
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: { name: 'Sam Carter' } })) } }));
const mockDrops = jest.fn();
jest.mock('../../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: { getPurchaseDrops: () => mockDrops(), getPackages: async () => ({ ok: true, data: [] }), getPurchases: async () => ({ ok: true, data: [] }) },
}));

import PurchaseUnpackScreen from '../PurchaseUnpackScreen';
import { DropRow } from '../deliverables/dropRow';
import PackageDetailSurface from '../packageDetail/PackageDetailSurface';
import JoinCoachState from '../../../components/coachless/JoinCoachState';
import BiometricUnlockGate from '../../../components/BiometricUnlockGate';
import ErrorBoundary from '../../../components/ErrorBoundary';
import { StatusBarBand, STATUS_BAR_BONE } from '../../../components/StatusBarBand';
import { colors, lightTokens } from '../../../theme/tokens';

type Node = { props: Record<string, unknown>; parent: Node | null; children?: unknown[] };
type View = Awaited<ReturnType<typeof render>>;
const inside = (n: unknown, testID: string) => {
  for (let p = n as Node | null; p; p = p.parent) if (p.props.testID === testID) return true;
  return false;
};
const parent = (n: unknown) => (n as Node).parent;
const css = (n: unknown) => (StyleSheet.flatten((n as Node).props.style as object) ?? {}) as Record<string, unknown>;
const all = (n: unknown): Node[] => (n && typeof n === 'object' ? [n as Node, ...((n as Node).children ?? []).flatMap(all)] : []);
const hidden = { includeHiddenElements: true };
const band = (v: View) => css(v.getByTestId('status-bar-band', hidden)).backgroundColor;
/** The edges each phone really has: a notch, Android with three buttons, a home button. */
const edges = () => (mockWindow.height > 800 ? { top: 47, bottom: 34 } : mockWindow.width === 360 ? { top: 24, bottom: 48 } : { top: 20, bottom: 0 });
const page = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: mockWindow.width, height: mockWindow.height }, insets: { ...edges(), left: 0, right: 0 } }}>{ui}<StatusBarBand /></SafeAreaProvider>
);
const ready = {
  id: '1', asset_type: 'workout_program', asset_id: 'a', asset_revision_id: null, cadence_kind: 'immediate', display_title: 'Strength base',
  display_caption: null, fire_at: null, fired_at: '2026-05-01T10:00:00Z', status: 'fired', materialised_ref: 'm',
};
const waiting = (title: string) => ({
  ...ready, id: '2', display_title: title, status: 'pending', fired_at: null, fire_at: new Date(Date.now() + 40 * 86400000).toISOString(), materialised_ref: null,
}) as never;
const FAIL = { ok: false, reason: 'error' };
const LIST = { ok: true, data: [ready] };
/** The page with no signal, then Retry pressed and the list there. */
const afterRetry = async () => {
  mockDrops.mockResolvedValueOnce(FAIL).mockResolvedValue(LIST);
  const v = await render(page(<PurchaseUnpackScreen />));
  await waitFor(() => expect(v.getByTestId('purchase-unpack-retry')).toBeTruthy());
  const before = v.getByTestId('purchase-unpack-error-scroll');
  await fireEvent.press(v.getByTestId('purchase-unpack-retry'));
  await waitFor(() => expect(v.getByTestId('purchase-unpack-list')).toBeTruthy());
  return { v, before };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockDrops.mockReset();
  mockFaceId.mockReset();
  Object.assign(mockWindow, { width: 390, height: 844, fontScale: 1 });
  mockGate = 'locked';
  mockParams = { purchaseId: 'buy1', packageName: 'Monthly coaching' };
});

describe('What you unlocked, after Retry', () => {
  it('a second tap on Retry never lands on Done, which came up in its place and leaves the page', async () => {
    const { v } = await afterRetry();
    // The first button of the pinned part stands where Retry stood.
    await fireEvent.press(v.getByTestId('purchase-unpack-list-footer').queryAll((n) => n.props.accessibilityRole === 'button')[0]);
    expect(mockNav.navigate).not.toHaveBeenCalledWith('Home');
  });

  it('Done is itself again a moment later', async () => {
    const { v } = await afterRetry();
    await waitFor(() => expect(v.getByTestId('purchase-unpack-done')).toBeEnabled(), { timeout: 3000 });
    await fireEvent.press(v.getByTestId('purchase-unpack-done'));
    expect(mockNav.navigate).toHaveBeenCalledWith('Home');
  });

  it('a row that came up where Retry stood on a short phone does not open under the same tap', async () => {
    Object.assign(mockWindow, { width: 375, height: 667, fontScale: 1.3 });
    const { v } = await afterRetry();
    await fireEvent.press(v.getByTestId('drop-row-1'));
    await fireEvent.press(v.getByTestId('purchase-unpack-go-to-deliverables'));
    expect(mockNav.navigate).not.toHaveBeenCalled();
    await waitFor(() => expect(v.getByTestId('purchase-unpack-done')).toBeEnabled(), { timeout: 3000 });
    await fireEvent.press(v.getByTestId('drop-row-1'));
    expect(mockNav.navigate).toHaveBeenCalledWith('WorkoutAssignmentDetail', { assignmentId: 'm' });
  });

  it('the list opens at its top: it is not the scroll area the note was read in', async () => {
    const { v, before } = await afterRetry();
    expect(v.getByTestId('purchase-unpack-list-scroll') === before).toBe(false);
  });

  it('Retry asks again and stays on the page; while it asks it shows so and takes no other press', async () => {
    let answer: (r: object) => void = () => undefined;
    mockDrops.mockResolvedValueOnce(FAIL).mockReturnValue(new Promise((r) => { answer = r; }));
    const v = await render(page(<PurchaseUnpackScreen />));
    await waitFor(() => expect(v.getByTestId('purchase-unpack-retry')).toBeTruthy());
    await fireEvent.press(v.getByTestId('purchase-unpack-retry'));
    expect(mockDrops).toHaveBeenCalledTimes(2);
    expect(mockNav.navigate).not.toHaveBeenCalled();
    expect(v.getByTestId('purchase-unpack-retry').props.accessibilityState).toMatchObject({ busy: true });
    await fireEvent.press(v.getByTestId('purchase-unpack-retry'));
    expect(mockDrops).toHaveBeenCalledTimes(2);
    await act(async () => { answer(FAIL); });
    expect(v.getByText('What is included did not load')).toBeTruthy();
    await waitFor(() => expect(v.getByTestId('purchase-unpack-retry')).toBeEnabled(), { timeout: 3000 });
  });

  it('on a short phone with larger text the two buttons follow the page; on a taller one they are pinned', async () => {
    mockDrops.mockResolvedValue(LIST);
    for (const [size, pinned] of [[{ width: 375, height: 667, fontScale: 1.3 }, false], [{ width: 390, height: 844, fontScale: 1 }, true]] as const) {
      Object.assign(mockWindow, size);
      const v = await render(page(<PurchaseUnpackScreen />));
      await waitFor(() => expect(v.getByTestId('purchase-unpack-list')).toBeTruthy());
      for (const id of ['purchase-unpack-done', 'purchase-unpack-go-to-deliverables']) {
        expect(inside(v.getByTestId(id), pinned ? 'purchase-unpack-list-footer' : 'purchase-unpack-list-scroll')).toBe(true);
      }
      await v.unmount();
    }
  });
});

describe('What you unlocked, its top', () => {
  it('on a slow line it has its Back, also when the caller gave no plan name', async () => {
    mockParams = { purchaseId: 'buy1' };
    mockDrops.mockReturnValue(new Promise(() => undefined));
    const v = await render(page(<PurchaseUnpackScreen />));
    expect(v.getByTestId('purchase-unpack-skeleton', hidden)).toBeTruthy();
    const back = v.getByRole('button', { name: 'Back' });
    expect(Math.min(Number(css(back).width), Number(css(back).height))).toBeGreaterThanOrEqual(44); // a finger finds it
    await fireEvent.press(back);
    expect(mockNav.goBack).toHaveBeenCalledTimes(1);
    expect(v.queryAllByRole('header')).toHaveLength(0);
  });

  it.each([
    ['not loaded', FAIL, 'purchase-unpack-error', 'What is included did not load'],
    ['no list here', { ok: false, reason: 'not_configured' }, 'purchase-unpack-not-configured', 'Purchase complete'],
    ['nothing released', { ok: true, data: [] }, 'purchase-unpack-empty', 'Nothing released yet.'],
    ['the list', LIST, 'purchase-unpack-list', 'Purchase complete'],
  ])('%s, and nothing names the plan: the page\'s own words stand on the green, once, and no heading is empty', async (_n, answer, id, title) => {
    mockParams = { purchaseId: 'buy1' };
    mockDrops.mockResolvedValue(answer);
    const v = await render(page(<PurchaseUnpackScreen />));
    await waitFor(() => expect(v.getByTestId(id)).toBeTruthy());
    expect(v.getAllByText(title)).toHaveLength(1);
    expect(inside(v.getByText(title), 'purchase-unpack-receipt')).toBe(true);
    expect(v.getAllByRole('header').map((h) => String(h.props.children).trim().length > 0)).not.toContain(false);
    expect(v.getByRole('button', { name: 'Back' })).toBeTruthy();
  });

  it('the title on the green stops growing at 130 percent, so it leaves room for the page', async () => {
    mockDrops.mockResolvedValue(LIST);
    const v = await render(page(<PurchaseUnpackScreen />));
    expect(v.getByText('Monthly coaching').props.maxFontSizeMultiplier).toBe(1.3);
  });

  it('while it loads the lines can be seen on the paper, as on the other green pages', async () => {
    mockDrops.mockReturnValue(new Promise(() => undefined));
    const v = await render(page(<PurchaseUnpackScreen />));
    const fills = all(v.getByTestId('purchase-unpack-skeleton', hidden)).map((n) => css(n).backgroundColor).filter(Boolean);
    expect(fills).toContain(lightTokens.data.trackLight);
    expect(fills).not.toContain(colors.cream);
  });
});

describe('a waiting row', () => {
  const row = async (title: string, size: object) => {
    Object.assign(mockWindow, size);
    const v = await render(page(<DropRow variant="upcoming" onPress={jest.fn()} drop={waiting(title)} />));
    const name = v.getByText(title);
    return { name, under: parent(v.getByText(/^Unlocks /)) === parent(name), v };
  };

  it('with larger text puts the day under the name, so the name keeps its whole line', async () => {
    expect((await row('Transformation check-in', { width: 360, height: 640, fontScale: 1.3 })).under).toBe(true);
  });

  it.each([
    [390, 1, false], [375, 1, false], [360, 1, false], [320, 1, true], [320, 1.15, true], [360, 1.3, true], [390, 1.3, true], [390, 1.45, true], [320, 2, true],
  ])('%s wide at %s: the day under the name is %s', async (width, fontScale, under) => {
    expect((await row('Transformation check-in', { width, fontScale })).under).toBe(under);
  });

  it.each([[320, 1], [360, 1.15], [390, 1.3]])('%s wide at %s a short name has its day under it too, so the rows of a list stay alike', async (width, fontScale) => {
    expect((await row('Food targets', { width, fontScale })).under).toBe(true);
  });

  // Each word's width in Inter 500 with the row's letter spacing, in ems, measured in the font file itself.
  it.each([
    ['Transformation', 7.16], ['Accountability', 6.75], ['Hypertrophy', 5.92], ['conditioning', 5.8], ['Understanding', 6.95], ['fundamentals', 6.43],
    ['Recommendations', 8.74], ['Communication', 7.39], ['Cardiorespiratory', 8.2], ['TRANSFORMATION', 9.26], ['macronutrients', 7.11],
  ])('%s is never broken inside the word, at 320, 360 and 390 wide up to 200 percent', async (word, ems) => {
    for (const width of [320, 360, 390]) {
      for (const fontScale of [1, 1.15, 1.3, 1.45, 1.6, 2]) {
        const { name, under, v } = await row(`Week 2 ${word}`, { width, fontScale });
        // The row: 24 at each side, the mark's 24 and a gap of 12; beside the name the day takes up to 38 percent and a gap.
        const room = width - 48 - 36 - (under ? 0 : 0.38 * (width - 48) + 12);
        const cap = Number(name.props.maxFontSizeMultiplier ?? 99);
        expect(cap).toBeGreaterThanOrEqual(1);
        expect(Math.min(fontScale, cap) * 16 * ems).toBeLessThanOrEqual(room);
        await v.unmount();
      }
    }
  });
});

describe('Join a coach', () => {
  it('stays in sight on a small phone with larger text, as on main', async () => {
    Object.assign(mockWindow, { width: 375, height: 667, fontScale: 1.3 });
    const v = await render(page(<JoinCoachState roman title="Roman works with a coach" body="The body" onBack={jest.fn()} testID="lock" />));
    expect(inside(v.getByTestId('lock-join'), 'lock-footer')).toBe(true);
  });

  // Where the crisis line and the button do not both fit, Roman's button rolls under the line (fix round 2, crisisLineInSight.test.tsx).
  it.each([[390, 844, 1, true], [390, 844, 1.6, true], [390, 844, 1.64, true], [390, 844, 1.66, false], [360, 640, 1.15, true], [360, 640, 1.3, false], [320, 568, 2, false]])('%s by %s at %s: one button on both pages, pinned (on Roman: %s)', async (width, height, fontScale, romanPinned) => {
    Object.assign(mockWindow, { width, height, fontScale });
    for (const ui of [
      <JoinCoachState key="r" roman title="Roman works with a coach" body="The body" onBack={jest.fn()} testID="lock" />,
      <JoinCoachState key="c" title="Community comes with a coach" body="The body" edges={['top']} extra={<Text>the card</Text>} testID="lock" />,
    ]) {
      const v = await render(page(ui));
      expect(v.getAllByRole('button', { name: 'Join a coach' })).toHaveLength(1);
      const pinned = ui.key === 'c' || romanPinned;
      expect(inside(v.getByTestId('lock-join'), 'lock-footer')).toBe(pinned);
      expect(inside(v.getByTestId('lock-join'), 'lock-scroll')).toBe(!pinned);
      expect(inside(v.getByText('The body'), 'lock-scroll')).toBe(true);
      await v.unmount();
    }
  });

  it.each([
    [390, 844, 1, true], [390, 844, 1.3, true], [375, 667, 1, true], [390, 844, 1.6, false], [375, 667, 1.3, false], [360, 640, 1, false], [360, 640, 1.3, false], [320, 568, 1, false],
  ])('Roman, %s by %s at %s: the face is there (%s), or makes room so that the crisis line stands over the button', async (width, height, fontScale, face) => {
    Object.assign(mockWindow, { width, height, fontScale });
    const v = await render(page(<JoinCoachState roman title="Roman works with a coach" body="The body" onBack={jest.fn()} testID="lock" />));
    expect(!!v.queryByTestId('edge-seal', hidden)).toBe(face);
    expect(inside(v.getByTestId('lock-crisis'), 'lock-scroll')).toBe(true);
    expect(v.getByText('Contact support')).toBeTruthy();
  });

  it.each([[390, 844, 1, true], [375, 667, 1, true], [375, 667, 1.3, false], [360, 640, 0.9, true], [360, 640, 1, false], [360, 640, 1.3, false], [320, 568, 1, false]])('Community with a former coach, %s by %s at %s: the mark is there (%s), or makes room so that the card stands over the pinned button', async (width, height, fontScale, mark) => {
    Object.assign(mockWindow, { width, height, fontScale });
    const v = await render(page(<JoinCoachState title="Community comes with a coach" body="The body" edges={['top']} extra={<Text>the card</Text>} testID="lock" />));
    expect(!!v.queryByTestId('edge-seal', hidden)).toBe(mark);
    expect(inside(v.getByText('the card'), 'lock-scroll')).toBe(true);
  });

  it('a page with neither keeps its mark at every size', async () => {
    Object.assign(mockWindow, { width: 360, height: 640, fontScale: 1.3 });
    for (const ui of [
      <JoinCoachState key="c" title="Community comes with a coach" body="The body" edges={['top']} testID="lock" />,
      <JoinCoachState key="o" roman title="Roman is off" body="The body" action={{ label: 'Turn on', onPress: jest.fn() }} testID="lock" />,
    ]) {
      const v = await render(page(ui));
      expect(v.getByTestId('edge-seal', hidden)).toBeTruthy();
      expect(v.queryByTestId('lock-crisis')).toBeNull();
      await v.unmount();
    }
  });
});

describe('the app lock', () => {
  const lock = page(<BiometricUnlockGate><Text>app</Text></BiometricUnlockGate>);
  const turn = async (v: View, status: string) => { mockGate = status; await act(async () => { v.rerender(page(<BiometricUnlockGate><Text>app</Text></BiometricUnlockGate>)); }); };

  it('Unlock pressed on the green lock page does not turn the whole phone to white while Face ID is asked', async () => {
    const v = await render(lock);
    await turn(v, 'checking');
    expect(band(v)).toBe(lightTokens.surface.forestBand);
  });

  it('while Face ID is asked the page stays, nothing of the app shows, and Unlock does not ask twice', async () => {
    const v = await render(lock);
    await fireEvent.press(v.getByTestId('biometric-gate-unlock'));
    expect(mockUnlock).toHaveBeenCalledTimes(1);
    await turn(v, 'checking');
    expect(v.getByText('Locked')).toBeTruthy();
    expect(v.queryByText('app')).toBeNull();
    expect(v.getByTestId('biometric-gate-unlock').props.accessibilityState).toMatchObject({ busy: true, disabled: true }); // a screen reader says so
    await fireEvent.press(v.getByTestId('biometric-gate-unlock'));
    expect(mockUnlock).toHaveBeenCalledTimes(1);
    await turn(v, 'locked');
    expect(v.getByTestId('biometric-gate-unlock').props.accessibilityState).toMatchObject({ busy: false });
    await fireEvent.press(v.getByTestId('biometric-gate-unlock'));
    expect(mockUnlock).toHaveBeenCalledTimes(2);
  });

  it('with the phone\'s own check behind it: two taps ask Face ID once, green from start to end, then the app opens', async () => {
    mockGate = 'the real one';
    let answer: (r: object) => void = () => undefined;
    mockFaceId.mockResolvedValueOnce({ success: false }).mockReturnValue(new Promise((r) => { answer = r; }));
    const v = await render(lock);
    await waitFor(() => expect(v.getByText('Locked')).toBeTruthy());
    await fireEvent.press(v.getByTestId('biometric-gate-unlock'));
    await fireEvent.press(v.getByTestId('biometric-gate-unlock'));
    expect(mockFaceId).toHaveBeenCalledTimes(2); // the first check and this one
    expect(v.getByText('Locked')).toBeTruthy();
    expect(v.queryByText('app')).toBeNull();
    expect(band(v)).toBe(lightTokens.surface.forestBand);
    await act(async () => { answer({ success: true }); });
    expect(v.getByText('app')).toBeTruthy();
    expect(band(v)).toBe(STATUS_BAR_BONE);
  });

  it('the first check, and the check after a time away from the open app, stay on the plain white page', async () => {
    mockGate = 'checking';
    const v = await render(lock);
    expect(v.getByTestId('biometric-gate-checking')).toBeTruthy();
    await turn(v, 'locked');
    await turn(v, 'unlocked');
    expect(v.getByText('app')).toBeTruthy();
    await turn(v, 'checking');
    expect(v.getByTestId('biometric-gate-checking')).toBeTruthy();
    expect(v.queryByText('app')).toBeNull();
    expect(band(v)).toBe(STATUS_BAR_BONE);
  });

  it('its button clears the home bar, and does not leave that room twice over a tab bar', async () => {
    const v = await render(lock);
    const foot = () => css(parent(v.getByTestId('biometric-gate-unlock'))).paddingBottom;
    const root = parent(parent(v.getByTestId('biometric-gate-unlock')));
    await fireEvent(root as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } } });
    expect(foot()).toBe(42);
    await fireEvent(root as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 761 } } });
    expect(foot()).toBe(24);
  });
});

it('something went wrong: the error is sent to the crash log, once', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const error = new Error('made up');
  const Boom = () => { throw error; };
  await render(page(<ErrorBoundary><Boom /></ErrorBoundary>));
  expect(mockCapture).toHaveBeenCalledTimes(1);
  expect(mockCapture).toHaveBeenCalledWith(error, { componentStack: expect.stringContaining('Boom') });
  (console.error as jest.Mock).mockRestore();
});

it('the pay page of a coach with no readable name draws no check disc on the green before anything is paid, as on main', async () => {
  const v = await render(page(
    <PackageDetailSurface
      mode="buyer" onPay={jest.fn()}
      // PackageCheckoutScreen's withRealName hands '' over when the saved name is an address.
      package={{ id: 'p', title: 'Monthly coaching', description: null, priceCents: 14900, currency: 'usd', billingInterval: 'month', intervalCount: 1, trialDays: null, features: [], coach: { displayName: '', bio: null } } as never}
    />,
  ));
  expect(v.getByText('Monthly coaching')).toBeTruthy();
  expect(v.queryByTestId('coach-mark', hidden)).toBeNull();
});
