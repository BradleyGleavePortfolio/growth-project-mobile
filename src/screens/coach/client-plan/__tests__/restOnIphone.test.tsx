/**
 * LS review of #1196, round 2: "2:00" is tapped on an iPhone and 20 is typed.
 *
 * What an iPhone does with a box, as React Native 0.85.3 has it (RCTTextInputComponentView.mm): `autoFocus` makes the box the one
 * in use as it comes on the page and nothing more (didMoveToWindow), so the cursor stands behind the old number.
 * `selectTextOnFocus` is read in one place, the command `focus`, which a tap on a box sends and `ref.focus()` too. Android
 * selects either way. Red at the head it is made from: the 2 stands behind 120, the 0 is one digit too many, and the rest is 1202.
 */
import React, { useState } from 'react';
import { DeviceEventEmitter, Dimensions, StyleSheet, TextInput } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { ExercisePageLook } from '../PlanExercisePage';

type Look = React.ComponentProps<typeof ExercisePageLook>;
const DRAWN: NonNullable<Look['drawn']> = { i: 0, facts: null, card: {}, load: true, buttonsOff: false, boxesOff: false, held: false, dim: false };
const LOOKS: [string, Pick<Look, 'drawn'>][] = [['the workout builder', { drawn: DRAWN }], ['a client\'s day', {}]];
const nothing = () => undefined;
const rowWith = (rest_seconds: number | null): Look['row'] => ({ sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: 155, rest_seconds });

/** The page as it is given its row, and as it says a change. */
const given = (look: Pick<Look, 'drawn'>, row: Look['row'], onChange: Look['onChange']) => (
  <ExercisePageLook id="any-exercise" title="Full body A" under={null} letter="A" name="Bench press" rounds={null} clientFirst={null} place={null} remove={null} {...look}
    row={row} note={{ value: '', max: 500, label: 'A label', spoken: 'A spoken name' }} can={{ up: true, down: true }} onChange={onChange}
    onNote={nothing} onMove={nothing} onSwap={nothing} onRemove={nothing} onClose={nothing} />
);
function Page({ first, timed, ...look }: Pick<Look, 'drawn'> & { first: number; timed?: number }) {
  const [row, setRow] = useState<Look['row']>(() => ({ ...rowWith(first), ...(timed ? { unit: 'seconds', reps_or_duration_seconds: timed } : null) }));
  return given(look, row, (change) => setRow({ ...row, ...change }));
}
const client = new QueryClient();
const on = (page: React.ReactElement) => <QueryClientProvider client={client}>{page}</QueryClientProvider>;
const show = async (page: React.ReactElement) => { await render(on(page)); await screen.findByTestId('any-exercise-done'); };
const box = () => screen.getByLabelText('Rest in seconds');
const isBox = () => screen.queryByLabelText('Rest in seconds') !== null;
const words = () => screen.getByLabelText(/^Rest, /).props.children;
let focus: jest.SpyInstance;
/** How often the box of the rest was told to come into use, by the command that a tap on a box sends. */
const told = () => focus.mock.contexts.filter((it) => (it as unknown as { props: { accessibilityLabel?: string } }).props.accessibilityLabel === 'Rest in seconds').length;
beforeEach(() => { focus = jest.spyOn(TextInput.prototype as unknown as { focus: () => void }, 'focus').mockClear(); });
afterEach(() => { focus.mockRestore(); });

/**
 * LS review of #1196, round 3: what stands in a box of an iPhone, as RCTTextInputComponentView.mm has it. A box that is told to come
 * into use selects its text if it asks for that. A new number that comes from the app puts the cursor as far from the end as the
 * selection began, so in front of it when all of the old one was selected; only the command setSelection selects it again.
 */
