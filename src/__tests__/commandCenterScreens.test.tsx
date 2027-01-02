/**
 * Command Center — render tests for all 5 screens + shared components.
 *
 * Each screen is tested in:
 *   - loading state (mock pending)
 *   - data state (mock resolved)
 *   - error state (mock rejected)
 *   - empty state (mock resolved with empty list)
 *
 * Shared components (KpiTile, AlertRow, MessagePreviewRow) are tested
 * for correct rendering and accessibility labels.
 */

import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { render, waitFor, fireEvent, act } from '@testing-library/react-native';

// ─── Mock the API before any imports resolve ──────────────────────────────────
jest.mock('../services/commandCenterApi', () => {
  const original = jest.requireActual('../services/commandCenterApi');
  return {
    ...original,
    __USING_MOCK_DATA: false, // disable the built-in mock so we control responses
    commandCenterApi: {
      getOverview: jest.fn(),
      getAtRisk: jest.fn(),
      getWinStreaks: jest.fn(),
      getInbox: jest.fn(),
      getActionQueue: jest.fn(),
      dismissAlert: jest.fn(),
      getLtvMetrics: jest.fn().mockResolvedValue({
        data: {
          mrr_cents: 0,
          mrr_label: '$0',
          active_client_count: 0,
          revenue_per_client_month_cents: 0,
          revenue_per_client_month_label: '$0',
          avg_client_lifespan_months: 0,
          estimated_ltv_cents: 0,
          estimated_ltv_label: '$0',
          churn_rate_pct: 0,
          net_revenue_retention_pct: 100,
          nrr_is_stub: false,
          projected_annual_revenue_cents: 0,
          projected_annual_revenue_label: '$0',
          mrr_trend: 'flat',
          mrr_30d_ago_cents: 0,
          zero_churn_streak_months: 0,
          all_time_peak_rpcm_cents: 0,
          all_time_peak_rpcm_label: '$0',
          is_new_rpcm_record: false,
          ltv_cac_ratio: null,
          next_milestone: { clients_needed: 0, mrr_target_cents: 0, mrr_target_label: '$0' },
          currency: 'usd',
          computed_at: new Date().toISOString(),
        },
      }),
    },
  };
});

import { commandCenterApi } from '../services/commandCenterApi';
import OverviewScreen from '../screens/coach/command-center/OverviewScreen';
import AtRiskScreen from '../screens/coach/command-center/AtRiskScreen';
import WinStreaksScreen from '../screens/coach/command-center/WinStreaksScreen';
import InboxScreen from '../screens/coach/command-center/InboxScreen';
import ActionQueueScreen from '../screens/coach/command-center/ActionQueueScreen';
import KpiTile from '../components/command-center/KpiTile';
import { lineWidth } from '../ui/text/FitText';
import AlertRow from '../components/command-center/AlertRow';
import MessagePreviewRow from '../components/command-center/MessagePreviewRow';

const mockOverview = {
  roster_size: 12,
  active_today: 8,
  check_in_rate_7day: 0.75,
  open_alerts: 2,
  at_risk_count: 3,
  win_streak_count: 5,
  unread_messages: 1,
  pending_actions: 2,
};

const mockAtRisk = {
  items: [
    {
      user_id: 'u1',
      display_name: 'Test Client A',
      bucket: 'red' as const,
      risk_score: null,
      last_active_at: new Date(Date.now() - 7 * 86400000).toISOString(),
      top_factor: '7 consecutive missed check-ins',
      days_since_checkin: 7,
    },
  ],
  total_at_risk: 1,
};

const mockWinStreaks = {
  items: [
    {
      user_id: 'u2',
      display_name: 'Test Client B',
      streak_days: 14,
      streak_type: 'check_in',
      streak_started_at: new Date(Date.now() - 14 * 86400000).toISOString(),
    },
  ],
  total_active_streaks: 1,
};

const mockInbox = {
  threads: [
    {
      thread_id: 't1',
      client_id: 'u3',
      client_name: 'Test Client C',
      last_message_preview: 'Quick question about training.',
      last_message_at: new Date(Date.now() - 3600000).toISOString(),
      unread_count: 1,
      is_coach_turn: true,
    },
  ],
  total_unread: 1,
};

