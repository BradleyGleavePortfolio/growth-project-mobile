/**
 * EDGES-C-M: the opening, locked and error pages wear the owner's Style C (MOCK-C7 B_welcome, B_loading, B_invite;
 * MOCK-C5 C_locked, C_empty, C_end; MOCK-C3 B_cap). Look only: what each page does, and every word, is pinned by its
 * own suites. The navigator, the insets and the status band are the real ones.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, NavigationContext, createNavigationContainerRef } from '@react-navigation/native';
import * as fs from 'fs';
import * as path from 'path';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('../../services/sentry', () => ({ captureError: jest.fn() }));
let mockGate = 'locked';
const mockRetry = jest.fn();
jest.mock('../../hooks/useBiometricGate', () => ({ useBiometricGate: () => ({ status: mockGate, retry: mockRetry }) }));
let mockNoCoach = false;
jest.mock('../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => mockNoCoach }));
const mockPackages = jest.fn();
jest.mock('../../api/clientPaymentsApi', () => ({ clientPaymentsApi: { getPackages: () => mockPackages(), getEntitlement: jest.fn() } }));
jest.mock('../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));

import { StatusBarBand, STATUS_BAR_BONE } from '../StatusBarBand';
import { StartupErrorScreen, StartupPending, STARTUP_ERROR_COPY } from '../StartupErrorScreen';
import ErrorBoundary from '../ErrorBoundary';
import { backBarLayout } from '../EdgeMasthead';
import BiometricUnlockGate from '../BiometricUnlockGate';
import AiDailyCapModal from '../ai/AiDailyCapModal';
import JoinCoachState from '../coachless/JoinCoachState';
import { ProtectedScreen } from '../../entitlements/ProtectedScreen';
import { PaywallSheet } from '../../entitlements/PaywallSheet';
import * as Entitlement from '../../entitlements/EntitlementProvider';
import * as Theme from '../../theme/ThemeProvider';
import { featureFlags } from '../../config/featureFlags';
import { AI_DAILY_CAP_TITLE } from '../../lib/ai/aiDailyCap';
import { colors, layout, lightTokens, radius } from '../../theme/tokens';

type Node = { type?: string; props: Record<string, unknown>; parent: Node | null; children?: unknown[] };
type View = Awaited<ReturnType<typeof render>>;
const FOREST = lightTokens.surface.forestBand;
const GREEN = lightTokens.surface.masthead;
const CREAM = lightTokens.textOnAccent;
const css = (n: unknown) => {
  const st = (n as Node).props.style;
  return (StyleSheet.flatten((typeof st === 'function' ? st({ pressed: false }) : st) as object) ?? {}) as Record<string, unknown>;
};
/** The first ground painted behind a node. */
const ground = (n: unknown): unknown => {
  for (let p = (n as Node).parent; p; p = p.parent) if (css(p).backgroundColor) return css(p).backgroundColor;
  return null;
};
const all = (n: unknown): Node[] => (n && typeof n === 'object' ? [n as Node, ...((n as Node).children ?? []).flatMap(all)] : []);
const hidden = { includeHiddenElements: true };
const band = (v: View) => css(v.getByTestId('status-bar-band', hidden)).backgroundColor;

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const page = (ui: React.ReactElement) => <SafeAreaProvider initialMetrics={metrics}>{ui}<StatusBarBand /></SafeAreaProvider>;
const Tab = createBottomTabNavigator();
const nav = createNavigationContainerRef<Record<string, undefined>>();
/** The page in the first of two tabs, the second a plain light one. */
const inTab = (ui: React.ReactElement) => page(
  <NavigationContainer ref={nav}>
    <Tab.Navigator screenOptions={{ headerShown: false }}>
      <Tab.Screen name="A">{() => ui}</Tab.Screen>
      <Tab.Screen name="B">{() => <Text>plain page</Text>}</Tab.Screen>
    </Tab.Navigator>
  </NavigationContainer>,
);
const Boom = () => { throw new Error('made up'); };

