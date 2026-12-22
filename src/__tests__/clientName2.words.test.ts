/**
 * CLIENT-NAME-2-M (t1, t3): the client places that read a saved name in a plain helper or a response schema. The
 * server has saved an email address as the name (a Google or Apple sign-up with no name), and soon saves an empty one.
 * Each place then draws its own words for no name ("your coach", "Member"); a real name is drawn as before.
 */
jest.mock('../services/api', () => ({
  __esModule: true, default: { get: jest.fn(), post: jest.fn() }, authApi: { getInvitePreview: jest.fn() },
}));

import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api, { authApi } from '../services/api';
import { firstName } from '../screens/client/mealplan/planMeal';
import { coachFirst, fromCoach } from '../screens/client/kitchen/kitchen';
import { courseFrom } from '../screens/client/learn/courseData';
import { coachSharingNoticeText } from '../lib/coachSharingNotice';
import { parseFirstSignInSharing } from '../api/coachSharingApi';
import { coachNameOf, type JoinOutcome } from '../lib/joinPackage';
import { previewPendingInviteCoachName } from '../lib/pendingInviteCode';
import { oneToOneCoachingLabel } from '../config/purchaseSurfaces';
import { fillCopy } from '../lib/consultation/engine';
import { normalizeCardUpdate, normalizeDunningStatus, normalizePaymentQuote } from '../entitlements/dunning/dunningApi';
import { formerCoachOf } from '../components/community/FormerCoach';
import type { CommunityMeResponse } from '../api/communityApi';
import { CommunityCommentSchema, CommunityPostSchema } from '../api/communityApi';
import { VoiceNoteViewSchema } from '../api/communityVoiceApi';
import { CommunityBlockSchema } from '../api/communitySafetyApi';
import { CommunityGroupSearchSchema } from '../api/communitySearchApi';
import { normalizeWin } from '../api/communityWinsApi';
import { parseWeek } from '../api/copilotApi';
import { PublicSpacePreviewSchema } from '../api/publicSpacesApi';
import { RemovedBySchema } from '../api/communityRemovedRows';
import { SpaceMessageSchema } from '../components/community/space-chat/spaceChatApi';
import { spaceLeaveMuteApi } from '../components/community/space-chat/spaceLeaveMuteApi';
import { useMyCoachName } from '../hooks/useCommunity';

const ADDRESS = 'coach.sam@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';
const REAL = 'Sam Carter';
const NAMELESS = [ADDRESS, RELAY, `  ${ADDRESS} `, '', '   '];
const ID = '11111111-1111-4111-8111-111111111111';

const join = (first_name: string) => ({ coach: { id: 'k1', first_name } }) as unknown as JoinOutcome;
const me = (coach_display_name: string) =>
  ({ former_coach_dms: [{ workspace_id: 'w', coach_user_id: 'k0', coach_display_name }] }) as unknown as CommunityMeResponse;
const dunning = (coach_name: string) => normalizeDunningStatus({ enabled: true, state: 'past_due', kind: 'payment', purchase_id: 'p', coach_name });
const quote = (coach_name: string) => normalizePaymentQuote({ quote_id: 'q', complete: true, totals: [{ currency: 'usd', amount_cents: 100 }],
  lines: [{ invoice_id: 'i', purchase_id: 'p', currency: 'usd', amount_cents: 100, coach_name }], disputes: [{ purchase_id: 'd', coach_name }] });
const disputed = (coach_name: string) => normalizeCardUpdate({ outcome: 'saved', amount_paid_cents: 0, amount_due_cents: 0, paid_totals: [], due_totals: [],
  plans: [{ purchase_id: 'd', dispute_open: true, coach_name }] }).disputes?.[0];
const preview = async (coach_name: string) => {
  jest.mocked(authApi.getInvitePreview).mockResolvedValue({ data: { valid: true, coach_name } } as never);
  return previewPendingInviteCoachName('GP-TOP');
};
const who = (text: string) => /connect with (.+?)\. You can stop/.exec(text)?.[1];

