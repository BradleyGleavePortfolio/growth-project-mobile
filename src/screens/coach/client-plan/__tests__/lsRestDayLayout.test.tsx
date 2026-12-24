/**
 * PLAN-DAY-EXERCISE-M: what a web picture of the page cannot show. The iPhone keyboard view counts its place from its
 * parent (a B on #1151), and the phone's layout engine lets a foot that may shrink fall under the edge (a B on #1142).
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import StepperField from '../../../../components/coach/workout-builder/StepperField';
import { layout, lightTokens, schemeCard, spacing } from '../../../../theme/tokens';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import PlanExercisePage from '../PlanExercisePage';
import { changeRow, openDraft, type PlanDraft } from '../planDraft';
import type { PlanDay, PlanRow } from '../planTypes';

type Node = { props: Record<string, any>; parent: Node | null; children: (Node | string)[] };
const flat = (n: Node) => (StyleSheet.flatten(n.props.style) ?? {}) as Record<string, any>;
const kids = (n: Node) => n.children.filter((c): c is Node => typeof c !== 'string');
const holds = (n: Node, what: (n: Node) => boolean): boolean => what(n) || kids(n).some((c) => holds(c, what));
const named = (label: string) => (n: Node) => n.props.accessibilityLabel === label;

const ROW = { order: 1, exercise_external_id: 'squat', sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false };
const dayOf = (...exercises: object[]) => openDraft({ id: 'd', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, exercises, removed: [] } as unknown as PlanDay);
const START = dayOf(ROW);

const page = (insets: { top: number; bottom: number }, frame: { width: number; height: number }, draft: PlanDraft = START) => render(
  <SafeAreaProvider initialMetrics={{ insets: { ...insets, left: 0, right: 0 }, frame: { x: 0, y: 0, ...frame } }}>
    <QueryClientProvider client={new QueryClient()}>
      <PlanExercisePage draft={draft} rowKey={draft.rows[0].key} letter="A" title="Full body A" clientFirst="Jordan" coachFirst="Sam"
        nameOf={() => 'Back squat'} onChange={jest.fn()} onClose={jest.fn()} />
    </QueryClientProvider>
  </SafeAreaProvider>,
);
/** The page on an iPhone, and its column: the view that holds the green bar, the part that scrolls and the foot. */
async function column(insets: { top: number; bottom: number }, frame: { width: number; height: number }): Promise<Node> {
  await page(insets, frame);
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
    expect(heights.reduce((a, b) => a + b, 0) - flat(parts[2]).paddingBottom).toBeLessThan(height);
    expect(heights[1]).toBeGreaterThan(height / 2);
    expect(parts.map((p) => flat(p).flexShrink ?? 0)[2]).toBe(0);
  }
});

it('plus and minus of the four lines stand under each other: a wide number takes the gaps beside it, no more', async () => {
  const line = { sc: lightTokens, step: 5, value: 2000, onChange: jest.fn() };
  await render(<><StepperField {...line} label="Reps" spoken="reps" /><StepperField {...line} label="Load" spoken="load" weight="Load in pounds" />
    <StepperField {...line} label="Rest" spoken="rest" show={() => ({ shown: '33:20', spoken: '33 minutes' })} /></>);
  const across = [screen.getByLabelText('Reps'), screen.getByLabelText('Load in pounds'), screen.getByLabelText('Rest, 33 minutes')].map((n) => flat(n as unknown as Node));
  expect(across.map((s) => s.width + 2 * (s.marginHorizontal ?? 0))).toEqual([60, 60, 60]);
  // "187.5" in 17 point semi-bold is about 47 wide, and its size stops growing at 150 percent.
  expect(screen.getByLabelText('Load in pounds').props.maxFontSizeMultiplier * 47).toBeLessThan(across[1].width);
});

