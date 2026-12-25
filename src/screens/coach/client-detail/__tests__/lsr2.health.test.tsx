/** LS lens round 2, throwaway: random walks through the real health panel and sheet against a model of the server. Never merged. */
import React from 'react';
import { writeSync } from 'fs';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as server from '../../../../testSupport/romanAnswers';
import { makeAccessibilitySubscription } from '../../../client/wearables/testSupport/accessibilityMocks';
import { WearableInsightPanel } from '../WearableInsightPanel';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) } }));
jest.setTimeout(1_200_000);
const say = (l: string) => writeSync(1, `\n##[error]LSR2 health ${l}\n`);
const MAYBE = 'This may have been sent already. Look in your messages with Jordan before you send it again.';
const NEW_VERSION = 'Roman wrote a new version since this page was opened. Read it before you send it.';
const insight = (draft: string) => ({ data: { observation: 'o', hypothesis: 'h', suggested_action: 'a', suggested_message_draft: draft, confidence_level: 'fairly_sure', source_metrics: ['SLEEP_DEEP_MIN'] } });
const ok = { data: { status: 'ok', draft_id: '11111111-1111-4111-8111-111111111111', materialised_at: '2026-12-24T10:00:00Z' } };
type View = Awaited<ReturnType<typeof render>>;
let qc: QueryClient;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const press = async (v: View, id: string) => { await act(async () => { fireEvent.press(v.getByTestId(id)); }); await tick(); };
const box = (v: View) => v.getByTestId('coach-insight-draft-input').props.value;
const off = (v: View, id: string) => v.getByTestId(id).props.accessibilityState.disabled;
const line = (v: View) => v.queryByTestId('coach-insight-sheet-error')?.props.children ?? null;
const shut = async (v: View) => { await act(async () => { fireEvent.press(v.getByLabelText('Dismiss the review sheet')); }); await tick(); };
const type = (v: View, w: string) => act(async () => { fireEvent.changeText(v.getByTestId('coach-insight-draft-input'), w); });
const page = (id = 'c1', bucket: 'SLEEP_RECOVERY' | 'HEALTH_FITNESS' = 'SLEEP_RECOVERY') => <QueryClientProvider client={qc}><WearableInsightPanel side="coach" bucket={bucket} clientId={id} clientFirstName="Jordan" /></QueryClientProvider>;

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue(makeAccessibilitySubscription());
  qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  mockGet.mockReset(); mockPost.mockReset();
});
afterEach(() => { qc.clear(); jest.restoreAllMocks(); });

const mount = async (roman = 'R1') => {
  mockGet.mockResolvedValue(insight(roman)); mockPost.mockResolvedValue(ok);
  const v = await render(page());
  await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
  await press(v, 'coach-insight-panel'); await press(v, 'coach-insight-review-cta');
  return v;
};

