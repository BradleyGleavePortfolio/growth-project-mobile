/** LO round 2 attack, never merged: whole days of the server's own function, drawn and laid out by the phone's own engine. */
import React from 'react';
import { Dimensions, View } from 'react-native';
import { cleanup, render } from '@testing-library/react-native';

import { jan, lies, one, asks, LINK } from '../../../../testSupport/coachDay';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { make } from '../../../../testSupport/zzFuzz';
import { DayPage } from '../DayPage';
import { dayOf } from '../calendarDay';
import { place } from '../calendarWeek';

jest.setTimeout(900_000);
afterEach(async () => { await cleanup(); });
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join('')).replace(/\u00A0/g, ' ');
const under = (p: Placed) => p.y + p.height;
const styleOf = (p: Placed) => Object.assign({}, ...[p.part.props.style].flat(9)) as { height?: number };
const inside = (p: Part, x: Part | string): boolean => (p.children ?? []).some((c) => c === x || (typeof c !== 'string' && inside(c, x)));
type Day = { what: string; answer: Parameters<typeof dayOf>[0]; day: Date; now: Date };

/** A day of 45 minute calls with a quarter of an hour kept free after each, and one with half an hour. */
const calls = (gap: number, first: number, from = 540, to = 1020) => {
  const hm = (m: number) => `14 ${Math.floor(m / 60)}:${m % 60}`;
  const sessions = []; const pieces: string[] = [];
  let at = first; let i = 0; if (first > from) pieces.push(`open ${hm(from).slice(3)} ${hm(first).slice(3)}`);
  for (; at + 45 <= to; at += 45 + gap, i += 1) {
    sessions.push(one(['Ana', 'Maya', 'Christopher', 'Jordan', 'Wilhelmina', 'Gus', 'Ivy', 'Leo', 'Kim', 'Tara', 'Omar'][i], 'Check-in call', hm(at), hm(at + 45), i % 4 === 2 ? asks('15 9:00') : i % 2 ? LINK : {}));
    pieces.push(`break ${hm(at + 45).slice(3)} ${hm(Math.min(to, at + 45 + gap)).slice(3)}`);
  }
  return { timezone: 'UTC', sessions, stretches: lies(14, [`outside 0:00 ${hm(from).slice(3)}`, ...pieces.filter((p) => p.split(' ')[1] !== p.split(' ')[2]), `outside ${hm(to).slice(3)} 24:00`].join(', ')) };
};
const DAYS: Day[] = [
  ...[15, 30, 20, 40].flatMap((gap) => [540, 550, 560, 570, 580, 590].map((first) => ({ what: `calls of 45, ${gap} between, from ${first}`, answer: calls(gap, first), day: jan('14'), now: jan('13 9:41') }))),
  // Every kind of field with its upper edge at every fifth minute before an hour.
  ...[5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].flatMap((m) => ['open', 'break', 'outside', 'off', 'off=The school play of my son and then the dentist'].map((kind) => {
    const [k, note] = kind.split('=');
    return { what: `${kind} from 10:${m}`, day: jan('14'), now: jan('13 9:41'), answer: { timezone: 'UTC', sessions: [one('Ana', 'Call', '14 9:00', `14 10:${m}`)], stretches: lies(14, `${k} 10:${m} 13:20${note ? `=${note}` : ''}, open 13:20 17:00`) } };
  })),
  // The same under the line of now.
  ...[5, 20, 35, 50, 57].flatMap((m) => ['open', 'off=Dentist', 'break'].map((kind) => { const [k, note] = kind.split('=');
    return { what: `${kind} with now at 11:${m}`, day: jan('14'), now: jan(`14 11:${m}`), answer: { timezone: 'UTC', sessions: [], stretches: lies(14, `open 9:00 9:45, ${k} 9:45 14:00${note ? `=${note}` : ''}, open 14:00 17:00`) } }; })),
  // The Friday.
  ...['9:00', '12:10', '12:40', '13:30'].map((t) => ({ what: `the Friday at ${t}`, day: jan('15'), now: jan(`15 ${t}`), answer: { timezone: 'UTC', sessions: [], stretches: [{ kind: 'time_off', start_at: jan('14').toISOString(), end_at: jan('15 13:00').toISOString(), note: 'Trip' }, ...lies(15, 'open 13:00 17:00, outside 17:00 24:00')] } })),
  ...Array.from({ length: 40 }, (_, n) => { const w = make(n * 104729 + 5, 'UTC', [2027, 0, 11]); return { what: w.story, answer: w.answer, day: new Date(2027, 0, 11 + (n % 5)), now: n % 2 ? new Date(2027, 0, 11 + (n % 5), 8 + (n % 9), (n * 17) % 60) : new Date(2027, 0, 10) }; }),
];

