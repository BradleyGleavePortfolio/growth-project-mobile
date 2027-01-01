/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * CommunityChallengeDetailScreen — render + behavioral-design regression tests
 * (v3-1). These pin the contract the design doctrine (Part III) imposes on the
 * challenge surface:
 *
 *   1. Flag-off invariance: when `communityChallenges` is false the screen
 *      renders a neutral "not available" state and NEVER calls the API — the
 *      surface is inert (matches the dead-route navigator posture).
 *   2. Personal progress is shown first; the primary action is Join when the
 *      caller has not joined, and Log progress once they have.
 *   3. The leaderboard is STRICTLY OPT-IN: even when the coach enabled it, a
 *      joined-but-not-opted-in caller sees only a calm opt-in affordance and
 *      NO standings are requested (§3.2 local + §3.4 no public failure).
 *
 * The phone stands in New York, where a day made in UTC is another one: the made-up days below are the phone's own (TESTS-STEADY-3-M).
 *
 * The data layer (`communityChallengesApi`) is mocked and a real QueryClient is
 * provided so the screen's own useQuery/useMutation branching is exercised
 * deterministically.
 */
import React from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// ── Theme: real light tokens, no ThemeProvider ───────────────────────────────
jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});

// ── Navigation ───────────────────────────────────────────────────────────────
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
  useRoute: () => ({ params: { challengeId: 'ch-1' } }),
  useFocusEffect: () => undefined,
}));

// ── Current user ─────────────────────────────────────────────────────────────
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'me-1', firstName: 'Dana', name: 'Dana', coach_id: 'coach-1' }),
}));

// ── Feature flags — overridden per test via the mutable holder ───────────────
const flags = { communityChallenges: true };
jest.mock('../../../config/featureFlags', () => ({
  get featureFlags() {
    return flags;
  },
}));

// ── Safe-area stub ───────────────────────────────────────────────────────────
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// Who is in the space (GET /community/cohorts/:id/members) is the one read beside the challenge's own.
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

// ── API client mock ──────────────────────────────────────────────────────────
jest.mock('../../../api/communityChallengesApi', () => ({
  communityChallengesApi: {
    getChallenge: jest.fn(),
    listComments: jest.fn(),
    getLeaderboard: jest.fn(),
    join: jest.fn(),
    updateProgress: jest.fn(),
    setLeaderboardOptIn: jest.fn(),
    addComment: jest.fn(),
    reportComment: jest.fn(),
  },
  // The screen imports the bounded page-limit constants from this module; the
  // mock must re-export them or they resolve to `undefined` and the bounded
  // fetch assertions (limit: 20) would see `{ limit: undefined }`.
  CHALLENGE_COMMENTS_PAGE_LIMIT: 20,
  CHALLENGE_LEADERBOARD_PAGE_LIMIT: 20,
}));

import { communityChallengesApi } from '../../../api/communityChallengesApi';
import type {
  CommunityChallenge,
  CommunityChallengeComment,
  CommunityChallengeParticipation,
} from '../../../api/communityChallengesApi';
// The local Roman empty-state copy that this surface must NEVER render (the
// original F1 P0 was rendering this local constant). Imported so the regression
// can assert its distinctive phrase is ABSENT from the rendered true-empty tree.
import { ROMAN_COMMUNITY_LINES } from '../../../components/community/romanVoice';
import CommunityChallengeDetailScreen from '../CommunityChallengeDetailScreen';
import wire from '../../../services/api';
import { CommunityApiError } from '../../../api/communityApi';
import { openCacheValue } from '../../../services/queryCacheCrypto';
import { createIdentityPersistence, persisterKeyForUser } from '../../../services/queryClient';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { drawn } from '../../../testSupport/answers';
import { forestPop as fp } from '../../../theme/tokens';

// F10: a properly typed mock surface via jest.mocked() rather than a double
// type-cast through the unknown type. Each method is already a jest.fn() from
// the module factory above, so jest.mocked() infers the mock types directly.
const api = jest.mocked(communityChallengesApi);
const get = (wire as unknown as { get: jest.Mock }).get;

function challenge(
  overrides: Partial<CommunityChallenge> = {},
): CommunityChallenge {
  return {
    id: 'ch-1',
    workspace_id: 'ws-1',
    cohort_id: 'co-1',
    created_by_user_id: 'coach-1',
    title: 'March step challenge',
    description: 'Walk 100k steps this month.',
    status: 'active',
    starts_at: null,
    ends_at: null,
    metric_key: 'steps',
    target_value: 100000,
    unit: 'steps',
    leaderboard_enabled: false,
    created_at: '2026-03-01T00:00:00Z',
    updated_at: '2026-03-01T00:00:00Z',
    archived: false,
    ...overrides,
  };
}

function participation(
  overrides: Partial<CommunityChallengeParticipation> = {},
): CommunityChallengeParticipation {
  return {
    challenge_id: 'ch-1',
    user_id: 'me-1',
    progress_value: 25000,
    target_value: 100000,
    progress_fraction: 0.25,
    completed: false,
    completed_at: null,
    last_logged_at: '2026-03-05T00:00:00Z',
    leaderboard_opted_in: false,
    ...overrides,
  };
}

async function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return await render(
    <QueryClientProvider client={client}>
      <CommunityChallengeDetailScreen />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  flags.communityChallenges = true;
  Object.values(api).forEach((fn) => (fn as jest.Mock).mockReset());
  get.mockReset().mockResolvedValue({ data: { members: [], next_cursor: null } });
  useBlockedUsersStore.setState({ blocked: [] });
  // Cursor envelopes per backend #392: comments/leaderboard return a paged
  // envelope (`next_cursor`), never a bare array.
  api.listComments.mockResolvedValue({ comments: [], next_cursor: null });
  api.getLeaderboard.mockResolvedValue({
    available: true,
    opted_in: false,
    rows: [],
    next_cursor: null,
  });
});

it('the picked board ("this board design is chefs kiss"): the own place is the first row, and Stop sharing is behind the i', async () => {
  api.getChallenge.mockResolvedValue({ challenge: challenge({ leaderboard_enabled: true }), participation: participation({ leaderboard_opted_in: true }) });
  api.getLeaderboard.mockResolvedValue({ available: true, opted_in: true, rows: [{ user_id: 'me-1', rank: 2, progress_value: 25000, is_self: true }], next_cursor: null });
  await renderScreen();
  await waitFor(() => expect(api.getLeaderboard).toHaveBeenCalledWith('ch-1', { limit: 20 }));
  expect(await screen.findByTestId('community-challenge-self-rank')).toHaveTextContent('2');
  expect(screen.queryByTestId('community-challenge-optout')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Challenge details'));
  await fireEvent.press(screen.getByTestId('community-challenge-optout'));
  expect(api.setLeaderboardOptIn).toHaveBeenCalledWith('ch-1', false);
});
it('does not invent a first-place ranking or praise when the board is empty', async () => {
  api.getChallenge.mockResolvedValue({ challenge: challenge({ leaderboard_enabled: true }), participation: participation({ leaderboard_opted_in: true }) });
  await renderScreen();
  expect(await screen.findByText('No shared progress to show yet.')).toBeTruthy();
  expect(screen.queryByTestId('community-challenge-self-rank')).toBeNull();
});
it('the picked board ("this board design is chefs kiss"): sharing is off with one button, no second one to keep it off; Log progress and the sheet\'s close stay', async () => {
  api.getChallenge.mockResolvedValue({ challenge: challenge({ leaderboard_enabled: true }), participation: participation() });
  await renderScreen();
  expect(await screen.findByText('Sharing is off')).toBeTruthy();
  expect(screen.queryByTestId('community-challenge-keep-private')).toBeNull();
  await fireEvent.press(screen.getByTestId('community-challenge-primary-action'));
  expect(screen.getByTestId('community-challenge-progress-sheet')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('community-challenge-progress-sheet-close'));
  expect(screen.queryByTestId('community-challenge-progress-sheet-close')).toBeNull();
});

describe('CommunityChallengeDetailScreen — flag off', () => {
  it('renders a neutral not-available state and never touches the API', async () => {
    flags.communityChallenges = false;
    await renderScreen();

    expect(
      await screen.findByText('Challenges are not available right now.'),
    ).toBeTruthy();
    expect(api.getChallenge).not.toHaveBeenCalled();
    expect(api.getLeaderboard).not.toHaveBeenCalled();
  });
});

describe('CommunityChallengeDetailScreen — joined caller', () => {
  it('the picked board ("this board design is chefs kiss"): the own number large, "of" the goal beside it, and Log progress', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    await renderScreen();

    expect(await screen.findByText('25,000')).toBeTruthy();
    expect(screen.getByText('of 100,000 steps')).toBeTruthy();
    const cta = await screen.findByTestId('community-challenge-primary-action');
    expect(cta).toBeTruthy();
    expect(screen.getByText('Log progress')).toBeTruthy();
  });
});