/** The one button: full width, 54 pt, corner 12; cream on a green page, forest on the paper. */
function expectButton(button: unknown, label: unknown, on: 'forest' | 'paper') {
  expect(css(button)).toMatchObject({
    minHeight: layout.buttonHeight, borderRadius: radius.button, alignSelf: 'stretch', backgroundColor: on === 'forest' ? CREAM : lightTokens.accent,
  });
  expect(css(label).color).toBe(on === 'forest' ? FOREST : CREAM);
}
const expectTitle = (title: unknown) => {
  expect((title as Node).props.accessibilityRole).toBe('header');
  expect(css(title)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontWeight: '400', color: CREAM });
};
/** The gold ring around the page's mark. */
const expectSeal = (v: View) => expect(css(v.getByTestId('edge-seal', hidden))).toMatchObject({ borderColor: colors.romanAccent, borderWidth: 2, backgroundColor: lightTokens.bgSurface });

const context = (over: object = {}) => ({
  entitlementActive: false, checking: false, status: 'inactive', confirmedActive: false, refreshEntitlement: jest.fn(async () => false), openPlans: jest.fn(),
  paywallVisible: false, paywallMessage: null, dismissPaywall: jest.fn(), messageCoach: jest.fn(), renewal: undefined, ...over,
}) as ReturnType<typeof Entitlement.useEntitlement>;
const entitled = (over: object = {}) => jest.spyOn(Entitlement, 'useEntitlement').mockReturnValue(context(over));

beforeEach(() => {
  jest.restoreAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  mockGate = 'locked';
  mockNoCoach = false;
  mockPackages.mockResolvedValue({ ok: true, data: [] });
});

describe('the app did not start', () => {
  it.each(['server', 'device'] as const)('%s: a full forest page, Roman in the gold ring, one cream button', async (kind) => {
    const v = await render(page(<StartupErrorScreen kind={kind} onRetry={jest.fn()} />));
    const line = v.getByText(STARTUP_ERROR_COPY[kind]);
    expectTitle(line);
    expect(ground(line)).toBe(FOREST);
    expectSeal(v);
    expect(v.getByTestId('startup-error-roman', hidden)).toBeTruthy();
    expectButton(v.getByTestId('startup-error-retry'), v.getByText('Try again'), 'forest');
    expect(band(v)).toBe(FOREST);
  });

  it('opening still waits on the white of the opening screen, and the band goes back to it', async () => {
    const v = await render(page(<StartupErrorScreen onRetry={jest.fn()} />));
    await v.rerender(page(<StartupPending onRetry={jest.fn()} />));
    expect(css(v.getByTestId('startup-pending')).backgroundColor).toBe(lightTokens.bgPrimary);
    expect(band(v)).toBe(STATUS_BAR_BONE);
  });
});

describe('something went wrong', () => {
  it('full: a forest page with its title, sentence and one cream button; Try Again gives the page and the band back', async () => {
    let broken = true;
    const Page = () => { if (broken) throw new Error('made up'); return <Text>the page</Text>; };
    const v = await render(page(<ErrorBoundary><Page /></ErrorBoundary>));
    const title = v.getByText('Something went wrong');
    expectTitle(title);
    expect(ground(title)).toBe(FOREST);
    expect(css(v.getByText('The app ran into an unexpected error. Please try again.')).color).toBe(CREAM);
    expectSeal(v);
    expectButton(v.getByRole('button'), v.getByText('Try Again'), 'forest');
    expect(band(v)).toBe(FOREST);
    broken = false;
    await fireEvent.press(v.getByRole('button'));
    expect(v.getByText('the page')).toBeTruthy();
    expect(band(v)).toBe(STATUS_BAR_BONE);
  });

  it('keeps its own values: it draws when the theme itself is what failed', async () => {
    jest.spyOn(Theme, 'useTheme').mockImplementation(() => { throw new Error('no theme'); });
    const v = await render(page(<ErrorBoundary><Boom /></ErrorBoundary>));
    expect(ground(v.getByText('Something went wrong'))).toBe(FOREST);
    expectButton(v.getByRole('button'), v.getByText('Try Again'), 'forest');
  });

  it('inside a tab: the band is green only while that tab is in front', async () => {
    const v = await render(inTab(<ErrorBoundary><Boom /></ErrorBoundary>));
    expect(band(v)).toBe(FOREST);
    await act(async () => { nav.navigate('B'); });
    expect(band(v)).toBe(STATUS_BAR_BONE);
  });

  it.each([['one part of a page', 342, 280], ['the same with the largest text', 342, 1200], ['a low part, edge to edge', 750, 280]])('inside a page (%s): a forest card that leaves the status bar alone', async (_n, width, height) => {
    const v = await render(page(<ErrorBoundary><Boom /></ErrorBoundary>));
    await fireEvent(v.getByTestId('error-boundary'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } } });
    expect(css(v.getByTestId('error-boundary'))).toMatchObject({ backgroundColor: FOREST, borderRadius: radius.sheet });
    // Its height is its own: a flex here folds it to nothing inside a scrolling page.
    expect(css(v.getByTestId('error-boundary')).flex).toBeUndefined();
    expect(band(v)).toBe(STATUS_BAR_BONE);
  });
});

