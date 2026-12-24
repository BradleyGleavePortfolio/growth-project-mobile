import { jan, lies, NOW, one } from '../../../../testSupport/coachDay';
import { dayOf, layDay } from '../ls2head';
import { place } from '../calendarWeek';

const day = (line: string, on = '15', sessions: any[] = [], before: any[] = []) => dayOf({ sessions, stretches: [...before, ...lies(+on, line)] as any, timezone: 'UTC', full_days: [], from: jan('11').toISOString(), to: jan('18').toISOString() }, place(sessions, NOW), jan(on), NOW);
const see = (d: ReturnType<typeof dayOf>, w = 342, k = 1) => { const l = layDay(d, w, k); return { facts: d.facts.join(', ').replace(/\u00A0/g, ' '), off: d.off, hours: d.hours && d.hours.map((h) => h / 60).join(' to '), words: l.fields.map((f) => f.words.join(' | ').replace(/\u00A0/g, ' ')), lines: l.hours.map((h) => h.line?.[0] ?? '-').join('') }; };
const PROBES: [string, () => object][] = [
  ['P1 hours 9-12 and 13-17, off 0:00-12:00', () => see(day('off 0:00 12:00=Trip, outside 12:00 13:00, open 13:00 17:00, outside 17:00 24:00'))],
  ['P2 the same, the day before off too', () => see(day('outside 12:00 13:00, open 13:00 17:00, outside 17:00 24:00', '15', [], [{ kind: 'time_off', start_at: jan('14').toISOString(), end_at: jan('15 12:00').toISOString(), note: 'Trip' }]))],
  ['P3 the same, off entered as 9:00-12:00', () => see(day('outside 0:00 9:00, off 9:00 12:00=Trip, outside 12:00 13:00, open 13:00 17:00, outside 17:00 24:00'))],
  ['P4 off from 13:00 to midnight', () => see(day('outside 0:00 9:00, open 9:00 13:00, off 13:00 24:00=Trip'))],
  ['P5 off to 12:01', () => see(day('off 0:00 12:01=Trip, open 12:01 17:00, outside 17:00 24:00'))],
  ['P6 off to 23:30', () => see(day('off 0:00 23:30=Trip, outside 23:30 24:00'))],
  ['P7 the day before has hours until midnight', () => see(day('off 0:00 24:00=Trip', '15', [], lies(14, 'open 9:00 24:00')))],
  ['P8 a note on two lines from 10:20', () => see(day('open 9:00 10:20, off 10:20 13:00=Doctor and then the school play of my son, open 13:00 17:00'), 272, 1)],
  ['P9 the same at 200 percent', () => see(day('open 9:00 10:20, off 10:20 13:00=Doctor and then the school play of my son, open 13:00 17:00'), 272, 2)],
  ['P10 two whole days off, two notes, a session at the join', () => see(day('off 0:00 9:00=Trip, off 10:00 24:00=Trip', '15', [one('Ana Reyes', 'Call', '15 9:00', '15 10:00')]))],
];
it('probes', () => {
  const lines = PROBES.map(([what, get]) => { let v: string; try { v = JSON.stringify(get()); } catch (e) { v = String(e); } return `LS2P ${what} | ${v}`; });
  process.stdout.write(`${lines.join('\n')}\n`);
  expect(lines.length).toBe(10);
});
