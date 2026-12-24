/**
 * invitesApi.test — Email Pipeline v1 (behavioral).
 *
 * Covers:
 *   - Bulk invite hits `/coach/invite-codes/bulk` with the `rows` shape
 *     the backend DTO requires.
 *   - Bulk caps at 100 emails locally.
 *   - resendInvite hits `/coach/invite-codes/:id/send` with the required
 *     email body and degrades to `{ supported: false }` on 404.
 *   - listInvites filters client-side.
 *   - acceptInvite uses a raw fetch (NO auth header), short-circuits on
 *     malformed tokens, and parses structured success/failure payloads.
 *   - email + token validators reject the obvious unsafe shapes.
 */

import {
  invitesApi,
  isValidEmail,
  MAX_BULK_EMAILS,
  normaliseEmail,
  parseCsvEmails,
  parseInviteLines,
} from '../api/invites';
import { isValidInviteToken } from '../utils/inviteToken';

jest.mock('../services/api', () => {
  return {
    __esModule: true,
    default: {
      post: jest.fn(),
      get: jest.fn(),
      delete: jest.fn(),
    },
  };
});

import api from '../services/api';

const mockedApi = api as jest.Mocked<typeof api>;

describe('invitesApi — email validator', () => {
  it('accepts well-formed addresses', () => {
    expect(isValidEmail('alice@example.com')).toBe(true);
    expect(isValidEmail('  alice@example.com ')).toBe(true);
    expect(isValidEmail('a.b+tag@sub.example.co')).toBe(true);
  });

  it('rejects empty / undefined', () => {
    expect(isValidEmail(undefined)).toBe(false);
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('   ')).toBe(false);
  });

  it('rejects structurally bad addresses', () => {
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('a@b')).toBe(false); // no dot in domain
    expect(isValidEmail('@example.com')).toBe(false);
    expect(isValidEmail('alice@')).toBe(false);
    expect(isValidEmail('alice@@example.com')).toBe(false);
    expect(isValidEmail('alice..bob@example.com')).toBe(false);
  });

  // COACH-INVITES-C-M (MP-2): the server's rule (validator isEmail) for the last part: two letters or more and no digit, or
  // a coded one (xn--). One address it refuses is a 400 for the whole list.
  it.each(['joe@example.c', 'joe@example.com1', 'joe@example.c0m', 'joe@mail.example.1', 'joe@10.0.0.1'])('rejects %s, as the server does', (address) => {
    expect(isValidEmail(address)).toBe(false);
  });

  it.each(['joe@example.co', 'joe@mail2.example.org', 'joe@3m.example.COM', 'joe@example.xn--p1ai'])('accepts %s, as the server does', (address) => {
    expect(isValidEmail(address)).toBe(true);
  });

  it('rejects display-unsafe characters', () => {
    expect(isValidEmail('alice<script>@example.com')).toBe(false);
    expect(isValidEmail('"al ice"@example.com')).toBe(false);
    expect(isValidEmail('al&ce@example.com')).toBe(false);
    expect(isValidEmail('alice@exa mple.com')).toBe(false);
  });

  it('rejects oversized addresses', () => {
    const long = 'a'.repeat(70) + '@example.com';
    expect(isValidEmail(long)).toBe(false); // local part > 64
    const huge = 'a@' + 'b'.repeat(260) + '.co';
    expect(isValidEmail(huge)).toBe(false);
  });

  it('normaliseEmail lowers + trims', () => {
    expect(normaliseEmail('  ALICE@EX.com  ')).toBe('alice@ex.com');
  });
});

describe('inviteToken — validator', () => {
  it('accepts a backend-shaped token (letters/digits/hyphens, 3–32)', () => {
    expect(isValidInviteToken('abcdEFGH-1234xy')).toBe(true);
    expect(isValidInviteToken('abc')).toBe(true);
    expect(isValidInviteToken('a'.repeat(32))).toBe(true);
  });

  it('rejects path traversal / whitespace / oversize / unsafe chars', () => {
    expect(isValidInviteToken('')).toBe(false);
    expect(isValidInviteToken('ab')).toBe(false);
    expect(isValidInviteToken('foo/bar')).toBe(false);
    expect(isValidInviteToken('foo bar')).toBe(false);
    expect(isValidInviteToken('a'.repeat(33))).toBe(false);
    expect(isValidInviteToken('a'.repeat(200))).toBe(false);
    expect(isValidInviteToken('<script>')).toBe(false);
  });

  it('rejects dots and underscores (out of backend character set)', () => {
    expect(isValidInviteToken('abcd_efgh')).toBe(false);
    expect(isValidInviteToken('abcd.efgh')).toBe(false);
    expect(isValidInviteToken('abcd_EFGH-1234.xy')).toBe(false);
  });
});

