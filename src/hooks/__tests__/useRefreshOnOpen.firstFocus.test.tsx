/**
 * MONEY-FIRST-FOCUS-M (m#1088 round 4 B1, OR-1221-U1), p2: Money now reads on its first focus too, through an opt-in
 * option of useRefreshOnOpen. The hook's other users, the rings Home and its tiles, keep the first-focus skip exactly
 * as today:
 * - the hook with no option: a focused mount and the first focus after a mount without focus are not reads; each
 *   later focus and each return to the foreground is one;
 * - the rings Home (HomeScreen with clientHomeRings on): one read at the mount, none on its first focus, one on
 *   each later focus;
 * - only Money, the client's workout lists (CLIENT-FRESH-READ-M) and the coach's Your hours (COACH-HOURS-CHART-M) opt
 *   in: every other caller of the hook passes its refresh alone.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { getTodayString } from '../../utils/date';
import { useRefreshOnOpen, type OpenReason } from '../useRefreshOnOpen';

let mockRings = true;
let mockFocused = true;
const mockVisits = new Set<() => void>();
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
  useNavigation: () => ({ navigate: jest.fn() }),
  // Focus as React Navigation runs it: the effect runs while focused and cleans up on blur.
  useFocusEffect: (cb: () => void | (() => void)) => {
    const R = require('react');
    const [visit, setVisit] = R.useState(0);
    R.useEffect(() => {
      const bump = () => setVisit((n: number) => n + 1);
      mockVisits.add(bump);
      return () => { mockVisits.delete(bump); };
    }, []);
    R.useEffect(() => (mockFocused ? cb() : undefined), [cb, visit]);
  },
}));
const appState = new Set<(s: AppStateStatus) => void>();
jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
  appState.add(handler as (s: AppStateStatus) => void);
  return { remove: () => appState.delete(handler as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
});
jest.mock('../../config/featureFlags', () => {
  const flags = { ...jest.requireActual('../../config/featureFlags').featureFlags };
  Object.defineProperty(flags, 'clientHomeRings', { get: () => mockRings });
  return { featureFlags: flags };
});
const mockUser = { id: 'u1', coach_id: 'c1', profile: { workout_days_per_week: 3 } };
jest.mock('../useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../useMacroTargets', () => ({ useMacroTargets: () => ({ calories: 1850, protein: 150, carbs: 200, fat: 60 }) }));
const mockDay = {
  foodLogs: [], dailyTotals: { calories: 1030, protein: 73, carbs: 100, fat: 38 }, waterOz: 48, selectedDate: getTodayString(),
  hasLoadedDay: true, loadDayData: jest.fn(async () => undefined), loadProfile: jest.fn(async () => undefined), isLoading: false, loadError: null,
};
jest.mock('../../store/clientStore', () => ({ useClientStore: Object.assign(() => mockDay, { getState: () => mockDay }) }));
jest.mock('../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
const mockAssignments = jest.fn();
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, workoutApi: { getAll: async () => ({ data: [] }) } }));
jest.mock('../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: () => mockAssignments() } }));
jest.mock('../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../screens/client/home/RingsHomeScreen', () => () => null);
jest.mock('../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }) }));
jest.mock('../../components/home/HomeHeaderActions', () => () => null);
jest.mock('../../components/coachless/CoachlessHomeSlot', () => () => null);
jest.mock('../../components/home/HolisticInsightsTile', () => () => null);
jest.mock('../../components/tutorial/TutorialHomeSlot', () => () => null);
jest.mock('../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../components/PendingInviteBanner', () => () => null);
jest.mock('../../components/join/FinishJoining', () => () => null);
jest.mock('../../components/home/ProfileNudge', () => () => null);
jest.mock('../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../components/home/FullMacrosIntroCard', () => () => null);

import HomeScreen from '../../screens/client/HomeScreen';

const focus = (on: boolean) => act(() => { mockFocused = on; mockVisits.forEach((bump) => bump()); });
const foreground = () => act(() => { appState.forEach((h) => h('active')); });

function Probe({ onOpen }: { onOpen: (why: OpenReason) => void }) {
  useRefreshOnOpen(onOpen);
  return null;
}

beforeEach(() => {
  jest.clearAllMocks();
  appState.clear();
  mockRings = true; mockFocused = true;
  mockAssignments.mockResolvedValue([]);
});

describe('p2: useRefreshOnOpen with no option keeps the first-focus skip exactly as today', () => {
  it('a focused mount is not a read; each later focus and each return to the foreground is one', async () => {
    const onOpen = jest.fn();
    await render(<Probe onOpen={onOpen} />);
    expect(onOpen).not.toHaveBeenCalled();
    await focus(false);
    await focus(true);
    expect(onOpen.mock.calls).toEqual([['focus']]);
    await foreground();
    expect(onOpen.mock.calls).toEqual([['focus'], ['foreground']]);
  });

  it('the first focus after a mount without focus is not a read either; the next one is', async () => {
    mockFocused = false;
    const onOpen = jest.fn();
    await render(<Probe onOpen={onOpen} />);
    await foreground();
    expect(onOpen).not.toHaveBeenCalled();
    await focus(true);
    expect(onOpen).not.toHaveBeenCalled();
    await focus(false);
    await focus(true);
    expect(onOpen.mock.calls).toEqual([['focus']]);
  });
});

describe('p2: the rings Home keeps its first-focus skip', () => {
  it('one read at the mount and none on its first focus; one on each later focus', async () => {
    await render(<HomeScreen />);
    await waitFor(() => expect(mockAssignments).toHaveBeenCalledTimes(1));
    expect(mockDay.loadDayData).toHaveBeenCalledTimes(1); // the mount's read
    await focus(false);
    await focus(true);
    expect(mockDay.loadDayData).toHaveBeenCalledTimes(2);
  });

  it('drawn without focus: its first focus reads nothing, the next one reads', async () => {
    mockFocused = false;
    await render(<HomeScreen />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const atMount = mockDay.loadDayData.mock.calls.length;
    await focus(true);
    await waitFor(() => expect(mockAssignments).toHaveBeenCalled());
    expect(mockDay.loadDayData).toHaveBeenCalledTimes(atMount);
    await focus(false);
    await focus(true);
    expect(mockDay.loadDayData).toHaveBeenCalledTimes(atMount + 1);
  });
});

describe('p2: only Money, the client\'s workout lists and the coach\'s Your hours opt in to a read on the first focus', () => {
  const SRC = path.join(__dirname, '..', '..');
  function sources(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) return d.name === '__tests__' || d.name === 'node_modules' ? [] : sources(p);
      return /\.tsx?$/.test(d.name) ? [p] : [];
    });
  }
  /** The argument text of every call of useRefreshOnOpen in a file (not its import or its definition). */
  function calls(text: string): string[] {
    const out: string[] = [];
    const re = /(?<!function )\buseRefreshOnOpen\(/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      let depth = 1;
      let i = m.index + m[0].length;
      const start = i;
      while (i < text.length && depth > 0) {
        if (text[i] === '(') depth += 1;
        else if (text[i] === ')') depth -= 1;
        i += 1;
      }
      out.push(text.slice(start, i - 1));
    }
    return out;
  }
  const callers = sources(SRC)
    .map((f) => ({ file: path.relative(SRC, f).split(path.sep).join('/'), args: calls(fs.readFileSync(f, 'utf8')) }))
    .filter((c) => c.args.length > 0);

  it('the rings Home and its tiles still call the hook, with their refresh alone', () => {
    for (const file of ['screens/client/HomeScreen.tsx', 'screens/client/home/RingsHomeScreen.tsx', 'components/home/rings/HomeTiles.tsx']) {
      const c = callers.find((x) => x.file === file);
      expect(c?.args.length).toBe(1);
      expect(c?.args[0]).not.toMatch(/readFirstFocus/);
    }
  });

  it('they are the only callers that read on the first focus', () => {
    const optIn = callers.filter((c) => c.args.some((a) => /readFirstFocus/.test(a))).map((c) => c.file).sort();
    expect(optIn).toEqual(['screens/client/workouts/workoutWeeks.tsx', 'screens/coach/CoachHoursScreen.tsx', 'screens/coach/money/MoneyScreen.tsx']);
  });
});