/** What the helper does not know, as what it is on a phone: every language of the app is read from the left, so the start is the left. */
function known(part: Part): Part {
  const { marginStart, ...style } = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, any>;
  if (marginStart != null) style.marginLeft = marginStart;
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const within = (part: Part, id: string): Part | undefined => (part.props.testID === id ? part
  : (part.children ?? []).reduce<Part | undefined>((hit, c) => hit ?? (typeof c === 'string' ? undefined : within(c, id)), undefined));
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const nameOfPart = ({ part }: Placed) => String(part.props.accessibilityLabel ?? said(part).replace(/[\ue000-\uf8ff]/g, '')); // an icon is a letter of its own font
const end = (p: Placed) => p.y + p.height;
const right = (p: Placed) => p.x + p.width;
/** The page as the phone's own layout engine places it, the part that scrolls not scrolled yet. */
async function laid(draft: PlanDraft, [width, height, top, bottom]: readonly number[], fontScale = 1) {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  await page({ top, bottom }, { width, height }, draft);
  await screen.findByTestId('plan-exercise-done');
  const all = onPhone([known(within(screen.toJSON() as unknown as Part, 'plan-exercise-page')!)], window);
  const at = (id: string) => all.find((p) => p.part.props.testID === id)!;
  const area = at('plan-exercise-page-scroll');
  const content = all[all.indexOf(area) + 1];
  const buttons = all.filter((p) => p.part.props.accessibilityRole === 'button');
  return { all, area, content, foot: at('plan-exercise-page-footer'), done: at('plan-exercise-done'), buttons, named: (name: string) => all.find((p) => nameOfPart(p) === name)! };
}
const BENCH = { ...ROW, order: 2, exercise_external_id: 'bench' };
const first = (draft: PlanDraft, change: Partial<PlanRow>) => changeRow(draft, draft.rows[0].key, change);
const G = { superset_group_id: 'g' };
const SCENES: [string, () => PlanDraft, string[]][] = [
  ['as opened, no weight', () => dayOf(ROW, BENCH), ['3 \u00d7 10']],
  ['reps changed, a weight and a note of one line', () => first(dayOf({ ...ROW, weight_lbs: 185 }, BENCH), { reps_or_duration_seconds: 8, notes: 'Pause one second at the bottom.' }), ['3 \u00d7 8 \u00b7 185 lb', 'Changed by Sam \u00b7 was 3 \u00d7 10']],
  ['seconds, the weight changed and a note', () => first(dayOf({ ...ROW, unit: 'seconds', reps_or_duration_seconds: 45, weight_lbs: 185 }, BENCH), { weight_lbs: 187.5, notes: 'Ribs down.' }), ['Changed by Sam \u00b7 was 185 lb']],
  ['one of a superset, as opened, with a weight', () => dayOf({ ...ROW, ...G, weight_lbs: 185 }, { ...BENCH, ...G }), ['Superset \u00b7 3 rounds', '3 \u00d7 10 \u00b7 185 lb']],
];
describe('on the phone', () => {
  const before = Dimensions.get('window');
  afterAll(() => Dimensions.set({ window: before, screen: before }));

  describe.each([['iPhone 14', 390, 844, 47, 34], ['iPhone 15', 393, 852, 59, 34]])('%s with normal text', (_phone, ...phone) => {
    it.each(SCENES)('the whole page is in one view: %s', async (_scene, draft, words) => {
      const { all, area, content, foot, done, buttons, named } = await laid(draft(), phone);
      for (const w of words) expect(named(w)).toBeDefined();
      // Nothing to scroll, and nothing of the page lies under the foot.
      expect(content.height).toBeLessThanOrEqual(area.height);
      const parts = ['Reps', 'Seconds', 'Decrease load', 'Increase rest', 'Note for your client', 'Swap exercise', 'Move up', 'Move down', 'Remove from this day'];
      expect(parts.filter((name) => !buttons.concat(all).some((p) => nameOfPart(p) === name))).toEqual([]);
      const last = buttons.find((p) => nameOfPart(p) === 'Remove from this day')!;
      expect(foot.y - end(last)).toBeGreaterThanOrEqual(4); // a little air
      expect(end(done)).toBeLessThanOrEqual(phone[1] - phone[3]);
      // The room came from the spaces: every button is as large as it was, and two of them have 8 points between them.
      expect(buttons.filter((b) => b.width < 44 || b.height < 44).map(nameOfPart)).toEqual([]);
      const apart = (a: Placed, b: Placed) => Math.round(Math.max(b.y - end(a), a.y - end(b), b.x - a.x - a.width, a.x - b.x - b.width));
      const close = buttons.flatMap((a, i) => buttons.slice(i + 1).filter((b) => apart(a, b) < 8).map((b) => `${nameOfPart(a)}, ${nameOfPart(b)}: ${apart(a, b)}`));
      expect(close).toEqual(['Reps, Seconds: 0']); // the two halves of one control
    });
  });

  it.each([[375, 667, 20, 0, 1], [320, 568, 20, 0, 1], [390, 844, 47, 34, 1.3], [390, 844, 47, 34, 2], [375, 667, 20, 0, 1.3], [375, 667, 20, 0, 2], [320, 568, 20, 0, 1.3], [320, 568, 20, 0, 2]])(
    '%d by %d (safe areas %d and %d), text times %d: the page scrolls to its end, the foot stays whole', async (width, height, top, bottom, fontScale) => {
      const { area, content, foot, done, buttons } = await laid(SCENES[1][1](), [width, height, top, bottom], fontScale);
      expect(content.height).toBeGreaterThan(area.height);
      expect([Math.round(end(area) - foot.y), Math.round(end(foot) - height)]).toEqual([0, 0]);
      expect(area.height).toBeGreaterThan(height / 2);
      expect(end(done)).toBeLessThanOrEqual(height - bottom - 8);
      // Scrolled to its end the page shows its last button whole, over the foot.
      const last = buttons.find((p) => nameOfPart(p) === 'Remove from this day')!;
      expect(end(last) - content.y).toBeLessThanOrEqual(content.height);
      expect(buttons.filter((b) => b.width < 44 || b.height < 44 || b.x < 0 || b.x + b.width > width).map(nameOfPart)).toEqual([]);
    });

  it('the plus and minus line stands closer only where it is asked to: the workout builder keeps its 60 points a line', async () => {
    const high = async (more: object) => {
      const view = await render(<StepperField label="Sets" spoken="sets" value={3} step={1} sc={lightTokens} onChange={jest.fn()} {...more} />);
      const [, line] = onPhone([known(view.toJSON() as unknown as Part)], { width: 309, height: 200, fontScale: 1 });
      await view.unmount();
      return line.height;
    };
    expect([await high({}), await high({ closer: true })]).toEqual([60, 52]);
  });

  /** The plus and minus lines of what is laid out: each label with its minus and its plus. */
  const linesOf = (all: Placed[]) => all.flatMap((minus, i) => (/^Decrease /.test(nameOfPart(minus))
    ? [{ label: all.slice(0, i).reverse().find((p) => p.part.type === 'Text')!, minus, plus: all.slice(i).find((p) => /^Increase /.test(nameOfPart(p)))! }] : []));
  /** The three lines of a row of the workout builder, as wide as its card is on this phone. */
  const builderLines = async (width: number, fontScale: number) => {
    const line = { sc: lightTokens, step: 1, onChange: jest.fn() };
    const view = await render(
      <View style={{ paddingHorizontal: layout.gutter + spacing.lg }}>
        <View style={[{ borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.lg }, schemeCard]}>
          <StepperField {...line} label="Sets" spoken="sets" value={3} /><StepperField {...line} label="Seconds" spoken="seconds" value={45} divider />
          <StepperField {...line} label="Rest (s)" spoken="rest" value={120} divider />
        </View>
      </View>);
    return onPhone([known(view.toJSON() as unknown as Part)], { width, height: 2000, fontScale });
  };
  const PHONES = [[320, 568, 20, 0], [360, 640, 24, 0], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
  const TEXT = [1, 1.3, 2];
  describe.each(PHONES.flatMap((phone) => TEXT.map((fontScale) => [phone[0], phone[1], fontScale, phone] as const)))('%d by %d, text times %d', (width, _height, fontScale, phone) => {
    it.each([
      ['the page', ['Rounds', 'Seconds', 'Load in lb', 'Rest'], async () => (await laid(dayOf({ ...ROW, ...G, unit: 'seconds' }, { ...BENCH, ...G }), phone, fontScale)).all],
      ['the workout builder', ['Sets', 'Seconds', 'Rest (s)'], () => builderLines(width, fontScale)],
    ] as const)('%s: the label of each plus and minus line is whole on one line, and the buttons stand under each other', async (_where, words, all) => {
      const lines = linesOf(await all());
      expect(lines.map((l) => said(l.label.part))).toEqual(words);
      expect(lines.map((l) => l.label.height / (26 * fontScale)).map((n) => Math.round(n * 10) / 10)).toEqual(words.map(() => 1));
      expect(lines.flatMap((l) => [l.minus, l.plus]).filter((b) => b.width < 44 || b.height < 44)).toEqual([]);
      expect([new Set(lines.map((l) => Math.round(l.minus.x))).size, new Set(lines.map((l) => Math.round(right(l.plus)))).size]).toEqual([1, 1]);
      // Beside its buttons or over them, never under them.
      expect(lines.filter((l) => right(l.label) > l.minus.x && end(l.label) > l.minus.y)).toEqual([]);
    });
  });

  it.each(PHONES.flatMap((phone) => TEXT.map((fontScale) => [phone[0], fontScale, fontScale === 1 && phone[0] > 320 ? 'beside' : 'under', phone] as const)))(
    '%d wide, text times %d: "Exercise 1 of 2" stands at the right end, %s "Remove from this day"', async (width, fontScale, where, phone) => {
      const { all, buttons, content, named } = await laid(SCENES[0][1](), phone, fontScale);
      const [remove, down] = ['Remove from this day', 'Move down'].map((name) => buttons.find((p) => nameOfPart(p) === name)!);
      const place = named('Exercise 1 of 2');
      expect(StyleSheet.flatten(place.part.props.style as object)).toMatchObject({ fontFamily: 'Inter_400Regular', fontSize: 14, color: lightTokens.textMuted });
      expect([Math.round(right(place)), Math.round(right(down))]).toEqual([width - layout.gutter, width - layout.gutter]); // under the arrows
      expect(place.height / (22 * fontScale)).toBeCloseTo(1, 1); // one line
      expect(place.x - right(remove) >= 8 && place.y > remove.y && end(place) < end(remove) ? 'beside' : place.y >= end(remove) ? 'under' : 'in the way').toBe(where);
      const words = all.filter((p) => nameOfPart(p) === 'Remove from this day').pop()!;
      expect([remove.width >= 44 && remove.height >= 44, right(remove) <= width - layout.gutter + 1, right(words) <= right(remove) + 1, end(place) <= end(content)]).toEqual([true, true, true, true]);
    });

  it('"100" is whole in the box of a count with text at 200 percent', async () => {
    await render(<StepperField label="Seconds" spoken="seconds" value={100} step={5} sc={lightTokens} onChange={jest.fn()} />);
    const box = screen.getByLabelText('Seconds') as unknown as Node;
    const { width, ...letters } = flat(box);
    const text: Part = { type: 'Text', props: { style: { ...letters, alignSelf: 'flex-start' }, maxFontSizeMultiplier: box.props.maxFontSizeMultiplier }, children: [box.props.value] };
    expect(onPhone([text], { width: 390, height: 200, fontScale: 2 })[1].width).toBeLessThan(width);
  });
});

it.only.each([320, 360, 390, 430].flatMap((w) => [0.85, 1, 1.3, 2, 3.1].flatMap((f) => [0, 120, 9999].map((r) => [w, f, r] as const))))('LS round 2, a client\'s day %d wide, text times %d, rest %d: the tap moves nothing and nothing leaves the page', async (width, fontScale, rest_seconds) => {
  const window = { width, height: 844, scale: 3, fontScale };
  const before = await laid(dayOf({ ...ROW, rest_seconds, weight_lbs: 1987.5 }, BENCH), [width, 844, 47, 34], fontScale);
  const words = before.all.find((p) => p.part.type === 'Text' && /^Rest, /.test(String(p.part.props.accessibilityLabel)))!;
  await fireEvent.press(screen.getByLabelText(/^Rest, /));
  const all = onPhone([known(within(screen.toJSON() as unknown as Part, 'plan-exercise-page')!)], window);
  const box = all.find((p) => p.part.props.accessibilityLabel === 'Rest in seconds')!;
  const spot = (p: Placed) => `${p.part.props.accessibilityLabel ?? p.part.props.testID ?? said(p.part)} ${[p.x, p.y, p.width, p.height].map((n) => Math.round(n)).join(' ')}`;
  const now = new Set(all.map(spot));
  const moved = before.all.filter((p) => p !== words && !said(p.part).includes(said(words.part)) && !now.has(spot(p))).map(spot);
  console.log(`LS-OUT day ${width}x${fontScale} rest ${rest_seconds}: words "${said(words.part)}" ${Math.round(words.width)}x${Math.round(words.height)}, box ${Math.round(box.width)}x${Math.round(box.height)}, moved ${JSON.stringify(moved)}`);
  expect(moved).toEqual([]);
  expect([box.x, box.width].map(Math.round)).toEqual([words.x, words.width].map(Math.round));
  expect(all.filter((p) => p.width > 0 && right(p) > width + 0.5 && flat(p.part as unknown as Node).position !== 'absolute').map(spot)).toEqual([]);
});
jest.setTimeout(90_000);