class Native {
  text: string;
  sel: [number, number];
  constructor(readonly part: () => ReturnType<typeof screen.getByLabelText>) {
    this.text = part().props.value;
    this.sel = part().props.selectTextOnFocus ? [0, this.text.length] : [this.text.length, this.text.length];
  }
  fromApp() {
    const { value } = this.part().props;
    if (value === this.text) return;
    const at = Math.max(0, value.length - (this.text.length - this.sel[0]));
    [this.text, this.sel] = [value, [at, at]];
  }
  async type(keys: string) {
    for (const key of keys) {
      const [from, to] = this.sel;
      if (this.text.length - (to - from) >= this.part().props.maxLength) continue; // the phone takes no digit more
      this.text = this.text.slice(0, from) + key + this.text.slice(to);
      this.sel = [from + 1, from + 1];
      await fireEvent.changeText(this.part(), this.text);
      this.fromApp();
    }
  }
}
let inHand: Native | null = null;
const phoneBox = TextInput.prototype as unknown as { setSelection?: (from: number, to: number) => void };
beforeEach(() => { inHand = null; phoneBox.setSelection = (from, to) => { inHand?.fromApp(); if (inHand) inHand.sel = [from, to]; }; });
afterEach(() => { delete phoneBox.setSelection; });

describe.each(LOOKS)('on an iPhone, the page of %s', (_whose, look) => {
  it.each([
    ['Rest in seconds', 'Increase rest', 120, '20'], ['Rest in seconds', 'Increase rest', 90, '20'], ['Rest in seconds', 'Decrease rest', 120, '45'], ['Rest in seconds', 'Increase rest', 5, '45'],
    ['Sets', 'Increase sets', 0, '5'], ['Reps', 'Decrease reps', 0, '12'], ['Load in pounds', 'Increase load', 0, '60'],
  ])('%s is tapped, then "%s" (a rest of %d), then %s is typed: that is the number', async (label, button, first, keys) => {
    await show(<Page {...look} first={first} />);
    const part = () => screen.getByLabelText(label);
    if (label === 'Rest in seconds') await fireEvent.press(screen.getByLabelText(/^Rest, /)); else await fireEvent(part(), 'focus');
    inHand = new Native(part);
    await fireEvent.press(screen.getByRole('button', { name: button }));
    inHand.fromApp();
    expect(inHand.sel).toEqual([0, inHand.text.length]);
    await inHand.type(keys);
    expect(part().props.value).toBe(keys);
    await inHand.type('0'); // no number is selected again under the thumb
    expect(part().props.value).toBe(`${keys}0`);
  });
  it.each([[120, 'Rest, 2 minutes', '20', '0:20'], [120, 'Rest, 2 minutes', '45', '0:45'], [90, 'Rest, 1 minute 30 seconds', '10', '0:10'], [0, 'Rest, none', '20', '0:20']])(
    'a rest of %d (%s) is tapped and %s is typed: it reads %s', async (first, spoken, keys, then) => {
      await show(<Page {...look} first={first} />);
      await fireEvent.press(screen.getByLabelText(spoken));
      let selected = told() > 0 && box().props.selectTextOnFocus === true;
      for (const key of keys) {
        const text = selected ? key : `${box().props.value}${key}`;
        selected = false;
        if (text.length <= box().props.maxLength) await fireEvent.changeText(box(), text); // the phone takes no digit more
      }
      await fireEvent(box(), 'blur');
      expect(words()).toBe(then);
    });
  it('the box of the rest comes into use once for each opening: a letter, an undo and a newer number from elsewhere do not select it again under the thumb', async () => {
    const onChange = jest.fn();
    await show(given(look, rowWith(120), onChange));
    expect(told()).toBe(0);
    await fireEvent.press(screen.getByLabelText('Rest, 2 minutes'));
    expect(told()).toBe(1);
    await fireEvent.changeText(box(), '2');
    for (const rest of [2, 120, 45, 120]) await screen.rerender(on(given({ drawn: look.drawn && { ...look.drawn } }, rowWith(rest), onChange)));
    expect([told(), box().props.value, onChange.mock.calls]).toEqual([1, '120', [[{ rest_seconds: 2 }]]]);
    await fireEvent(box(), 'blur');
    expect([told(), isBox()]).toEqual([1, false]);
    await fireEvent.press(screen.getByLabelText('Rest, 2 minutes'));
    expect(told()).toBe(2);
  });
  it('the keyboard closes: the box is left once, and the number is handed on once; the keyboard of another box, still on its way down, does not close it', async () => {
    const onChange = jest.fn();
    const down = () => act(async () => { DeviceEventEmitter.emit('keyboardDidHide', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 844, width: 390, height: 0 } }); });
    await show(given(look, rowWith(120), onChange));
    await fireEvent.press(screen.getByLabelText('Rest, 2 minutes'));
    await down();
    expect(isBox()).toBe(true);
    await fireEvent.changeText(box(), '20');
    await screen.rerender(on(given(look, rowWith(20), onChange)));
    await fireEvent(box(), 'blur');
    await down();
    expect([words(), isBox(), onChange.mock.calls]).toEqual(['0:20', false, [[{ rest_seconds: 20 }]]]);
  });
});

