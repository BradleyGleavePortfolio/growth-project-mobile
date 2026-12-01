/**
 * COACH-PUBLIC-SPACE-M: the coach's public link calls (COMMUNITY-PUBLIC-SPACES-BE, b#1271 PLAN 7325835570) and the
 * create body for "Public on TGP". POST /community/cohorts/:cohortId/invite-link mints the space's one link or returns
 * the live one; POST .../invite-link/reset replaces it (the old link stops working). Both answer
 * { invite: { cohort_id, token, created_at, joined_count } }. The link people open is the public site's /s/<token>
 * (COMMUNITY-PUBLIC-PREVIEW-BE serves it). Ids and tokens are made up.
 */
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
}));

/* eslint-disable @typescript-eslint/no-var-requires */
const { coachPublicSpacesApi, publicSpaceUrl, shownLink } = require('../coachPublicSpacesApi');
const { coachCommunityApi } = require('../coachCommunityApi');
const { CommunityApiError } = require('../apiCall');
/* eslint-enable @typescript-eslint/no-var-requires */

const WS = '00000001-0000-4000-8000-000000000000';
const SPACE = '00000002-0000-4000-8000-000000000000';
const invite = (token: string, joined: number) => ({
  invite: { cohort_id: SPACE, token, created_at: '2026-12-01T00:00:00.000Z', joined_count: joined },
});

beforeEach(() => {
  mockGet.mockReset().mockResolvedValue({ data: { workspace_id: WS } });
  mockPost.mockReset();
});

describe('the invite link calls', () => {
  it('opening the link asks POST /community/cohorts/:id/invite-link once and returns the invite', async () => {
    mockPost.mockResolvedValueOnce({ data: invite('Tok_abc-123', 41) });
    const got = await coachPublicSpacesApi.inviteLink(SPACE);
    expect(mockPost).toHaveBeenCalledTimes(1);
    const [url, body, config] = mockPost.mock.calls[0];
    expect(url).toBe(`/community/cohorts/${SPACE}/invite-link`);
    expect(body).toStrictEqual({});
    expect(config.headers['Idempotency-Key']).toEqual(expect.any(String));
    expect(got).toEqual(expect.objectContaining({ cohort_id: SPACE, token: 'Tok_abc-123', joined_count: 41 }));
  });

  it('Reset asks POST /community/cohorts/:id/invite-link/reset and returns the new invite', async () => {
    mockPost.mockResolvedValueOnce({ data: invite('Fresh_tok', 0) });
    const got = await coachPublicSpacesApi.resetInviteLink(SPACE);
    const [url, body] = mockPost.mock.calls[0];
    expect(url).toBe(`/community/cohorts/${SPACE}/invite-link/reset`);
    expect(body).toStrictEqual({});
    expect(got).toEqual(expect.objectContaining({ token: 'Fresh_tok', joined_count: 0 }));
  });

  it.each([
    ['no token', { invite: { cohort_id: SPACE, created_at: 'x', joined_count: 1 } }],
    ['an empty token', invite('', 1)],
    ['a negative count', invite('t', -1)],
    ['no envelope', { token: 't', joined_count: 1 }],
  ])('%s is a contract error, never a link', async (_name, data) => {
    mockPost.mockResolvedValueOnce({ data });
    await expect(coachPublicSpacesApi.inviteLink(SPACE)).rejects.toEqual(expect.objectContaining({ kind: 'contract' }));
  });

  it('a refusal keeps its status (a 404 for a space the coach cannot read)', async () => {
    mockPost.mockRejectedValueOnce(Object.assign(new Error('HTTP 404'), { isAxiosError: true, response: { status: 404, data: {} } }));
    const err = await coachPublicSpacesApi.inviteLink(SPACE).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CommunityApiError);
    expect(err).toEqual(expect.objectContaining({ status: 404 }));
  });
});

describe('the link people open', () => {
  it('is the public site /s/<token>, shown without its scheme', () => {
    expect(publicSpaceUrl('K7Q2MX')).toBe('https://app.trygrowthproject.com/s/K7Q2MX');
    expect(shownLink(publicSpaceUrl('K7Q2MX'))).toBe('app.trygrowthproject.com/s/K7Q2MX');
  });

  it('a token is one path segment (a stray slash or space is escaped)', () => {
    expect(publicSpaceUrl('a/b c')).toBe('https://app.trygrowthproject.com/s/a%2Fb%20c');
  });
});

describe('Create public space sends exactly the coach\'s choice', () => {
  it.each(['chat', 'announcement'])('%s: { name, kind, visibility: public } and nothing else', async (kind) => {
    mockPost.mockResolvedValueOnce({
      data: { cohort: { id: SPACE, workspace_id: WS, name: 'Morning Mobility', created_at: '2026-12-01T00:00:00.000Z', visibility: 'public' } },
    });
    await coachCommunityApi.createCohort({ name: 'Morning Mobility', kind, visibility: 'public' });
    const [url, body] = mockPost.mock.calls[0];
    expect(url).toBe(`/community/workspaces/${WS}/cohorts`);
    expect(body).toStrictEqual({ name: 'Morning Mobility', kind, visibility: 'public' });
  });
});