describe('the app lock', () => {
  it('not unlocked: a full forest page and one cream button', async () => {
    const v = await render(page(<BiometricUnlockGate><Text>app</Text></BiometricUnlockGate>));
    expectTitle(v.getByText('Locked'));
    expect(ground(v.getByText('Locked'))).toBe(FOREST);
    expect(css(v.getByText('Use Face ID, Touch ID, or your passcode to continue.')).color).toBe(CREAM);
    expectSeal(v);
    expectButton(v.getByTestId('biometric-gate-unlock'), v.getByText('Unlock'), 'forest');
    expect(v.getByLabelText('Try unlocking again')).toBeTruthy();
    expect(band(v)).toBe(FOREST);
  });

  it('while it checks: still the plain white of the opening screen', async () => {
    mockGate = 'checking';
    const v = await render(page(<BiometricUnlockGate><Text>app</Text></BiometricUnlockGate>));
    expect(css(v.getByTestId('biometric-gate-checking')).backgroundColor).toBe(lightTokens.bgPrimary);
    expect(band(v)).toBe(STATUS_BAR_BONE);
  });
});

describe('plan needed, the full page', () => {
  const GATES: [string, object, { hide?: boolean; noCoach?: boolean }, string, string, string][] = [
    ['iPhone: the coach manages access', {}, { hide: true }, 'protected-screen-coach-managed', 'Your coach manages your access', 'Message your coach'],
    ['Android: choose a plan', {}, { hide: false }, 'protected-screen-paywall', 'Choose a Plan', 'View Plans'],
    ['no coach', {}, { hide: true, noCoach: true }, 'protected-screen-coach-managed', 'This part comes with a coach', 'Join a coach'],
    ['access not checked', { entitlementActive: null, status: 'unavailable' }, { hide: true }, 'protected-screen-check-failed', 'Your access could not be checked', 'Try again'],
  ];
  it.each(GATES)('%s: the title on the green, the sentence and one forest button on the paper', async (_n, state, set, id, title, label) => {
    jest.replaceProperty(featureFlags, 'iosHideNonP2PPurchases', !!set.hide);
    mockNoCoach = !!set.noCoach;
    entitled(state);
    const v = await render(inTab(<ProtectedScreen><Text>paid</Text></ProtectedScreen>));
    expect(v.getByTestId(id)).toBeTruthy();
    expectTitle(v.getByText(title));
    expect(ground(v.getByText(title))).toBe(GREEN);
    expectSeal(v);
    const button = v.getByRole('button', { name: label });
    expectButton(button, v.getByText(label), 'paper');
    expect(ground(button)).toBe(lightTokens.bgPrimary);
    expect(all(v.getByTestId(id)).some((n) => css(n).color === colors.graphite)).toBe(true);
    expect(band(v)).toBe(GREEN);
  });

  it('while access is read the green is already there', async () => {
    entitled({ entitlementActive: null, status: 'loading' });
    const v = await render(inTab(<ProtectedScreen><Text>paid</Text></ProtectedScreen>));
    expect(all(v.getByTestId('protected-screen-loading')).some((n) => css(n).backgroundColor === GREEN)).toBe(true);
    expect(band(v)).toBe(GREEN);
  });

  it('under the stack\'s own Back bar the bar is green too, no gap over the title, and the bar goes back after', async () => {
    entitled();
    const setOptions = jest.fn();
    const navigation = { setOptions, isFocused: () => true, addListener: () => () => undefined } as never;
    const top = (v: View) => css(v.getByTestId('edge-masthead', hidden)).paddingTop;
    const v = await render(page(
      <NavigationContext.Provider value={navigation}>{backBarLayout({ options: {}, children: <ProtectedScreen><Text>paid</Text></ProtectedScreen> })}</NavigationContext.Provider>,
    ));
    expect(setOptions).toHaveBeenLastCalledWith({ headerStyle: { backgroundColor: GREEN }, headerTintColor: CREAM });
    expect(top(v)).toBe(0);
    entitled({ entitlementActive: true, status: 'active' });
    await v.rerender(page(
      <NavigationContext.Provider value={navigation}>{backBarLayout({ options: {}, children: <ProtectedScreen><Text>paid</Text></ProtectedScreen> })}</NavigationContext.Provider>,
    ));
    expect(v.getByText('paid')).toBeTruthy();
    expect(setOptions).toHaveBeenLastCalledWith({ headerStyle: { backgroundColor: colors.bone }, headerTintColor: colors.ink });
    entitled();
    const open = await render(inTab(<ProtectedScreen><Text>paid</Text></ProtectedScreen>));
    expect(top(open)).toBe(47);
  });

  it('a stack that draws a Back bar tells its pages, one by one', async () => {
    entitled();
    const Stack = createNativeStackNavigator();
    const under = async (options: object) => {
      const v = await render(page(
        <NavigationContainer><Stack.Navigator screenOptions={{ headerShown: true }} screenLayout={backBarLayout}><Stack.Screen name="A" options={options}>{() => <ProtectedScreen><Text>paid</Text></ProtectedScreen>}</Stack.Screen></Stack.Navigator></NavigationContainer>,
      ));
      return css(v.getByTestId('edge-masthead', hidden)).paddingTop;
    };
    expect(await under({})).toBe(0);
    expect(await under({ headerShown: false })).toBe(47);
  });

  it('each stack of the app with a closed page under its Back bar tells its pages', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'navigation', 'ClientNavigator.tsx'), 'utf8');
    const seen: string[] = [];
    for (const [stack, name, rest] of src.matchAll(/<(\w+)\.Navigator\s([\s\S]*?)<\/\1\.Navigator>/g)) {
      const options = rest.slice(0, rest.indexOf('.Screen '));
      const shown = (text: string, otherwise: boolean) => (/headerShown: true|backOnlyHeader\(/.test(text) ? true : /headerShown: false/.test(text) ? false : otherwise);
      const closed = [...stack.matchAll(/<\w+\.Screen\s[\s\S]*?\/>/g)].map(([screen]) => screen).filter((screen) => {
        const made = src.match(new RegExp(`const ${screen.match(/\b(Protected\w+)\b/)?.[1]} = withProtectedScreen\\((.*)\\);`))?.[1];
        // OWN pages are the client's own: never closed, so never this page.
        return made && !/, OWN$/.test(made);
      });
      if (closed.some((screen) => shown(screen, shown(options, true)))) { seen.push(name); expect(options).toContain('screenLayout={backBarLayout}'); }
    }
    expect(seen).toEqual(['CalendarStackNav']);
  });
});

