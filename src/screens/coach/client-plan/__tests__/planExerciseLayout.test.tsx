/**
 * PLAN-DAY-EXERCISE-M: what a web picture of the page cannot show. The iPhone keyboard view counts its place from its
 * parent (a B on #1151), and the phone's layout engine lets a foot that may shrink fall under the edge (a B on #1142).
 */
import React from 'react';
import { DeviceEventEmitter, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import StepperField from '../../../../components/coach/workout-builder/StepperField';
import { lightTokens } from '../../../../theme/tokens';
import PlanExercisePage from '../PlanExercisePage';
import { openDraft } from '../planDraft';
import type { PlanDay } from '../planTypes';

type Node = { props: Record<string, any>; parent: Node | null; children: (Node | string)[] };
const flat = (n: Node) => (StyleSheet.flatten(n.props.style) ?? {}) as Record<string, number | undefined>;
const kids = (n: Node) => n.children.filter((c): c is Node => typeof c !== 'string');
const holds = (n: Node, what: (n: Node) => boolean): boolean => what(n) || kids(n).some((c) => holds(c, what));
const named = (label: string) => (n: Node) => n.props.accessibilityLabel === label;

const ROW = { order: 1, exercise_external_id: 'squat', sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false };
const START = openDraft({ id: 'd', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, exercises: [ROW], removed: [] } as unknown as PlanDay);

/** The page on an iPhone, and its column: the view that holds the green bar, the part that scrolls and the foot. */
async function column(insets: { top: number; bottom: number }, frame: { width: number; height: number }): Promise<Node> {
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { ...insets, left: 0, right: 0 }, frame: { x: 0, y: 0, ...frame } }}>
      <QueryClientProvider client={new QueryClient()}>
        <PlanExercisePage draft={START} rowKey={START.rows[0].key} letter="A" title="Full body A" clientFirst="Jordan" coachFirst="Sam"
          nameOf={() => 'Back squat'} onChange={jest.fn()} onClose={jest.fn()} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  let view = (await screen.findByTestId('plan-exercise-done')) as unknown as Node;
  while (!holds(view, named('Back'))) view = view.parent!;
  return view;
}

it.each([['390 by 844', 390, 844, 47, 34, 336], ['375 by 667', 375, 667, 20, 0, 260]])(
  'iPhone %s: with the keyboard up the note and Done end above it', async (_s, width, height, top, bottom, keyboard) => {
    const lift = await column({ top, bottom }, { width, height });
    // It stands around the bar and the page, and nothing is above it on the way up to the window: its place is the window's top.
    expect(typeof lift.props.onLayout).toBe('function');
    for (let n = lift; n.parent; n = n.parent) {
      expect([kids(n.parent).indexOf(n), flat(n.parent).paddingTop ?? 0]).toEqual([0, 0]);
    }
    await fireEvent(lift as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } }, persist: () => undefined });
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: height - keyboard, width, height: keyboard } }); });
    const ends = height - (flat(lift).paddingBottom ?? 0);
    expect(ends).toBeLessThanOrEqual(height - keyboard);
    // Between the bar and the foot the note has its room: the page brings the box in use there (keepInView.ts).
    const [bar, page, foot] = kids(lift);
    expect([holds(page, named('Note for your client')), holds(foot, named('Done'))]).toEqual([true, true]);
    expect(ends - tall(bar, 1) - tall(foot, 1)).toBeGreaterThanOrEqual(52);
  });

/** How high the bar and the foot are: their padding, and their words at this size of text, each held to what it may grow to. */
function tall(n: Node, scale: number): number {
  const s = flat(n);
  const pad = (s.paddingTop ?? s.paddingVertical ?? 0) + (s.paddingBottom ?? s.paddingVertical ?? 0);
  if ((n as unknown as { type: string }).type === 'Text') return 2 * (s.lineHeight ?? 0) * Math.min(scale, n.props.maxFontSizeMultiplier ?? Infinity); // no line of them needs more than two
  const inside = kids(n).filter((c) => flat(c).position !== 'absolute').map((c) => tall(c, scale));
  const within = s.flexDirection === 'row' ? Math.max(0, ...inside) : inside.reduce((a, b) => a + b, 0);
  return Math.max(s.height ?? 0, s.minHeight ?? 0, within + pad);
}
/** The two passes of the phone's engine over a column (yoga, CalculateLayout.cpp; as btest/LO-1142-r2): the height of each part. */
function share(parts: { basis: number; grow: number; shrink: number; least: number }[], room: number): number[] {
  let free = room - parts.reduce((a, p) => a + p.basis, 0);
  if (free >= 0) { const grow = parts.reduce((a, p) => a + p.grow, 0); return parts.map((p) => p.basis + (grow ? (free * p.grow) / grow : 0)); }
  let total = parts.reduce((a, p) => a + p.shrink * p.basis, 0);
  let kept = 0;
  for (const p of parts) {
    const want = p.basis + (total ? (free * p.shrink * p.basis) / total : 0);
    if (want < p.least) { kept += p.least - p.basis; total -= p.shrink * p.basis; }
  }
  free -= kept;
  return parts.map((p) => (free >= 0 ? p.basis : Math.max(p.least, p.basis + (total ? (free * p.shrink * p.basis) / total : 0))));
}
it.each([[360, 640, 24, 0], [375, 667, 20, 0], [390, 844, 47, 34]])('%d by %d: Done ends above the lower edge at every size of text, and the page keeps its room', async (width, height, top, bottom) => {
  const parts = kids(await column({ top, bottom }, { width, height }));
  for (const scale of [1, 1.3, 2]) {
    const heights = share(parts.map((p, i) => {
      const s = flat(p);
      const basis = i === 1 ? 0 : tall(p, scale);
      return { basis, grow: s.flex ?? s.flexGrow ?? 0, shrink: s.flex ?? s.flexShrink ?? 0, least: s.minHeight ?? 0 };
    }), height);
    expect(heights.reduce((a, b) => a + b, 0) - flat(parts[2]).paddingBottom!).toBeLessThan(height);
    expect(heights[1]).toBeGreaterThan(height / 2);
    expect(parts.map((p) => flat(p).flexShrink ?? 0)[2]).toBe(0);
  }
});

it('plus and minus of the four lines stand under each other: a wide number takes the gaps beside it, no more', async () => {
  const line = { sc: lightTokens, step: 5, value: 2000, onChange: jest.fn() };
  await render(<><StepperField {...line} label="Reps" spoken="reps" /><StepperField {...line} label="Load" spoken="load" weight="Load in pounds" />
    <StepperField {...line} label="Rest" spoken="rest" show={() => ({ shown: '33:20', spoken: '33 minutes' })} /></>);
  const across = [screen.getByLabelText('Reps'), screen.getByLabelText('Load in pounds'), screen.getByLabelText('Rest, 33 minutes')].map((n) => flat(n as unknown as Node));
  expect(across.map((s) => s.width! + 2 * (s.marginHorizontal ?? 0))).toEqual([60, 60, 60]);
  // "187.5" in 17 point semi-bold is about 47 wide, and its size stops growing at 150 percent.
  expect(screen.getByLabelText('Load in pounds').props.maxFontSizeMultiplier * 47).toBeLessThan(across[1].width!);
});
