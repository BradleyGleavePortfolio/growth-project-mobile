/** LS review of #1196, round 3: attacks of the reviewer. Throwaway, never merged. */
import React, { useState } from 'react';
import { DeviceEventEmitter, Dimensions, Platform, StyleSheet, TextInput } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { ExercisePageLook } from '../PlanExercisePage';

type Look = React.ComponentProps<typeof ExercisePageLook>;
const DRAWN: NonNullable<Look['drawn']> = { i: 0, facts: null, card: {}, load: true, buttonsOff: false, boxesOff: false, held: false, dim: false };
const LOOKS: [string, Pick<Look, 'drawn'>][] = [['the workout builder', { drawn: DRAWN }], ['a client\'s day', {}]];
const nothing = () => undefined;
const rowWith = (rest_seconds: number | null, more: Partial<Look['row']> = {}): Look['row'] => ({ sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: 155, rest_seconds, ...more });
const given = (look: Partial<Look>, row: Look['row'], onChange: Look['onChange']) => (
  <ExercisePageLook id="any-exercise" title="Full body A" under={null} letter="A" name="Bench press" rounds={null} clientFirst={null} place={null} remove={null}
    note={{ value: '', max: 500, label: 'A label', spoken: 'A spoken name' }} can={{ up: true, down: true }}
    onNote={nothing} onMove={nothing} onSwap={nothing} onRemove={nothing} onClose={nothing} {...look} row={row} onChange={onChange} />
);
const kept: { rest: number | null; set: (n: number) => void } = { rest: null, set: nothing };
function Page({ first, ...look }: Pick<Look, 'drawn'> & { first: number }) {
  const [row, setRow] = useState(() => rowWith(first));
  kept.rest = row.rest_seconds ?? null;
  kept.set = (rest_seconds) => setRow((r) => ({ ...r, rest_seconds }));
  return given(look, row, (change) => setRow((r) => ({ ...r, ...change })));
}
const client = new QueryClient();
const on = (page: React.ReactElement) => <QueryClientProvider client={client}>{page}</QueryClientProvider>;
const show = async (page: React.ReactElement) => { await render(on(page)); await screen.findByTestId('any-exercise-done'); };
const box = () => screen.getByLabelText('Rest in seconds');
const isBox = () => screen.queryByLabelText('Rest in seconds') !== null;
const words = () => screen.getByLabelText(/^Rest, /).props.children as string;
const open = () => fireEvent.press(screen.getByLabelText(/^Rest, /));
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
let focus: jest.SpyInstance;
const told = () => focus.mock.contexts.filter((it) => (it as unknown as { props: { accessibilityLabel?: string } }).props.accessibilityLabel === 'Rest in seconds').length;
beforeEach(() => { focus = jest.spyOn(TextInput.prototype as unknown as { focus: () => void }, 'focus').mockClear(); });
afterEach(() => { focus.mockRestore(); });

/** The box of an iPhone as RCTTextInputComponentView.mm has it: focus (544-561), maxLength (418-440), _setAttributedString (781-810). */
class Native {
  text = ''; sel: [number, number] = [0, 0];
  constructor(text: string) { this.text = text; this.sel = [text.length, text.length]; }
  focus() { if (box().props.selectTextOnFocus) this.sel = [0, this.text.length]; }
  fromJs(value: string) {
    if (value === this.text) return;
    const at = value.length - (this.text.length - this.sel[0]);
    this.text = value;
    this.sel = at >= 0 ? [at, at] : [value.length, value.length];
  }
  key(k: string) {
    const [a, b] = this.sel;
    if (k === '<') {
      const from = a === b ? Math.max(0, a - 1) : a;
      const next = this.text.slice(0, from) + this.text.slice(b);
      const changed = next !== this.text; this.text = next; this.sel = [from, from];
      return changed;
    }
    if (4 - this.text.length + (b - a) <= 0) return false;
    this.text = this.text.slice(0, a) + k + this.text.slice(b); this.sel = [a + 1, a + 1];
    return true;
  }
}
const tap = async () => { const before = told(); await open(); const n = new Native(box().props.value); if (told() === before + 1) n.focus(); return n; };
const type = async (n: Native, keys: string) => { for (const k of keys) { if (n.key(k)) await fireEvent.changeText(box(), n.text); n.fromJs(box().props.value); } };

