/** Rows of points for the tests, the same at every run: made-up ways on open sea, and how a phone trembles around them. */
import type { Point } from '../count';

export const T0 = 1_800_000_000_000;
const [LAT, LON] = [45, -30];
const LAT_M = 1 / 111_194.93;
const LON_M = LAT_M / Math.cos((LAT * Math.PI) / 180);

/** A point `x` meters east and `y` meters north, `s` seconds after the start. */
export const at = (s: number, x: number, y = 0, accuracy: number | null = 5): Point =>
  ({ latitude: LAT + y * LAT_M, longitude: LON + x * LON_M, accuracy, speed: null, at: T0 + s * 1000 });

/** The same numbers every time (mulberry32). */
function dice(seed: number) {
  let n = seed;
  const one = () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - one())) * Math.cos(2 * Math.PI * one());
}
/** How a real phone is off: not anew at every second, but slowly wandering (half a minute), `off` meters to each side. */
export function trembling(points: readonly Point[], off: number, seed = 7): Point[] {
  const next = dice(seed);
  let [x, y] = [next() * off, next() * off];
  return points.map((p, i) => {
    const keep = i ? Math.exp(-(p.at - points[i - 1].at) / 30_000) : 1;
    const fresh = off * Math.sqrt(1 - keep * keep);
    [x, y] = [x * keep + next() * fresh, y * keep + next() * fresh];
    return { ...p, latitude: p.latitude + y * LAT_M, longitude: p.longitude + x * LON_M };
  });
}
/** Straight on, one point a second. */
export const straight = (seconds: number, speed: number, from = 0, x0 = 0, accuracy = 5): Point[] =>
  Array.from({ length: seconds + 1 }, (_, i) => ({ ...at(from + i, x0 + i * speed, 0, accuracy), speed }));
/** Round after round on a 400 m track. */
export function track(seconds: number, speed: number, accuracy = 5): Point[] {
  const r = 36.5;
  const line = (400 - 2 * Math.PI * r) / 2;
  return Array.from({ length: seconds + 1 }, (_, i) => {
    const d = (i * speed) % 400;
    if (d < line) return at(i, d, 0, accuracy);
    if (d < 200) return at(i, line + r * Math.sin((d - line) / r), r - r * Math.cos((d - line) / r), accuracy);
    if (d < 200 + line) return at(i, line - (d - 200), 2 * r, accuracy);
    return at(i, -r * Math.sin((d - 200 - line) / r), r + r * Math.cos((d - 200 - line) / r), accuracy);
  });
}