describe('CommunityChallengeDetailScreen — not joined', () => {
  it('the picked board ("this board design is chefs kiss"): Join, and what joining means', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: null,
    });
    await renderScreen();

    expect(await screen.findByText('Join this challenge')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-progress-track')).toBeNull();
    expect(
      screen.getByText('Join to log your steps. Your progress stays private unless you share it.'),
    ).toBeTruthy();
  });
});

describe('CommunityChallengeDetailScreen — leaderboard opt-in posture', () => {
  it('does NOT request standings until the caller opts in', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge({ leaderboard_enabled: true }),
      participation: participation({ leaderboard_opted_in: false }),
    });
    await renderScreen();

    // Opt-in affordance shown, no standings requested.
    expect(await screen.findByTestId('community-challenge-optin')).toBeTruthy();
    await waitFor(() => expect(api.getChallenge).toHaveBeenCalled());
    expect(api.getLeaderboard).not.toHaveBeenCalled();
  });

  it('requests standings only once opted in', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge({ leaderboard_enabled: true }),
      participation: participation({ leaderboard_opted_in: true }),
    });
    api.getLeaderboard.mockResolvedValue({
      available: true,
      opted_in: true,
      rows: [{ user_id: 'me-1', rank: 1, progress_value: 25000, is_self: true }],
      next_cursor: null,
    });
    await renderScreen();

    await waitFor(() =>
      expect(api.getLeaderboard).toHaveBeenCalledWith('ch-1', { limit: 20 }),
    );
    const lbRow = await screen.findByTestId('community-challenge-lb-me-1');
    expect(lbRow).toBeTruthy();
    // The leaderboard row wrapper carries the W3C `role="listitem"` so the
    // parent list's `accessibilityRole="list"` announces collection
    // membership; this mirrors the EventCard precedent (P1 — list/listitem).
    expect(lbRow.props.role).toBe('listitem');
  });

  it('hides the leaderboard entirely when the coach has not enabled it', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge({ leaderboard_enabled: false }),
      participation: participation({ leaderboard_opted_in: false }),
    });
    await renderScreen();

    await screen.findByTestId('community-challenge-primary-action');
    expect(screen.queryByTestId('community-challenge-leaderboard')).toBeNull();
    expect(api.getLeaderboard).not.toHaveBeenCalled();
  });
});

describe('CommunityChallengeDetailScreen — error', () => {
  it('renders a recoverable error state with a retry, not a bare spinner', async () => {
    api.getChallenge.mockRejectedValue(new Error('boom'));
    await renderScreen();

    expect(await screen.findByTestId('community-challenge-error')).toBeTruthy();
    expect(screen.getByTestId('community-challenge-retry')).toBeTruthy();
  });
});

describe('CommunityChallengeDetailScreen — comments empty vs load error (F1/F8)', () => {
  it('renders a NEUTRAL true-empty state and NEVER the local Roman threadEmpty copy (F1 P0)', async () => {
    // F1 correction: the backend (PR #390 head) exposes NO participant-facing
    // empty-state payload endpoint and NO challenge-comments surface key in the
    // Roman voice-policy. Per the brief ("missing payload => honest state, never
    // local fallback") the only honest option is a NEUTRAL, non-Roman empty
    // state. This pins that the local Roman threadEmpty line is ABSENT (the
    // original P0) and that the real focus CTA is present (F8).
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    api.listComments.mockResolvedValue({ comments: [], next_cursor: null }); // server-confirmed zero rows
    await renderScreen();

    expect(
      await screen.findByTestId('community-challenge-comments-empty'),
    ).toBeTruthy();
    expect(
      screen.getByTestId('community-challenge-comments-empty-action'),
    ).toBeTruthy();

    // The distinctive Roman threadEmpty phrase (token-free prefix) must be
    // absent so {firstName} interpolation cannot make the assertion pass.
    const romanPrefix = ROMAN_COMMUNITY_LINES.threadEmpty.straight.split(
      '{firstName}',
    )[0];
    expect(romanPrefix.length).toBeGreaterThan(0);
    const escaped = romanPrefix.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    expect(screen.queryByText(new RegExp(escaped))).toBeNull();
  });

  it('renders a calm load-error (NOT the empty state) when comments fail to load', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    api.listComments.mockRejectedValue(new Error('comments down'));
    await renderScreen();

    // A load error is its own surface with a retry; the empty state is NOT shown
    // (a load error must never masquerade as "empty").
    expect(
      await screen.findByTestId('community-challenge-comments-load-error'),
    ).toBeTruthy();
    expect(screen.getByTestId('community-challenge-comments-retry')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-comments-empty')).toBeNull();
  });
});

describe('CommunityChallengeDetailScreen — optimistic join (P1)', () => {
  it('flips to the joined affordance immediately, then rolls back + announces on error', async () => {
    // Not joined to start.
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: null,
    });
    // The join round-trip fails so we can observe the rollback.
    api.join.mockRejectedValue(new Error('join failed'));

    await renderScreen();

    // Pre-mutation the primary action is Join.
    const cta = await screen.findByTestId('community-challenge-primary-action');
    expect(screen.getByText('Join this challenge')).toBeTruthy();

    await fireEvent.press(cta);

    // Optimistic write flips the cached participation -> the Join prompt is gone
    // and the calm error banner is surfaced after the round-trip rejects.
    await waitFor(() => expect(api.join).toHaveBeenCalledWith('ch-1'));
    await waitFor(() =>
      expect(
        screen.getByTestId('community-challenge-action-error'),
      ).toBeTruthy(),
    );

    // Rollback: onSettled invalidates and the (still-null) server truth is
    // refetched, so the Join prompt returns — the optimistic state never dangles.
    await waitFor(() =>
      expect(screen.getByText('Join this challenge')).toBeTruthy(),
    );
  });
});

describe('CommunityChallengeDetailScreen — optimistic leaderboard opt-in (P1)', () => {
  it('reveals standings optimistically on opt-in, then rolls back + announces on error', async () => {
    // Joined, coach-enabled leaderboard, NOT yet opted in.
    api.getChallenge.mockResolvedValue({
      challenge: challenge({ leaderboard_enabled: true }),
      participation: participation({ leaderboard_opted_in: false }),
    });
    // The opt-in write fails so we observe rollback to opted-out.
    api.setLeaderboardOptIn.mockRejectedValue(new Error('opt-in failed'));

    await renderScreen();

    const optin = await screen.findByTestId('community-challenge-optin');
    await fireEvent.press(optin);

    // The write was attempted with the optimistic next value (true).
    await waitFor(() =>
      expect(api.setLeaderboardOptIn).toHaveBeenCalledWith('ch-1', true),
    );
    // On error the banner is surfaced (and announced via the live-region effect).
    await waitFor(() =>
      expect(
        screen.getByTestId('community-challenge-action-error'),
      ).toBeTruthy(),
    );
    // Rollback: the opt-in affordance is shown again (opted_in reverted to false)
    // and standings were never persisted.
    await waitFor(() =>
      expect(screen.getByTestId('community-challenge-optin')).toBeTruthy(),
    );
  });
});

describe('CommunityChallengeDetailScreen — progress conflict (F3)', () => {
  it('refetches the detail after a 409 conflict on a progress write', async () => {
    const { CommunityApiError } = jest.requireActual(
      '../../../api/communityApi',
    );
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    api.updateProgress.mockRejectedValue(
      new CommunityApiError('conflict', 409, 'conflict'),
    );
    await renderScreen();

    // Open the sheet and submit a higher value; the write 409s.
    await fireEvent.press(
      await screen.findByTestId('community-challenge-primary-action'),
    );
    await fireEvent.changeText(
      await screen.findByTestId('community-challenge-progress-sheet-input'),
      '99999',
    );
    await fireEvent.press(
      screen.getByTestId('community-challenge-progress-sheet-submit'),
    );

    // The conflict triggers a re-fetch of the detail (true value): getChallenge
    // is called again beyond the initial load.
    await waitFor(() =>
      expect(api.getChallenge.mock.calls.length).toBeGreaterThan(1),
    );
    // The sheet surfaces its own calm inline error and stays open.
    expect(
      await screen.findByTestId('community-challenge-progress-sheet-error'),
    ).toBeTruthy();
  });
});

