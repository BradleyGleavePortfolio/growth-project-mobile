/**
 * blockedUsersStore — Apple 1.2 compliance store for blocked users.
 *
 * Series D+ requirement: any 1:1 social/DM surface must let a user block
 * another user and have that block applied client-side as defence in depth —
 * the backend also enforces the block on send and on list, but the mobile
 * client must filter out messages from blocked users in case stale messages
 * arrive over the realtime channel or via cached pages.
 *
 * Persistence: the list is keyed per-user (`blocked_user_ids_v1:${userId}`,
 * R15) so two users on the same device never inherit each other's blocks. On
 * signOut() the prefs MMKV namespace is wiped wholesale (see authActions.ts
 * `clearAllStorage()`), which drops every user's persisted block list — the
 * next sign-in re-hydrates from the server via GET /users/blocks.
 *
 * LS-914 B1: one owner number for the list. It moves on sign-out (retire), reset and an account switch (hydrate for a
 * different user). Every write that waited on storage or the server carries the owner number it started under and is
 * dropped when the list has moved on, so an earlier account's answer never adds or removes a person in the next
 * account's list.
 */
import { create } from 'zustand';
import { prefsStorage } from '../storage/mmkv';
import { nameOrNull } from '../utils/userName';

const PERSIST_PREFIX = 'blocked_user_ids_v1';

let owner = 0;
/** LS-914 B1: read before a request; pass it back with the answer's write. */
export function blockListOwner(): number {
  return owner;
}
/** LS-914 B1: false once sign-out, reset or an account switch has moved the list on since `held` was read. */
export function ownsBlockList(held: number | undefined): boolean {
  return held === undefined || held === owner;
}

export function persistKeyFor(userId: string | null | undefined): string | null {
  if (!userId) return null;
  return `${PERSIST_PREFIX}:${userId}`;
}

export interface BlockedUser {
  /** The blocked user's id (matches sender_id on messages). */
  id: string;
  /** Display name captured at block time so the BlockedUsersScreen can render
   *  without a follow-up profile fetch when offline. */
  displayName: string;
  /** Role label captured at block time. */
  role?: 'coach' | 'client' | 'student' | 'other';
  /** ISO timestamp of when the block was created locally. */
  blockedAt: string;
}

/** Row shape returned from the server. Keeps backend field names so callers
 *  hydrating from GET /users/blocks don't have to translate manually. */
export interface ServerBlockedRow {
  blockedId: string;
  displayName: string;
  blockedAt: string;
}

interface BlockedUsersState {
  blocked: BlockedUser[];
  hydrated: boolean;
  /** The user id currently scoping this store. null until hydrate() runs. */
  userId: string | null;
  hydrate: (userId: string) => Promise<void>;
  /** `heldOwner` (blockListOwner() before the request): the write is dropped once the list has moved on. */
  block: (user: Omit<BlockedUser, 'blockedAt'>, heldOwner?: number) => Promise<void>;
  /** Merge rows fetched from GET /users/blocks. Preserves the server-provided
   *  blockedAt timestamp instead of stamping new Date() locally. */
  addFromServer: (
    rows: ReadonlyArray<ServerBlockedRow>,
    opts?: { replace?: boolean; owner?: number },
  ) => Promise<void>;
  unblock: (id: string, heldOwner?: number) => Promise<void>;
  isBlocked: (id: string) => boolean;
  /** Wipe all in-memory state and the persisted entry for the active user. */
  reset: () => Promise<void>;
  /** LS-914 B1: sign-out. Empties the list at once, no storage work (sign-out wipes storage itself). */
  retire: () => void;
}

/** The name a row is drawn, spoken and asked about with: the first real one. An email address or a blank is none. */
const nameFrom = (...names: Array<string | null | undefined>): string =>
  names.map((n) => nameOrNull(n)).find(Boolean) ?? 'Blocked user';

async function persistList(userId: string | null, blocked: BlockedUser[]): Promise<void> {
  const key = persistKeyFor(userId);
  if (!key) return;
  try {
    await prefsStorage.set(key, JSON.stringify(blocked));
  } catch {
    // Non-fatal — the in-memory state still reflects the block this session.
  }
}

