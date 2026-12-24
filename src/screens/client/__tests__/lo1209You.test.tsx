/** C9-S1: the You home (MOCK-C9 Style C) behind featureFlags.youTabV2. Every tap lands on a registered route, coachless
 * clients get every row (only Roman needs a coach), the Your plans row never promises a charge the plans no longer back. */
import React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { Alert, Platform } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockParentNavigate = jest.fn();
let mockFocus: (() => void) | null = null;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, getParent: () => ({ navigate: mockParentNavigate }) }),
  useFocusEffect: (cb: () => void) => { mockFocus = cb; }, // the test calls it when You comes back into view
}));
const mockFlags: Record<string, boolean> = {};
jest.mock('../../../config/featureFlags', () => {
  const build = JSON.parse(require('fs').readFileSync(require('path').join(process.cwd(), 'eas.json'), 'utf8')).build as Record<string, { distribution?: string; env?: Record<string, string> }>;
  const store = Object.values(build).find((x) => x.distribution === 'store' && Object.keys(x.env ?? {}).length > 50);
  Object.assign(process.env, store!.env);
  return jest.requireActual('../../../config/featureFlags');
});
let mockHealthConnect = false;
let mockRecipesReady = false;
jest.mock('../../../config/healthConnect', () => ({ isAndroidHealthConnectEnabled: () => mockHealthConnect }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../../components/tutorial/TutorialTarget', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../../utils/haptics', () => ({ warningTap: jest.fn() }));
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null }));
let mockNeedsCoach = false;
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => mockNeedsCoach }));
let mockAssignments: Array<{ scheduled_for: string; completed_at: string | null }> = [];
jest.mock('../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: mockAssignments }) }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) } }));
let mockPlans: unknown[] = [];
const mockListPlans = jest.fn();
jest.mock('../../../lib/packagePayment', () => ({
  ...jest.requireActual('../../../lib/packagePayment'),
  listClientPlans: () => mockListPlans(),
}));
jest.mock('../../../services/queryClient', () => {
  const { QueryClient } = jest.requireActual('@tanstack/react-query');
  return { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) };
});
const mockConfirm = jest.fn();
const mockSignOut = jest.fn();
jest.mock('../../../services/authActions', () => ({
  prepareSignOutConfirm: (...a: unknown[]) => mockConfirm(...a),
  signOut: (...a: unknown[]) => mockSignOut(...a),
}));
let mockSheet: Record<string, () => void> | null = null;
jest.mock('../../../components/coachless/CoachCodeSheet', () => (props: Record<string, () => void>) => {
  mockSheet = props;
  return require('react').createElement(require('react-native').Text, { testID: 'coach-code-sheet' }, 'sheet');
});
let mockRing: { segments: string[]; label: string } | null = null;
jest.mock('../../../ui/charts', () => ({
  SegmentedRing: ({ segments, label, children }: { segments: string[]; label: string; children: React.ReactNode }) => {
    mockRing = { segments, label };
    const { View: V } = require('react-native');
    return require('react').createElement(V, { accessible: true, accessibilityLabel: label }, children);
  },
}));

import YouScreen, { nextCharge, weekSegments } from '../YouScreen';
import { planDate } from '../../../lib/planActions';
import { clearPendingJoin } from '../../../lib/joinPackage';
import { plansChanged } from '../../../lib/packagePayment';
import { queryClient as client } from '../../../services/queryClient';

const NAV = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'ClientNavigator.tsx'), 'utf8');
const stackRoutes = (v: string) => Array.from(NAV.matchAll(new RegExp(`<${v}\\.Screen\\s+name="(\\w+)"`, 'g')), (m) => m[1]);

const COACHED = { id: 'u1', email: 'jordan@example.test', name: 'Jordan Lee', role: 'student', coach_id: 'c1' };
const NEXT = '2026-11-14T12:00:00Z';
const ACTIVE_PLAN = {
  purchaseId: 'p1', packageId: 'k1', packageName: 'Strength', state: 'active', entitlementActive: true, amountCents: 14900,
  currency: 'usd', interval: 'month', intervalCount: 1, nextChargeAt: NEXT, cancelAtPeriodEnd: false, accessEndsAt: null,
  trialEndsAt: null, canCancel: true, canResume: false, checkoutState: null,
};
const RENEWS = `Next charge of $149.00 a month on ${planDate(NEXT)}.`;