describe('invitesApi — paste / csv parsers', () => {
  // INVITE-ONE-M: the old paste screen's rule (email, name, note per line) plus lists of emails.
  it.each([
    ['email only', 'a@b.co', [{ email: 'a@b.co' }]],
    ['email and name', 'a@b.co, Alice', [{ email: 'a@b.co', name: 'Alice' }]],
    ['email, name and note', 'a@b.co, Alice, Knee is sore', [{ email: 'a@b.co', name: 'Alice', note: 'Knee is sore' }]],
    ['tab separated', 'a@b.co\tAlice\tSee you Monday', [{ email: 'a@b.co', name: 'Alice', note: 'See you Monday' }]],
    ['a note keeps its commas', 'a@b.co, Alice, Mon, Wed, Fri', [{ email: 'a@b.co', name: 'Alice', note: 'Mon, Wed, Fri' }]],
    ['a note without a name', 'a@b.co,, Hi', [{ email: 'a@b.co', note: 'Hi' }]],
    ['blank lines and padding', '\n  a@b.co ,  Alice  \n\n', [{ email: 'a@b.co', name: 'Alice' }]],
    ['a line of emails is a list', 'a@b.co, b@c.co; c@d.co  d@e.co', [{ email: 'a@b.co' }, { email: 'b@c.co' }, { email: 'c@d.co' }, { email: 'd@e.co' }]],
    ['one invite per line', 'a@b.co, Alice\r\nb@c.co', [{ email: 'a@b.co', name: 'Alice' }, { email: 'b@c.co' }]],
    ['an invalid email is kept for the preview', 'not-an-email, Bob', [{ email: 'not-an-email', name: 'Bob' }]],
  ])('parseInviteLines: %s', (_case, input, expected) => {
    expect(parseInviteLines(input)).toEqual(expected);
  });

  it('parseInviteLines: a mistyped address in a list is a row of its own, never the name of the person before it', () => {
    expect(parseInviteLines('joe@ex.com, amy@example.c, bob@ex.com')).toEqual([{ email: 'joe@ex.com' }, { email: 'amy@example.c' }, { email: 'bob@ex.com' }]);
    expect(parseInviteLines('joe@ex.com, @joelifts, Knee')).toEqual([{ email: 'joe@ex.com', name: '@joelifts', note: 'Knee' }]);
  });

  it('parseCsvEmails: header-detection picks "email" column', () => {
    const csv = 'name,email,note\nAlice,alice@ex.com,hi\nBob,bob@ex.com,\n';
    expect(parseCsvEmails(csv)).toEqual(['alice@ex.com', 'bob@ex.com']);
  });

  it('parseCsvEmails: no header → column zero', () => {
    const csv = 'alice@ex.com,Alice\nbob@ex.com,Bob\n';
    expect(parseCsvEmails(csv)).toEqual(['alice@ex.com', 'bob@ex.com']);
  });

  it('parseCsvEmails: handles quoted fields with commas inside', () => {
    const csv = 'email,note\n"alice@ex.com","hi, friend"\n';
    expect(parseCsvEmails(csv)).toEqual(['alice@ex.com']);
  });

  it('parseCsvEmails: dedupes case-insensitively', () => {
    const csv = 'email\nAlice@Ex.com\nalice@ex.com\n';
    expect(parseCsvEmails(csv)).toEqual(['Alice@Ex.com']);
  });
});