describe('plan needed, the sheet', () => {
  const sheet = (v: View, id: string) => v.getByTestId(id);

  it('iPhone: a white sheet with the gold top rule, a serif title, one forest button and a quiet link', async () => {
    jest.replaceProperty(featureFlags, 'iosHideNonP2PPurchases', true);
    const v = await render(page(<PaywallSheet visible onClose={jest.fn()} onSubscribe={jest.fn()} onMessageCoach={jest.fn()} />));
    expect(css(sheet(v, 'paywall-coach-managed'))).toMatchObject({
      backgroundColor: lightTokens.bgPrimary, borderTopLeftRadius: radius.sheet, borderTopWidth: 3, borderTopColor: colors.romanAccent,
    });
    const title = v.getByText('Your coach manages your access');
    expect(title.props.accessibilityRole).toBe('header');
    expect(css(title).fontFamily).toBe('CormorantGaramond_400Regular');
    expectButton(v.getByTestId('paywall-message-coach'), v.getByText('Message your coach'), 'paper');
    expect(css(v.getByTestId('paywall-close')).minHeight).toBe(layout.touchMin);
    expect(css(v.getByText('Not now'))).toMatchObject({ textDecorationLine: 'underline', color: lightTokens.accentText });
  });

  it('Android: each plan is a card with a gold left edge, its price in the serif', async () => {
    jest.replaceProperty(featureFlags, 'iosHideNonP2PPurchases', false);
    mockPackages.mockResolvedValue({ ok: true, data: [{ id: 'p1', name: 'Monthly coaching', description: 'A plan every week', type: 'recurring', price: 149, currency: 'usd', interval: 'month', features: [] }] });
    const v = await render(page(<PaywallSheet visible onClose={jest.fn()} onSubscribe={jest.fn()} />));
    await waitFor(() => expect(v.getByTestId('paywall-package-p1')).toBeTruthy());
    expect(css(v.getByTestId('paywall-package-p1'))).toMatchObject({ borderLeftWidth: 3, borderLeftColor: colors.camel, borderRadius: radius.card, backgroundColor: lightTokens.bgSurface });
    expect(css(v.getByText('Monthly coaching')).fontFamily).toBe('CormorantGaramond_400Regular');
    expect(css(v.getByText('A plan every week')).color).toBe(colors.graphite);
    expect(v.getByText('Choose a Plan').props.accessibilityRole).toBe('header');
    expectButton(v.getByTestId('paywall-subscribe'), v.getByText('See all plans'), 'paper');
  });
});

