/**
 * AUDIT LO, mobile#1330: "You can leave this page and find it under Roman's drafts later." The coach leaves, and the page
 * that coach Home and Messages call "Roman's drafts" does not hold the program: it reads GET /ai/gateway/drafts, and a
 * program or an insight asked for on a client's Summary is only in GET /coach/ai/drafts (two tables on the server).
 * The real Summary section and the real drafts page, against one small server with both lists.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../theme/tokens').lightTokens, colorScheme: 'light' }),
}));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', email: 'coach@example.org' }) }));
const PROGRAM = { id: 'p1', type: 'WORKOUT_PROGRAM', clientId: 'c1', status: 'DRAFT', createdAt: '2026-12-25T12:01:00.000Z' };
const mockLists: { summary: object[]; home: object[] } = { summary: [], home: [] };
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: async (url: string) => (url === '/coach/ai/status' ? { data: { ready: true } }
      : url.startsWith('/coach/ai/drafts') ? { data: mockLists.summary } : { data: { items: mockLists.home, next_cursor: null } }),
    post: () => new Promise(() => undefined), // the server is still writing
    patch: jest.fn(),
  },
  coachApi: { getClients: async () => ({ data: [] }), getUnreadCounts: async () => ({ data: { by_client: {} } }) },
}));
jest.mock('../ui/layout/Screen', () => ({ ...jest.requireActual('../ui/layout/Screen'), useScreenInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), canGoBack: () => false, goBack: jest.fn() }),
  useIsFocused: () => true,
}));

import CoachAiSection from '../components/coach/CoachAiSection';
import PendingAiDraftsScreen from '../screens/coach/PendingAiDraftsScreen';
import { featureFlags } from '../config/featureFlags';
import { allAnswered } from '../testSupport/answers';

it('the waiting line sends the coach to a place that holds the program', async () => {
  jest.replaceProperty(featureFlags, 'clientPathCopilot', false);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const summary = <CoachAiSection clientId="c1" clientName="Maya Lee" />;
  const first = await render(summary);
  await allAnswered(client);
  await fireEvent.press(first.getByTestId('coach-ai-cta-workout'));
  await act(async () => { void fireEvent.press(first.getByText('Generate')); });
  await fireEvent.press(first.getByRole('button', { name: 'Close' }));
  await first.unmount(); // another tab of the client's file
  const back = await render(summary); // and back
  await allAnswered(client);
  const line = String(back.getByText(/^Still generating/).props.children);
  mockLists.summary = [PROGRAM]; // the server has written it

  await fireEvent.press(back.getByRole('button', { name: 'View pending drafts' }));
  await allAnswered(client);
  const onSummary = back.queryByText('Workout program') !== null;
  await back.unmount();

  const home = await render(<QueryClientProvider client={client}><PendingAiDraftsScreen /></QueryClientProvider>); // Home: "Approve Roman's drafts"
  await waitFor(() => expect(home.queryByTestId('pending-ai-drafts-loading')).toBeNull());
  const onHome = home.queryByText('No pending drafts') === null;
  client.clear();

  // Coach Home's button to the drafts page carries a name; a line that uses that name alone points there.
  const homeSays = fs.readFileSync(path.resolve(__dirname, '../screens/coach/home-v11/CoachHomeV11.tsx'), 'utf8').match(/"Approve ([^\\"]+)\\u00a0/)?.[1] ?? '';
  const pointsToHome = homeSays !== '' && line.includes(homeSays) && !/\bhere\b|on this page|client's page/i.test(line);
  expect({ onSummary, pointsToHome, holdsItWhereTheLinePoints: pointsToHome ? onHome : onSummary }).toEqual({ onSummary: true, pointsToHome: false, holdsItWhereTheLinePoints: true });
}, 120_000);