describe('invitesApi.bulkInvite', () => {
  // COACH-INVITES-C-M (MP-3): a hundred emails take longer than the app's own 30 s; this one call waits 120.
  const LONG_WAIT = { timeout: 120_000 };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects 0 emails synchronously', async () => {
    await expect(invitesApi.bulkInvite([])).rejects.toThrow();
    expect(mockedApi.post).not.toHaveBeenCalled();
  });

  it('rejects > 100 emails without hitting the network', async () => {
    const emails = Array.from(
      { length: MAX_BULK_EMAILS + 1 },
      (_, i) => `u${i}@ex.com`,
    );
    await expect(invitesApi.bulkInvite(emails)).rejects.toThrow(
      `Too many emails — max ${MAX_BULK_EMAILS} per request`,
    );
    expect(mockedApi.post).not.toHaveBeenCalled();
  });

  it('sends a `rows` array matching the backend DTO shape', async () => {
    mockedApi.post.mockResolvedValueOnce({
      data: {
        total: 2,
        created: [
          { email: 'a@ex.com', code: 'aaa-111', invite_code_id: 'i1', email_status: 'sent' },
          { email: 'b@ex.com', code: 'bbb-222', invite_code_id: 'i2', email_status: 'sent' },
        ],
        rejected: [],
      },
    });
    await invitesApi.bulkInvite(['a@ex.com', 'b@ex.com'], 'hi friend');
    expect(mockedApi.post).toHaveBeenCalledWith(
      '/coach/invite-codes/bulk',
      {
        rows: [
          { email: 'a@ex.com', note: 'hi friend' },
          { email: 'b@ex.com', note: 'hi friend' },
        ],
      },
      LONG_WAIT,
    );
  });

  it('keeps each row\'s name and note; the message fills only rows without a note', async () => {
    mockedApi.post.mockResolvedValueOnce({ data: { total: 2, created: [], rejected: [] } });
    await invitesApi.bulkInvite(
      [{ email: 'a@ex.com', name: 'Alice', note: 'Knee first' }, { email: 'b@ex.com', name: 'Bob' }],
      'hi friend',
    );
    expect(mockedApi.post).toHaveBeenCalledWith('/coach/invite-codes/bulk', {
      rows: [
        { email: 'a@ex.com', name: 'Alice', note: 'Knee first' },
        { email: 'b@ex.com', name: 'Bob', note: 'hi friend' },
      ],
    }, LONG_WAIT);
  });

  it('omits `note` when no message is supplied', async () => {
    mockedApi.post.mockResolvedValueOnce({
      data: { total: 1, created: [], rejected: [] },
    });
    await invitesApi.bulkInvite(['a@ex.com']);
    expect(mockedApi.post).toHaveBeenCalledWith(
      '/coach/invite-codes/bulk',
      { rows: [{ email: 'a@ex.com' }] },
      LONG_WAIT,
    );
  });

  it('adapts the backend { total, created[], rejected[] } shape into results[]', async () => {
    mockedApi.post.mockResolvedValueOnce({
      data: {
        total: 3,
        created: [
          { email: 'a@ex.com', code: 'aaa-111', invite_code_id: 'i1', email_status: 'sent' },
          { email: 'c@ex.com', code: 'ccc-333', invite_code_id: 'i2', email_status: 'failed', email_error: 'bounce' },
        ],
        rejected: [
          { email: 'dup@ex.com', reason: 'duplicate_in_batch' },
        ],
      },
    });
    const res = await invitesApi.bulkInvite(['a@ex.com', 'c@ex.com', 'dup@ex.com']);
    expect(res.total).toBe(3);
    expect(res.createdCount).toBe(2);
    expect(res.rejectedCount).toBe(1);
    expect(res.results).toHaveLength(3);
    expect(res.results[0]).toMatchObject({
      email: 'a@ex.com',
      inviteId: 'i1',
      status: 'created',
      emailQueued: true,
    });
    expect(res.results[1]).toMatchObject({
      email: 'c@ex.com',
      inviteId: 'i2',
      status: 'failed',
      emailQueued: false,
      error: 'bounce',
    });
    expect(res.results[2]).toMatchObject({
      email: 'dup@ex.com',
      status: 'failed',
      emailQueued: false,
      error: 'duplicate_in_batch',
    });
  });
});