describe('CommunityChallengeDetailScreen — list/listitem semantics (P1)', () => {
  function comment(
    overrides: Partial<CommunityChallengeComment> = {},
  ): CommunityChallengeComment {
    return {
      id: 'cm-1',
      challenge_id: 'ch-1',
      author_user_id: 'other-1',
      body: 'Keep going, you have got this.',
      created_at: '2026-03-05T00:00:00Z',
      ...overrides,
    };
  }

  it('wraps each comment row in a `role="listitem"` container for assistive tech', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    api.listComments.mockResolvedValue({ comments: [comment()], next_cursor: null });
    await renderScreen();

    const row = await screen.findByTestId('community-challenge-comment-cm-1');
    // The comment row wrapper carries the W3C `role="listitem"` so the parent
    // comments list's `accessibilityRole="list"` announces collection
    // membership; this mirrors the EventCard precedent.
    expect(row.props.role).toBe('listitem');
  });
});

describe('CommunityChallengeDetailScreen — lists named + live-announced (P2-2)', () => {
  function comment(
    overrides: Partial<CommunityChallengeComment> = {},
  ): CommunityChallengeComment {
    return {
      id: 'cm-1',
      challenge_id: 'ch-1',
      author_user_id: 'other-1',
      body: 'Keep going, you have got this.',
      created_at: '2026-03-05T00:00:00Z',
      ...overrides,
    };
  }

  it('names the comments list with its count and marks it a polite live region', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    api.listComments.mockResolvedValue({
      comments: [comment({ id: 'cm-1' }), comment({ id: 'cm-2' })],
      next_cursor: null,
    });
    await renderScreen();

    const list = await screen.findByTestId('community-challenge-comments');
    await waitFor(() =>
      expect(list.props.accessibilityLabel).toBe('Encouragement notes, 2 items'),
    );
    expect(list.props.accessibilityLiveRegion).toBe('polite');
  });

  it('announces the loaded comment count to assistive tech on data arrival', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    api.listComments.mockResolvedValue({
      comments: [comment({ id: 'cm-1' })],
      next_cursor: null,
    });
    await renderScreen();

    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith('Encouragement notes loaded, 1 item'),
    );
    announce.mockRestore();
  });

  it('names the leaderboard list with its row count and announces it once opted in', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    api.getChallenge.mockResolvedValue({
      challenge: challenge({ leaderboard_enabled: true }),
      participation: participation({ leaderboard_opted_in: true }),
    });
    api.getLeaderboard.mockResolvedValue({
      available: true,
      opted_in: true,
      rows: [
        { user_id: 'me-1', rank: 1, progress_value: 25000, is_self: true },
        { user_id: 'u-2', rank: 2, progress_value: 20000, is_self: false },
      ],
      next_cursor: null,
    });
    await renderScreen();

    const list = await screen.findByTestId('community-challenge-leaderboard-list');
    await waitFor(() =>
      expect(list.props.accessibilityLabel).toBe('Leaderboard, 2 rows'),
    );
    expect(list.props.accessibilityLiveRegion).toBe('polite');
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith('Leaderboard loaded, 2 rows'),
    );
    announce.mockRestore();
  });
});

describe('CommunityChallengeDetailScreen — comment draft retention (P2-C3)', () => {
  it('keeps the typed draft and surfaces an error when the send rejects', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    // The comment send round-trip fails; the draft must survive the failure so
    // the user does not lose what they typed (a swallowed loss would be #36).
    api.addComment.mockRejectedValue(new Error('comment send down'));
    await renderScreen();

    const field = await screen.findByTestId(
      'community-challenge-composer-field',
    );
    await fireEvent.changeText(field, 'You are doing great, keep at it.');
    await fireEvent.press(screen.getByTestId('community-challenge-composer-send'));

    // A calm error banner is shown (the failure is surfaced, not swallowed)...
    await waitFor(() =>
      expect(
        screen.getByTestId('community-challenge-action-error'),
      ).toBeTruthy(),
    );
    // ...and the draft is restored into the field so the user can retry.
    await waitFor(() =>
      expect(
        screen.getByTestId('community-challenge-composer-field').props.value,
      ).toBe('You are doing great, keep at it.'),
    );
  });

  it('clears the draft only after a successful send', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    api.addComment.mockResolvedValue(undefined as never);
    await renderScreen();

    const field = await screen.findByTestId(
      'community-challenge-composer-field',
    );
    await fireEvent.changeText(field, 'Proud of you.');
    await fireEvent.press(screen.getByTestId('community-challenge-composer-send'));

    await waitFor(() => expect(api.addComment).toHaveBeenCalledWith('ch-1', 'Proud of you.', expect.any(String))); // SEND-ONCE-PHONE
    await waitFor(() =>
      expect(
        screen.getByTestId('community-challenge-composer-field').props.value,
      ).toBe(''),
    );
  });
});

describe('CommunityChallengeDetailScreen — real cursor page transitions (P2-C4)', () => {
  const CURSOR_UUID = '22222222-2222-4222-8222-222222222222';

  function comment(
    overrides: Partial<CommunityChallengeComment> = {},
  ): CommunityChallengeComment {
    return {
      id: 'cm-1',
      challenge_id: 'ch-1',
      author_user_id: 'other-1',
      body: 'Keep going, you have got this.',
      created_at: '2026-03-05T00:00:00Z',
      ...overrides,
    };
  }

  it('comments: onEndReached sends the first page next_cursor as the bare cursor, stops on null, dedupes', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    api.listComments
      .mockResolvedValueOnce({ comments: [comment({ id: 'cm-1' })], next_cursor: CURSOR_UUID })
      .mockResolvedValueOnce({
        comments: [comment({ id: 'cm-1' }), comment({ id: 'cm-2' })],
        next_cursor: null,
      });
    await renderScreen();

    await screen.findByTestId('community-challenge-comment-cm-1');
    await waitFor(() =>
      expect(api.listComments).toHaveBeenNthCalledWith(1, 'ch-1', { limit: 20 }),
    );

    const list = screen.getByTestId('community-challenge-comments');
    await act(async () => {
      list.props.onEndReached();
    });

    await waitFor(() =>
      expect(api.listComments).toHaveBeenNthCalledWith(2, 'ch-1', {
        limit: 20,
        cursor: CURSOR_UUID,
      }),
    );
    await screen.findByTestId('community-challenge-comment-cm-2');

    await waitFor(() =>
      expect(
        screen.getAllByTestId('community-challenge-comment-cm-1'),
      ).toHaveLength(1),
    );

    await act(async () => {
      list.props.onEndReached();
    });
    await waitFor(() => expect(api.listComments).toHaveBeenCalledTimes(2));
  });

  it('leaderboard: "Show more" sends the first page next_cursor as the bare cursor, stops on null, dedupes', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge({ leaderboard_enabled: true }),
      participation: participation({ leaderboard_opted_in: true }),
    });
    api.getLeaderboard
      .mockResolvedValueOnce({
        available: true,
        opted_in: true,
        rows: [{ user_id: 'me-1', rank: 1, progress_value: 25000, is_self: true }],
        next_cursor: CURSOR_UUID,
      })
      .mockResolvedValueOnce({
        available: true,
        opted_in: true,
        rows: [
          { user_id: 'me-1', rank: 1, progress_value: 25000, is_self: true },
          { user_id: 'u-2', rank: 2, progress_value: 20000, is_self: false },
        ],
        next_cursor: null,
      });
    await renderScreen();

    await waitFor(() =>
      expect(api.getLeaderboard).toHaveBeenNthCalledWith(1, 'ch-1', { limit: 20 }),
    );
    const showMore = await screen.findByTestId(
      'community-challenge-leaderboard-load-more',
    );
    await fireEvent.press(showMore);

    await waitFor(() =>
      expect(api.getLeaderboard).toHaveBeenNthCalledWith(2, 'ch-1', {
        limit: 20,
        cursor: CURSOR_UUID,
      }),
    );
    await screen.findByTestId('community-challenge-lb-u-2');

    await waitFor(() =>
      expect(screen.getAllByTestId('community-challenge-lb-me-1')).toHaveLength(1),
    );

    await waitFor(() =>
      expect(
        screen.queryByTestId('community-challenge-leaderboard-load-more'),
      ).toBeNull(),
    );
    expect(api.getLeaderboard).toHaveBeenCalledTimes(2);
  });
});