const mockActionQueue = {
  items: [
    {
      alert_id: 'a1',
      client_id: 'u1',
      client_name: 'Test Client A',
      alert_type: 'missed_checkins' as const,
      message: 'Test Client A has missed 7 consecutive check-ins.',
      created_at: new Date(Date.now() - 86400000).toISOString(),
      dismissed_at: null,
    },
  ],
  total_pending: 1,
};

// Helper: make api return a resolved promise with data
function mockResolved<T>(data: T) {
  return jest.fn().mockResolvedValue({ data });
}

// Helper: make api return a rejected promise
function mockRejected() {
  return jest.fn().mockRejectedValue(new Error('Network error'));
}

afterEach(() => {
  jest.clearAllMocks();
});

// ─── KpiTile ──────────────────────────────────────────────────────────────────
describe('KpiTile', () => {
  it('renders label and value', async () => {
    const { getByText } = await render(
      <KpiTile label="Active today" value={8} testID="kpi-test" />,
    );
    expect(getByText('Active today')).toBeTruthy();
    expect(getByText('8')).toBeTruthy();
  });

  it('renders subtext when provided', async () => {
    const { getByText } = await render(
      <KpiTile label="Active today" value={8} subtext="of 12 clients" />,
    );
    expect(getByText('of 12 clients')).toBeTruthy();
  });

  it('exposes correct accessibilityLabel with subtext', async () => {
    const { getByLabelText } = await render(
      <KpiTile label="Active today" value={8} subtext="of 12 clients" testID="kpi" />,
    );
    expect(getByLabelText('Active today: 8. of 12 clients')).toBeTruthy();
  });

  // REFINE-2-4: a number that is cut is another number.
  it.each([[360, 2], [360, 1.3], [320, 2], [412, 1]])('a long amount stands whole in the tile, %i wide with letters at %f', async (width, fontScale) => {
    const before = Dimensions.get('window');
    Dimensions.set({ window: { width, height: 640, scale: 3, fontScale } });
    const { getByText, unmount } = await render(<KpiTile label="Monthly recurring" value="$123,456.00" />);
    const style = StyleSheet.flatten(getByText('$123,456.00').props.style);
    // Two tiles beside each other, 16 at the sides of the page, 8 between them, 12 inside.
    expect(lineWidth([['$123,456.00', style]]) * fontScale).toBeLessThanOrEqual((width - 2 * 16 - 8) / 2 - 2 * 12);
    if (fontScale === 1) expect(style).toMatchObject({ fontSize: 24, lineHeight: 30 });
    await unmount();
    Dimensions.set({ window: before });
  });
});

