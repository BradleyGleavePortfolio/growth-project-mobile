/**
 * Contract-drift tests for communityChallengesApi.
 *
 * These pin that the response schemas mirror the backend DTO field-by-field:
 * a missing field, a non-uuid id, a non-datetime timestamp, or a non-positive
 * rank all fail validation and surface as a `contract` error
 * (CommunityApiError kind 'contract'), never silently passing malformed data
 * into React state. The list, comments, and leaderboard reads carry a cursor
 * envelope (`next_cursor: uuid | null`); a missing cursor field is itself a
 * drift.
 * CHALLENGES-TAB-M: a key this phone does not know yet no longer stops a
 * challenge answer (the store build showed how a page dies of one); comments
 * stay strict. The list, one challenge and its board ask for the newer view.
 */
import axios from 'axios';
import { communityChallengesApi } from '../communityChallengesApi';
import { CommunityApiError } from '../communityApi';

jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

jest.mock('../../utils/idempotency', () => ({
  __esModule: true,
  generateIdempotencyKey: () => 'test-idem-key',
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const api = require('../../services/api').default as {
  get: jest.Mock;
  post: jest.Mock;
  put: jest.Mock;
  delete: jest.Mock;
};

const WS = '11111111-1111-1111-1111-111111111111';
const CID = '55555555-5555-5555-5555-555555555555';
const UID = '22222222-2222-2222-2222-222222222222';
const ISO = '2026-06-09T12:00:00.000Z';
/** CHALLENGE-LIST-BE: the header that asks for the names, the space and the caller's own progress. */
const VIEW = { headers: { 'x-client-challenge-view': '2' } };

function validChallenge() {
  return {
    id: CID,
    workspace_id: WS,
    cohort_id: null,
    created_by_user_id: UID,
    title: 'Walk it out',
    description: null,
    status: 'active',
    starts_at: null,
    ends_at: null,
    metric_key: 'steps',
    target_value: 100000,
    unit: 'steps',
    leaderboard_enabled: false,
    created_at: ISO,
    updated_at: ISO,
    archived: false,
  };
}

function validParticipation() {
  return {
    challenge_id: CID,
    user_id: UID,
    progress_value: 25000,
    target_value: 100000,
    progress_fraction: 0.25,
    completed: false,
    completed_at: null,
    last_logged_at: ISO,
    leaderboard_opted_in: false,
  };
}

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  api.put.mockReset();
  api.delete.mockReset();
});

afterEach(() => jest.restoreAllMocks());

describe('communityChallengesApi — happy-path parse', () => {
  it('parses a well-formed challenge list page (challenges + next_cursor)', async () => {
    api.get.mockResolvedValueOnce({
      data: { challenges: [validChallenge()], next_cursor: null },
    });
    const res = await communityChallengesApi.listChallenges(WS);
    // The default call sends a bounded page limit; no cursor on the first page.
    expect(api.get).toHaveBeenCalledWith(
      `/community/workspaces/${WS}/challenges`,
      { params: { limit: '20' }, ...VIEW },
    );
    expect(res.challenges[0].id).toBe(CID);
    expect(res.next_cursor).toBeNull();
  });

  it('accepts a uuid next_cursor signalling a further page', async () => {
    api.get.mockResolvedValueOnce({
      data: { challenges: [validChallenge()], next_cursor: WS },
    });
    const res = await communityChallengesApi.listChallenges(WS);
    expect(res.next_cursor).toBe(WS);
  });

  it('sends an explicit limit + cursor when paging forward', async () => {
    api.get.mockResolvedValueOnce({
      data: { challenges: [validChallenge()], next_cursor: null },
    });
    await communityChallengesApi.listChallenges(WS, {
      limit: 5,
      cursor: 'next-page-token',
    });
    expect(api.get).toHaveBeenCalledWith(
      `/community/workspaces/${WS}/challenges`,
      { params: { limit: '5', cursor: 'next-page-token' }, ...VIEW },
    );
  });

  it('sends a bounded limit on leaderboard + comments fetches', async () => {
    api.get.mockResolvedValueOnce({
      data: { available: true, opted_in: true, rows: [], next_cursor: null },
    });
    await communityChallengesApi.getLeaderboard(CID);
    expect(api.get).toHaveBeenLastCalledWith(
      `/community/challenges/${CID}/leaderboard`,
      { params: { limit: '20' }, ...VIEW },
    );
    api.get.mockResolvedValueOnce({ data: { comments: [], next_cursor: null } });
    await communityChallengesApi.listComments(CID);
    // REMOVED-BY-M3: the comments read opts in to coach-removed placeholders (backend #1176).
    expect(api.get).toHaveBeenLastCalledWith(
      `/community/challenges/${CID}/comments`,
      { params: { limit: '20' }, headers: { 'X-Client-Removed-Rows': '1', 'x-client-challenge-view': '2' } },
    );
  });

  describe('REMOVED-BY-M3: a comment a coach removed (backend #1176 contract section 5)', () => {
    const live = { id: UID, challenge_id: CID, author_user_id: UID, body: 'Nice work', created_at: ISO };
    const placeholder = {
      id: '66666666-6666-6666-6666-666666666666',
      challenge_id: CID,
      author_user_id: UID,
      body: null,
      created_at: ISO,
      removed_at: ISO,
      removed_by: { role: 'coach', user_id: 'coach-1', name: 'Maya' },
    };

    it('keeps the placeholder (body null + removed keys) next to live comments, and the cursor', async () => {
      api.get.mockResolvedValueOnce({ data: { comments: [live, placeholder], next_cursor: CID } });
      const page = await communityChallengesApi.listComments(CID);
      expect(page.comments).toEqual([live, placeholder]);
      expect(page.next_cursor).toBe(CID);
    });

    it("keeps the writer's picture, a link or none, on live and removed notes", async () => {
      const comments = [{ ...live, avatar_url: 'https://pics.example.org/a.jpg?s=1' }, { ...placeholder, avatar_url: null }];
      api.get.mockResolvedValueOnce({ data: { comments, next_cursor: null } });
      await expect(communityChallengesApi.listComments(CID)).resolves.toEqual({ comments, next_cursor: null });
    });

    it('still reads a header-less answer exactly as today (no removed keys)', async () => {
      api.get.mockResolvedValueOnce({ data: { comments: [live], next_cursor: null } });
      await expect(communityChallengesApi.listComments(CID)).resolves.toEqual({ comments: [live], next_cursor: null });
    });

    it('rejects a removed_by with a fourth key (strict), as a contract error', async () => {
      const bad = { ...placeholder, removed_by: { ...placeholder.removed_by, extra: 'x' } };
      api.get.mockResolvedValueOnce({ data: { comments: [bad], next_cursor: null } });
      await expect(communityChallengesApi.listComments(CID)).rejects.toMatchObject({ kind: 'contract' });
    });
  });

  it('rejects a list envelope MISSING the next_cursor field (strict)', async () => {
    api.get.mockResolvedValueOnce({
      data: { challenges: [validChallenge()] },
    });
    await expect(communityChallengesApi.listChallenges(WS)).rejects.toMatchObject(
      { kind: 'contract' },
    );
  });

  it('rejects a NON-uuid next_cursor on the list envelope', async () => {
    api.get.mockResolvedValueOnce({
      data: { challenges: [validChallenge()], next_cursor: 'not-a-uuid' },
    });
    await expect(communityChallengesApi.listChallenges(WS)).rejects.toMatchObject(
      { kind: 'contract' },
    );
  });

  it('parses a well-formed challenge detail (challenge + participation)', async () => {
    api.get.mockResolvedValueOnce({
      data: { challenge: validChallenge(), participation: validParticipation() },
    });
    const res = await communityChallengesApi.getChallenge(CID);
    expect(api.get).toHaveBeenCalledWith(`/community/challenges/${CID}`, VIEW);
    expect(res.participation?.progress_value).toBe(25000);
  });
});

describe('communityChallengesApi — the newer view (CHALLENGE-LIST-BE), and "a key that is not there draws nothing"', () => {
  it('keeps the own progress, who set it and the space of each challenge', async () => {
    const named = {
      ...validChallenge(),
      my_participation: validParticipation(),
      created_by: { first_name: 'Sam', is_coach: true },
      space: { id: WS, name: 'Spring 8-week program' },
    };
    api.get.mockResolvedValueOnce({ data: { challenges: [named, { ...named, my_participation: null, space: null }], next_cursor: null } });
    const { challenges } = await communityChallengesApi.listChallenges(WS);
    expect(challenges[0]).toMatchObject({ my_participation: { progress_value: 25000 }, created_by: { first_name: 'Sam' }, space: { name: 'Spring 8-week program' } });
    expect(challenges[1].my_participation).toBeNull();
    expect(challenges[1].space).toBeNull();
  });

  it('an older server sends none of them, and "not sent" is not "not joined"', async () => {
    api.get.mockResolvedValueOnce({ data: { challenges: [validChallenge()], next_cursor: null } });
    const { challenges } = await communityChallengesApi.listChallenges(WS);
    expect(challenges[0].my_participation).toBeUndefined();
  });

  it('a key nobody knows yet still opens the list, one challenge and its board', async () => {
    api.get.mockResolvedValueOnce({ data: { challenges: [{ ...validChallenge(), new_key: 1 }], next_cursor: null, next_page: 'x' } });
    await expect(communityChallengesApi.listChallenges(WS)).resolves.toMatchObject({ challenges: [{ id: CID }] });
    api.get.mockResolvedValueOnce({ data: { challenge: { ...validChallenge(), sharing_count: 4 }, participation: { ...validParticipation(), new_key: 1 }, new_key: 1 } });
    await expect(communityChallengesApi.getChallenge(CID)).resolves.toMatchObject({ participation: { progress_value: 25000 } });
    api.get.mockResolvedValueOnce({
      data: {
        available: true, opted_in: true, sharing_count: 4, next_cursor: null, new_key: 1,
        rows: [{ user_id: UID, rank: 1, progress_value: 10, is_self: true, name: 'Kim', avatar_url: null, new_key: 1 }],
      },
    });
    await expect(communityChallengesApi.getLeaderboard(CID)).resolves.toMatchObject({ sharing_count: 4, rows: [{ name: 'Kim' }] });
  });
});

describe('communityChallengesApi — drift rejection', () => {

  it('rejects a NON-datetime created_at timestamp', async () => {
    const drifted = { ...validChallenge(), created_at: 'March 1st 2026' };
    api.get.mockResolvedValueOnce({ data: { challenge: drifted, participation: null } });
    await expect(communityChallengesApi.getChallenge(CID)).rejects.toMatchObject({
      kind: 'contract',
    });
  });

  it('rejects a NON-uuid id', async () => {
    const drifted = { ...validChallenge(), id: 'not-a-uuid' };
    api.get.mockResolvedValueOnce({ data: { challenge: drifted, participation: null } });
    await expect(communityChallengesApi.getChallenge(CID)).rejects.toMatchObject({
      kind: 'contract',
    });
  });

  it('rejects a non-positive / non-integer leaderboard rank', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        available: true,
        opted_in: true,
        rows: [{ user_id: UID, rank: 0, progress_value: 10, is_self: true }],
        next_cursor: null,
      },
    });
    await expect(communityChallengesApi.getLeaderboard(CID)).rejects.toMatchObject({
      kind: 'contract',
    });
  });

  it('rejects a participation response without its number, and takes one with a key more', async () => {
    const { progress_value: _gone, ...drifted } = validParticipation();
    api.put.mockResolvedValueOnce({ data: { participation: drifted } });
    await expect(
      communityChallengesApi.updateProgress(CID, 30000),
    ).rejects.toMatchObject({ kind: 'contract' });
    api.put.mockResolvedValueOnce({ data: { participation: { ...validParticipation(), new_key: 3 } } });
    await expect(communityChallengesApi.updateProgress(CID, 30000)).resolves.toMatchObject({ progress_value: 25000 });
  });

  it('LAST-MENDS-8: a log sends the total alone, and only a correction says so', async () => {
    api.put.mockResolvedValue({ data: { participation: validParticipation() } });
    await communityChallengesApi.updateProgress(CID, 30000);
    await communityChallengesApi.updateProgress(CID, 2.5, true);
    expect(api.put.mock.calls.slice(-2).map(([, body]) => body)).toEqual([{ progress_value: 30000 }, { progress_value: 2.5, correct: true }]);
  });

  it('comments stay strict: an UNKNOWN extra field on one is refused', async () => {
    const comment = { id: CID, challenge_id: CID, author_user_id: UID, body: 'nice', created_at: ISO, surprise_field: 'nope' };
    api.get.mockResolvedValueOnce({ data: { comments: [comment], next_cursor: null } });
    await expect(communityChallengesApi.listComments(CID)).rejects.toMatchObject({ kind: 'contract' });
  });

  it('rejects a NON-datetime comment created_at', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        comments: [
          {
            id: CID,
            challenge_id: CID,
            author_user_id: UID,
            body: 'nice',
            created_at: '01-03-2026',
          },
        ],
        next_cursor: null,
      },
    });
    await expect(communityChallengesApi.listComments(CID)).rejects.toMatchObject({
      kind: 'contract',
    });
  });

  it('a contract drift is a CommunityApiError instance', async () => {
    const { title: _gone, ...drifted } = validChallenge();
    api.get.mockResolvedValueOnce({ data: { challenges: [drifted], next_cursor: null } });
    const e = await communityChallengesApi.listChallenges(WS).catch((x) => x);
    expect(e).toBeInstanceOf(CommunityApiError);
    expect(e.kind).toBe('contract');
  });
});

describe('communityChallengesApi — 409 classified as conflict', () => {
  it('maps an HTTP 409 on progress to kind "conflict"', async () => {
    jest
      .spyOn(axios, 'isAxiosError')
      .mockImplementation(
        (x: unknown) => !!(x && (x as { isAxiosError?: boolean }).isAxiosError),
      );
    const err = new Error('HTTP 409') as Error & {
      isAxiosError: boolean;
      response?: { status: number };
    };
    err.isAxiosError = true;
    err.response = { status: 409 };
    api.put.mockRejectedValueOnce(err);
    await expect(
      communityChallengesApi.updateProgress(CID, 40000),
    ).rejects.toMatchObject({ kind: 'conflict', status: 409 });
  });
});