describe('CommunityChallengeDetailScreen — composer keeps a newer draft on failed send (P2-C2)', () => {
  it('does NOT restore the failed draft over text typed while the send was pending', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    let rejectSend: ((err: Error) => void) | undefined;
    api.addComment.mockImplementation(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectSend = reject;
        }) as never,
    );
    await renderScreen();

    const field = await screen.findByTestId('community-challenge-composer-field');
    await fireEvent.changeText(field, 'Draft A');
    await fireEvent.press(screen.getByTestId('community-challenge-composer-send'));

    await waitFor(() => expect(field.props.value).toBe(''));
    await fireEvent.changeText(field, 'Draft B');

    await act(async () => {
      rejectSend?.(new Error('send failed'));
    });

    await waitFor(() =>
      expect(
        screen.getByTestId('community-challenge-composer-field').props.value,
      ).toBe('Draft B'),
    );
  });
});

describe('CommunityChallengeDetailScreen — one report entry per comment (C-314-1)', () => {
  function comment(overrides: Partial<CommunityChallengeComment> = {}): CommunityChallengeComment {
    return {
      id: 'cm-1',
      challenge_id: 'ch-1',
      author_user_id: 'other-1',
      body: 'Keep going, you have got this.',
      created_at: '2026-03-05T00:00:00Z',
      ...overrides,
    };
  }

  it('offers Report through the safety menu only (no second one-tap flag)', async () => {
    api.getChallenge.mockResolvedValue({
      challenge: challenge(),
      participation: participation(),
    });
    api.listComments.mockResolvedValue({
      comments: [comment()],
      next_cursor: null,
    });
    await renderScreen();

    expect(await screen.findByTestId('community-challenge-comment-cm-1-safety')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-comment-cm-1-report')).toBeNull();
    expect(screen.queryByLabelText('Report this comment')).toBeNull();
    expect(api.reportComment).not.toHaveBeenCalled();
  });
});

// BLOCK-ALL-M (#168-4 op 1): banned from the space -> no note box and no "Leave the first note".
describe('challenge notes closed (BLOCK-ALL-M)', () => {
  const notFound = { isAxiosError: true, response: { status: 404, data: { code: 'community.challenge.not_found' } } };

  it('open: the note box is there', async () => {
    api.getChallenge.mockResolvedValue({ challenge: challenge(), participation: participation() });
    await renderScreen();
    expect(await screen.findByTestId('community-challenge-composer-field')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-closed')).toBeNull();
  });

  it('notes refused after a ban: the closed line, no note box, no first-note button, no Try again', async () => {
    api.getChallenge.mockResolvedValue({ challenge: challenge(), participation: participation() });
    api.listComments.mockRejectedValue(notFound);
    await renderScreen();
    expect(await screen.findByTestId('community-challenge-closed')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-composer-field')).toBeNull();
    expect(screen.queryByText('Leave the first note')).toBeNull();
    expect(screen.queryByTestId('community-challenge-comments-retry')).toBeNull();
  });

  it('a note refused by a ban closes at once with no error banner', async () => {
    api.getChallenge.mockResolvedValue({ challenge: challenge(), participation: participation() });
    api.addComment.mockRejectedValue({ isAxiosError: true, response: { status: 403, data: { code: 'community.workspace.no_access' } } });
    await renderScreen();
    await fireEvent.changeText(await screen.findByTestId('community-challenge-composer-field'), 'Keep going');
    await act(async () => { fireEvent.press(screen.getByTestId('community-challenge-composer-send')); });
    await waitFor(() => expect(screen.getByTestId('community-challenge-closed')).toBeTruthy());
    expect(screen.queryByTestId('community-challenge-action-error')).toBeNull();
  });
});

describe('REMOVED-BY-M3: a challenge comment a coach removed (backend #1176 contract section 5)', () => {
  const removed = (over: Partial<CommunityChallengeComment> = {}): CommunityChallengeComment => ({
    id: 'cm-2',
    challenge_id: 'ch-1',
    author_user_id: 'other-1',
    body: null,
    created_at: '2026-03-05T00:00:00Z',
    removed_at: '2026-03-05T01:00:00Z',
    removed_by: { role: 'coach', user_id: 'coach-1', name: 'Maya' },
    ...over,
  });
  const live: CommunityChallengeComment = {
    id: 'cm-1',
    challenge_id: 'ch-1',
    author_user_id: 'other-1',
    body: 'Keep going, you have got this.',
    created_at: '2026-03-05T00:00:00Z',
  };

  beforeEach(() => {
    api.getChallenge.mockResolvedValue({ challenge: challenge(), participation: participation() });
  });

  it('reads Removed by Coach {name} in its place with no words and no menu; the live comment is unchanged', async () => {
    api.listComments.mockResolvedValue({ comments: [live, removed()], next_cursor: null });
    await renderScreen();
    expect(await screen.findByTestId('community-challenge-comment-cm-2-removed')).toBeTruthy();
    expect(screen.getByText('Removed by Coach Maya')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-comment-cm-2-safety')).toBeNull();
    expect(screen.getByText('Keep going, you have got this.')).toBeTruthy();
    expect(screen.getByTestId('community-challenge-comment-cm-1-safety')).toBeTruthy();
  });

  it('tells the coach who removed it "You removed this comment"', async () => {
    api.listComments.mockResolvedValue({
      comments: [removed({ removed_by: { role: 'coach', user_id: 'me-1', name: 'Dana' } })],
      next_cursor: null,
    });
    await renderScreen();
    expect(await screen.findByText('You removed this comment')).toBeTruthy();
  });

  it('tells its author "Your coach removed your comment"', async () => {
    api.listComments.mockResolvedValue({ comments: [removed({ author_user_id: 'me-1' })], next_cursor: null });
    await renderScreen();
    expect(await screen.findByText('Your coach removed your comment')).toBeTruthy();
  });
});

// ─── CHALLENGE-PAGE-M ────────────────────────────────────────────────────────────────────────────────────────────
// The board of Style B, page 4 (owner: "I picked mockups for leaderboards/challenges", "this board design is chefs kiss").
// As a client says it: "One look: 7 of 12, 5 to go. Whether others see me is my choice."
describe('CHALLENGE-PAGE-M: the page of one challenge as the board draws it', () => {
  const SAM = { first_name: 'Sam', is_coach: true };
  /** A moment on the phone's own clock, October 1 being (10, 1): a coach's challenge begins at a midnight of the phone, wherever this machine stands. */
  const here = (month: number, day: number, hour = 0, minute = 0, second = 0) => new Date(2026, month - 1, day, hour, minute, second);
  const october = (over: Partial<CommunityChallenge> = {}) => challenge({
    title: '12 sessions in October', description: 'Train 12 times before Halloween. Any session from your plan counts.',
    starts_at: here(10, 1).toISOString(), ends_at: here(10, 31, 23, 59, 59).toISOString(), metric_key: null, target_value: 12, unit: 'sessions',
    leaderboard_enabled: true, created_by: SAM, sharing_count: 4, ...over,
  });
  /** What the live server sends today: none of the newer view's keys. */
  const older = (over: Partial<CommunityChallenge> = {}) => october({ created_by: undefined, sharing_count: undefined, ...over });
  const seven = (over: Partial<CommunityChallengeParticipation> = {}) => participation({ progress_value: 7, target_value: 12, progress_fraction: 7 / 12, ...over });
  const person = (user_id: string, rank: number, progress_value: number, name?: string) => ({ user_id, rank, progress_value, is_self: user_id === 'me-1', ...(name ? { name } : null) });
  /** Six share; Dana (me) stands third. */
  const SIX = [person('ben', 1, 10, 'Ben O.'), person('kim', 2, 8, 'Kim R.'), person('me-1', 3, 7, 'Dana C.'), person('maya', 4, 6, 'Maya L.'), person('jo', 5, 4, 'Jordan P.'), person('ann', 6, 2, 'Ann T.')];
  const note = (over: Partial<CommunityChallengeComment> = {}): CommunityChallengeComment => ({
    id: 'cm-1', challenge_id: 'ch-1', author_user_id: 'coach-1', body: 'Halfway point is Thursday.', created_at: here(10, 15, 11).toISOString(), ...over,
  });
  const open = async (c: CommunityChallenge, mine: CommunityChallengeParticipation | null) => {
    api.getChallenge.mockResolvedValue({ challenge: c, participation: mine });
    await renderScreen();
    await screen.findByText(c.title);
  };
  const board = (rows: ReturnType<typeof person>[], next_cursor: string | null = null) => api.getLeaderboard.mockResolvedValue({ available: true, opted_in: true, rows, next_cursor });
  const onBoard = () => screen.queryAllByTestId(/^community-challenge-lb-(?!loading|retry)/).map((r) => String(r.props.testID).replace('community-challenge-lb-', ''));
  const css = (node: { props: Record<string, unknown> }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, number | string>;
  const press = async (target: Parameters<typeof fireEvent.press>[0]) => { await fireEvent.press(target); };

  beforeEach(() => {
    jest.useFakeTimers({ now: here(10, 17, 12), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate', 'clearImmediate',
      'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  });
  afterEach(() => { jest.useRealTimers(); });

  describe('the card', () => {
    it('7 of 12: a deep card with a 68 number, seven leaf pieces, "5 to go" and "14 days left", read aloud as one', async () => {
      await open(october(), seven());
      const card = screen.getByTestId('community-challenge-card');
      expect(css(card)).toMatchObject({ backgroundColor: fp.deep, borderRadius: 20 });
      expect(css(screen.getByText('7'))).toMatchObject({ fontSize: 68, fontFamily: 'CormorantGaramond_500Medium' });
      expect(screen.getByText('of 12 sessions')).toBeTruthy();
      expect(screen.getAllByTestId('challenge-piece-done')).toHaveLength(7);
      expect(css(screen.getAllByTestId('challenge-piece-done')[0]).backgroundColor).toBe(fp.leaf);
      expect(screen.getAllByTestId('challenge-piece-open')).toHaveLength(5);
      expect(screen.getByText('5 to go · 14 days left')).toBeTruthy();
      expect(screen.getByLabelText('12 sessions in October, 7 of 12 sessions, 5 to go, 14 days left')).toBeTruthy();
    });
    it('then the button, the coach\'s words, the board and the notes, in the order of the drawing', async () => {
      await open(october(), seven());
      const order = ['12 sessions in October', 'Log progress', 'Train 12 times before Halloween. Any session from your plan counts.', 'Sharing is off', 'Notes from the group'];
      expect(screen.getAllByText(/./).map((n) => n.props.children).filter((words) => order.includes(words))).toEqual(order);
      expect(css(screen.getByTestId('community-challenge-primary-action'))).toMatchObject({ minHeight: 52, backgroundColor: fp.forest });
    });
    it('the goal reached: it says so, and no number is left to go', async () => {
      await open(october(), seven({ progress_value: 12, completed: true }));
      expect(screen.getByText('Goal reached · 14 days left')).toBeTruthy();
      expect(screen.queryByText(/to go/)).toBeNull();
    });
    it('no goal number: what was logged, no pieces and nothing to go', async () => {
      await open(october({ target_value: null }), seven({ target_value: null, progress_fraction: null }));
      expect(screen.getByText('7')).toBeTruthy();
      expect(screen.getByText('sessions')).toBeTruthy();
      expect(screen.queryAllByTestId(/^challenge-piece|^challenge-bar/)).toHaveLength(0);
      expect(screen.getByText('14 days left')).toBeTruthy();
    });
    it('ended: "Ended Oct 31" in place of the days, the result stays, and nothing is left to log or to go', async () => {
      jest.setSystemTime(here(11, 2, 12));
      await open(october(), seven());
      expect(screen.getByText('Ended Oct 31')).toBeTruthy();
      expect(screen.getByText('7')).toBeTruthy();
      expect(screen.queryByTestId('community-challenge-primary-action')).toBeNull();
      expect(screen.queryByText(/to go|days left/)).toBeNull();
    });
    it('ended by the coach before its day: "Finished", never a day that has not been', async () => {
      await open(october({ status: 'completed' }), seven());
      expect(screen.getByText('Finished')).toBeTruthy();
      expect(screen.queryByText(/Ended/)).toBeNull();
    });
    it('before its first day: when it starts, and nothing to log yet', async () => {
      jest.setSystemTime(here(9, 28, 12));
      await open(october(), seven({ progress_value: 0 }));
      expect(screen.getByText('12 to go · Starts Oct 1')).toBeTruthy();
      expect(screen.queryByTestId('community-challenge-primary-action')).toBeNull();
    });
    it('not joined: Join and what it means; no number, no board', async () => {
      await open(october(), null);
      expect(screen.getByText('Join to log your sessions. Your progress stays private unless you share it.')).toBeTruthy();
      expect(screen.getByText('Join this challenge')).toBeTruthy();
      expect(screen.getByText('12 sessions goal · 14 days left')).toBeTruthy();
      expect(screen.queryAllByTestId(/^challenge-piece/)).toHaveLength(0);
      expect(screen.queryByTestId('community-challenge-leaderboard')).toBeNull();
    });
    it('two quick taps on Join join once', async () => {
      await open(october(), null);
      api.join.mockReturnValue(new Promise(() => undefined));
      const join = screen.getByTestId('community-challenge-primary-action');
      await act(async () => { fireEvent.press(join); fireEvent.press(join); });
      expect(api.join).toHaveBeenCalledTimes(1);
    });
    it('the number the server takes stands on the card before the page is read again', async () => {
      await open(october(), seven());
      api.getChallenge.mockReturnValue(new Promise(() => undefined));
      api.updateProgress.mockResolvedValue(seven({ progress_value: 8 }));
      await press(screen.getByTestId('community-challenge-primary-action'));
      await fireEvent.changeText(await screen.findByTestId('community-challenge-progress-sheet-input'), '8');
      await press(screen.getByTestId('community-challenge-progress-sheet-submit'));
      await waitFor(() => expect(screen.getAllByTestId('challenge-piece-done')).toHaveLength(8));
      expect(screen.getByText('4 to go · 14 days left')).toBeTruthy();
    });
    it('at 360 by 780 with letters at 130 percent the number is whole and the button in sight without scrolling', async () => {
      await open(october(), seven());
      expect(screen.getByText('7').props.maxFontSizeMultiplier).toBe(1); // 68 at every size of letters
      type Drawn = { type: string; props: Record<string, unknown>; children: (Drawn | string)[] };
      const num = (s: Record<string, number | string>, ...keys: string[]) => Number(keys.map((k) => s[k]).find((v) => v !== undefined) ?? 0);
      const high = (n: Drawn): number => {
        const s = css(n);
        const around = num(s, 'marginTop', 'marginVertical', 'margin') + num(s, 'marginBottom', 'marginVertical', 'margin');
        const within = num(s, 'paddingTop', 'paddingVertical', 'padding') + num(s, 'paddingBottom', 'paddingVertical', 'padding') + 2 * num(s, 'borderWidth');
        if (n.type === 'Text') return around + Math.max(num(s, 'minHeight'), within + num(s, 'lineHeight') * (n.props.maxFontSizeMultiplier === 1 ? 1 : 1.3));
        if (typeof s.height === 'number') return around + s.height;
        const kids = n.children.filter((c): c is Drawn => typeof c !== 'string').map(high);
        const inside = String(s.flexDirection ?? 'column').startsWith('row') ? Math.max(0, ...kids) : kids.reduce((a, b) => a + b, 0) + num(s, 'gap', 'rowGap') * Math.max(0, kids.length - 1);
        return around + Math.max(num(s, 'minHeight'), within + inside);
      };
      const top = high(screen.getByTestId('community-challenge-top') as unknown as Drawn);
      const [strip, bar, box, tabs] = [24, 70, 90, 60]; // above and below the page on a Samsung of 360 by 780: the note box and the tab bar stay in place
      expect(top).toBeGreaterThan(250);
      expect(top).toBeLessThan(780 - strip - bar - box - tabs);
    });
  });

  describe('CHALLENGE-DAY-LOG-M: the coach\'s days, and what the server still takes', () => {
    /** The phone's zone, as the machine reads it (process.env inside a suite is a copy). */
    const zone = (tz?: string) => require('vm').runInThisContext(tz ? `process.env.TZ = '${tz}'` : 'delete process.env.TZ');
    const was = process.env.TZ;
    beforeEach(() => zone('Pacific/Honolulu'));
    afterEach(() => zone(was));
    /** October 1 to 31 of a coach in Los Angeles, and what the server refuses with. */
    const theirs = (over: Partial<CommunityChallenge> = {}) => october({ starts_at: '2026-10-01T07:00:00.000Z', ends_at: '2026-11-01T07:00:00.000Z', ...over });
    const refusal = (code: string) => new CommunityApiError('conflict', 409, 'refused', { isAxiosError: true, config: {}, response: { status: 409, data: { error: 'conflict', code } } });
    const button = () => screen.queryByTestId('community-challenge-primary-action');
    const log = async (total: string) => {
      await press(screen.getByTestId('community-challenge-primary-action'));
      await fireEvent.changeText(await screen.findByTestId('community-challenge-progress-sheet-input'), total);
      await press(screen.getByTestId('community-challenge-progress-sheet-submit'));
    };

    it('a phone in Honolulu reads the first day of the coach: Oct 1, not Sep 30', async () => {
      jest.setSystemTime(new Date('2026-09-28T16:00:00Z'));
      await open(theirs(), seven({ progress_value: 0 }));
      expect(screen.getByText('12 to go · Starts Oct 1')).toBeTruthy();
      expect(screen.getByText('Starts Oct 1 · Set by Sam')).toBeTruthy();
    });
    it('the last evening: it says Ended Oct 31, and takes a log as long as the server does, for 24 hours', async () => {
      jest.setSystemTime(new Date('2026-11-01T08:00:00Z')); // 10 in the evening of October 31 in Honolulu
      await open(theirs({ status: 'completed' }), seven());
      expect(screen.getByText('Ended Oct 31')).toBeTruthy();
      api.updateProgress.mockResolvedValue(seven({ progress_value: 8 }));
      await log('8');
      expect(api.updateProgress).toHaveBeenCalledWith('ch-1', 8);
      jest.setSystemTime(new Date('2026-11-02T07:00:00Z'));
      await screen.unmount();
      await open(theirs({ status: 'completed' }), seven());
      expect(button()).toBeNull();
    });
    it('Join after the end: one sentence, and the page says when it ended, with nothing to tap again', async () => {
      await open(theirs(), null);
      api.join.mockImplementation(async () => {
        api.getChallenge.mockResolvedValue({ challenge: theirs({ status: 'completed', ends_at: '2026-10-17T01:00:00.123Z' }), participation: null });
        throw refusal('community.challenge.ended');
      });
      await press(screen.getByTestId('community-challenge-primary-action'));
      expect(await screen.findByText('12 sessions goal · Ended Oct 16')).toBeTruthy();
      expect(screen.getByText('This challenge has ended.')).toBeTruthy();
      expect(button()).toBeNull();
    });
    it.each([
      ['ended', 'This challenge has ended.', { status: 'completed' as const, ends_at: '2026-10-15T01:00:00.123Z' }, 'Ended Oct 14'],
      ['not_started', 'This challenge has not started yet.', { starts_at: '2026-10-20T07:00:00.000Z' }, '5 to go · Starts Oct 20'],
    ])('a log refused with %s: one sentence and Done in place of Try again; behind it the page is true', async (why, sentence, now, foot) => {
      await open(theirs(), seven());
      api.updateProgress.mockImplementation(async () => {
        api.getChallenge.mockResolvedValue({ challenge: theirs(now), participation: seven() });
        throw refusal(`community.challenge.${why}`);
      });
      await log('8');
      expect(await screen.findByText(sentence)).toBeTruthy();
      expect(screen.getByTestId('community-challenge-progress-sheet-value')).toHaveTextContent(/^7 of 12 sessions/); // the number is back
      expect(screen.queryByText('Try again')).toBeNull();
      expect(screen.queryByTestId('community-challenge-progress-sheet-submit')).toBeNull();
      await press(screen.getByText('Done'));
      expect(screen.queryByText(sentence)).toBeNull();
      expect(await screen.findByText(foot)).toBeTruthy();
      expect(button()).toBeNull();
    });
  });

  describe('the bar and what is behind the i', () => {
    it('says the days and who set it; the i opens them with the goal and the words about privacy', async () => {
      await open(october(), seven());
      expect(screen.getByText('Oct 1 to Oct 31 · Set by Sam')).toBeTruthy();
      await press(screen.getByLabelText('Challenge details'));
      const sheet = screen.getByTestId('community-challenge-details-sheet');
      expect(sheet).toHaveTextContent(/Oct 1 to Oct 31/);
      expect(sheet).toHaveTextContent(/12 sessions goal/);
      expect(sheet).toHaveTextContent(/Set by Sam/);
      expect(sheet).toHaveTextContent(/Your progress stays private unless you share it\./);
      expect(screen.queryByText('Stop sharing')).toBeNull();
      await press(screen.getByLabelText('Close'));
      expect(screen.queryByTestId('community-challenge-details-sheet')).toBeNull();
    });
    it('before it starts the i has its last day too, in the words the page had', async () => {
      jest.setSystemTime(here(9, 28, 12));
      await open(october(), null);
      await press(screen.getByLabelText('Challenge details'));
      const sheet = within(screen.getByTestId('community-challenge-details-sheet'));
      expect(sheet.getByText('Starts Oct 1')).toBeTruthy();
      expect(sheet.getByText('Ends Oct 31')).toBeTruthy();
    });
    it('a coach without a saved name (the server says "Member"): no "Set by", and nobody reads "Member\'s clients"', async () => {
      await open(october({ created_by: { first_name: 'Member', is_coach: true } }), seven());
      expect(screen.getByText('Oct 1 to Oct 31')).toBeTruthy();
      expect(screen.getByText('4 of your coach\'s clients share here. Share yours to see where you stand.')).toBeTruthy();
      await press(screen.getByLabelText('Challenge details'));
      expect(screen.queryByText(/Set by|Member/)).toBeNull();
    });
    it('a challenge with no days and no name has the title alone and still its i', async () => {
      await open(older({ starts_at: null, ends_at: null, target_value: null }), seven({ target_value: null }));
      expect(screen.queryByText(/Set by|Starts|Ends/)).toBeNull();
      expect(screen.getByLabelText('Challenge details')).toBeTruthy();
    });
    it('Stop sharing closes the sheet and takes the place off at once; a refusal puts it back and says so', async () => {
      board(SIX);
      await open(october(), seven({ leaderboard_opted_in: true }));
      let refuse: (e: Error) => void = () => undefined;
      api.setLeaderboardOptIn.mockReturnValue(new Promise((_ok, no) => { refuse = no; }));
      await press(screen.getByLabelText('Challenge details'));
      expect(screen.queryByText(/stays private/)).toBeNull(); // not said to a person who shares
      await press(screen.getByText('Stop sharing'));
      expect(api.setLeaderboardOptIn).toHaveBeenCalledWith('ch-1', false);
      expect(screen.queryByTestId('community-challenge-details-sheet')).toBeNull();
      expect(await screen.findByText('Sharing is off')).toBeTruthy();
      expect(onBoard()).toEqual([]);
      await act(async () => { refuse(new Error('down')); });
      expect(await screen.findByText('Sharing did not change. Try again.')).toBeTruthy();
      await waitFor(() => expect(onBoard()[0]).toBe('me-1'));
    });
  });

  describe('the board: whether others see me is my choice', () => {
    it('not shared: how many share, one button, no row and no name', async () => {
      await open(october(), seven());
      expect(screen.getByText('Sharing is off')).toBeTruthy();
      expect(screen.getByText('4 of Sam\'s clients share here. Share yours to see where you stand.')).toBeTruthy();
      expect(screen.getByText('Share my progress')).toBeTruthy();
      expect(css(screen.getByTestId('community-challenge-leaderboard'))).toMatchObject({ backgroundColor: fp.sage, borderRadius: 20 });
      expect(onBoard()).toEqual([]);
      expect(api.getLeaderboard).not.toHaveBeenCalled();
    });
    it('one who shares is one client; nobody yet is not counted out', async () => {
      await open(october({ sharing_count: 1 }), seven());
      expect(screen.getByText('1 of Sam\'s clients shares here. Share yours to see where you stand.')).toBeTruthy();
      await screen.unmount();
      await open(october({ sharing_count: 0 }), seven());
      expect(screen.getByText('Share yours to see where you stand.')).toBeTruthy();
    });
    it('shared: the own place first, then the two beside it; "Show the full board" adds the rest', async () => {
      board(SIX);
      await open(october(), seven({ leaderboard_opted_in: true }));
      await waitFor(() => expect(onBoard()).toEqual(['me-1', 'kim', 'maya']));
      expect(screen.getByLabelText('Rank 3, you, Dana C., 7 sessions')).toBeTruthy();
      expect(screen.getByText('Kim R.')).toBeTruthy();
      expect(screen.queryByText('Sharing is off')).toBeNull();
      await press(screen.getByText('Show the full board'));
      expect(onBoard()).toEqual(['me-1', 'ben', 'kim', 'maya', 'jo', 'ann']);
      expect(screen.queryByText('Show the full board')).toBeNull();
    });
    it('first or last on the board: the two nearest stand beside', async () => {
      board([person('me-1', 1, 12, 'Dana C.'), person('ben', 2, 10, 'Ben O.'), person('kim', 3, 8, 'Kim R.'), person('maya', 4, 6, 'Maya L.')]);
      await open(october(), seven({ progress_value: 12, leaderboard_opted_in: true }));
      await waitFor(() => expect(onBoard()).toEqual(['me-1', 'ben', 'kim']));
    });
    it('an own place beyond the first page is looked for before the two beside it are shown', async () => {
      api.getLeaderboard
        .mockResolvedValueOnce({ available: true, opted_in: true, rows: SIX.slice(0, 2), next_cursor: '22222222-2222-4222-8222-222222222222' })
        .mockResolvedValueOnce({ available: true, opted_in: true, rows: SIX.slice(2), next_cursor: null });
      await open(october(), seven({ leaderboard_opted_in: true }));
      await waitFor(() => expect(onBoard()).toEqual(['me-1', 'kim', 'maya']));
    });
    it('while the own place is looked for, nobody else is drawn as if beside it', async () => {
      api.getLeaderboard
        .mockResolvedValueOnce({ available: true, opted_in: true, rows: SIX.slice(0, 2), next_cursor: '22222222-2222-4222-8222-222222222222' })
        .mockReturnValueOnce(new Promise(() => undefined));
      await open(october(), seven({ leaderboard_opted_in: true }));
      await waitFor(() => expect(api.getLeaderboard).toHaveBeenCalledTimes(2));
      expect(onBoard()).toEqual(['me-1']);
      expect(screen.getByTestId('community-challenge-lb-loading')).toBeTruthy();
    });
    it('a tap on Share shows the own number at once; a refusal puts "Sharing is off" back and says so', async () => {
      await open(october(), seven());
      let refuse: (e: Error) => void = () => undefined;
      api.setLeaderboardOptIn.mockReturnValue(new Promise((_ok, no) => { refuse = no; }));
      const share = screen.getByTestId('community-challenge-optin');
      await act(async () => { fireEvent.press(share); fireEvent.press(share); });
      expect(api.setLeaderboardOptIn).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(screen.queryByText('Sharing is off')).toBeNull());
      expect(onBoard()).toEqual(['me-1']);
      expect(api.getLeaderboard).not.toHaveBeenCalled(); // the board is asked for once the server has taken the yes
      await act(async () => { refuse(new Error('down')); });
      expect(await screen.findByText('Sharing did not change. Try again.')).toBeTruthy();
      expect(screen.getByText('Sharing is off')).toBeTruthy();
      expect(onBoard()).toEqual([]);
    });
    it('a board that does not load says so with Try again, and the own number stays', async () => {
      api.getLeaderboard.mockRejectedValueOnce(new Error('down'));
      await open(october(), seven({ leaderboard_opted_in: true }));
      expect(await screen.findByText('The leaderboard did not load just now.')).toBeTruthy();
      expect(onBoard()).toEqual(['me-1']);
      board(SIX);
      await press(screen.getByTestId('community-challenge-lb-retry'));
      await waitFor(() => expect(onBoard()).toEqual(['me-1', 'kim', 'maya']));
    });
    it('a challenge for the whole community: an older server cannot share there, so there is no board; the newer one can', async () => {
      await open(older({ cohort_id: null }), seven());
      expect(screen.queryByTestId('community-challenge-leaderboard')).toBeNull();
      expect(screen.queryByText('Share my progress')).toBeNull();
      await screen.unmount();
      await open(october({ cohort_id: null, sharing_count: 0 }), seven());
      expect(screen.getByText('Share my progress')).toBeTruthy();
    });
  });

  // Round 1 of the reviews. The cases A1, A2, B1, B2, B4, B5, E1 and C2 are the LS seat's own.
  describe('whether others see me, when an answer is late or lost', () => {
    const offline = () => new CommunityApiError('network', 0, 'timeout of 30000ms exceeded');
    const later = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
    /** A server of one person: what it holds, whether or not its answer reaches the phone. */
    let server: { shares: boolean; value: number };
    let phone: QueryClient;
    const start = async (shares: boolean, on = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } })) => {
      server = { shares, value: 7 };
      phone = on;
      api.getChallenge.mockImplementation(async () => ({ challenge: october(), participation: seven({ leaderboard_opted_in: server.shares, progress_value: server.value }) }));
      api.getLeaderboard.mockImplementation(async () => (server.shares
        ? { available: true, opted_in: true, rows: SIX, next_cursor: null } : { available: false, opted_in: false, rows: [], next_cursor: null }));
      await render(<QueryClientProvider client={phone}><CommunityChallengeDetailScreen /></QueryClientProvider>);
      await screen.findByText('12 sessions in October');
      if (shares) await waitFor(() => expect(onBoard()).toEqual(['me-1', 'kim', 'maya']));
    };
    const stop = async () => {
      await press(screen.getByLabelText('Challenge details'));
      await press(screen.getByText('Stop sharing'));
    };
    const said = () => !!screen.queryByText('Sharing did not change. Try again.');

    it.each(['taken', 'taken, its answer lost', 'refused'])('Stop tapped while Share is on its way is never lost (Share is %s)', async (how) => {
      await start(false);
      let answer: () => void = () => undefined;
      api.setLeaderboardOptIn.mockImplementationOnce(() => new Promise((ok, no) => {
        answer = () => { server.shares = how !== 'refused'; if (how === 'taken') ok(seven({ leaderboard_opted_in: true })); else no(offline()); };
      }));
      api.setLeaderboardOptIn.mockImplementation(async (_id, next) => { server.shares = next; return seven({ leaderboard_opted_in: next }); });
      await press(screen.getByTestId('community-challenge-optin'));
      await waitFor(() => expect(screen.queryByText('Sharing is off')).toBeNull());
      await stop();
      expect(screen.getByText('Sharing is off')).toBeTruthy(); // the last tap shows at once
      expect(onBoard()).toEqual([]);
      await act(async () => { answer(); });
      await drawn(phone);
      expect(api.setLeaderboardOptIn.mock.calls.map((c) => c[1])).toEqual([true, false]);
      expect({ server: server.shares, off: !!screen.queryByText('Sharing is off'), said: said() }).toEqual({ server: false, off: true, said: false });
      expect(api.getLeaderboard).not.toHaveBeenCalled();
    });
    it('a log whose answer lands while Stop is on its way does not bring the others back', async () => {
      await start(true);
      let logged: () => void = () => undefined;
      api.updateProgress.mockImplementation(() => new Promise((ok) => { logged = () => { server.value = 8; ok(seven({ progress_value: 8, leaderboard_opted_in: true })); }; }));
      api.setLeaderboardOptIn.mockReturnValue(new Promise(() => undefined));
      await press(screen.getByTestId('community-challenge-primary-action'));
      await fireEvent.changeText(await screen.findByTestId('community-challenge-progress-sheet-input'), '8');
      await press(screen.getByTestId('community-challenge-progress-sheet-submit'));
      await press(screen.getByTestId('community-challenge-progress-sheet-close'));
      await stop();
      expect(onBoard()).toEqual([]);
      expect(JSON.stringify(phone.getQueriesData({}))).not.toMatch(/Kim R\.|Maya L\./); // out of memory with the tap
      await act(async () => { logged(); });
      expect(screen.getByText('8')).toBeTruthy(); // the log stands on the card
      expect(onBoard()).toEqual([]);
      expect(screen.getByText('Sharing is off')).toBeTruthy();
    });
    it.each([[true, 'Stop'], [false, 'Share']])('taken, its answer lost (shared before: %s): the page reads what is true, and %s is not said to have failed', async (before) => {
      await start(before);
      api.setLeaderboardOptIn.mockImplementation(async (_id, next) => { server.shares = next; throw offline(); });
      let read: () => void = () => undefined;
      api.getChallenge.mockImplementationOnce(() => new Promise((ok) => {
        read = () => ok({ challenge: october(), participation: seven({ leaderboard_opted_in: server.shares }) });
      }));
      if (before) await stop(); else await press(screen.getByTestId('community-challenge-optin'));
      await drawn(phone);
      expect(said()).toBe(false); // nothing is said to have failed while the page still reads what is true
      await act(async () => { read(); });
      await drawn(phone);
      expect(said()).toBe(false);
      expect(!!screen.queryByText('Sharing is off')).toBe(before);
      expect(onBoard()).toEqual(before ? [] : ['me-1', 'kim', 'maya']);
    });
    it('Stop fails and what is true cannot be read: still shown as shared, with the sentence; the next read that knows better takes both away', async () => {
      await start(true);
      api.setLeaderboardOptIn.mockImplementation(async () => { server.shares = false; throw offline(); });
      api.getChallenge.mockRejectedValue(offline());
      await stop();
      await waitFor(() => expect(said()).toBe(true));
      expect(screen.queryByText('Sharing is off')).toBeNull(); // the way out stays behind the i
      api.getChallenge.mockImplementation(async () => ({ challenge: october(), participation: seven({ leaderboard_opted_in: server.shares, progress_value: server.value }) }));
      await act(async () => { await phone.invalidateQueries({ queryKey: ['community', 'challenge', 'ch-1'] }); });
      expect(await screen.findByText('Sharing is off')).toBeTruthy();
      expect(said()).toBe(false);
    });
    it('sharing again shows nobody else before the server has said yes, and nobody after a refusal', async () => {
      await start(true);
      api.setLeaderboardOptIn.mockImplementationOnce(async () => { server.shares = false; return seven(); });
      await stop();
      await drawn(phone);
      let refuse: () => void = () => undefined;
      api.setLeaderboardOptIn.mockReturnValue(new Promise((_ok, no) => { refuse = () => no(offline()); }));
      await press(screen.getByTestId('community-challenge-optin'));
      await waitFor(() => expect(screen.queryByText('Sharing is off')).toBeNull());
      expect(onBoard()).toEqual(['me-1']);
      expect(screen.getByTestId('community-challenge-lb-loading')).toBeTruthy();
      await act(async () => { refuse(); });
      expect(await screen.findByText('Sharing is off')).toBeTruthy();
      expect(onBoard()).toEqual([]);
      expect(said()).toBe(true);
    });
    it('the others are never in the phone\'s store: not while shared, not after Stop, not after a new start of the app', async () => {
      await AsyncStorage.clear();
      const store = async () => (await openCacheValue(await AsyncStorage.getItem(persisterKeyForUser('me-1')) ?? ''));
      const first = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
      const saved = createIdentityPersistence('me-1', { client: first });
      await saved.restore();
      await start(true, first);
      await later(1100); // the store is written once a second
      expect(await store()).toContain('12 sessions in October'); // the page itself is kept, so this reads the right place
      expect(await store()).not.toMatch(/Kim R\.|Maya L\./);
      api.setLeaderboardOptIn.mockImplementation(async (_id, next) => { server.shares = next; return seven({ leaderboard_opted_in: next }); });
      await stop();
      await later(1100);
      expect(await store()).toContain('"leaderboard_opted_in":false');
      expect(await store()).not.toMatch(/Kim R\.|Maya L\./);
      expect(JSON.stringify(first.getQueriesData({}))).not.toMatch(/Kim R\.|Maya L\./); // nor in memory
      await screen.unmount();
      saved.retire();
      await saved.drain();
      const again = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
      const next = createIdentityPersistence('me-1', { client: again });
      expect(await next.restore()).toBe('restored');
      expect(JSON.stringify(again.getQueriesData({}))).not.toMatch(/Kim R\.|Maya L\./);
      api.getLeaderboard.mockClear();
      await render(<QueryClientProvider client={again}><CommunityChallengeDetailScreen /></QueryClientProvider>);
      expect(await screen.findByText('Sharing is off')).toBeTruthy();
      expect(onBoard()).toEqual([]);
      expect(api.getLeaderboard).not.toHaveBeenCalled();
      next.retire();
      await next.drain();
    });
    it('the coach on the board: a screen reader is not offered a Block that does nothing', async () => {
      board([person('coach-1', 1, 9, 'Sam'), person('me-1', 2, 7, 'Dana C.'), person('maya', 3, 6, 'Maya L.')]);
      await open(october(), seven({ leaderboard_opted_in: true }));
      await waitFor(() => expect(onBoard()).toEqual(['me-1', 'coach-1', 'maya']));
      expect(screen.getByTestId('community-challenge-lb-coach-1').props.accessibilityActions ?? []).toEqual([]);
      expect(screen.getByTestId('community-challenge-lb-maya').props.accessibilityActions).toEqual([{ name: 'block', label: 'Block Maya L.' }]);
    });
  });

  describe('an older server', () => {
    it('no "Set by", no number of clients, and a row without a name reads "Member", never an id', async () => {
      await open(older(), seven());
      expect(screen.getByText('Oct 1 to Oct 31')).toBeTruthy();
      expect(screen.queryByText(/Set by|clients/)).toBeNull();
      expect(screen.getByText('Share yours to see where you stand.')).toBeTruthy();
      await screen.unmount();
      board(SIX.map(({ user_id, rank, progress_value }) => person(user_id, rank, progress_value)));
      await open(older(), seven({ leaderboard_opted_in: true }));
      await waitFor(() => expect(onBoard()).toEqual(['me-1', 'kim', 'maya']));
      expect(screen.getAllByText('Member')).toHaveLength(2);
      expect(screen.queryByText(/kim|maya/)).toBeNull();
    });
  });

  describe('notes from the group', () => {
    it('the coach\'s note has the coach\'s name, the mark and the day, on a deep tile with a gold letter', async () => {
      api.listComments.mockResolvedValue({ comments: [note()], next_cursor: null });
      await open(october(), seven());
      const row = await screen.findByTestId('community-challenge-comment-cm-1');
      expect(row).toHaveTextContent(/Sam/);
      expect(row).toHaveTextContent(/Coach/);
      expect(row).toHaveTextContent(/Thu/);
      expect(css(screen.getByTestId('community-challenge-comment-cm-1-tile', { includeHiddenElements: true }))).toMatchObject({ width: 40, height: 40, backgroundColor: fp.deep });
      expect(css(screen.getByText('S', { includeHiddenElements: true })).color).toBe(fp.gold);
    });
    it('another person has the name the space\'s people see and no mark; no name known, "Member"', async () => {
      get.mockImplementation(async (url: string) => ({ data: url === '/community/cohorts/co-1/members' ? { members: [{ user_id: 'kim', display_name: 'Kim R.', role: 'student' }], next_cursor: null } : {} }));
      api.listComments.mockResolvedValue({ comments: [note({ author_user_id: 'kim', body: 'Two more this week.' }), note({ id: 'cm-2', author_user_id: 'gone', body: 'Same here.' })], next_cursor: null });
      await open(october(), seven());
      await waitFor(() => expect(screen.getByTestId('community-challenge-comment-cm-1')).toHaveTextContent(/Kim R\./));
      expect(screen.getByTestId('community-challenge-comment-cm-2')).toHaveTextContent(/Member/);
      expect(screen.queryByText('Coach')).toBeNull();
      expect(screen.queryByText(/gone/)).toBeNull();
    });
    it('a person blocked on another page is gone from the notes and from the board, and the places are counted again', async () => {
      board(SIX);
      api.listComments.mockResolvedValue({ comments: [note({ author_user_id: 'kim', body: 'Words of Kim.' }), note({ id: 'cm-2', author_user_id: 'maya', body: 'Words of Maya.' })], next_cursor: null });
      await open(october(), seven({ leaderboard_opted_in: true }));
      await screen.findByText('Words of Kim.');
      await waitFor(() => expect(onBoard()).toEqual(['me-1', 'kim', 'maya']));
      await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: 'kim', displayName: 'Kim R.', blockedAt: '2026-10-17T16:00:00Z' }] }); });
      expect(screen.queryByText('Words of Kim.')).toBeNull();
      expect(screen.getByText('Words of Maya.')).toBeTruthy();
      expect(onBoard()).toEqual(['me-1', 'ben', 'maya']);
      expect(screen.getByLabelText('Rank 2, you, Dana C., 7 sessions')).toBeTruthy();
    });
    it('a hold on a row of the board asks to block that person, in the community\'s own words', async () => {
      board(SIX);
      await open(october(), seven({ leaderboard_opted_in: true }));
      await waitFor(() => expect(onBoard()).toEqual(['me-1', 'kim', 'maya']));
      const { Alert } = jest.requireActual<typeof import('react-native')>('react-native');
      const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await fireEvent(screen.getByLabelText('Rank 2, Kim R., 8 sessions'), 'longPress');
      expect(ask).toHaveBeenCalledTimes(1);
      expect(String(ask.mock.calls[0][0])).toContain('Kim R.');
      ask.mockRestore();
    });
  });

  it('no signal when the page is read again: what was there stays', async () => {
    api.listComments.mockResolvedValue({ comments: [note()], next_cursor: null });
    await open(october(), seven());
    await screen.findByText('Halfway point is Thursday.');
    api.getChallenge.mockRejectedValue(new CommunityApiError('network', 0, 'No connection'));
    await act(async () => { await screen.getByTestId('community-challenge-comments').props.refreshControl.props.onRefresh(); });
    expect(screen.getByText('12 sessions in October')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-error')).toBeNull();
  });
  it.each([['banned', 'forbidden', 403], ['gone', 'gone', 410], ['not found', 'unknown', 404]] as const)('closed to the client when it is read again (%s): nothing that was saved stays', async (_why, kind, status) => {
    await open(october(), seven());
    api.getChallenge.mockRejectedValue(new CommunityApiError(kind, status, 'refused'));
    await act(async () => { await screen.getByTestId('community-challenge-comments').props.refreshControl.props.onRefresh(); });
    expect(await screen.findByTestId('community-challenge-error')).toBeTruthy();
    expect(screen.queryByText('12 sessions in October')).toBeNull();
  });
});