/** One client place: what it answers for a saved name, what for none, what for "Sam Carter". */
const COACH_PLACES: Array<[string, (name: string) => unknown, unknown, unknown]> = [
  ['a plan meal and its swaps', firstName, '', 'Sam'],
  ['the Kitchen heading', (n) => fromCoach(coachFirst({ name: n })), fromCoach(null), 'From Sam'],
  ['a Learn course', (n) => courseFrom({ id: 'c', coach_name: n }).coach, null, 'Sam'],
  ['the sharing sentence at join', (n) => who(coachSharingNoticeText(n)), 'your coach', REAL],
  ['the sharing sentence on the first question', (n) => parseFirstSignInSharing({ applies: true, notice_version: 'v', coach_name: n }, 'v')?.coachName, null, REAL],
  ['a join waiting for its payment', (n) => coachNameOf(join(n)), 'the coach', REAL],
  ['the 1:1 line on a plan', oneToOneCoachingLabel, '1:1 coaching with your coach', `1:1 coaching with ${REAL}`],
  ['the setup reveal, mid sentence', (n) => fillCopy('Message {coach}.', { coachName: n }), 'Message your coach.', `Message ${REAL}.`],
  ['the setup reveal, starting a sentence', (n) => fillCopy('{Coach} has been told.', { coachName: n }), 'Your coach has been told.', `${REAL} has been told.`],
  ['the payment problem pages', (n) => dunning(n).coach_name, null, REAL],
  ['a line of the payment quote', (n) => quote(n).lines[0].coach_name, null, REAL],
  ['a disputed plan on the quote', (n) => quote(n).disputes[0].coach_name, null, REAL],
  ['a disputed plan after a new card', (n) => disputed(n)?.coach_name, null, REAL],
  ['the former coach', (n) => formerCoachOf(me(n), 'k1')?.name, null, REAL],
  ['Your path', (n) => parseWeek({ number: 1, coach_first_name: n })?.coach, null, REAL],
];

describe.each(COACH_PLACES)("a coach's saved name: %s", (_place, read, none, real) => {
  it.each(NAMELESS)('"%s" is no name', (name) => expect(read(name)).toBe(none));
  it('t3: a real name is unchanged', () => expect(read(REAL)).toBe(real));
});

it.each(NAMELESS)('the pending invite names no coach for "%s"', async (name) => expect(await preview(name)).toBeNull());
it('t3: the pending invite names a real coach', async () => expect(await preview(REAL)).toBe(REAL));