describe('invitesApi.listInvites', () => {
  const now = Date.now();
  const future = new Date(now + 7 * 24 * 3600 * 1000).toISOString();
  const past = new Date(now - 24 * 3600 * 1000).toISOString();

  beforeEach(() => {
    jest.clearAllMocks();
    // Backend returns a raw Prisma array, snake_case fields. The
    // email-pipeline backend uses `client_email` and `last_email_status`;
    // legacy rows may still carry `intended_email`.
    mockedApi.get.mockResolvedValue({
      data: [
        {
          id: '1',
          code: 'a',
          coach_id: 'c',
          created_at: '2026-01-01T00:00:00Z',
          expires_at: future,
          max_uses: 1,
          used_count: 0,
          revoked: false,
          client_email: 'one@ex.com',
          last_email_status: 'SENT',
        },
        {
          id: '2',
          code: 'b',
          coach_id: 'c',
          created_at: '2026-01-01T00:00:00Z',
          expires_at: future,
          max_uses: 1,
          used_count: 1,
          revoked: false,
          client_email: 'two@ex.com',
          last_email_status: 'DELIVERED',
          accepted_by_user_id: 'u2',
          accepted_at: '2026-01-02T00:00:00Z',
        },
        {
          id: '3',
          code: 'c',
          coach_id: 'c',
          created_at: '2026-01-01T00:00:00Z',
          expires_at: past,
          max_uses: 1,
          used_count: 0,
          revoked: false,
          client_email: 'three@ex.com',
          last_email_status: null,
        },
        {
          id: '4',
          code: 'd',
          coach_id: 'c',
          created_at: '2026-01-01T00:00:00Z',
          expires_at: future,
          max_uses: 1,
          used_count: 0,
          revoked: true,
          client_email: 'four@ex.com',
        },
      ],
    });
  });

  it('returns all by default and maps snake_case → camelCase', async () => {
    const out = await invitesApi.listInvites();
    expect(out).toHaveLength(4);
    expect(out[0]).toMatchObject({
      id: '1',
      code: 'a',
      clientEmail: 'one@ex.com',
      status: 'PENDING',
      createdAt: '2026-01-01T00:00:00Z',
    });
    expect(out[0].expiresAt).toBe(future);
  });

  it('maps client_email → clientEmail (canonical backend field)', async () => {
    const out = await invitesApi.listInvites();
    expect(out.map((i) => i.clientEmail)).toEqual([
      'one@ex.com',
      'two@ex.com',
      'three@ex.com',
      'four@ex.com',
    ]);
  });

  it('maps last_email_status → lastEmailStatus and preserves explicit null', async () => {
    const out = await invitesApi.listInvites();
    const byId = Object.fromEntries(
      out.map((i) => [i.id, i.lastEmailStatus]),
    );
    expect(byId['1']).toBe('SENT');
    expect(byId['2']).toBe('DELIVERED');
    // Explicit null in the payload must round-trip as null — NOT undefined.
    expect(byId['3']).toBeNull();
    // Field absent on row 4 → defaults to null (matches backend "no status yet").
    expect(byId['4']).toBeNull();
  });

  it('falls back to intended_email when client_email is missing (legacy rows)', async () => {
    mockedApi.get.mockResolvedValueOnce({
      data: [
        {
          id: 'legacy-1',
          code: 'legacy',
          coach_id: 'c',
          created_at: '2026-01-01T00:00:00Z',
          used_count: 0,
          revoked: false,
          intended_email: 'legacy@ex.com',
        },
      ],
    });
    const out = await invitesApi.listInvites();
    expect(out).toHaveLength(1);
    expect(out[0].clientEmail).toBe('legacy@ex.com');
  });

  it('prefers client_email over intended_email when both are present', async () => {
    mockedApi.get.mockResolvedValueOnce({
      data: [
        {
          id: 'both-1',
          code: 'both',
          coach_id: 'c',
          created_at: '2026-01-01T00:00:00Z',
          used_count: 0,
          revoked: false,
          client_email: 'canonical@ex.com',
          intended_email: 'legacy@ex.com',
        },
      ],
    });
    const out = await invitesApi.listInvites();
    expect(out[0].clientEmail).toBe('canonical@ex.com');
  });

  it('defaults clientEmail to empty string when both fields are absent', async () => {
    mockedApi.get.mockResolvedValueOnce({
      data: [
        {
          id: 'empty-1',
          code: 'empty',
          coach_id: 'c',
          created_at: '2026-01-01T00:00:00Z',
          used_count: 0,
          revoked: false,
        },
      ],
    });
    const out = await invitesApi.listInvites();
    expect(out[0].clientEmail).toBe('');
  });

  it('derives status from revoked / accepted / expires_at', async () => {
    const out = await invitesApi.listInvites();
    const byId = Object.fromEntries(out.map((i) => [i.id, i.status]));
    expect(byId).toEqual({
      '1': 'PENDING',
      '2': 'ACCEPTED',
      '3': 'EXPIRED',
      '4': 'REVOKED',
    });
  });

  it('filters PENDING', async () => {
    const out = await invitesApi.listInvites('pending');
    expect(out.map((i) => i.id)).toEqual(['1']);
  });

  it('filters ACCEPTED', async () => {
    const out = await invitesApi.listInvites('accepted');
    expect(out.map((i) => i.id)).toEqual(['2']);
  });

  it('filters EXPIRED', async () => {
    const out = await invitesApi.listInvites('expired');
    expect(out.map((i) => i.id)).toEqual(['3']);
  });

  it('also tolerates a legacy `{ invites: [...] }` envelope', async () => {
    mockedApi.get.mockResolvedValueOnce({
      data: {
        invites: [
          {
            id: '9',
            code: 'z',
            coach_id: 'c',
            created_at: '2026-01-01T00:00:00Z',
            used_count: 0,
            revoked: false,
            client_email: 'nine@ex.com',
            last_email_status: 'QUEUED',
          },
        ],
      },
    });
    const out = await invitesApi.listInvites();
    expect(out).toHaveLength(1);
    expect(out[0].clientEmail).toBe('nine@ex.com');
    expect(out[0].lastEmailStatus).toBe('QUEUED');
  });
});

