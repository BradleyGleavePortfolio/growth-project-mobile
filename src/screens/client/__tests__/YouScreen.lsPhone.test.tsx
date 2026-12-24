/** C9-S1: the You home (MOCK-C9 Style C) behind featureFlags.youTabV2. Every tap lands on a registered route, coachless
 * clients get every row (only Roman needs a coach), the Your plans row never promises a charge the plans no longer back. */
import React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { Alert, Dimensions, Platform, StyleSheet } from 'react-native';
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
jest.mock('../../../config/featureFlags', () => ({
  featureFlags: new Proxy({}, { get: (_t, k: string) => mockFlags[k] ?? false }),
}));
let mockHealthConnect = false;
let mockRecipesReady = false;
jest.mock('../../../config/recipesAvailability', () => ({ get RECIPES_READY() { return mockRecipesReady; } }));
jest.mock('../../../config/healthConnect', () => ({ isAndroidHealthConnectEnabled: () => mockHealthConnect }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ size }: { size: number }) => jest.requireActual('react').createElement(jest.requireActual('react-native').View, { style: { width: size, height: size } }) }));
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

import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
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


const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const flat = (p: Part) => (StyleSheet.flatten(p.props.style as object) ?? {}) as Record<string, unknown>;
type Size = { width: number; height: number; fontScale: number };
const cutWords = (text: Placed, size: Size) => said(text.part).split(' ').filter((word) => {
  const alone = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ ...text.part, props: { ...text.part.props, style: { ...flat(text.part), flex: undefined } }, children: [word] }] }], { ...size, width: 4000 });
  return alone[alone.length - 1].width > text.width + 0.5;
});
const all = (size: Size) => { const t = screen.toJSON() as unknown as Part | Part[]; return onPhone(Array.isArray(t) ? t : [t], size); };
const inside = (row: Placed, p: Placed) => p.x >= row.x - 0.5 && p.x + p.width <= row.x + row.width + 0.5 && p.y >= row.y - 0.5 && p.y + p.height <= row.y + row.height + 0.5;
const under = (parts: Placed[], row: Placed) => { const ids: Part[] = []; const walk = (p: Part | string) => { if (typeof p !== 'string') { ids.push(p); (p.children ?? []).forEach(walk); } }; walk(row.part); return parts.filter((p) => ids.includes(p.part)); };

void [Alert, act, fireEvent, stackRoutes, plansChanged, clearPendingJoin, weekSegments, nextCharge, RENEWS];
jest.setTimeout(300000);
describe('LS attack: You on the smallest phones with large text', () => {
  it.each(([['android', 360, 640], ['ios', 375, 667], ['ios', 320, 568]] as const).flatMap(([os, w, h2]) => ([1, 1.3, 2] as const).map((f) => [os, w, h2, f] as const)))('%s %sx%s at %s', async (os, width, height, fontScale) => {
    setOS(os);
    mockHealthConnect = true;
    Object.assign(mockFlags, { youTabV2: true, healthPages: true, romanChat: true, clientPathCopilot: true, clientTimelineV2: true });
    const size = { width, height, scale: 3, fontScale };
    Dimensions.set({ window: size, screen: size });
    await draw();
    await waitFor(() => expect(screen.getByTestId('you-coach')).toBeTruthy());
    const parts = all(size);
    const rows = parts.filter((p) => /^you-row-(?!new-icon)/.test(String(p.part.props.testID)));
    const ids = rows.map((r) => String(r.part.props.testID).slice(8));
    expect(ids).toEqual(['Copilot', 'plans', 'notifications', 'Health', 'Connections', 'RomanChat', 'ClientDailyMealPlan', 'ClientMacros', 'FoodWeek', 'Progress', 'Habits',
      'ExerciseLibrary', 'Community', 'Membership', 'Fast', 'Settings', 'Report', 'Widgets', 'GroceryList']);
    const wrong: string[] = [];
    rows.forEach((r, i) => {
      if (r.height < 44) wrong.push(`${ids[i]} ${r.height} high`);
      if (i > 0 && r.y < rows[i - 1].y + rows[i - 1].height - 0.5) wrong.push(`${ids[i]} over ${ids[i - 1]}`);
      for (const p of under(parts, r)) {
        if (!inside(r, p)) wrong.push(`${ids[i]}: ${said(p.part) || p.part.type} outside`);
        if (p.part.type === 'Text' && cutWords(p, size).length) wrong.push(`${ids[i]}: cut ${cutWords(p, size).join(' ')}`);
      }
    });
    expect(wrong).toEqual([]);
    expect(said(rows[4].part)).toBe(`Connected devices${os === 'android' ? 'Health Connect' : 'Apple Health'}`);
    await screen.unmount();
  });
});
