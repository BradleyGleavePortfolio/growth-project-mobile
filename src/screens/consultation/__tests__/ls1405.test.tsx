import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import ConsultationFlow from '../ConsultationFlow';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, resetStores, RESULT, seedLocal } from '../../../lib/consultation/__fixtures__/flowHarness';
import { LATER_QUESTIONS, SCREENS } from '../../../lib/consultation/definitions';
import type { Answers } from '../../../lib/consultation/types';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../tutorial/tutorialStore', () => ({ startClientTutorial: () => true }));
jest.setTimeout(900000);

const P = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'];
const NEEDED = (a: Record<string, unknown>) => ['P0', 'G1', 'B1', 'B2', 'B3', 'L1', 'T1', 'T3', 'S1', 'S3', 'N1', 'N2', ...P, 'C1', ...(a.T3 === 'yes' ? ['T3_areas'] : []), ...(a.S3 === 'home_some' ? ['S3b'] : [])];
/** The order of the app people have now (1.0.0). */
const OLD = ['P0', 'G1', 'G2', 'B1', 'B2', 'B3', 'B4', 'L1', 'L2', 'T1', 'T2', 'T3', 'T4', 'S1', 'S2', 'S3', 'S3b', 'N1', 'N2', 'N3', 'N4', 'N5', ...P, 'C1'];
const GROUPS: Record<string, string[]> = { L: ['L1', 'B1'], T: ['T1', 'N4'], S: ['S1', 'S2'], W: ['S3', 'S3b'], N: ['N1', 'N2'], G1: ['G1'], T3: ['T3'], C1: ['C1'] };
type View = Awaited<ReturnType<typeof render>>;

/** As the live server answers: null clears, a missing key stays, no revision on GET, a gap is a 409. */
function server(seed: Answers) {
  const net = { up: true, loseReply: false };
  const db = { answers: { ...seed } as Record<string, unknown>, at: new Date(Date.now() - 60000), done: null as Record<string, unknown> | null };
  const api = makeApi({
    getState: jest.fn(async () => {
      if (!net.up) throw new Error('offline');
      return { version: 'consult-v1', answers: { ...db.answers }, saved_at: db.at.toISOString(), consent_recorded: !!db.answers.P0, completed: !!db.done, completed_at: null, result: db.done ? RESULT : null };
    }) as never,
    save: jest.fn(async ({ answers }: { answers: Record<string, unknown> }) => {
      if (!net.up) throw new Error('offline');
      for (const [k, v] of Object.entries(answers)) { if (v === null) delete db.answers[k]; else db.answers[k] = v; }
      if (db.answers.S3 !== 'home_some') delete db.answers.S3b;
      if (db.answers.T3 !== 'yes') { delete db.answers.T3_areas; delete db.answers.T3_note; }
      for (const k of P) if (db.answers[k] !== 'yes') delete db.answers[`${k}_note`];
      db.at = new Date();
      if (net.loseReply) { net.loseReply = false; throw new Error('reply lost'); }
      return { saved_at: db.at.toISOString(), completed_chapters: [], revision: 1 };
    }) as never,
    complete: jest.fn(async () => {
      if (!net.up) return { kind: 'error', status: null };
      if (NEEDED(db.answers).some((k) => db.answers[k] === undefined)) return { kind: 'conflict', code: 'consultation_incomplete' };
      db.done = { ...db.answers };
      return { kind: 'ok', data: RESULT };
    }) as never,
  });
  return { net, db, api };
}
const open = (api: never) => render(<ConsultationFlow userId="u1" firstName="Maya" coachName="Bradley" api={api} onFinished={jest.fn()} now={() => NOW} autoAdvanceMs={0} prepMinMs={0} />);
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const has = (v: View, id: string) => v.queryByTestId(id);
const press = async (v: View, id: string) => { await fireEvent.press(v.getByTestId(id)); await settle(); };
const page = (v: View) => [...SCREENS.map((s) => s.id), 'SUM', 'MACRO'].find((id) => has(v, `consult-screen-${id}`));
const on = (e: { props: { accessibilityState?: { selected?: boolean; checked?: boolean } } }) => !!(e.props.accessibilityState?.selected || e.props.accessibilityState?.checked);
const opts = (v: View, pageId: string, q: string) => {
  const box = has(v, `consult-part-${q}`);
  const all = box ? within(box).queryAllByTestId(/^consult-(option|chip)-(?!s-big)/) : pageId in { G1: 1, T3: 1, C1: 1 } ? v.queryAllByTestId(/^consult-(option|chip)-(?!s-big)/) : [];
  return all.map((e) => ({ e, value: String(e.props.testID).replace(/^consult-(option|chip)-/, ''), on: on(e as never) }));
};
/** What every question of this page shows now. */
function shown(v: View, id: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (id === 'P') {
    const sel = (t: string) => on(v.getByTestId(t) as never);
    const ticks = P.filter((k) => has(v, `consult-tick-${k}`) && on(v.getByTestId(`consult-tick-${k}`) as never));
    for (const k of P) out[k] = sel('consult-screening-none') ? 'no' : sel('consult-screening-some') ? (ticks.includes(k) ? 'yes' : undefined) : undefined;
    return out;
  }
  for (const q of GROUPS[id] ?? []) { const o = opts(v, id, q); if (!o.length) continue; const s = o.filter((x) => x.on).map((x) => x.value); out[q] = ['S3b', 'N2'].includes(q) ? (s.length ? s.sort() : undefined) : s[0]; }
  if (id === 'T3' && out.T3 === 'yes') { const s = v.queryAllByTestId(/^consult-detail-chip-/).filter((e) => on(e as never)).map((e) => String(e.props.testID).slice(20)); out.T3_areas = s.length ? s.sort() : undefined; }
  return out;
}
const norm = (x: unknown) => JSON.stringify(Array.isArray(x) ? [...x].sort() : x);
function rng(seed: number) { let x = seed * 2654435761 >>> 0; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }

