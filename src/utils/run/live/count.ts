/**
 * LIVE-RUN: how far somebody went, from the points the phone hands over. Pure rules, no phone and no clock of their own.
 *
 * Only the sum is kept (`Sum`). Places live in `Count.last` and `Count.recent`, the last minute that was measured, in memory
 * alone: what is saved is made by `sumOf`, which has no place in it.
 */
import type { GapReason } from './types';

/** `accuracy`: the phone's own word on how many meters it may be off. `speed`: its own word too, meters a second. `at`: the instant in ms. */
export interface Point { latitude: number; longitude: number; accuracy: number | null; speed: number | null; at: number }

export interface Sum {
  meters: number;
  /** Seconds whose distance nobody measured. */
  missing: number;
  /** Why the newest of them are missing. */
  gap: GapReason | null;
  /** Up to this instant (ms) the sum is right. */
  from: number;
  /** What it would be if nothing came after that instant. */
  why: GapReason;
  lastGoodAt: number | null;
}
export interface Count extends Sum {
  /** The place the sum reaches to. */
  last: Point | null;
  /** The good points of the last seconds: they tell walking from a phone that lies still. */
  recent: readonly Point[];
  /** Points too far away to have been reached; several that agree are the truth, and `last` was wrong. */
  odd: readonly Point[];
}

/** A point that may be further off than this says nothing. */
const WORST = 30;
/** Somebody moves who got this far within the time; the less sure the phone is, the farther, up to a slow walk. */
const MOVED = 15;
const MOVED_UNSURE = 50;
const WITHIN_MS = 60_000;
/** A phone that says itself that it stands is believed, unless it got farther than any trembling (it may not know speeds). */
const STANDS = 0.4;
const BEYOND_DOUBT = 60;
/** The way is added in pieces, so that the trembling of the points is not added with it: as long as the phone is unsure. */
const pieceFor = (p: Point): number => Math.min(20, Math.max(8, p.accuracy ?? 0));
/** Up to here the two ends of a silence are joined by a straight line; beyond it nothing is added and it is told. */
export const JOINED_MS = 120_000;
/** So long the first good point may take before the miles until then are called missing. */
const FINDING_MS = 60_000;
/** A silence of this length is worth a word. */
export const QUIET_MS = 30_000;
const AGREE = 5;

/** Counting begins, or begins again, at an instant: nothing before it is joined to what comes. */
export const begin = (from: number, why: GapReason, sum?: Sum): Count => ({
  meters: sum?.meters ?? 0, missing: sum?.missing ?? 0, gap: sum?.gap ?? null, lastGoodAt: sum?.lastGoodAt ?? null, why, from, last: null, recent: [], odd: [],
});
/** What may be written down: never a place. */
export const sumOf = ({ meters, missing, gap, from, why, lastGoodAt }: Sum): Sum => ({ meters, missing, gap, from, why, lastGoodAt });

const RAD = Math.PI / 180;
export function metersBetween(a: Point, b: Point): number {
  const up = Math.sin(((b.latitude - a.latitude) * RAD) / 2);
  const side = Math.sin(((b.longitude - a.longitude) * RAD) / 2);
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(up * up + Math.cos(a.latitude * RAD) * Math.cos(b.latitude * RAD) * side * side)));
}
const reachable = (a: Point, b: Point, fastest: number): boolean => metersBetween(a, b) <= (fastest * (b.at - a.at)) / 1000;
/** Far enough from where it was a moment ago. */
function moves(recent: readonly Point[], p: Point): boolean {
  const far = Math.max(...recent.map((old) => metersBetween(old, p)));
  const unsure = Math.max(...recent.map((old) => old.accuracy ?? 0));
  if (far < Math.min(MOVED_UNSURE, Math.max(MOVED, 2.5 * unsure))) return false;
  const speeds = recent.flatMap(({ speed }) => speed ?? []);
  return far >= BEYOND_DOUBT || !speeds.length || speeds.reduce((sum, one) => sum + one, 0) / speeds.length >= STANDS;
}

const missed = ({ missing, why }: Sum, ms: number): Pick<Sum, 'missing' | 'gap'> => ({ missing: missing + ms / 1000, gap: why });

/** One more point. `fastest`: what nobody of this kind goes beyond, in meters a second. */
export function add(count: Count, p: Point, fastest: number): Count {
  const { last } = count;
  const good = p.accuracy !== null && p.accuracy >= 0 && p.accuracy <= WORST && Number.isFinite(p.latitude) && Number.isFinite(p.longitude);
  if (!good || p.at <= (last ? count.from : count.from - 1)) return count;
  const here = { from: p.at, lastGoodAt: p.at, odd: [], why: 'signal' as const };
  const silent = p.at - count.from;
  if (!last || silent > JOINED_MS) {
    const most = last ? 0 : count.why === 'finding' ? FINDING_MS : count.why === 'signal' ? QUIET_MS : 0;
    return { ...count, ...here, ...(silent > most ? missed(count, silent) : {}), last: p, recent: [p] };
  }
  const before = count.recent[count.recent.length - 1];
  if (!reachable(before, p, fastest)) {
    const odd = count.odd.length && reachable(count.odd[count.odd.length - 1], p, fastest) ? [...count.odd, p] : [p];
    if (odd.length < AGREE) return { ...count, odd };
    return { ...count, ...here, ...missed(count, silent), last: p, recent: [p] };
  }
  // The point before stays in any case: after a short silence it is the only one to compare with.
  const recent = [...count.recent.filter((old, i) => p.at - old.at <= WITHIN_MS || i === count.recent.length - 1), p];
  // Who stands, stands where the oldest of the last seconds was: a slow drift is followed and not added.
  if (!moves(recent, p)) return { ...count, ...here, recent, last: recent[0].at > last.at ? recent[0] : last };
  const piece = metersBetween(last, p);
  return piece < pieceFor(p) ? { ...count, ...here, recent } : { ...count, ...here, recent, last: p, meters: count.meters + piece };
}
/** The sum as it stands at an instant at which counting ends or pauses: what was silent until then is missing too. */
export function until(sum: Sum, at: number): Sum {
  const silent = at - sum.from;
  const whole = sum.why === 'closed' || sum.why === 'unmeasured';
  return { ...sumOf(sum), ...(silent > (whole ? 0 : QUIET_MS) ? missed(sum, silent) : {}), from: Math.max(at, sum.from) };
}