function parseList(raw: string): BlockedUser[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((u): u is Record<string, unknown> => !!u && typeof u === 'object')
      .map((u): BlockedUser => {
        const role: BlockedUser['role'] =
          u.role === 'coach' || u.role === 'client' || u.role === 'student'
            ? u.role
            : 'other';
        return {
          id: String(u.id ?? ''),
          displayName: nameFrom(typeof u.displayName === 'string' ? u.displayName : null), // an older build's copy
          role,
          blockedAt:
            typeof u.blockedAt === 'string' ? u.blockedAt : new Date().toISOString(),
        };
      })
      .filter((u) => u.id.length > 0);
  } catch {
    return [];
  }
}

export const useBlockedUsersStore = create<BlockedUsersState>((set, get) => ({
  blocked: [],
  hydrated: false,
  userId: null,

  hydrate: async (userId: string) => {
    if (!userId) return;
    const state = get();
    if (state.hydrated && state.userId === userId) return;
    // Switching users — start clean before reading the new key.
    if (state.userId !== userId) owner += 1;
    const mine = owner;
    const stillMine = () => mine === owner && get().userId === userId;
    set({ blocked: [], hydrated: false, userId });
    const key = persistKeyFor(userId);
    if (!key) {
      set({ hydrated: true });
      return;
    }
    try {
      const sync = prefsStorage.getString(key);
      const raw = sync ?? (await prefsStorage.getStringAsync(key));
      if (raw && stillMine()) set({ blocked: parseList(raw) });
    } catch {
      // Corrupt cache — start clean.
    } finally {
      if (stillMine()) set({ hydrated: true });
    }
  },

  block: async (user, heldOwner) => {
    if (!ownsBlockList(heldOwner)) return;
    const now = new Date().toISOString();
    const uid = get().userId;
    set((s) => {
      const without = s.blocked.filter((b) => b.id !== user.id);
      const known = s.blocked.find((b) => b.id === user.id);
      const next = [...without, { ...user, displayName: nameFrom(user.displayName, known?.displayName), blockedAt: now }];
      void persistList(uid, next);
      return { blocked: next };
    });
  },

  addFromServer: async (rows, opts) => {
    // FX-872: `replace` makes the server's list the whole answer, so an unblock made on another device or screen
    // drops here too instead of keeping a stale local block that closes a chat the server has opened.
    if (!rows.length && !opts?.replace) return;
    if (!ownsBlockList(opts?.owner)) return;
    const uid = get().userId;
    set((s) => {
      const known = new Map<string, BlockedUser>();
      s.blocked.forEach((b) => known.set(b.id, b));
      const byId = opts?.replace ? new Map<string, BlockedUser>() : new Map(known);
      for (const row of rows) {
        if (!row.blockedId) continue;
        const existing = known.get(row.blockedId);
        byId.set(row.blockedId, {
          id: row.blockedId,
          displayName: nameFrom(row.displayName, existing?.displayName),
          role: existing?.role ?? 'other',
          // Preserve the server-provided timestamp verbatim. Only fall back
          // to a local stamp when the server payload is missing/malformed.
          blockedAt:
            typeof row.blockedAt === 'string' && row.blockedAt.length > 0
              ? row.blockedAt
              : (existing?.blockedAt ?? new Date().toISOString()),
        });
      }
      const next = Array.from(byId.values());
      void persistList(uid, next);
      return { blocked: next };
    });
  },

  unblock: async (id, heldOwner) => {
    if (!ownsBlockList(heldOwner)) return;
    const uid = get().userId;
    set((s) => {
      const next = s.blocked.filter((b) => b.id !== id);
      void persistList(uid, next);
      return { blocked: next };
    });
  },

  isBlocked: (id) => {
    if (!id) return false;
    return get().blocked.some((b) => b.id === id);
  },

  reset: async () => {
    const key = persistKeyFor(get().userId);
    // LS-914 B1: clear first, then delete; a reset that finishes late never clears the next account's list.
    owner += 1;
    set({ blocked: [], hydrated: false, userId: null });
    if (key) {
      try {
        await prefsStorage.delete(key);
      } catch {
        /* non-fatal */
      }
    }
  },

  retire: () => {
    owner += 1;
    set({ blocked: [], hydrated: false, userId: null });
  },
}));

/** Pure helper — filter a list of messages, removing any whose sender_id is blocked. */
export function filterOutBlocked<T extends { sender_id?: string | null }>(
  messages: T[],
  blockedIds: ReadonlyArray<string>,
): T[] {
  if (blockedIds.length === 0) return messages;
  const set = new Set(blockedIds);
  return messages.filter((m) => !m.sender_id || !set.has(m.sender_id));
}