it('random walks: one call each tap, nothing after a lost answer, the words and the line are there again', async () => {
  let seed = 20261225; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const bad: string[] = []; const noLine: string[] = []; let steps = 0; let losts = 0; let reopened = 0; let wentAfterLost = 0;
  for (let w = 0; w < 350; w += 1) {
    qc.clear(); mockGet.mockReset(); mockPost.mockReset();
    let roman = 1; let phone = 1; let posts = 0; let delivered: string[] = []; let went = false;
    let kept: { roman: string; text: string } | null = null; let inSheetLost = false; let next = 'ok';
    mockGet.mockImplementation(async () => { phone = roman; return insight(`R${roman}`); });
    mockPost.mockImplementation(async (_u: string, b: { action: string; draft_body: string }) => {
      posts += 1;
      const e = next;
      if (e === 'before') throw server.noAnswer();
      if (e === '429') throw server.tooMany();
      if (e === '403') throw server.blockedPair();
      if (e === '500') throw server.materialiseFailed();
      if (b.action === 'approve' && b.draft_body !== `R${roman}`) throw e === 'after' ? server.noAnswer() : server.suggestionChanged();
      if (b.action !== 'dismiss') delivered.push(b.draft_body);
      if (e === 'after') throw server.noAnswer('ECONNABORTED');
      return ok;
    });
    const trail: string[] = [];
    const v = await render(page()); await tick(); await tick();
    await press(v, 'coach-insight-panel'); await press(v, 'coach-insight-review-cta');
    const wrong = (m: string) => bad.push(`${m} :: ${trail.join(' ')}`);
    for (let i = 0; i < 9 && !went; i += 1) {
      steps += 1;
      const open = !!v.queryByTestId('coach-insight-sheet');
      if (!open) {
        if (rnd(4) === 0) { roman += 1; trail.push('new'); if (rnd(2)) { await act(async () => { await qc.refetchQueries(); }); await tick(); trail.push('read'); } }
        if (!v.queryByTestId('coach-insight-review-cta')) { if (v.queryByTestId('coach-insight-panel')) await press(v, 'coach-insight-panel'); else break; }
        await press(v, 'coach-insight-review-cta'); trail.push('open'); inSheetLost = false; reopened += kept ? 1 : 0;
        const same = kept && kept.roman === `R${phone}`;
        if (box(v) !== (same ? kept!.text : `R${phone}`)) wrong(`box ${box(v)} not ${same ? kept!.text : `R${phone}`}`);
        if (line(v) !== (same ? MAYBE : null)) wrong(`line ${line(v)}`);
        continue;
      }
      const act1 = ['type', 'type', 'approve', 'approve', 'edit', 'edit', 'retry', 'close', 'roman', 'double', 'dismiss'][rnd(11)];
      next = ['ok', 'before', 'after', 'before', 'after', '429', '403', '500'][rnd(8)];
      const before = posts; const text = box(v); const l = line(v); const romanSeen = `R${phone}`;
      if (act1 === 'type' || act1 === 'roman') { const t = act1 === 'roman' ? romanSeen : `own${w}.${i}`; await type(v, t); trail.push(`type:${t}`); if (inSheetLost && box(v) !== text) wrong('a letter after a lost answer'); continue; }
      if (act1 === 'close') { await shut(v); trail.push('close'); if (v.queryByTestId('coach-insight-sheet')) wrong('does not close'); continue; }
      const id = { approve: 'coach-insight-approve', edit: 'coach-insight-edit-send', retry: 'coach-insight-sheet-retry', double: text === romanSeen ? 'coach-insight-approve' : 'coach-insight-edit-send', dismiss: 'coach-insight-dismiss' }[act1] as string;
      const b = v.queryByTestId(id); if (!b) continue;
      const gone = delivered.length;
      trail.push(`${act1}:${next}`);
      await act(async () => { fireEvent.press(b); if (act1 === 'double') fireEvent.press(b); }); await tick(); await tick(); await tick();
      const made = posts - before;
      if (made > 1) wrong(`${made} calls for one tap`);
      const last = mockPost.mock.calls[mockPost.mock.calls.length - 1]?.[1] as { action: string; draft_body: string } | undefined;
      if (made && last!.action !== 'dismiss') {
        if (inSheetLost) wrong('a send after a lost answer in the same sheet');
        if (act1 !== 'retry' && last!.draft_body !== text) wrong(`sent ${last!.draft_body} with ${text} in the box`);
        if (delivered.length > gone && gone > 0) { wentAfterLost += 1; if (l === null || ![MAYBE, NEW_VERSION].includes(l)) noLine.push(`${l} :: ${trail.join(' ')}`); }
        const unknown = ['before', 'after', '500'].includes(next);
        if (unknown) {
          losts += 1; inSheetLost = true; kept = { roman: romanSeen, text: last!.draft_body };
          if (line(v) !== MAYBE || v.queryByTestId('coach-insight-sheet-retry') || !off(v, 'coach-insight-approve') || !off(v, 'coach-insight-edit-send') || box(v) !== text) wrong(`after a lost answer: ${line(v)} box ${box(v)}`);
        } else if (next === 'ok' && !v.queryByTestId('coach-insight-sheet')) went = true;
      } else if (made && next === 'ok') { trail.push('dismissed'); inSheetLost = false; }
    }
    await v.unmount();
  }
  say(`walks 350, steps ${steps}, lost ${losts}, opened again after one ${reopened}, a second one went ${wentAfterLost}, wrong ${bad.length}, second one without a line ${noLine.length}`);
  bad.slice(0, 10).forEach((b) => say(b)); [...new Set(noLine)].slice(0, 6).forEach((b) => say(`no line: ${b}`));
  expect(bad).toEqual([]);
});

