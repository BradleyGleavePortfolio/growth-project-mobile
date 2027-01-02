/**
 * FR-871R7 (agent 180; m#871 Sol B871-1 / Opus B1): who is in a space, for the member's Space info sheet.
 *
 *   GET community/cohorts/:id/members?cursor=&limit=   backend community-cohort-members.controller.ts (on main): someone
 *       who can read the space reads its people, 50 a page by default, in user id order, with the two-way block filter and
 *       the space's name rule (first names; in a space for the coach's clients the coach's full name, and that of a client
 *       who agreed to show it, NAMES-OPT-IN). Anyone who cannot read the space gets 404, like an unknown space.
 *
 * Only what the sheet draws is read: who (user_id), the name and the role. A member's answer carries no email, status or
 * join date, and the sheet would not draw them if it did. Kept in memory only (meta persist: false), so other people's
 * names stay off the disk; the sheet asks again each time it opens.
 */
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import api from '../../../services/api';
import { call } from '../../../api/apiCall';

const MemberSchema = z
  .object({
    user_id: z.string(),
    display_name: z.string(),
    // 'coach' | 'co_coach' | 'student'; a plain string, so a role added later draws as a member instead of failing.
    role: z.string(),
    avatar_url: z.string().nullish(), // their picture, where this viewer may see it
  })
  .passthrough();
export type SpaceMember = z.infer<typeof MemberSchema>;

const PageSchema = z.object({ members: z.array(MemberSchema), next_cursor: z.string().nullable() }).passthrough();
export type SpaceMembersPage = z.infer<typeof PageSchema>;

export const SPACE_MEMBERS_PAGE = 50;

export function listSpaceMembers(cohortId: string, cursor?: string | null, role?: 'coach' | 'co_coach'): Promise<SpaceMembersPage> {
  return call(
    PageSchema,
    () => api.get<unknown>(`/community/cohorts/${cohortId}/members`, {
      params: { limit: SPACE_MEMBERS_PAGE, ...(cursor ? { cursor } : {}), ...(role ? { role } : {}) },
    }),
    'space_members',
  );
}

export const spaceMembersKey = (cohortId: string) => ['community', 'space-members', cohortId] as const;

/** The space's people, a page at a time; asks only while `enabled` (the sheet is open and the server let the viewer in). */
export function useSpaceMembers(cohortId: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: spaceMembersKey(cohortId),
    queryFn: ({ pageParam }) => listSpaceMembers(cohortId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last: SpaceMembersPage) => last.next_cursor,
    enabled,
    staleTime: 0,
    retry: false,
    meta: { persist: false },
  });
}

/**
 * CHAT-LOOK-M: the coach and the team of a space whose people take more than one page. The server lists by id, so they can
 * stand on any page; its own `role` filter reads them at once, for the top of the list and for the members' number
 * without them.
 */
export function useSpaceStaff(cohortId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...spaceMembersKey(cohortId), 'staff'],
    queryFn: async () => (await Promise.all([listSpaceMembers(cohortId, null, 'coach'), listSpaceMembers(cohortId, null, 'co_coach')])).flatMap((pg) => pg.members),
    enabled,
    staleTime: 0,
    retry: false,
    meta: { persist: false },
  });
}

/** "24 members", "1 member" (C6-S-10). */
export const membersCount = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'member' : 'members'}`;

/** COMMUNITY-MENTIONS-M: a name matches when one of its words starts with the typed letters, in any case; where, and how long. */
export function matchIn(name: string, query: string): { at: number; length: number } | null {
  if (!query) return { at: 0, length: 0 };
  const want = query.toLocaleLowerCase();
  const low = name.toLocaleLowerCase();
  for (let i = 0; i < low.length; i += 1) {
    if ((i === 0 || /\s/.test(low[i - 1])) && low.startsWith(want, i)) return { at: i, length: query.length };
  }
  return null;
}
