// LO-1139 round 1, B1: a client whose coach has read today's check-in opens the page. The line "Your coach reviewed this
// 2 hours ago." must stand clear of the question under it, as it does on main (18 pt and a hairline). At the PR head the gap is 0.
import React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../services/api', () => ({
  habitsApi: { getAll: jest.fn(async () => ({ data: [] })), getLogs: jest.fn(async () => ({ data: [] })), logHabit: jest.fn(), create: jest.fn(), delete: jest.fn() },
  checkInsApi: {
    list: jest.fn(async () => ({
      data: [{ date: '2026-10-21', mood: 4, energy: 3, sleep_hours: 7, notes: null, coach_reviewed_at: new Date(Date.now() - 2 * 3600000).toISOString() }],
    })),
    save: jest.fn(),
  },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn(), messageCoach: jest.fn(), paywallVisible: false, paywallMessage: null, dismissPaywall: jest.fn() }),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-s', role: 'student', coach_id: 'coach-s', firstName: 'Ava' }) }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null }));
jest.mock('../../../config/purchaseSurfaces', () => ({ nonP2PPurchasesHidden: () => false }));
const mockTheme = () => ({
  colors: require('../../../constants/colors').default,
  semanticColors: require('../../../theme/tokens').lightTokens,
  tokens: require('../../../theme/tokens').default,
});
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../utils/date', () => ({ ...jest.requireActual('../../../utils/date'), getTodayString: () => '2026-10-21', getLocalWeekStart: () => '2026-10-19' }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanCompetencePill: true, romanChat: true, romanStreakBackendLive: true } }));
jest.mock('../../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../../utils/logger', () => ({ logger: { error: jest.fn() } }));

import HabitsScreen from '../HabitsScreen';

type Host = { type: string; props: { style?: unknown }; parent: Host | null };
const css = (n: Host): ViewStyle => (StyleSheet.flatten(n.props.style as ViewStyle) ?? {}) as ViewStyle;
const num = (...v: unknown[]) => Number(v.find((x) => typeof x === 'number') ?? 0);
const under = (n: Host) => num(css(n).marginBottom, css(n).marginVertical, css(n).margin);
const over = (n: Host) => num(css(n).marginTop, css(n).marginVertical, css(n).margin);
const inBottom = (n: Host) => num(css(n).paddingBottom, css(n).paddingVertical, css(n).padding);
const inTop = (n: Host) => num(css(n).paddingTop, css(n).paddingVertical, css(n).padding);
const up = (n: Host) => { const out: Host[] = []; for (let p: Host | null = n; p; p = p.parent) out.push(p); return out; };

it('the "Your coach reviewed this" line stands clear of the first question', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const s = await render(<QueryClientProvider client={client}><HabitsScreen initialTab="checkin" /></QueryClientProvider>);
  await waitFor(() => expect(s.getByTestId('checkin-competence-pill')).toBeTruthy());
  expect(s.getByText('Your coach reviewed this 2 hours ago.')).toBeTruthy();

  const pill = up(s.getByTestId('checkin-competence-pill') as unknown as Host);
  const question = up(s.getByText('How are you feeling?') as unknown as Host);
  const shared = pill.find((n) => question.includes(n)) as Host;
  const a = pill.slice(0, pill.indexOf(shared));
  const b = question.slice(0, question.indexOf(shared));
  const gap = a.reduce((sum, n, i) => sum + under(n) + (i ? inBottom(n) : 0), 0)
    + b.reduce((sum, n, i) => sum + over(n) + (i ? inTop(n) : 0), 0)
    + num(css(shared).rowGap, css(shared).gap);
  expect(gap).toBeGreaterThanOrEqual(16); // the "Saved for today" row over it keeps 20
  client.clear();
});