describe('join a coach', () => {
  it('Roman: the title and Back on the green, Roman in the gold ring, help on the paper', async () => {
    entitled();
    const back = jest.fn();
    const v = await render(inTab(<JoinCoachState roman title="Roman works with a coach" body="The body" onBack={back} testID="lock" />));
    expectTitle(v.getByText('Roman works with a coach'));
    expect(ground(v.getByText('Roman works with a coach'))).toBe(GREEN);
    expectSeal(v);
    expect(css(v.getByText('The body')).color).toBe(colors.graphite);
    expect(v.getByTestId('lock-crisis')).toBeTruthy();
    expectButton(v.getByTestId('lock-join'), v.getByText('Join a coach'), 'paper');
    await fireEvent.press(v.getByTestId('lock-top-back'));
    expect(back).toHaveBeenCalledTimes(1);
    expect(band(v)).toBe(GREEN);
  });

  it('Community: no Back, and the card of a former coach stays on the paper', async () => {
    entitled();
    const v = await render(inTab(<JoinCoachState title="Community comes with a coach" body="The body" edges={['top']} extra={<Text>the card</Text>} testID="lock" />));
    expect(ground(v.getByText('Community comes with a coach'))).toBe(GREEN);
    expect(ground(v.getByText('the card'))).toBe(lightTokens.bgPrimary);
    expect(v.queryByRole('button', { name: 'Back' })).toBeNull();
    expectSeal(v);
  });

  it('the coach\'s own Roman off page keeps its one button', async () => {
    entitled();
    const act1 = jest.fn();
    const v = await render(inTab(<JoinCoachState roman title="Roman is off" body="The body" action={{ label: 'Turn on', onPress: act1 }} testID="lock" />));
    expectButton(v.getByTestId('lock-action'), v.getByText('Turn on'), 'paper');
    expect(v.queryByTestId('lock-join')).toBeNull();
    await fireEvent.press(v.getByTestId('lock-action'));
    expect(act1).toHaveBeenCalledTimes(1);
  });
});

describe('Roman\'s daily limit', () => {
  it('is the picked sheet: grip, centred serif title, graphite body, one forest button at the foot', async () => {
    const v = await render(page(<AiDailyCapModal cap={{ resetsAt: new Date(2026, 9, 14, 17) }} audience="client" onClose={jest.fn()} />));
    const box = v.getByTestId('ai-daily-cap-sheet') as unknown as Node;
    expect(box.props.accessibilityRole).toBe('alert');
    expect(css(box)).toMatchObject({ borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, backgroundColor: lightTokens.bgSurface });
    expect(css(box.parent).justifyContent).toBe('flex-end');
    expect(css(v.getByText(AI_DAILY_CAP_TITLE))).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', textAlign: 'center' });
    expect(css(v.getByTestId('ai-daily-cap-body'))).toMatchObject({ color: colors.graphite, textAlign: 'center' });
    expectButton(v.getByTestId('ai-daily-cap-ok'), v.getByText('OK'), 'paper');
    // The largest text on a small phone: the words roll inside the sheet and OK stays in reach.
    expect(css(box).maxHeight).toBe('92%');
    const parents = (id: string) => { const ids: unknown[] = []; for (let n = v.getByTestId(id) as unknown as Node | null; n; n = n.parent) ids.push(n.props?.testID); return ids; };
    expect(parents('ai-daily-cap-body')).toContain('ai-daily-cap-words');
    expect(parents('ai-daily-cap-ok')).not.toContain('ai-daily-cap-words');
  });
});