it.each([320, 375, 390].flatMap((w) => [1, 1.3, 2].map((s) => [w, s] as const)))('%i wide, text at %d: no line of an hour lies on a word of the ground, and no word on another', async (width, scale) => {
  const size = { width, height: 700, scale: 3, fontScale: scale };
  Dimensions.set({ window: size, screen: size });
  const bad: string[] = []; let [words, lines] = [0, 0]; const kinds = new Set<string>();
  for (const { what, answer, day, now } of DAYS) {
    const d = dayOf(answer, place(answer.sessions, now), day, now);
    if (!d.hours) continue;
    const view = await render(<View style={{ paddingHorizontal: 24 }}><DayPage d={d} now={now} out={null} nameOf={(s) => String(s.client_name)} acts={(p) => ({ label: '', testID: `calendar-row-${p.s.id}`, onPress: () => undefined })} show={() => undefined} /></View>);
    const parts = onPhone([view.toJSON() as unknown as Part], size);
    const grid = parts.find((p) => p.part.props.testID === 'calendar-grid')!;
    const held = parts.filter((p) => inside(grid.part, p.part));
    const rules = held.filter((p) => p.part.type === 'View' && !p.part.props.testID && styleOf(p).height === 1);
    const cards = held.filter((p) => /^calendar-(card|row)/.test(String(p.part.props.testID)));
    // A block is one child of the grid, with its words: only what stands on the ground is asked here.
    const holders = (grid.part.children ?? []).filter((c): c is Part => typeof c !== 'string' && cards.some((x) => c === x.part || inside(c, x.part)));
    const texts = held.filter((p) => p.part.type === 'Text' && said(p.part).trim() && !holders.some((c) => inside(c, p.part)));
    const ground = texts.filter((t) => t.x > 48); // the hours stand left of it
    words += ground.length; lines += rules.length;
    const now2 = held.find((p) => p.part.props.testID === 'calendar-now');
    for (const t of ground) {
      if (now2 && inside(now2.part, t.part)) continue;
      kinds.add(said(t.part).split(' ')[0]);
      for (const l of rules) if (under(l) > t.y && l.y < under(t)) bad.push(`${what}: "${said(t.part)}" ${t.y} to ${under(t)} line ${l.y}`);
      for (const c of cards.filter((x) => String(x.part.props.testID).startsWith('calendar-card'))) if (t.y < under(c) - 0.5 && under(t) > c.y + 0.5 && t.x < c.x + c.width && t.x + t.width > c.x) bad.push(`${what}: "${said(t.part)}" ${t.y} to ${under(t)} under a block ${c.y} to ${under(c)}`);
    }
    await view.unmount();
  }
  // eslint-disable-next-line no-console
  console.log(`ZZPHONE ${width} ${scale} days ${DAYS.length} words ${words} lines ${lines} kinds ${[...kinds].join(' ')} bad ${bad.length} ${JSON.stringify(bad.slice(0, 5))}`);
  expect([words > 150, lines > 500, bad.length, bad.slice(0, 6)]).toEqual([true, true, 0, []]);
});