it('INFO a new version arrives by itself while the sheet stands open with the kept words: what becomes of the line', async () => {
  const v = await mount();
  await type(v, 'own'); mockPost.mockRejectedValueOnce(server.noAnswer()); await press(v, 'coach-insight-edit-send'); await shut(v); await press(v, 'coach-insight-review-cta');
  const a = [box(v), line(v)];
  mockGet.mockResolvedValue(insight('R2')); await act(async () => { await qc.refetchQueries(); }); await tick();
  say(`open with kept words ${JSON.stringify(a)}, then a new version ${JSON.stringify([box(v), line(v), off(v, 'coach-insight-edit-send')])}`);
  await shut(v); await press(v, 'coach-insight-review-cta');
  say(`opened again ${JSON.stringify([box(v), line(v)])}`);
});

it('closed while it reads, opened again while it still reads, sent again: no message goes twice and the new text comes', async () => {
  const v = await mount('R1');
  mockPost.mockRejectedValueOnce(server.suggestionChanged());
  const reads: ((r: unknown) => void)[] = [];
  mockGet.mockImplementation(() => new Promise((r) => { reads.push(r); }));
  await press(v, 'coach-insight-approve');
  await shut(v); expect(v.queryByTestId('coach-insight-sheet')).toBeNull();
  await press(v, 'coach-insight-review-cta');
  expect([box(v), line(v)]).toEqual(['R1', null]);
  mockPost.mockRejectedValueOnce(server.suggestionChanged());
  await press(v, 'coach-insight-approve');
  await act(async () => { reads.forEach((r) => r(insight('R2'))); }); await tick(); await tick();
  await waitFor(() => expect(box(v)).toBe('R2'));
  expect([line(v), mockPost.mock.calls.length, off(v, 'coach-insight-approve')]).toEqual([NEW_VERSION, 2, false]);
});

it('closed while it reads and the read fails: the card says so, Retry brings it back, no sheet opens by itself, and the kept words of a lost send are still there', async () => {
  const v = await mount('R1');
  await type(v, 'own'); mockPost.mockRejectedValueOnce(server.noAnswer()); await press(v, 'coach-insight-edit-send'); await shut(v);
  await press(v, 'coach-insight-review-cta'); await type(v, 'R1');
  mockPost.mockRejectedValueOnce(server.suggestionChanged()); mockGet.mockReset().mockRejectedValue(server.noAnswer());
  await act(async () => { fireEvent.press(v.getByTestId('coach-insight-approve')); });
  await waitFor(() => expect(mockGet).toHaveBeenCalled());
  await shut(v);
  await waitFor(() => expect(v.getByTestId('coach-insight-error')).toBeTruthy());
  mockGet.mockReset().mockResolvedValue(insight('R1')); await press(v, 'coach-insight-retry');
  await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
  expect(v.queryByTestId('coach-insight-sheet')).toBeNull();
  await press(v, 'coach-insight-review-cta');
  expect([box(v), line(v)]).toEqual(['own', MAYBE]);
});

it('a letter that arrives in the moment of the tap: what is kept is what was sent', async () => {
  const v = await mount('R1'); await type(v, 'sent words');
  let no!: (e: unknown) => void; mockPost.mockReturnValueOnce(new Promise((_r, j) => { no = j; }));
  const change = v.getByTestId('coach-insight-draft-input').props.onChangeText as (t: string) => void;
  await act(async () => { fireEvent.press(v.getByTestId('coach-insight-edit-send')); change('sent words and more'); });
  await act(async () => { no(server.noAnswer()); }); await tick();
  await shut(v); await press(v, 'coach-insight-review-cta');
  expect([box(v), line(v), mockPost.mock.calls[0][1].draft_body]).toEqual(['sent words', MAYBE, 'sent words']);
});

it('the other tab of the same client never gets the words', async () => {
  const v = await mount('R1'); await type(v, 'own'); mockPost.mockRejectedValueOnce(server.noAnswer()); await press(v, 'coach-insight-edit-send'); await shut(v); await v.unmount();
  const o = await render(page('c1', 'HEALTH_FITNESS')); await tick(); await tick();
  await press(o, 'coach-insight-panel'); await press(o, 'coach-insight-review-cta');
  expect([box(o), line(o)]).toEqual(['R1', null]);
});
