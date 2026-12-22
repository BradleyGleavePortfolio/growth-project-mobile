/**
 * Another person's name as Community reads it (CLIENT-NAME-2-M). The server saves an email address as the name of some
 * Google and Apple sign-ups, and its member-name rule passes it on, so other members could read it. MemberName reads an
 * address or an empty name as "Member", the server's own word for none; RemoverName reads it as '' ("Removed by Coach").
 * A real name passes letter for letter, because a mention matches the name the space's members see.
 */
import { z } from 'zod';
import { nameOrNull } from '../utils/userName';

export const MEMBER = 'Member';
/** The rule itself, for a read with no schema (the Leaderboard). */
export const memberName = (n: string | null | undefined): string => (n && nameOrNull(n) ? n : MEMBER);
export const MemberName = z.string().transform(memberName);
export const RemoverName = z.string().transform((n) => (nameOrNull(n) ? n : ''));
