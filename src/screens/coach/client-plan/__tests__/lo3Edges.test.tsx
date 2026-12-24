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
function Page({ first, ...look }: Pick<Look, 'drawn'> & { first: number }) {
  const [row, setRow] = useState(() => rowWith(first));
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
  it.each([...[320, 360, 375, 384, 390, 393, 402, 411, 414, 430, 440].flatMap((w) => [0, 0.004].map((over) => [w, Math.floor(((w - 253) / 58) * 1000) / 1000 + over] as const)),
    ...[320, 360, 384, 411].flatMap((w) => [0.85, 1.15, 1.5, 1.8].map((f) => [w, f] as const))])(
    '%d wide, text times %d: a tap on the rest moves nothing and turns no line, and the label says that it is in seconds where it has the room', async (width, fontScale) => {
      const window = { width, height: 844, scale: 3, fontScale };
      Dimensions.set({ window, screen: window });
      await show(<Page {...look} first={120} />);
      const laid = () => onPhone([known(within([screen.toJSON()].flat()[0] as unknown as Part, 'any-exercise-page')!)], window);
      const labelOf = (all: Placed[]) => { const minus = all.findIndex((p) => nameOf(p) === 'Decrease rest'); return all.slice(0, minus).reverse().find((p) => p.part.type === 'Text' && said(p.part))!; };
      const closed = laid();
      await fireEvent.press(screen.getByLabelText('Rest, 2 minutes'));
      const open = laid();
      // All but what stands between minus and plus of the rest: its words with their button, or its box.
      const others = (all: Placed[]) => {
        const [from, to] = ['Decrease rest', 'Increase rest'].map((name) => all.findIndex((p) => nameOf(p) === name));
        const minus = partsOf(all[from].part);
        return all.filter((p, i) => i <= from || i >= to || minus.includes(p.part))
          .map(({ part, ...at }) => [part.props.testID ?? part.props.accessibilityLabel ?? part.type, ...[at.x, at.y, at.width, at.height].map((n) => Math.round(n * 10) / 10)].join(' '));
      };
      expect(others(open)).toEqual(others(closed));
      expect([closed, open].map((all) => said(labelOf(all).part))).toEqual(['Rest', width < 253 + 58 * fontScale ? 'Rest' : 'Rest (s)']);
      expect(Math.round(labelOf(open).height / (26 * fontScale))).toBe(1);
    });
});