const REAL_OS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
afterAll(() => setOS(REAL_OS));

function draw() {
  client.clear(); // the app's client, the one plansChanged outdates
  return render(<QueryClientProvider client={client}><YouScreen /></QueryClientProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  mockUser = COACHED;
  mockNeedsCoach = false;
  mockAssignments = [];
  mockPlans = [];
  mockListPlans.mockImplementation(async () => mockPlans);
  mockFocus = null;
  mockSheet = null;
  mockRing = null;
  mockHealthConnect = false;
  mockRecipesReady = false;
  setOS('ios');
  mockGet.mockResolvedValue({ data: { id: 'c1', name: 'Sam Rivera', avatar_url: null } });
});


import { featureFlags } from '../../../config/featureFlags';
import { RECIPES_READY } from '../../../config/recipesAvailability';
import { IMPORT_FROM_OTHER_APPS_READY } from '../../../config/importAvailability';
type Node = { props: Record<string, unknown>; children: Array<Node | string> | null };
function words(): string[] {
  const out: string[] = [];
  const walk = (n: Node | Node[] | string | null) => {
    if (!n) return;
    if (typeof n === 'string') { out.push(n); return; }
    if (Array.isArray(n)) { n.forEach(walk); return; }
    for (const k of ['accessibilityLabel', 'accessibilityHint']) if (typeof n.props[k] === 'string') out.push(n.props[k] as string);
    (n.children ?? []).forEach(walk);
  };
  walk(screen.toJSON() as never);
  return out;
}
it('the store build: the constants are false as shipped, You is the page of the tab, import and tour are on, Learn is off', () => {
  expect([RECIPES_READY, IMPORT_FROM_OTHER_APPS_READY]).toEqual([false, false]);
  expect([featureFlags.youTabV2, featureFlags.extensionImport, featureFlags.clientTutorial, featureFlags.learnHub]).toEqual([true, true, true, false]);
});
it.each([
  ['ios', true, /health connect|google|android|play store|wearable/i], ['ios', false, /health connect|google|android|play store|wearable/i],
  ['android', true, /apple|iphone|app store|wearable/i], ['android', false, /apple|iphone|app store|wearable/i],
] as const)('LO You with the store switches, %s, coach %s: every row opens a page that stays, no hidden page and no other phone', async (os, coached, foreign) => {
  setOS(os); mockHealthConnect = os === 'android';
  mockUser = coached ? COACHED : { ...COACHED, coach_id: undefined }; mockNeedsCoach = !coached;
  await draw();
  if (coached) await screen.findByText('Sam Rivera');
  const all = words();
  expect(all.length).toBeGreaterThan(30);
  expect(all.filter((w) => /recipe|prep guide|meal prep|guideline/i.test(w))).toEqual([]);
  expect(all.filter((w) => foreign.test(w))).toEqual([]);
  const rows = screen.getAllByTestId(/^you-row-/);
  const seen: string[] = [];
  for (const r of rows) {
    mockNavigate.mockClear(); mockParentNavigate.mockClear();
    await fireEvent.press(r);
    const to = [...mockNavigate.mock.calls, ...mockParentNavigate.mock.calls].map((c) => (c[1] && (c[1] as { screen?: string }).screen) || c[0]);
    seen.push(`${r.props.accessibilityLabel} -> ${to.join('+')}`);
    expect(to).toHaveLength(1);
    expect(['Recipes', 'PrepGuide', 'CoachGuidelines', 'Learn']).not.toContain(to[0]);
    expect(NAV).toContain(`name="${to[0]}"`);
  }
  console.log(`LO-ROWS ${os} coach=${coached}\n${seen.join('\n')}`);
});
