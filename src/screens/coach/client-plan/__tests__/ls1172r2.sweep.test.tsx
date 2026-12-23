/** LS lens, round 2: every width from 320 to 430 and every text size, on the phone's own layout engine. */
import React from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import StepperField from '../../../../components/coach/workout-builder/StepperField';
import { layout, lightTokens, schemeCard, spacing } from '../../../../theme/tokens';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import PlanExercisePage from '../PlanExercisePage';
import { changeRow, openDraft, type PlanDraft } from '../planDraft';
import type { PlanDay } from '../planTypes';

jest.setTimeout(900000);
const ROW = { order: 1, exercise_external_id: 'squat', sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false };
const dayOf = (...exercises: object[]) => openDraft({ id: 'd', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, exercises, removed: [] } as unknown as PlanDay);
const many = (n: number, more: (i: number) => object = () => ({})) => dayOf(...Array.from({ length: n }, (_, i) => ({ ...ROW, order: i + 1, exercise_external_id: `x${i}`, ...more(i) })));

function known(part: Part): Part {
  const { marginStart, ...style } = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, any>;
  if (marginStart != null) style.marginLeft = marginStart;
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const within = (part: Part, id: string): Part | undefined => (part.props.testID === id ? part
  : (part.children ?? []).reduce<Part | undefined>((hit, c) => hit ?? (typeof c === 'string' ? undefined : within(c, id)), undefined));
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const nameOf = ({ part }: Placed) => String(part.props.accessibilityLabel ?? said(part).replace(/[\ue000-\uf8ff]/g, ''));
const right = (p: Placed) => p.x + p.width;
const end = (p: Placed) => p.y + p.height;

/** How wide each word is, alone, in the type of its text. */
const wordMemo = new Map<string, number>();
function wordWidths(texts: Part[], fontScale: number): Map<Part, { word: string; width: number }[]> {
  const LETTERS = ['fontFamily', 'fontSize', 'letterSpacing', 'fontVariant', 'textTransform', 'lineHeight', 'fontWeight'];
  const jobs: { key: string; part: Part }[] = [];
  const out = new Map<Part, { word: string; width: number }[]>();
  const keyOf = (t: Part, word: string) => {
    const s = (StyleSheet.flatten(t.props.style as object) ?? {}) as Record<string, any>;
    const own = Object.fromEntries(LETTERS.filter((l) => s[l] != null).map((l) => [l, s[l]]));
    return { own, key: JSON.stringify([own, t.props.maxFontSizeMultiplier ?? 0, fontScale, word]) };
  };
  for (const t of texts) for (const word of said(t).split(/\s+/).filter(Boolean)) {
    const { own, key } = keyOf(t, word);
    if (!wordMemo.has(key)) { wordMemo.set(key, -1); jobs.push({ key, part: { type: 'Text', props: { style: { ...own, alignSelf: 'flex-start' }, maxFontSizeMultiplier: t.props.maxFontSizeMultiplier }, children: [word] } }); }
  }
  if (jobs.length) onPhone(jobs.map((j) => j.part), { width: 9000, height: 9000, fontScale }).slice(1).forEach((p, i) => wordMemo.set(jobs[i].key, p.width));
  for (const t of texts) out.set(t, said(t).split(/\s+/).filter(Boolean).map((word) => ({ word, width: wordMemo.get(keyOf(t, word).key)! })));
  return out;
}

const WIDTHS = Array.from({ length: 56 }, (_, i) => 320 + 2 * i);
const SIZES = [0.82, 0.88, 0.94, 1, 1.06, 1.12, 1.15, 1.2, 1.24, 1.3, 1.35, 1.5, 1.6, 1.79, 2, 2.14, 2.35, 2.64, 3.12];
const linesOf = (all: Placed[]) => all.flatMap((minus, i) => (/^Decrease /.test(nameOf(minus)) && minus.part.props.accessibilityRole === 'button'
  ? [{ label: all.slice(0, i).reverse().find((p) => p.part.type === 'Text')!, minus, plus: all.slice(i).find((p) => /^Increase /.test(nameOf(p)))!, value: all.slice(i).find((p) => /TextInput/.test(p.part.type) || (p.part.type === 'Text' && nameOf(p) !== '' && /,/.test(nameOf(p))))! }] : []));

/** What is wrong with this drawing, by kind. */
function faults(all: Placed[], width: number, fontScale: number, room: number): string[] {
  const wrong: string[] = [];
  const texts = all.filter((p) => p.part.type === 'Text' && said(p.part).trim());
  const words = wordWidths(texts.map((t) => t.part), fontScale);
  for (const t of texts) {
    const s = (StyleSheet.flatten(t.part.props.style as object) ?? {}) as Record<string, any>;
    if (/^(ionicons|anticon)/i.test(String(s.fontFamily))) continue;
    const inner = t.width - 2 * (s.paddingHorizontal ?? s.padding ?? 0);
    for (const w of words.get(t.part)!) if (w.width > inner + 1.01) wrong.push(`word broken: "${w.word}" of "${said(t.part)}"`);
  }
  for (const p of all) if (p.part.type !== 'Phone' && !(p.x === 0 && p.y < -100) && p.width > 0 && (right(p) > width + 0.5 || p.x < -0.5) && (p.part.type === 'Text' || p.part.props.accessibilityRole === 'button')) wrong.push(`over the edge: "${nameOf(p)}"`);
  const lines = linesOf(all);
  for (const l of lines) {
    if (Math.abs(l.minus.y - l.plus.y) > 0.4 || l.minus.width !== 44 || l.plus.width !== 44) wrong.push(`torn group: ${nameOf(l.label)}`);
    if (Math.round(right(l.plus) - l.minus.x) !== 164) wrong.push(`group not 164 wide: ${nameOf(l.label)} ${right(l.plus) - l.minus.x}`);
    if (right(l.label) > l.minus.x + 0.4 && end(l.label) > l.minus.y + 0.4) wrong.push(`label under its buttons: ${nameOf(l.label)}`);
    const high = l.label.height / (26 * fontScale);
    if (high > 1.05 && (words.get(l.label.part) ?? []).reduce((a, w) => a + w.width, 0) < room - 8) wrong.push(`label on ${high.toFixed(1)} lines though one has room: ${nameOf(l.label)}`);
  }
  if (new Set(lines.map((l) => Math.round(l.minus.x))).size > 1) wrong.push('minus buttons not under each other');
  const buttons = all.filter((p) => p.part.props.accessibilityRole === 'button');
  buttons.forEach((a, i) => buttons.slice(i + 1).forEach((b) => {
    if (a.x < right(b) - 0.5 && b.x < right(a) - 0.5 && a.y < end(b) - 0.5 && b.y < end(a) - 0.5) wrong.push(`two buttons on each other: ${nameOf(a)}, ${nameOf(b)}`);
  }));
  return wrong;
}
/** "what is wrong": the widths by text size where it is. */
type Table = Record<string, Record<string, number[]>>;
const note = (table: Table, scene: string, wrong: string[], fontScale: number, width: number) => { for (const w of new Set(wrong)) ((table[`${scene} | ${w}`] ??= {})[fontScale] ??= []).push(width); };
const told = (table: Table) => Object.entries(table).map(([what, at]) => `${what} @ ${Object.entries(at).sort((a, b) => Number(a[0]) - Number(b[0])).map(([size, w]) => `${size}: ${Math.min(...w)}-${Math.max(...w)} (${w.length})`).join('; ')}`);

const G = { superset_group_id: 'g' };
const first = (d: PlanDraft, c: object) => changeRow(d, d.rows[0].key, c);
const SCENES: [string, () => PlanDraft, number][] = [
  ['superset, seconds, all changed, 1 of 5', () => first(many(5, (i) => (i < 2 ? { ...G, unit: 'seconds', reps_or_duration_seconds: 45, weight_lbs: 185 } : {})), { weight_lbs: 187.5, sets: 100, reps_or_duration_seconds: 9999, rest_seconds: 9990, notes: 'Pause one second.' }), 0],
  ['reps, 11 of 12', () => many(12), 10],
  ['199 of 200', () => many(200), 198],
  ['the only one', () => many(1), 0],
];
const before = Dimensions.get('window');
afterAll(() => Dimensions.set({ window: before, screen: before }));

it('the page: every width from 320 to 430, every text size', async () => {
  const table: Table = {}; let layouts = 0; const beside: Record<string, string[]> = {};
  const oneView: string[] = [];
  for (const [scene, draft, at] of SCENES) for (const fontScale of SIZES) {
    const window = { width: 390, height: 844, scale: 3, fontScale };
    Dimensions.set({ window, screen: window });
    const d = draft();
    const view = await render(
      <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
        <QueryClientProvider client={new QueryClient()}>
          <PlanExercisePage draft={d} rowKey={d.rows[at].key} letter="A" title="Full body A" clientFirst="Jordan" coachFirst="Sam" nameOf={() => 'Back squat'} onChange={jest.fn()} onClose={jest.fn()} />
        </QueryClientProvider>
      </SafeAreaProvider>);
    await screen.findByTestId('plan-exercise-done');
    const tree = known(within(screen.toJSON() as unknown as Part, 'plan-exercise-page')!);
    for (const width of WIDTHS) {
      const all = onPhone([tree], { ...window, width });
      layouts += 1;
      const wrong = faults(all, width, fontScale, width - 48 - 32 - 1);
      const place = all.find((p) => /^Exercise \d+ of \d+$/.test(nameOf(p)));
      const buttons = all.filter((p) => p.part.props.accessibilityRole === 'button');
      const remove = buttons.find((p) => nameOf(p) === 'Remove from this day');
      if (d.rows.length === 1) { if (place || remove) wrong.push('the only exercise shows its place or Remove'); } else {
        if (!place || !remove) wrong.push('no place or no Remove');
        else {
          if (Math.abs(right(place) - (width - layout.gutter)) > 0.7) wrong.push(`place not at the right end (${(right(place) - (width - layout.gutter)).toFixed(1)})`);
          const side = place.x >= right(remove) + 7.6 && place.y > remove.y - 0.5; const under = place.y >= end(remove) + 7.6;
          if (!side && !under) wrong.push('place in the way of Remove');
          if (side) (beside[`${scene} ${fontScale}`] ??= []).push(String(width));
          if (remove.height < 43.9 || remove.width < 44) wrong.push('Remove under 44');
          const lines = place.height / (22 * fontScale);
          if (lines > 1.05) wrong.push(`place on ${lines.toFixed(0)} lines`);
        }
      }
      const area = all.find((p) => p.part.props.testID === 'plan-exercise-page-scroll')!;
      const content = all[all.indexOf(area) + 1];
      if (fontScale === 1 && [390, 392, 394, 402, 412, 430].includes(width)) oneView.push(`${scene} ${width}: ${Math.round(content.height - area.height)}`);
      const last = remove ?? all[all.length - 1];
      if (end(last) > end(content) + 0.5) wrong.push('the last button ends under the page');
      note(table, scene, wrong, fontScale, width);
    }
    await view.unmount();
  }
  process.stdout.write(`LSR2 page layouts ${layouts}\n${told(table).map((t) => `LSR2 ${t}`).join('\n')}\n${Object.entries(beside).map(([k, w]) => `LSR2 beside ${k}: ${w[0]}-${w[w.length - 1]}`).join('\n')}\nLSR2 too long ${oneView.join(' / ')}\n`);
  expect(told(table).filter((t) => /(Sets|Rounds|Reps|Seconds|Load|Rest)"?|group|minus|label|place/.test(t) && !/Count by/.test(t))).toEqual([]);
});

it('the workout builder card: the same sweep', async () => {
  const table: Table = {}; let layouts = 0;
  const line = { sc: lightTokens, step: 1, onChange: jest.fn() };
  for (const unit of ['Seconds', 'Reps']) for (const fontScale of SIZES) {
    const view = await render(
      <View style={{ paddingHorizontal: layout.gutter }}>
        <View style={{ borderWidth: StyleSheet.hairlineWidth }}><View style={{ padding: spacing.lg }}>
          <View style={[{ borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs }, schemeCard]}>
            <StepperField {...line} label="Sets" spoken="sets" value={3} /><StepperField {...line} label={unit} spoken="x" value={45} divider />
            <StepperField {...line} label="Rest (s)" spoken="rest" value={120} divider />
          </View></View></View>
      </View>);
    const tree = known(view.toJSON() as unknown as Part);
    for (const width of WIDTHS) { layouts += 1; note(table, unit, faults(onPhone([tree], { width, height: 2000, fontScale }), width, fontScale, width - 48 - 32 - 32 - 4), fontScale, width); }
    await view.unmount();
  }
  process.stdout.write(`LSR2 builder layouts ${layouts}\n${told(table).map((t) => `LSR2 ${t}`).join('\n')}\n`);
  expect(told(table)).toEqual([]);
});
