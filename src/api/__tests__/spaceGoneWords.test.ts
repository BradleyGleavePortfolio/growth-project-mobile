/**
 * COACH-OLD-ROSTER-M, #CABO-E6: the server no longer has a space (404 community.cohort.not_found). A coach reads the
 * coach's sentence; a client keeps the one that names the coach. Who reads is the person signed in on this phone, in the
 * real user cache.
 */
import { describeCommunityFailure, MAPPED_COMMUNITY_CODES } from '../communityErrors';
import { clearUserCache, setUserCache } from '../../lib/userCache';

jest.mock('../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));

const COACH = 'This space is no longer available. Go back and refresh.';
const CLIENT = 'This cohort is no longer available. Go back and refresh, or contact your coach.';
const GONE = 'community.cohort.not_found';
const words = (code: string) =>
  describeCommunityFailure({ isAxiosError: true, response: { status: 404, data: { code } } }, 'load_space').message;
const signIn = (role: string) => setUserCache({ id: 'u-1', email: 'u-1', role });

afterEach(() => clearUserCache());

describe('a space that is gone', () => {
  it.each([['coach', COACH], ['sub_coach', COACH], ['owner', COACH], ['student', CLIENT], ['client', CLIENT]])(
    'a %s reads the sentence of that role', async (role, line) => {
      await signIn(role);
      expect(words(GONE)).toBe(line);
    });
  it('after a coach signs out, and for the client who signs in next, the sentence is the client\'s', async () => {
    await signIn('coach');
    await clearUserCache();
    expect(words(GONE)).toBe(CLIENT);
    await signIn('student');
    expect(words(GONE)).toBe(CLIENT);
  });
  it('every other sentence is the same for a coach and a client', async () => {
    const others = MAPPED_COMMUNITY_CODES.filter((c) => c !== GONE);
    await signIn('coach');
    const coach = others.map(words);
    await signIn('student');
    expect(others.map(words)).toEqual(coach);
    expect(others.length).toBeGreaterThan(30);
  });
});