describe('invitesApi.resendInvite', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('hits the /send route with the recipient email body', async () => {
    mockedApi.post.mockResolvedValueOnce({ data: {} });
    const out = await invitesApi.resendInvite('inv_1', 'alice@ex.com');
    expect(out).toEqual({ supported: true, emailStatus: null });
    expect(mockedApi.post).toHaveBeenCalledWith(
      '/coach/invite-codes/inv_1/send',
      { email: 'alice@ex.com' },
    );
  });

  it('forwards optional name/note in the body', async () => {
    mockedApi.post.mockResolvedValueOnce({ data: {} });
    await invitesApi.resendInvite('inv_1', 'alice@ex.com', {
      name: 'Alice',
      note: 'hello',
    });
    expect(mockedApi.post).toHaveBeenCalledWith(
      '/coach/invite-codes/inv_1/send',
      { email: 'alice@ex.com', name: 'Alice', note: 'hello' },
    );
  });

  it('passes the backend send outcome through (AUDIT-17-125)', async () => {
    for (const status of ['skipped', 'failed', 'sent']) {
      mockedApi.post.mockResolvedValueOnce({ data: { status } });
      expect(await invitesApi.resendInvite('inv_1', 'a@ex.com')).toEqual({ supported: true, emailStatus: status });
    }
  });

  it('returns { supported: false } on 404', async () => {
    mockedApi.post.mockRejectedValueOnce({ response: { status: 404 } });
    const out = await invitesApi.resendInvite('inv_1', 'alice@ex.com');
    expect(out).toEqual({ supported: false });
  });

  it('re-throws on non-404 errors', async () => {
    mockedApi.post.mockRejectedValueOnce({ response: { status: 500 } });
    await expect(
      invitesApi.resendInvite('inv_1', 'alice@ex.com'),
    ).rejects.toBeTruthy();
  });
});

describe('invitesApi.acceptInvite', () => {
  const originalFetch = global.fetch;
  beforeEach(() => {
    global.fetch = jest.fn() as unknown as typeof global.fetch;
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('short-circuits a malformed token without touching the network', async () => {
    const out = await invitesApi.acceptInvite('foo/bar');
    expect(out).toEqual({ accepted: false, reason: 'invalid' });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('short-circuits an oversized token without touching the network', async () => {
    const out = await invitesApi.acceptInvite('a'.repeat(200));
    expect(out).toEqual({ accepted: false, reason: 'invalid' });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('returns parsed success payload for a valid token', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        accepted: true,
        coachName: 'Coach K',
        redirectTo: 'app_open',
      }),
    });
    const out = await invitesApi.acceptInvite('tok-123');
    expect(out).toEqual({
      accepted: true,
      coachName: 'Coach K',
      redirectTo: 'app_open',
    });
  });

  it('sends POST without any Authorization header', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ accepted: true }),
    });
    await invitesApi.acceptInvite('tok-123');
    const init = (global.fetch as jest.Mock).mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    const headers = (init.headers ?? {}) as Record<string, string>;
    const headerKeys = Object.keys(headers).map((k) => k.toLowerCase());
    expect(headerKeys).not.toContain('authorization');
    expect(headerKeys).not.toContain('cookie');
  });

  it('returns structured failure on 410 expired', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 410,
      json: async () => ({ accepted: false, reason: 'expired' }),
    });
    const out = await invitesApi.acceptInvite('tok-old');
    expect(out).toEqual({ accepted: false, reason: 'expired' });
  });

  it('falls back to invalid when body cannot be parsed', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => null,
    });
    const out = await invitesApi.acceptInvite('tok-xyz');
    expect(out).toEqual({ accepted: false, reason: 'invalid' });
  });

  it('throws on server errors', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({}),
    });
    await expect(invitesApi.acceptInvite('tok-xyz')).rejects.toThrow();
  });
});
