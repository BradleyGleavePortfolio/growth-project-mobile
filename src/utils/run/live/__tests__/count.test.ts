/** LIVE-RUN: how far somebody went, from fixed rows of points. */
import { add, begin, sumOf, until, type Count, type Point } from '../count';
import { T0, at, straight, track, trembling } from '../__fixtures__/ways';

const RUN = 8;
const WALK = 4;
const count = (points: readonly Point[], fastest = RUN, from: Count = begin(T0, 'finding')) => points.reduce((c, p) => add(c, p, fastest), from);
/** How far off, in parts of the truth. */
const off = (meters: number, truth: number) => Math.abs(meters - truth) / truth;

describe('a run, a walk and a phone on a table', () => {
  it('a run of 60 minutes is within 3 percent, with the trembling of a real phone', () => {
    const c = count(trembling(straight(3600, 2.8, 0, 0, 8), 3));
    expect(off(c.meters, 10_080)).toBeLessThan(0.03);
    expect(c.missing).toBe(0);
  });
  it('rounds on a track are within 3 percent', () => {
    expect(off(count(trembling(track(1200, 3.2, 8), 3)).meters, 3840)).toBeLessThan(0.03);
  });
  it('a walk is counted, a slow one too', () => {
    expect(off(count(trembling(straight(1800, 1.3, 0, 0, 8), 2), WALK).meters, 2340)).toBeLessThan(0.03);
    expect(off(count(trembling(straight(1800, 0.9, 0, 0, 8), 2), WALK).meters, 1620)).toBeLessThan(0.03);
  });
  it.each([[5, 2], [10, 5], [20, 8]])('a phone on a table stays at 0 for an hour (unsure by %i m)', (unsure, trembles) => {
    for (const seed of [1, 2, 3]) expect(count(trembling(straight(3600, 0, 0, 0, unsure), trembles, seed)).meters).toBe(0);
  });
  it('five minutes at a red light add under 20 m, and the run goes on after them', () => {
    const way = [...straight(300, 3), ...straight(300, 0, 301, 900), ...straight(300, 3, 602, 900)];
    expect(Math.abs(count(trembling(way, 2)).meters - 1800)).toBeLessThan(40);
  });
  it('a phone that never says a speed still counts', () => {
    const mute = straight(1200, 2.8).map((p) => ({ ...p, speed: 0 }));
    expect(off(count(mute).meters, 3360)).toBeLessThan(0.03);
  });
  it('a bundle every 15 seconds says the same as a point every second', () => {
    expect(off(count(straight(1800, 2.8).filter((_, i) => i % 15 === 0)).meters, 5040)).toBeLessThan(0.02);
  });
});

describe('points that say nothing', () => {
  it('a point off by more than 30 m, or without a word on it, is no first good point', () => {
    const c = count([at(1, 0, 0, 31), at(2, 0, 0, null), at(3, 0, 0, -1)]);
    expect(c).toEqual(begin(T0, 'finding'));
  });
  it('a point from before the start, and one that came late, are left out', () => {
    const c = count([at(-300, 5000), ...straight(60, 3)]);
    expect(off(c.meters, 180)).toBeLessThan(0.05);
    expect(add(c, at(20, 900), RUN)).toBe(c);
  });
  it('one jump is left out', () => {
    const way = straight(600, 3);
    way[300] = at(300, 900, 400);
    expect(off(count(way).meters, 1800)).toBeLessThan(0.02);
  });
  it('when the first place was wrong, the points that agree win and the jump to them is not added', () => {
    const c = count([at(0, -5000), ...straight(600, 3, 1)]);
    expect(off(c.meters, 1800)).toBeLessThan(0.02);
  });
  it('a car by mistake adds nothing, a bike ride does', () => {
    const drive = straight(600, 15);
    expect(count(drive).meters).toBe(0);
    expect(off(count(drive, 25).meters, 9000)).toBeLessThan(0.02);
  });
});

describe('silence', () => {
  const tunnel = (seconds: number) => [...straight(600, 3), ...straight(600, 3, 600 + seconds, 1800 + 3 * seconds)];
  it('a short tunnel is joined by a straight line', () => {
    const c = count(tunnel(60));
    expect(off(c.meters, 3780)).toBeLessThan(0.02);
    expect(c.missing).toBe(0);
  });
  it('a long tunnel adds nothing and its seconds are told', () => {
    const c = count(tunnel(240));
    expect(off(c.meters, 3600)).toBeLessThan(0.02);
    expect(c).toMatchObject({ missing: 240, gap: 'signal' });
  });
  it('the first good point after two minutes: no miles are made up, and the two minutes are told', () => {
    const c = count(straight(600, 3, 120));
    expect(off(c.meters, 1800)).toBeLessThan(0.02);
    expect(c).toMatchObject({ missing: 120, gap: 'finding' });
    expect(count(straight(600, 3, 20)).missing).toBe(0);
  });
  it('after the app was closed the sum goes on, nothing is joined, and the time is told', () => {
    const saved = sumOf(count(straight(300, 3)));
    const c = count(straight(300, 3, 360, 5000), RUN, begin(saved.from, 'closed', saved));
    expect(off(c.meters, 1800)).toBeLessThan(0.02);
    expect(c).toMatchObject({ missing: 60, gap: 'closed' });
  });
  it('a silence before Stop is missing, the seconds after the last point are not', () => {
    const c = count(straight(300, 3));
    expect(until(c, T0 + 310_000).missing).toBe(0);
    expect(until(c, T0 + 400_000).missing).toBe(100);
  });
});

it('what may be written down holds no place', () => {
  expect(Object.keys(sumOf(count(straight(60, 3)))).sort()).toEqual(['from', 'gap', 'lastGoodAt', 'meters', 'missing', 'why']);
});