it.each([[ADDRESS, null], ['', null], [REAL, REAL]])("my coach's direct messages, coach saved as \"%s\": the name read is %s", async (name, read) => {
  jest.mocked(api.get).mockResolvedValue({ data: { id: 'k1', name } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => React.createElement(QueryClientProvider, { client }, children);
  const { result } = await renderHook(() => useMyCoachName('k1'), { wrapper });
  await waitFor(() => expect(result.current.settled).toBe(true));
  expect(result.current.name).toBe(read);
  client.clear();
});

it.each([[ADDRESS, 'Member'], ['', 'Member'], [REAL, REAL]])('a person who left a space, saved as "%s", is %s', async (name, read) => {
  jest.mocked(api.get).mockResolvedValue({ data: { cohort_id: 'c', left: [{ user_id: 'a', name, left_at: '' }] } });
  expect((await spaceLeaveMuteApi.listLeft('c')).map((l) => l.name)).toEqual([read]);
});

const post = { id: ID, workspace_id: ID, cohort_id: null, author_user_id: ID, title: null, body: 'Hi', scope: 'hall', type: 'text',
  pinned: false, created_at: '', updated_at: '', deleted: false };
const voice = { id: 'v', workspace_id: 'w', cohort_id: null, conversation_id: null, author_id: 'a', url: null, duration_ms: 1, bytes: 1,
  mime_type: 'audio/m4a', has_waveform: false, created_at: '' };
const message = (name: string) => SpaceMessageSchema.parse({ id: 'm', cohort_id: 'c', sender_user_id: 'a', body: 'Hi', kind: 'text', created_at: '',
  sender: { id: 'a', name, is_coach: false }, parent: { id: 'p', gone: false, sender_name: name } });
const search = (name: string) => CommunityGroupSearchSchema.parse({ version: 2, spaces: [], messages: [], nextCursor: null,
  people: [{ id: 'a', name, isCoach: false, spaceId: 's', spaceName: 'S' }] });

/** Another member's name, in a space, the Hall, voice notes, search, wins and the blocked list. */
const MEMBER_PLACES: Array<[string, (name: string) => unknown, string]> = [
  ['a space chat message', (n) => message(n).sender?.name, 'Member'],
  ['the message a reply quotes', (n) => message(n).parent?.sender_name, 'Member'],
  ['a Hall post', (n) => CommunityPostSchema.parse({ ...post, author_name: n }).author_name, 'Member'],
  ['a comment', (n) => CommunityCommentSchema.parse({ ...post, post_id: ID, author_name: n }).author_name, 'Member'],
  ['a voice note', (n) => VoiceNoteViewSchema.parse({ ...voice, author_name: n }).author_name, 'Member'],
  ['a person in search', (n) => search(n).people[0].name, 'Member'],
  ['a blocked person', (n) => CommunityBlockSchema.parse({ user_id: 'a', name: n, blocked_at: '' }).name, 'Member'],
  ['a member win', (n) => normalizeWin({ id: 'x', display_name: n }).displayName, 'Teammate'],
];

describe.each(MEMBER_PLACES)("another member's saved name: %s", (_place, read, none) => {
  it.each(NAMELESS)('"%s" is no name', (name) => expect(read(name)).toBe(none));
  it('t3: a real name is unchanged, letter for letter', () => {
    expect(read(REAL)).toBe(REAL);
    expect(read('Sam  Carter')).toBe('Sam  Carter');
  });
});

const remover = (name: string) => ({ role: 'coach' as const, user_id: 'k', name });
/** The coach who removed a row: with '' each placeholder reads "Removed by Coach", never "Removed by Coach Member". */
const REMOVER_PLACES: Array<[string, (name: string) => unknown]> = [
  ['a Hall post or comment', (n) => RemovedBySchema.parse(remover(n)).name],
  ['a voice note', (n) => VoiceNoteViewSchema.parse({ ...voice, removed_by: remover(n) }).removed_by?.name],
  ['a space chat message', (n) => SpaceMessageSchema.parse({ id: 'm', cohort_id: 'c', sender_user_id: 'a', body: null, kind: 'text', created_at: '',
    deleted: true, removed_by: remover(n) }).removed_by?.name],
];
it.each(REMOVER_PLACES)('the coach who removed %s: an address or no name is no name; a real name is unchanged', (_place, read) => {
  expect([...NAMELESS, REAL].map(read)).toEqual([...NAMELESS.map(() => ''), REAL]);
});

describe("a public space's page", () => {
  const page = (first_name: string, initial: string) => PublicSpacePreviewSchema.parse({
    space: { name: 'S', description: null, member_count: 1 }, posts: [], has_older: false, viewer: null,
    coach: { first_name, business_name: null, role_line: null, photo_url: null, initial },
  }).coach;
  it.each([[ADDRESS, 'C'], [RELAY, 'X']])('"%s" reads "Coach", the server\'s own word for no name, with its initial', (name, letter) => {
    expect(page(name, letter)).toMatchObject({ first_name: 'Coach', initial: 'C' });
  });
  it('t3: a real name is unchanged', () => expect(page('Sam', 'S')).toMatchObject({ first_name: 'Sam', initial: 'S' }));
});