describe.each(LOOKS)('LS3 on %s', (_whose, look) => {
  it('SEL an iPhone: one opening, one selection, through every other change of the page while two digits are typed', async () => {
    const onChange = jest.fn();
    const drawn = look.drawn;
    const steps: [Partial<Look>, Look['row']][] = [
      [{ drawn }, rowWith(2, { sets: 4 })],
      [{ drawn: drawn && { ...drawn, held: true, dim: false } }, rowWith(2)],
      [{ drawn: drawn && { ...drawn, buttonsOff: true, dim: true } }, rowWith(2, { unit: 'seconds' })],
      [{ drawn: drawn && { ...drawn, load: false } }, rowWith(2)],
      [{ drawn, under: 'Saved as you change it.' }, rowWith(2)],
      [{ drawn, under: 'Offline', call: { hint: 'h', onPress: nothing } }, rowWith(2)],
      [{ drawn, rounds: 3, place: 'Exercise 2 of 5', letter: 'B' }, rowWith(2)],
      [{ drawn, name: null }, rowWith(2, { weight_lbs: null })],
      [{ drawn }, rowWith(20)],
    ];
    await show(given(look, rowWith(120), onChange));
    await open();
    for (const [more, row] of steps) await screen.rerender(on(given(more, row, onChange)));
    const before = Dimensions.get('window');
    await act(async () => { Dimensions.set({ window: { width: 320, height: 568, scale: 2, fontScale: 1.3 }, screen: { width: 320, height: 568, scale: 2, fontScale: 1.3 } }); });
    await act(async () => { Dimensions.set({ window: before, screen: before }); });
    if (drawn) { await screen.rerender(on(given({ drawn: { ...drawn, boxesOff: true } }, rowWith(20), onChange))); await screen.rerender(on(given({ drawn }, rowWith(20), onChange))); }
    expect([told(), isBox(), box().props.value, onChange.mock.calls.length]).toEqual([1, true, '20', 0]);
  });
  it('TWO two taps before the page is drawn again: one box, told once; the last word of the box beside it does not close it', async () => {
    await show(<Page {...look} first={120} />);
    const load = screen.getByLabelText('Load in pounds');
    await fireEvent(load, 'focus');
    const it = screen.getByLabelText('Rest, 2 minutes');
    await act(async () => { fireEvent.press(it); fireEvent.press(it); });
    expect([told(), isBox()]).toEqual([1, true]);
    await fireEvent(load, 'blur');
    await fireEvent(screen.getByLabelText('Sets'), 'blur');
    expect([told(), isBox(), kept.rest]).toEqual([1, true, 120]);
  });
  it('EDGE where a tap meets a box the save has just shut: the box is open, and a later tap can use it', async () => {
    if (!look.drawn) return;
    const onChange = jest.fn();
    await show(given(look, rowWith(120), onChange));
    await open();
    await screen.rerender(on(given({ drawn: { ...look.drawn, boxesOff: true, held: true } }, rowWith(120), onChange)));
    await fireEvent(box(), 'blur');
    expect([isBox(), words(), onChange.mock.calls]).toEqual([false, '2:00', []]);
    await open();
    expect([isBox(), told()]).toEqual([false, 1]);
  });
  it.each([[120, '20', 20], [120, '9', 9], [120, '0', 0], [120, '9999', 9999], [120, '12345', 1234], [90, '<', 0], [90, '<45', 45], [0, '30', 30], [3600, '5', 5], [120, '045', 45]])(
    'NUM an iPhone: %d, then %s, is %d in the box, in the row and in the words', async (first, keys, then) => {
      await show(<Page {...look} first={first} />);
      const n = await tap();
      await type(n, keys);
      expect([Number(n.text || 0), kept.rest]).toEqual([then, then]);
      await fireEvent(box(), 'blur');
      expect([kept.rest, isBox(), words()]).toEqual([then, false, then === 0 ? 'none' : `${Math.floor(then / 60)}:${String(then % 60).padStart(2, '0')}`]);
    });
  it('WALK 400 steps by chance: what stands in the box is what is kept, and one selection for one opening', async () => {
    let seed = 1196;
    const dice = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    await show(<Page {...look} first={120} />);
    let n: Native | null = null; let openings = 0;
    for (let i = 0; i < 400; i++) {
      const what = dice(12);
      if (!n) { n = await tap(); openings += 1; }
      else if (what < 6) await type(n, String(dice(10)));
      else if (what === 6) await type(n, '<');
      else if (what === 7) { await press('Increase rest'); n.fromJs(box().props.value); }
      else if (what === 8) { if (kept.rest) await press('Decrease rest'); n.fromJs(box().props.value); }
      else if (what === 9) { const to = dice(600); await act(async () => kept.set(to)); n.fromJs(box().props.value); }
      else { await fireEvent(box(), 'blur'); n = null; }
      if (n) expect([i, Number(box().props.value || 0), Number(n.text || 0)]).toEqual([i, kept.rest, kept.rest]);
      expect(told()).toBe(openings);
    }
    console.log(`LS3 WALK openings ${openings}`);
  });
  it.each([['Increase rest', 120, '20'], ['Increase rest', 90, '20'], ['Decrease rest', 120, '45'], ['Increase rest', 5, '45']])(
    'PLUS an iPhone: %s at %d while the old number is still selected, then %s: the number typed is the number kept', async (button, first, keys) => {
      await show(<Page {...look} first={first} />);
      const n = await tap();
      await press(button);
      n.fromJs(box().props.value);
      const at = `${n.text.slice(0, n.sel[0])}|${n.text.slice(n.sel[0])}`;
      await type(n, keys);
      expect({ cursor: at, kept: kept.rest }).toEqual({ cursor: 'selected', kept: Number(keys) });
    });
  it('AND Android: the end of an older keyboard that comes just after the tap; listeners do not pile up', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const down = () => act(async () => { DeviceEventEmitter.emit('keyboardDidHide', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 844, width: 390, height: 0 } }); });
      const listening = () => DeviceEventEmitter.listenerCount('keyboardDidHide');
      await show(<Page {...look} first={120} />);
      const rest = listening();
      for (let i = 0; i < 3; i++) { await open(); expect(listening()).toBe(rest + 1); await down(); expect([listening(), isBox()]).toEqual([rest, false]); }
      await open();
      await type(new Native('120'), '');
      await fireEvent.changeText(box(), '');
      await down();
      expect([kept.rest, words(), isBox()]).toEqual([0, 'none', false]);
      await open();
      await act(async () => { screen.unmount(); });
      expect(listening()).toBeLessThanOrEqual(rest);
    } finally { os.restore(); }
  });
});