beforeEach(resetStores);

it('random walks over the twelve pages, from nothing and from every place of the older app', async () => {
  const problems: string[] = []; const count = { finished: 0, kills: 0, conts: 0, old: 0 };
  const from = Number(process.env.FROM ?? 1);
  for (let seed = from; seed < from + Number(process.env.WALKS ?? 50); seed += 1) {
    await resetStores();
    const r = rng(seed); for (let i = 0; i < 5; i += 1) r();
    const full = fullAnswers(r() < 0.5 ? { P3: 'yes', P6: 'yes' } : {});
    const cut = r() < 0.35 ? 0 : 1 + Math.floor(r() * (OLD.length - 1));
    const begin: Answers = { P0: full.P0, B2: full.B2, B3: full.B3, B4: full.B4 };
    if (cut) { count.old += 1; for (const k of OLD.slice(0, cut)) if (!(['G2', 'L2', 'T2', 'T4', 'S2', 'N3', 'N4', 'N5'].includes(k) && r() < 0.3)) begin[k] = full[k]; }
    const at = cut ? OLD[cut] : 'G1';
    const where = r();
    const s = server(where < 0.3 ? { P0: full.P0 } : begin);
    if (where < 0.75) await seedLocal(begin, at, { dirty: where < 0.3, editedAt: new Date().toISOString(), synced: { saved_at: s.db.at.toISOString(), revision: 1 } });
    const last: Record<string, unknown> = { ...begin };
    const log: string[] = [`${seed}:${at}`];
    const bad = (m: string) => problems.push(`${m} | ${log.join(' > ')}`);
    let v = await open(s.api as never); await settle();
    const note = () => { const id = page(v); if (id) Object.assign(last, shown(v, id)); };
    /** A page that opens shows what was left there; a yes never becomes a no, nothing chosen is gone, nothing unchosen stands. */
    const same = (why: string) => { const id = page(v); if (!id) return; const now = shown(v, id);
      for (const [k, x] of Object.entries(now)) { if (k === 'C1') continue; const was = P.includes(k) ? (last[k] === 'yes' ? 'yes' : P.some((p) => last[p] === 'yes') || P.some((p) => last[p] !== 'no') ? undefined : 'no') : last[k]; if (norm(x) !== norm(was)) bad(`${why} ${id}: ${k} shows ${norm(x)}, was ${norm(was)}`); } };
    same('opens');
    for (let step = 0; step < 70; step += 1) {
      const x = r();
      if (x < 0.04) { s.net.up = !s.net.up; log.push(s.net.up ? 'net+' : 'net-'); continue; }
      if (x < 0.055) { s.net.loseReply = true; log.push('lose'); continue; }
      if (x < 0.1) { count.kills += 1; note(); await v.unmount(); v = await open(s.api as never); await settle(); log.push('kill'); for (let i = 0; i < 40 && has(v, 'consult-loading'); i += 1) await act(async () => { await new Promise((q) => setTimeout(q, 25)); }); same('after a restart'); continue; }
      if (has(v, 'consult-paused')) { await press(v, 'consult-resume'); log.push('resume'); same('resume'); continue; }
      const id = page(v);
      if (!id) { if (v.queryByTestId(/^consult-problem-(network|unknown|completion_in_progress)$/)) { await press(v, 'consult-back'); log.push('problem'); continue; }
        bad(`somewhere unknown ${JSON.stringify(v.toJSON())?.match(/consult-[a-zA-Z0-9_-]+/g)?.slice(0, 6)}`); break; }
      if (id === 'MACRO') break;
      if (id === 'SUM') {
        const gap = NEEDED(last).filter((k) => !P.includes(k) && last[k] === undefined); if (gap.length) bad(`at the summary without ${gap}`);
        const edit = v.queryAllByTestId(/^summary-edit-/);
        if (r() < 0.15) { await press(v, 'consult-back'); log.push('back'); } else if (r() < 0.25 && edit.length) { const e = edit[Math.floor(r() * edit.length)]; log.push(e.props.testID); await fireEvent.press(e); await settle(); same('edit'); } else { await press(v, 'consult-prepare'); log.push('prepare'); }
        continue;
      }
      const y = r();
      if (y < 0.06 && has(v, 'consult-back')) { note(); await press(v, 'consult-back'); log.push('back'); same('back'); continue; }
      if (y < 0.09 && has(v, 'consult-finish-later')) { note(); await press(v, 'consult-finish-later'); log.push('later'); continue; }
      const cont = has(v, 'consult-continue'); const off = !cont || cont.props.accessibilityState?.disabled === true;
      if (y < (off ? 0.15 : 0.55) && cont) {
        note(); const gap = (GROUPS[id] ?? []).filter((q) => ['L1', 'B1', 'T1', 'S1', 'S3', 'S3b', 'N1', 'N2', 'G1', 'T3'].includes(q) && (q !== 'S3b' || last.S3 === 'home_some') && last[q] === undefined);
        if (id === 'P') { const sh = shown(v, 'P'); const any = Object.values(sh).some(Boolean); if (!any) gap.push('P'); }
        await press(v, 'consult-continue'); log.push(`go${id}`);
        const went = page(v) !== id;
        if (went) count.conts += 1;
        if (went && gap.length) bad(`left ${id} without ${gap}`);
        if (!went && !gap.length && !(id === 'T3' && !last.T3_areas)) bad(`${id} holds a whole page`);
        if (went && id === 'P') for (const k of P) last[k] = last[k] === 'yes' ? 'yes' : 'no';
        if (went) same('next');
        continue;
      }
      if (id === 'P') {
        const some = on(v.getByTestId('consult-screening-some') as never);
        if (some && r() < 0.75) { const k = P[Math.floor(r() * 7)]; await press(v, `consult-tick-${k}`); log.push(`t${k}`); } else { const c = r() < 0.5 ? 'none' : 'some'; await press(v, `consult-screening-${c}`); log.push(c); }
        for (const k of P) last[k] = undefined; note(); continue;
      }
      const qs = (GROUPS[id] ?? []).filter((q) => opts(v, id, q).length);
      if (!qs.length) { if (cont && !off) { await press(v, 'consult-continue'); log.push(`go${id}`); same('next'); } continue; }
      const q = qs[Math.floor(r() * qs.length)]; const list = opts(v, id, q); const pick = list[Math.floor(r() * list.length)];
      const details = id === 'T3' ? v.queryAllByTestId(/^consult-detail-chip-/) : [];
      if (details.length && r() < 0.7) { const d = details[Math.floor(r() * details.length)]; log.push(String(d.props.testID).slice(15)); await fireEvent.press(d); await settle(); note(); continue; }
      log.push(`${q}=${pick.value}`);
      const twice = !['N2', 'S3b'].includes(q) && r() < 0.3;
      await fireEvent.press(pick.e); if (twice && page(v) === id) { const again = opts(v, id, q).find((o) => o.value === pick.value); if (again) await fireEvent.press(again.e); } await settle();
      if (page(v) === id) note(); else { last[q] = pick.value; if (q === 'T3') last.T3_areas = undefined; same('moved on'); }
      if (page(v) === id && !['N2', 'S3b'].includes(q) && last[q] !== pick.value) bad(`${q} shows ${norm(last[q])} after ${pick.value}`);
      if (q === 'S3' && pick.value !== 'home_some') last.S3b = undefined;
    }
    if (s.db.done) {
      count.finished += 1;
      if (last.S3 !== 'home_some') last.S3b = undefined; if (last.T3 !== 'yes') last.T3_areas = undefined;
      for (const k of [...NEEDED(s.db.done), 'S2', 'N4', 'S3b', 'T3_areas', ...LATER_QUESTIONS.map((l) => l.id)]) if (k !== 'P0' && k !== 'C1' && norm(s.db.done[k]) !== norm(last[k])) bad(`plan made with ${k} ${norm(s.db.done[k])}, the person left ${norm(last[k])}`);
    }
    await v.unmount();
  }
  process.stdout.write(`LS1405 ${JSON.stringify({ ...count, problems: problems.length })}\n${problems.slice(0, 12).join('\n')}\n`);
  expect(problems.length).toBe(0);
  expect(count.finished).toBeGreaterThan(5);
});
