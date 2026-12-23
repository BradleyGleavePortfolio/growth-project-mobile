import React, { useState } from 'react';
import { AccessibilityInfo, Dimensions, StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../../testSupport/zzPhoneScreenWR';
import PlanExercisePage from '../PlanExercisePage';
import PlanExercisePageWR from '../PlanExercisePageWR';
import { blocksIn, openDraft, type PlanDraft } from '../planDraft';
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
let Page = PlanExercisePage;
function Day({ start, at }: { start: PlanDraft; at: number }) {
  const [draft, setDraft] = useState(start);
  const { key } = start.rows[at];
  return <Page draft={draft} rowKey={key} title="Full body A" clientFirst="Jordan" coachFirst="Sam" nameOf={(id) => NAMES[id] ?? 'Leg press'}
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
const button = (all: Placed[], name: string) => all.find((p) => p.part.props.accessibilityRole === 'button' && nameOf(p) === name)!;
const placeOf = (all: Placed[]) => all.find((p) => p.part.type === 'Text' && /^Exercise \d+ of \d+$/.test(said(p.part)))!;
const id = (all: Placed[], t: string) => all.find((p) => p.part.props.testID === t)!;
const rects = (all: Placed[]) => all.filter((p) => !/^Exercise \d+ of/.test(said(p.part))).map((p) => [p.x, p.y, p.width, p.height].map((n) => Math.round(n * 10) / 10));
const PHONES = [[320, 568, 20, 0], [360, 640, 24, 0], [360, 800, 24, 24], [375, 667, 20, 0], [384, 832, 24, 24], [390, 844, 47, 34], [402, 874, 62, 34], [412, 915, 24, 24], [430, 932, 59, 34]] as const;
const TEXT = [1, 1.1, 1.2, 1.3, 1.5, 2];
const CASES = PHONES.flatMap((phone) => TEXT.map((scale) => [phone[0], phone[1], scale, phone] as const));
beforeEach(() => { jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined); });
afterEach(() => jest.restoreAllMocks());


it.each(CASES)('%d by %d, text times %d: the answer of an arrow in a superset, as built and with the turned line first', async (_w, _h, scale, phone) => {
  const seen: Record<string, unknown> = {};
  const kept: Placed[][] = [];
  for (const [name, one] of [['built', PlanExercisePage], ['reverse', PlanExercisePageWR]] as const) {
    Page = one;
    const lay = await open(five(), 2, phone, scale);
    const all = lay();
    kept.push(all);
    const [area, foot, down, place, remove] = [id(all, 'plan-exercise-page-scroll'), id(all, 'plan-exercise-page-footer'), button(all, 'Move down'), placeOf(all), button(all, 'Remove from this day')];
    const content = all[all.indexOf(area) + 1];
    seen[name] = { arrowsInSight: end(down) <= foot.y, placeInSight: end(place) - 4 <= foot.y, under: Math.round(end(place) - end(down)), where: end(place) <= remove.y + 0.5 ? 'over' : place.y + 0.5 >= end(remove) ? 'under' : place.x >= right(remove) + 8 ? 'beside' : 'WAY', tooLong: Math.round(content.height - area.height), atEnd: Math.round(right(place)) === phone[0] - 24 };
    expect(remove.height).toBeGreaterThanOrEqual(44);
    await screen.unmount();
  }
  say('ANSWER', phone.slice(0, 2), scale, seen);
  if ((seen.built as { where: string }).where === 'beside') expect(rects(kept[1])).toEqual(rects(kept[0]));
});
