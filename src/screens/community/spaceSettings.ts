/**
 * COACH-SPACE-SETTINGS-M: the pure rules of Space settings (k03) and Posting (k05), one copy each.
 *   - readSpaceSettings: what the two pages draw, read from the space's GET /community/cohorts/:id (the coach's view, as
 *     coachCommunityApi.getCohortDetail returns it, every server field kept) and its roster. A field the server does
 *     not send reads as absent, so its part is not drawn (never a guess).
 *   - The two COACH-SPACE-SETTINGS-BE fields (the stored default-space flag; the Replies in threads switch) are named
 *     here only (DEFAULT_SPACE_FIELD, REPLIES_FIELD), under b#1275 CONTRACT 7360258456's names (ruling 7360514962).
 *     Space settings itself draws no default-space tag (#DYN-E88); the coach's first day still reads the flag.
 *   - Members messaging each other is an app default, not the coach's (owner 203-D80): nothing here reads the community.
 *   - The words of each row value are the drawings' (S2_k03_rename, S2_k05_posting) and today's app (New space v2).
 */
import type { CoachCohortDetail } from '../../api/coachCommunityApi';

/** COACH-SPACE-SETTINGS-BE (1): Announcements and Everyone, both made at setup, read as default spaces. */
export const DEFAULT_SPACE_FIELD = 'is_default_space';
/** COACH-SPACE-SETTINGS-BE (2): Replies in threads, per space; the send route honours it. */
export const REPLIES_FIELD = 'replies_enabled';

export const NAME_MIN = 2;
export const NAME_MAX = 120;
export const DESCRIPTION_MAX = 2000;

export type PostingPolicy = 'all' | 'coach';

export type SpaceSettings = {
  id: string;
  name: string;
  description: string;
  visibility: string | null;
  postingPolicy: PostingPolicy;
  /** null: the server sends no switch, so Posting draws no Threads part. */
  replies: boolean | null;
  /** The roster's clients (the coach and co-coaches are members too, so member_count is never this). */
  clients: number;
};

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

export function readSpaceSettings(detail: CoachCohortDetail): SpaceSettings {
  const c = detail.cohort as Record<string, unknown>;
  const replies = c[REPLIES_FIELD];
  return {
    id: detail.cohort.id,
    name: detail.cohort.name,
    description: str(c.description) ?? '',
    visibility: str(c.visibility),
    postingPolicy: c.posting_policy === 'coach' ? 'coach' : 'all',
    replies: typeof replies === 'boolean' ? replies : null,
    clients: detail.members.filter((m) => m.role === 'client').length,
  };
}

/** Who can join, as New space words it (v2's cards; "Public on TGP" is v2's third card). 'members' and unknown: none. */
export function visibilityLabel(visibility: string | null): string | null {
  if (visibility === 'clients') return 'All my clients';
  if (visibility === 'package') return 'Included with a package';
  if (visibility === 'public') return 'Public on TGP';
  return null;
}

export const postingLabel = (p: PostingPolicy): string => (p === 'coach' ? 'Only you' : 'All members');

/** The line under Only you (203-D72 op 1, owner-approved words): it follows Replies in threads; no switch reads as on. */
export const onlyYouLine = (replies: boolean | null): string =>
  replies === false ? 'Only you post. Members react.' : 'Only you post. Members react and reply in threads.';

/** What came of Add a client, from the list read again after it. Not in it: a package space still asks for its package;
 * anywhere else the client left it themselves, and only their own Join brings them back (spaces they left). */
export function addedLine(client: string, space: string, inside: boolean, visibility: string): string {
  if (inside) return `${client} is in ${space}.`;
  if (visibility === 'package') return `${client} is not in yet. ${space} opens with its package. Change visibility opens it to all clients.`;
  return `${client} left ${space}. Ask them to tap Join to come back.`;
}

export const clientsLabel = (n: number): string => `${n} ${n === 1 ? 'client' : 'clients'}`;

/** A name the server takes: 2 to 120 characters once trimmed (UpdateCohortDto), counted as New space counts them. */
export const nameOk = (trimmed: string): boolean => {
  const n = Array.from(trimmed).length;
  return n >= NAME_MIN && n <= NAME_MAX;
};

/** k03's PATCH body: only what the coach changed, trimmed as the server trims; null when nothing changed. */
export function settingsPatch(
  saved: Pick<SpaceSettings, 'name' | 'description'>,
  entry: { name: string; description: string },
): { name?: string; description?: string } | null {
  const name = entry.name.trim();
  const description = entry.description.trim();
  const out: { name?: string; description?: string } = {};
  if (name !== saved.name) out.name = name;
  if (description !== saved.description.trim()) out.description = description;
  return Object.keys(out).length ? out : null;
}

/** k05's space PATCH body: only what changed; null when nothing did. */
export function postingPatch(
  saved: Pick<SpaceSettings, 'postingPolicy' | 'replies'>,
  entry: { postingPolicy: PostingPolicy; replies: boolean | null },
): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  if (entry.postingPolicy !== saved.postingPolicy) out.posting_policy = entry.postingPolicy;
  if (saved.replies !== null && entry.replies !== null && entry.replies !== saved.replies) out[REPLIES_FIELD] = entry.replies;
  return Object.keys(out).length ? out : null;
}