/** What the layout tool does not know, as what it is on a phone: every language of the app is read from the left. */
function known(part: Part): Part {
  const { marginStart, borderLeftWidth = 0, ...style } = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, any>;
  if (marginStart != null) style.marginLeft = marginStart;
  if (borderLeftWidth) style.paddingLeft = borderLeftWidth + (style.paddingLeft ?? style.paddingHorizontal ?? style.padding ?? 0);
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const said = (part: Part | string): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : (part.children ?? []).map(said).join('')); // an icon is a letter of its own font
const nameOf = ({ part }: Placed) => String(part.props.accessibilityLabel ?? said(part));
const partsOf = (part: Part): Part[] => [part, ...(part.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : partsOf(c)))];
const within = (part: Part, id: string): Part | undefined => (part.props.testID === id ? part
  : (part.children ?? []).reduce<Part | undefined>((hit, c) => hit ?? (typeof c === 'string' ? undefined : within(c, id)), undefined));

describe.each(LOOKS)('as the phone lays it out, the page of %s', (_whose, look) => {
  const before = Dimensions.get('window');
  afterAll(() => Dimensions.set({ window: before, screen: before }));
  // Where "Rest (s)" has no room beside its buttons and "Rest" has, the label stays "Rest": else its line would turn on the tap.
  const NO_ROOM = ['320 at 1.3', '320 at 2', '360 at 2'];
  it.each([320, 360, 390, 430].flatMap((width) => [0.82, 1, 1.3, 2].flatMap((fontScale) => [[width, fontScale, 'Rest', '2 minutes'], [width, fontScale, 'Time', '45 seconds']] as const)))(
    '%d wide, text times %d, %s: a tap on it moves nothing and turns no line, and the label says that it is in seconds where it has the room', async (width, fontScale, name, spoken) => {
      const window = { width, height: 844, scale: 3, fontScale };
      Dimensions.set({ window, screen: window });
      await show(<Page {...look} first={120} timed={name === 'Time' ? 45 : undefined} />);
      const laid = () => onPhone([known(within([screen.toJSON()].flat()[0] as unknown as Part, 'any-exercise-page')!)], window);
      const labelOf = (all: Placed[]) => { const minus = all.findIndex((p) => nameOf(p) === `Decrease ${name.toLowerCase()}`); return all.slice(0, minus).reverse().find((p) => p.part.type === 'Text' && said(p.part))!; };
      const closed = laid();
      await fireEvent.press(screen.getByLabelText(`${name}, ${spoken}`));
      const open = laid();
      // All but what stands between minus and plus of the rest: its words with their button, or its box.
      const others = (all: Placed[]) => {
        const [from, to] = ['Decrease', 'Increase'].map((way) => all.findIndex((p) => nameOf(p) === `${way} ${name.toLowerCase()}`));
        const minus = partsOf(all[from].part);
        return all.filter((p, i) => i <= from || i >= to || minus.includes(p.part))
          .map(({ part, ...at }) => [part.props.testID ?? part.props.accessibilityLabel ?? part.type, ...[at.x, at.y, at.width, at.height].map((n) => Math.round(n * 10) / 10)].join(' '));
      };
      expect(others(open)).toEqual(others(closed));
      expect([closed, open].map((all) => said(labelOf(all).part))).toEqual([name, NO_ROOM.includes(`${width} at ${fontScale}`) ? name : `${name} (s)`]);
      expect(Math.round(labelOf(open).height / (26 * fontScale))).toBe(1);
    });
});