function known(part: Part): Part {
  const { marginStart, borderLeftWidth = 0, ...style } = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, any>;
  if (marginStart != null) style.marginLeft = marginStart;
  if (borderLeftWidth) style.paddingLeft = borderLeftWidth + (style.paddingLeft ?? style.paddingHorizontal ?? style.padding ?? 0);
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const said = (part: Part | string): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : (part.children ?? []).map(said).join(''));
const nameOf = ({ part }: Placed) => String(part.props.accessibilityLabel ?? said(part));
const partsOf = (part: Part): Part[] => [part, ...(part.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : partsOf(c)))];
const within = (part: Part, id: string): Part | undefined => (part.props.testID === id ? part
  : (part.children ?? []).reduce<Part | undefined>((hit, c) => hit ?? (typeof c === 'string' ? undefined : within(c, id)), undefined));

describe.each(LOOKS)('LS3 LAYOUT on %s', (_whose, look) => {
  const before = Dimensions.get('window');
  afterAll(() => Dimensions.set({ window: before, screen: before }));
  const IOS = [0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];
  const ASKED = [0.82, 1, 1.3, 2];
  it.each([320, 360, 375, 390, 393, 402, 414, 420, 430, 440])('%d wide, at every text size of an iPhone and at the edge of the rule: the tap moves nothing and turns no line', async (width) => {
    const lines: string[] = []; const wrong: string[] = [];
    const edge = (width - 253) / 58;
    for (const fontScale of [...IOS, ...ASKED, edge - 0.001, edge, edge + 0.001]) {
      const window = { width, height: 844, scale: 3, fontScale };
      Dimensions.set({ window, screen: window });
      for (const first of [120, 0, 3599]) {
        await show(<Page {...look} first={first} />);
        const laid = () => onPhone([known(within([screen.toJSON()].flat()[0] as unknown as Part, 'any-exercise-page')!)], window);
        const labelOf = (all: Placed[]) => { const minus = all.findIndex((p) => nameOf(p) === 'Decrease rest'); return all.slice(0, minus).reverse().find((p) => p.part.type === 'Text' && said(p.part))!; };
        const others = (all: Placed[]) => {
          const [from, to] = ['Decrease rest', 'Increase rest'].map((name) => all.findIndex((p) => nameOf(p) === name));
          const minus = partsOf(all[from].part);
          return all.filter((p, i) => i <= from || i >= to || minus.includes(p.part)).filter((p) => p.part !== labelOf(all).part)
            .map(({ part, ...at }) => [part.props.testID ?? part.props.accessibilityLabel ?? part.type, ...[at.x, at.y, at.width, at.height].map((n) => Math.round(n * 10) / 10)].join(' '));
        };
        const closed = laid();
        await open();
        const opened = laid();
        const [a, b] = [labelOf(closed), labelOf(opened)];
        const minus = opened.find((p) => nameOf(p) === 'Decrease rest')!;
        const [x, y] = [others(closed), others(opened)];
        const moved = x.filter((l, i) => l !== y[i]);
        const turned = Math.round(b.height / (26 * fontScale));
        const where = `${width} at ${fontScale.toFixed(3)} rest ${first}`;
        if (moved.length || x.length !== y.length || turned !== 1 || Math.abs(a.height - b.height) > 0.1 || Math.abs(a.y - b.y) > 0.1) wrong.push(`${where}: ${moved.slice(0, 3).join('; ')} lines ${turned}`);
        if (first === 120) lines.push(`${where}: "${said(b.part)}" ${b.y + b.height > minus.y ? `beside, room ${(minus.x - b.x - b.width).toFixed(1)}` : 'over its buttons'}`);
        await act(async () => { screen.unmount(); });
      }
    }
    console.log(`LS3 LAYOUT ${_whose}\n${lines.join('\n')}`);
    expect(wrong).toEqual([]);
  });
});
