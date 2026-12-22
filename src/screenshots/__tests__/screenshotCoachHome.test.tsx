/**
 * STORE-CAPTURE-M: the coach Home (frame 06, coach Home v11) drawn from the screenshot mock through its real reads, the
 * way screenshotClientHome.test.tsx draws the client's. It says what the frame says, and the only client a picture can
 * name is Riley Hartwell.
 */
import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../services/api';
import { installAxiosMockAdapter } from '../mockAdapter';
import { DEMO_USER } from '../fixtures';
import { useCoachStore } from '../../store/coachStore';
import { rosterDisplayName } from '../../utils/coach/clientRoster';
import { coachHomeSources } from '../../screens/coach/command-center/coachHomeSources';
import CoachHomeV11 from '../../screens/coach/home-v11/CoachHomeV11';

jest.mock('@sentry/react-native', () => ({
  init: jest.fn(), captureException: jest.fn(), captureMessage: jest.fn(), addBreadcrumb: jest.fn(), setUser: jest.fn(),
}));
// The capture's phone: normal text size (Jest's own window is at 200 %, where the Home draws no win line).
const mockWindow = { width: 440, height: 956, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn() } }));
// Who seedDemoUser signs in for the coach frame.
jest.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: jest.requireActual('../fixtures').DEMO_USER.coach_id, role: 'coach', name: 'Sam Carter' }),
}));

const prevMode = process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
const realAdapter = api.defaults.adapter;
beforeAll(() => {
  process.env.EXPO_PUBLIC_SCREENSHOT_MODE = '1';
  installAxiosMockAdapter();
});
afterAll(() => {
  api.defaults.adapter = realAdapter;
  if (prevMode === undefined) delete process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
  else process.env.EXPO_PUBLIC_SCREENSHOT_MODE = prevMode;
});

let client: QueryClient | undefined;
afterEach(() => { client?.clear(); useCoachStore.getState().reset(); });

/** Every string the screen draws or speaks, in one text. */
function readable(): string {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (typeof node === 'string') { out.push(node); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    const el = node as { props?: Record<string, unknown>; children?: unknown[] | null } | null;
    if (!el) return;
    if (typeof el.props?.accessibilityLabel === 'string') out.push(el.props.accessibilityLabel);
    (el.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return out.join('|');
}

it('frame 06 draws the win, the three rings and one client who needs the coach, and names no one but Riley', async () => {
  const go = jest.fn();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(
    <QueryClientProvider client={client}>
      <CoachHomeV11 onOpenNeedsYou={go} onOpenClients={go} onOpenStreaks={go} onOpenMoney={go} onOpenDrafts={go}
        onOpenNotifications={go} onOpenSettings={go} onAskRoman={go} sources={coachHomeSources} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('home-row-steady')).toBeTruthy(), { timeout: 4000 });
  await waitFor(() => expect(client?.isFetching()).toBe(0), { timeout: 4000 });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

  expect(screen.getByLabelText('1 win this week. See all')).toBeTruthy();
  expect(screen.getByText('Riley set a best: Bench press, 135 lb for 8')).toBeTruthy();
  for (const ring of ['Check-ins', 'Replies', 'Reach-outs']) {
    expect(screen.getByLabelText(new RegExp(`^${ring}, [1-9]\\d* of [1-9]\\d*$`))).toBeTruthy();
  }
  expect(screen.getByLabelText('Needs you, 1. Riley Hartwell, 1 new message. Attention 0, Routine 1')).toBeTruthy();
  expect(screen.getByText('All 14 clients')).toBeTruthy();
  expect(screen.getByText('Steady, 13')).toBeTruthy();

  const { clients } = useCoachStore.getState();
  const others = clients.filter((c) => c.id !== DEMO_USER.id).map(rosterDisplayName);
  expect(others).toHaveLength(13);
  const text = readable();
  expect(others.filter((name) => text.includes(name))).toEqual([]);
});
