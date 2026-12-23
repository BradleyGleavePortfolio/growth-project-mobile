import React, { useState } from 'react';
import { AccessibilityInfo, Dimensions, StyleSheet, View } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import StepperField from '../../../../components/coach/workout-builder/StepperField';
import StepperFieldOld from '../../../../components/coach/workout-builder/StepperFieldOld';
import { layout, lightTokens, schemeCard, spacing } from '../../../../theme/tokens';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import PlanExercisePage from '../PlanExercisePage';
import { blocksIn, openDraft, stepBack, type PlanDraft } from '../planDraft';
import type { PlanDay } from '../planTypes';

const say = (...a: unknown[]) => process.stdout.write(`PROBE ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);
function known(part: Part): Part {
  const { marginStart, ...style } = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, any>;
  if (marginStart != null) style.marginLeft = marginStart;
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const within = (part: Part, id: string): Part | undefined => (part.props.testID === id ? part
  : (part.children ?? []).reduce<Part | undefined>((hit, c) => hit ?? (typeof c === 'string' ? undefined : within(c, id)), undefined));
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const nameOf = ({ part }: Placed) => String(part.props.accessibilityLabel ?? said(part).replace(/[\ue000-\uf8ff]/g, ''));
const end = (p: Placed) => p.y + p.height;
const right = (p: Placed) => p.x + p.width;
const NAMES: Record<string, string> = { squat: 'Back squat', bench: 'Bench press', pull: 'Pull-up', push: 'Push-up', lunge: 'Walking lunge' };
const row = (order: number, id: string, more: object = {}) => ({ order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more });
const dayOf = (...exercises: object[]) => openDraft({ id: 'd', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, exercises, removed: [] } as unknown as PlanDay);
const five = () => dayOf(row(1, 'squat', { weight_lbs: 185 }), row(2, 'pull', { superset_group_id: 'g', weight_lbs: 185 }), row(3, 'push', { superset_group_id: 'g', sets: 4 }), row(4, 'bench', { weight_lbs: 95 }), row(5, 'lunge'));
let day: PlanDraft;
function Day({ start, at }: { start: PlanDraft; at: number }) {
  const [draft, setDraft] = useState(start);
  day = draft;
  const { key } = start.rows[at];
  return <PlanExercisePage draft={draft} rowKey={key} title="Full body A" clientFirst="Jordan" coachFirst="Sam" nameOf={(id) => NAMES[id] ?? 'Leg press'}
    letter={String.fromCharCode(65 + blocksIn(draft.rows).findIndex((b) => b.some((r) => r.key === key)))} onChange={setDraft} onClose={() => undefined} />;
}
const open = async (start: PlanDraft, at: number, [width, height, top, bottom]: readonly number[], fontScale: number) => {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
    <QueryClientProvider client={new QueryClient()}><Day start={start} at={at} /></QueryClientProvider></SafeAreaProvider>);
  await screen.findByTestId('plan-exercise-done');
  return () => onPhone([known(within(screen.toJSON() as unknown as Part, 'plan-exercise-page')!)], window);
};
const at = (all: Placed[], name: string) => all.find((p) => nameOf(p) === name)!;
const button = (all: Placed[], name: string) => all.find((p) => p.part.props.accessibilityRole === 'button' && nameOf(p) === name)!;
const placeOf = (all: Placed[]) => all.find((p) => p.part.type === 'Text' && /^Exercise \d+ of \d+$/.test(said(p.part)))!;
const id = (all: Placed[], t: string) => all.find((p) => p.part.props.testID === t)!;
const rects = (all: Placed[]) => all.filter((p) => !/^Exercise \d+ of/.test(said(p.part))).map((p) => [p.x, p.y, p.width, p.height].map((n) => Math.round(n * 10) / 10));
const PHONES = [[320, 568, 20, 0], [360, 640, 24, 0], [375, 667, 20, 0], [390, 844, 47, 34], [393, 852, 59, 34], [412, 915, 24, 24]] as const;
const TEXT = [1, 1.15, 1.3, 1.5, 2, 3.1];
const CASES = PHONES.flatMap((phone) => TEXT.map((scale) => [phone[0], scale, phone] as const));
beforeEach(() => { jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined); });
afterEach(() => jest.restoreAllMocks());

describe('LO arrows', () => {
  it.each(CASES)('%d wide, text times %d: inside the superset and out of it only the place (and the letter) changes, nothing moves', async (_w, scale, phone) => {
    const lay = await open(five(), 1, phone, scale);
    const steps = [lay()];
    const words = [said(placeOf(steps[0]).part)];
    for (const way of ['down', 'down', 'up', 'up']) { await fireEvent.press(screen.getByLabelText(`Move ${way}`)); steps.push(lay()); words.push(said(placeOf(steps[steps.length - 1]).part)); }
    const all = steps[0];
    const [area, foot, down, place, content] = [id(all, 'plan-exercise-page-scroll'), id(all, 'plan-exercise-page-footer'), button(all, 'Move down'), placeOf(all), all[all.indexOf(id(all, 'plan-exercise-page-scroll')) + 1]];
    say('ARROW', phone.slice(0, 2), scale, { tooLong: Math.round(content.height - area.height), arrowEnd: Math.round(end(down)), placeTop: Math.round(place.y), placeEnd: Math.round(end(place)), under: Math.round(end(place) - end(down)), foot: Math.round(foot.y), lineH: Math.round(place.height) });
    expect(words).toEqual([2, 3, 4, 3, 2].map((n) => `Exercise ${n} of 5`));
    expect(rects(steps[1])).toEqual(rects(all)); // inside the superset
    const moved = rects(steps[2]).filter((r, i) => JSON.stringify(r) !== JSON.stringify(rects(all)[i]));
    say('MOVED out of it', phone.slice(0, 2), scale, moved);
    expect(steps[2].length).toBe(all.length);
    expect(rects(steps[4])).toEqual(rects(all));
    expect(day.rows.map((r) => [r.exercise_external_id, r.sets, r.weight_lbs, r.reps_or_duration_seconds, r.rest_seconds, r.superset_group_id])).toEqual(five().rows.map((r) => [r.exercise_external_id, r.sets, r.weight_lbs, r.reps_or_duration_seconds, r.rest_seconds, r.superset_group_id]));
  });
  it.each(PHONES.flatMap((phone) => [1, 1.15, 1.3, 2].map((scale) => [phone[0], scale, phone] as const)))('%d wide, text times %d: exercise 9, 10, 11 of 12', async (_w, scale, phone) => {
    const many = dayOf(...Array.from({ length: 12 }, (_, i) => row(i + 1, `x${i}`)));
    const lay = await open(many, 8, phone, scale);
    const seen: unknown[] = [];
    for (let i = 0; i < 3; i += 1) {
      const all = lay();
      const [area, place, remove] = [id(all, 'plan-exercise-page-scroll'), placeOf(all), button(all, 'Remove from this day')];
      const content = all[all.indexOf(area) + 1];
      seen.push([said(place.part), place.y >= end(remove) ? 'under' : place.x >= right(remove) + 8 ? 'beside' : 'IN THE WAY', Math.round(right(place)) === phone[0] - 24 ? 'at the end' : `ends ${right(place)}`, Math.round(content.height - area.height)]);
      expect(place.height / (22 * scale)).toBeCloseTo(1, 1);
      if (i < 2) await fireEvent.press(screen.getByLabelText('Move down'));
    }
    say('TWELVE', phone.slice(0, 2), scale, seen);
    expect(JSON.stringify(seen)).not.toMatch(/WAY|ends /);
  });
});

describe('LO weight', () => {
  const keys = async (label: string, text: string, seen: () => void) => {
    const box = () => screen.getByLabelText(label).props;
    await fireEvent(screen.getByLabelText(label), 'focus');
    let over = box().selectTextOnFocus === true;
    for (const k of text) { await fireEvent.changeText(screen.getByLabelText(label), over ? k : `${box().value}${k}`.slice(0, box().maxLength)); over = false; seen(); }
    await fireEvent(screen.getByLabelText(label), 'blur');
  };
  it.each([1, 2].flatMap((scale) => [PHONES[0], PHONES[3]].map((phone) => [phone[0], scale, phone] as const)))('%d wide, text times %d: 200 over 185, letter by letter, in a superset', async (_w, scale, phone) => {
    const start = five();
    const lay = await open(start, 1, phone, scale);
    const before = lay();
    const steps: unknown[] = [];
    await keys('Load in pounds', '200', () => { const all = lay(); const box = at(all, 'Load in pounds'); steps.push([screen.getByLabelText('Load in pounds').props.value, day.rows[1].weight_lbs, Math.round(box.y - at(before, 'Load in pounds').y), Math.round(end(button(all, 'Remove from this day')) - end(button(before, 'Remove from this day')))]); });
    say('WEIGHT', phone.slice(0, 2), scale, steps);
    expect(day.rows.filter((_, i) => i !== 1)).toEqual(start.rows.filter((_, i) => i !== 1));
    expect(day.rows[1]).toEqual({ ...start.rows[1], weight_lbs: 200 });
    expect(stepBack(day)).toBe(start);
    // Again after leaving, with a point, a comma; after plus; and over it none.
    const typed: unknown[] = [];
    for (const t of ['5', '187.5', '42,5', '0']) { await keys('Load in pounds', t, () => undefined); typed.push(day.rows[1].weight_lbs); }
    await keys('Load in pounds', '95', () => undefined); await fireEvent.press(screen.getByLabelText('Increase load')); await keys('Load in pounds', '45', () => undefined);
    typed.push(day.rows[1].weight_lbs);
    expect(typed).toEqual([5, 187.5, 42.5, null, 45]);
    await keys('Load in pounds', '185', () => undefined);
    expect(day).toBe(start);
  });
  it('only the weight box selects; both kinds stop growing at 150 percent', async () => {
    await open(five(), 0, PHONES[3], 1);
    expect(['Sets', 'Reps', 'Load in pounds', 'Note for your client'].map((l) => [l, screen.getByLabelText(l).props.selectTextOnFocus === true, screen.getByLabelText(l).props.maxFontSizeMultiplier ?? null])).toEqual([
      ['Sets', false, 1.5], ['Reps', false, 1.5], ['Load in pounds', true, 1.5], ['Note for your client', false, null]]);
  });
});

describe('LO the row of the builder, before and now', () => {
  const card = async (Field: typeof StepperField, width: number, scale: number) => {
    const line = { sc: lightTokens, step: 1, onChange: () => undefined };
    const view = await render(<View style={{ paddingHorizontal: layout.gutter }}><View style={{ borderWidth: StyleSheet.hairlineWidth }}><View style={{ padding: spacing.lg }}>
      <View testID="card" style={[{ borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs }, schemeCard]}>
        <Field {...line} label="Sets" spoken="sets" value={3} /><Field {...line} label="Seconds" spoken="seconds" value={1800} divider /><Field {...line} label="Reps" spoken="reps" value={12} divider /><Field {...line} label="Rest (s)" spoken="rest" value={120} divider />
      </View></View></View></View>);
    const all = onPhone([known(view.toJSON() as unknown as Part)], { width, height: 3000, fontScale: scale });
    await view.unmount();
    return all;
  };
  it.each([320, 360, 375, 390, 393, 412, 430].flatMap((w) => TEXT.map((s) => [w, s] as const)))('%d wide, text times %d', async (width, scale) => {
    const [old, now] = [await card(StepperFieldOld as typeof StepperField, width, scale), await card(StepperField, width, scale)];
    const labels = (all: Placed[]) => all.filter((p) => p.part.type === 'Text' && /^(Sets|Seconds|Reps|Rest \(s\))$/.test(said(p.part)));
    const lines = (all: Placed[]) => labels(all).map((l) => Math.round(l.height / (26 * scale)));
    const turned = (all: Placed[]) => labels(all).map((l, i) => all.filter((p) => /^Decrease/.test(nameOf(p)))[i].y >= end(l) - 1);
    const same = JSON.stringify(rects(old)) === JSON.stringify(rects(now));
    say('BUILDER', width, scale, { old: lines(old), now: lines(now), turned: turned(now), same, high: [Math.round(id(old, 'card').height), Math.round(id(now, 'card').height)] });
    expect(lines(now)).toEqual([1, 1, 1, 1]);
    const inside = id(now, 'card');
    expect(now.filter((p) => right(p) > right(inside) + 0.5 && p.y >= inside.y).filter((p) => p !== inside && !['Phone'].includes(p.part.type) && p.width < inside.width).map(nameOf)).toEqual([]);
    if (lines(old).every((n) => n === 1) && !turned(now).some(Boolean)) expect(same).toBe(true);
  });
});