// ─── AlertRow ─────────────────────────────────────────────────────────────────
describe('AlertRow', () => {
  it('renders client name and message', async () => {
    const { getByText } = await render(
      <AlertRow
        clientName="James R."
        message="Missed 7 check-ins"
        bucket="red"
        onPress={jest.fn()}
      />,
    );
    expect(getByText('James R.')).toBeTruthy();
    expect(getByText('Missed 7 check-ins')).toBeTruthy();
    expect(getByText('High risk')).toBeTruthy();
  });

  it('calls onPress when tapped', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await render(
      <AlertRow
        clientName="James R."
        message="Test"
        onPress={onPress}
        testID="test-alert-row"
      />,
    );
    await fireEvent.press(getByTestId('test-alert-row'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders dismiss button when onDismiss is provided', async () => {
    const { getByText } = await render(
      <AlertRow
        clientName="James R."
        message="Test"
        onPress={jest.fn()}
        onDismiss={jest.fn()}
      />,
    );
    expect(getByText('Dismiss')).toBeTruthy();
  });
});

// ─── MessagePreviewRow ────────────────────────────────────────────────────────
describe('MessagePreviewRow', () => {
  it('renders client name, preview, and unread badge', async () => {
    const { getByText } = await render(
      <MessagePreviewRow
        clientName="Hannah T."
        preview="Quick question about training."
        lastMessageAt={new Date(Date.now() - 3600000).toISOString()}
        unreadCount={2}
        isCoachTurn
        onPress={jest.fn()}
      />,
    );
    expect(getByText('Hannah T.')).toBeTruthy();
    expect(getByText('Quick question about training.')).toBeTruthy();
    expect(getByText('2')).toBeTruthy();
  });

  it('calls onPress when tapped', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await render(
      <MessagePreviewRow
        clientName="Hannah T."
        preview="Test"
        lastMessageAt={new Date().toISOString()}
        unreadCount={0}
        isCoachTurn={false}
        onPress={onPress}
        testID="msg-row-test"
      />,
    );
    await fireEvent.press(getByTestId('msg-row-test'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

// ─── OverviewScreen ───────────────────────────────────────────────────────────
describe('OverviewScreen', () => {
  it('renders loading state initially', async () => {
    (commandCenterApi.getOverview as jest.Mock).mockReturnValue(new Promise(() => {}));
    const { getByTestId } = await render(<OverviewScreen />);
    expect(getByTestId('command-center-overview')).toBeTruthy();
  });

  it('renders KPI tiles after data loads', async () => {
    (commandCenterApi.getOverview as jest.Mock) = mockResolved(mockOverview);
    const { getByTestId } = await render(<OverviewScreen />);
    await waitFor(() => {
      expect(getByTestId('command-center-kpi-roster-size')).toBeTruthy();
      expect(getByTestId('command-center-kpi-active-today')).toBeTruthy();
      expect(getByTestId('command-center-kpi-checkin-rate')).toBeTruthy();
      expect(getByTestId('command-center-kpi-open-alerts')).toBeTruthy();
    });
  });

  it('renders error state when API rejects', async () => {
    (commandCenterApi.getOverview as jest.Mock) = mockRejected();
    const { getByText } = await render(<OverviewScreen />);
    await waitFor(() => {
      expect(getByText(/could not load/i)).toBeTruthy();
    });
  });
});

// ─── AtRiskScreen ─────────────────────────────────────────────────────────────
describe('AtRiskScreen', () => {
  it('renders loading state initially', async () => {
    (commandCenterApi.getAtRisk as jest.Mock).mockReturnValue(new Promise(() => {}));
    const { getByTestId } = await render(<AtRiskScreen />);
    expect(getByTestId('command-center-at-risk')).toBeTruthy();
  });

  it('renders at-risk rows after data loads', async () => {
    (commandCenterApi.getAtRisk as jest.Mock) = mockResolved(mockAtRisk);
    const { getAllByTestId } = await render(<AtRiskScreen />);
    await waitFor(() => {
      expect(getAllByTestId('command-center-at-risk-row').length).toBeGreaterThan(0);
    });
  });

  it('renders empty state when no at-risk clients', async () => {
    (commandCenterApi.getAtRisk as jest.Mock) = mockResolved({ items: [], total_at_risk: 0 });
    const { getByText } = await render(<AtRiskScreen />);
    await waitFor(() => {
      expect(getByText(/no at-risk clients/i)).toBeTruthy();
    });
  });

  it('renders error state when API rejects', async () => {
    (commandCenterApi.getAtRisk as jest.Mock) = mockRejected();
    const { getByText } = await render(<AtRiskScreen />);
    await waitFor(() => {
      expect(getByText(/could not load/i)).toBeTruthy();
    });
  });
});

// ─── WinStreaksScreen ─────────────────────────────────────────────────────────
describe('WinStreaksScreen', () => {
  it('renders loading state initially', async () => {
    (commandCenterApi.getWinStreaks as jest.Mock).mockReturnValue(new Promise(() => {}));
    const { getByTestId } = await render(<WinStreaksScreen />);
    expect(getByTestId('command-center-win-streaks')).toBeTruthy();
  });

  it('renders streak rows after data loads', async () => {
    (commandCenterApi.getWinStreaks as jest.Mock) = mockResolved(mockWinStreaks);
    const { getAllByTestId } = await render(<WinStreaksScreen />);
    await waitFor(() => {
      expect(getAllByTestId('command-center-win-streak-row').length).toBeGreaterThan(0);
    });
  });

  it('renders empty state when no streaks', async () => {
    (commandCenterApi.getWinStreaks as jest.Mock) = mockResolved({ items: [], total_active_streaks: 0 });
    const { getByText } = await render(<WinStreaksScreen />);
    await waitFor(() => {
      expect(getByText(/no active streaks/i)).toBeTruthy();
    });
  });

  it('renders error state when API rejects', async () => {
    (commandCenterApi.getWinStreaks as jest.Mock) = mockRejected();
    const { getByText } = await render(<WinStreaksScreen />);
    await waitFor(() => {
      expect(getByText(/could not load/i)).toBeTruthy();
    });
  });
});

// ─── InboxScreen ──────────────────────────────────────────────────────────────
describe('InboxScreen', () => {
  it('says "You" only before what the coach wrote last, never before a message of the client', async () => {
    const row = (id: string, over: object) => ({ thread_id: id, client_id: id, client_name: `Client ${id}`, last_message_at: '2026-11-13T09:00:00.000Z', unread_count: 0, is_coach_turn: true, ...over });
    (commandCenterApi.getInbox as jest.Mock) = mockResolved({ total_unread: 1, threads: [
      row('read', { last_message_preview: 'Is this enough protein?' }),
      row('new', { last_message_preview: 'Back on Thursday.', unread_count: 1 }),
      row('mine', { last_message_preview: 'See you Monday.', is_coach_turn: false }),
    ] });
    const { findByText } = await render(<InboxScreen />);
    for (const words of ['Is this enough protein?', 'Back on Thursday.', 'You: See you Monday.']) expect(await findByText(words)).toBeTruthy();
  });

  it('renders loading state initially', async () => {
    (commandCenterApi.getInbox as jest.Mock).mockReturnValue(new Promise(() => {}));
    const { getByTestId } = await render(<InboxScreen />);
    expect(getByTestId('command-center-inbox')).toBeTruthy();
  });

  it('renders inbox rows after data loads', async () => {
    (commandCenterApi.getInbox as jest.Mock) = mockResolved(mockInbox);
    const { getAllByTestId } = await render(<InboxScreen />);
    await waitFor(() => {
      expect(getAllByTestId('command-center-inbox-row').length).toBeGreaterThan(0);
    });
  });

  it('renders empty state when no threads', async () => {
    (commandCenterApi.getInbox as jest.Mock) = mockResolved({ threads: [], total_unread: 0 });
    const { getByText } = await render(<InboxScreen />);
    await waitFor(() => {
      expect(getByText(/no messages/i)).toBeTruthy();
    });
  });

  it('renders error state when API rejects', async () => {
    (commandCenterApi.getInbox as jest.Mock) = mockRejected();
    const { getByText } = await render(<InboxScreen />);
    await waitFor(() => {
      expect(getByText(/could not load/i)).toBeTruthy();
    });
  });
});

// ─── ActionQueueScreen ────────────────────────────────────────────────────────
describe('ActionQueueScreen', () => {
  it('renders loading state initially', async () => {
    (commandCenterApi.getActionQueue as jest.Mock).mockReturnValue(new Promise(() => {}));
    const { getByTestId } = await render(<ActionQueueScreen />);
    expect(getByTestId('command-center-action-queue')).toBeTruthy();
  });

  it('renders action rows after data loads', async () => {
    (commandCenterApi.getActionQueue as jest.Mock) = mockResolved(mockActionQueue);
    const { getAllByTestId } = await render(<ActionQueueScreen />);
    await waitFor(() => {
      expect(getAllByTestId('command-center-action-queue-row').length).toBeGreaterThan(0);
    });
  });

  it('renders empty state when no pending actions', async () => {
    (commandCenterApi.getActionQueue as jest.Mock) = mockResolved({ items: [], total_pending: 0 });
    const { getByText } = await render(<ActionQueueScreen />);
    await waitFor(() => {
      expect(getByText(/no pending actions/i)).toBeTruthy();
    });
  });

  it('renders error state when API rejects', async () => {
    (commandCenterApi.getActionQueue as jest.Mock) = mockRejected();
    const { getByText } = await render(<ActionQueueScreen />);
    await waitFor(() => {
      expect(getByText(/could not load/i)).toBeTruthy();
    });
  });

  it('optimistically removes item when dismiss is pressed', async () => {
    (commandCenterApi.getActionQueue as jest.Mock) = mockResolved(mockActionQueue);
    (commandCenterApi.dismissAlert as jest.Mock) = mockResolved({ ok: true });

    const { getAllByTestId, queryAllByTestId } = await render(<ActionQueueScreen />);
    await waitFor(() => {
      expect(getAllByTestId('command-center-action-queue-row').length).toBe(1);
    });

    const dismissBtn = getAllByTestId('command-center-alert-dismiss')[0];
    await act(async () => {
      await fireEvent.press(dismissBtn);
    });

    await waitFor(() => {
      expect(queryAllByTestId('command-center-action-queue-row').length).toBe(0);
    });
  });
});

