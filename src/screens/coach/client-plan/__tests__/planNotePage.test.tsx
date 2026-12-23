/**
 * PLAN-DAY-SEND-M part 2: the page of the note by itself: what is typed is what the day gets, and what a web picture cannot
 * show: the keyboard of an iPhone, and the places the phone's own layout engine gives (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { canStepBack, openDraft, saveBody, stepBack, type PlanDraft } from '../planDraft';
import PlanNotePage from '../PlanNotePage';
import type { PlanDay } from '../planTypes';

type Node = { props: Record<string, any>; parent: Node | null; children: (Node | string)[] };
const flat = (n: Node) => (StyleSheet.flatten(n.props.style) ?? {}) as Record<string, any>;
const holds = (n: Node, id: string): boolean => n.props.testID === id || n.children.some((c) => typeof c !== 'string' && holds(c, id));
const ROW = { order: 1, exercise_external_id: 'squat', sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false };
const day = (note: string | null, name = 'Full body A') => openDraft({ id: 'd', day: '2026-10-13', name, type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note, kept_earlier: false, exercises: [ROW], removed: [] } as unknown as PlanDay);

let now: PlanDraft;
const close = jest.fn();
const show = async (note: string | null = null, { still = true, first = 'Jordan', name = 'Full body A', insets = { top: 47, bottom: 34 }, frame = { width: 390, height: 844 } }: { still?: boolean; first?: string | null; name?: string; insets?: { top: number; bottom: number }; frame?: { width: number; height: number } } = {}) => {
  now = day(note, name);
  close.mockClear();
  return render(
    <SafeAreaProvider initialMetrics={{ insets: { ...insets, left: 0, right: 0 }, frame: { x: 0, y: 0, ...frame } }}>
      <PlanNotePage draft={now} first={first} still={still} onChange={(next) => { now = next; }} onClose={close} />
    </SafeAreaProvider>,
  );
};
const box = () => screen.getByTestId('plan-note-box');
const type = (words: string) => fireEvent.changeText(box(), words);

it('names the workout, its day and the client; the keyboard opens for a box of 500 letters with what the day has', async () => {
  await show('Go slow.');
  for (const words of ['Full body A', 'Tue, Oct 13', 'Your note to Jordan', 'Shown above the workout']) expect(screen.getByText(words)).toBeTruthy();
  expect([box().props.value, box().props.maxLength, box().props.autoFocus, box().props.multiline, box().props.accessibilityLabel]).toEqual(['Go slow.', 500, true, true, 'Your note to Jordan']);
  expect(flat(box() as unknown as Node).fontFamily).toBe('CormorantGaramond_400Regular_Italic'); // as the client reads it
  expect(screen.getByTestId('plan-note').props.animationType).toBe('none'); // the phone wants less motion
  await screen.unmount();
  await show(null, { first: null, still: false });
  expect(screen.getByTestId('plan-note').props.animationType).toBe('slide');
  expect(screen.getByText('Your note to your client')).toBeTruthy();
});
it('every letter is in the day at once and the whole visit is one step', async () => {
  await show();
  for (const words of ['F', 'Fe', 'Fewer reps today.']) await type(words);
  expect(saveBody(now)?.note).toBe('Fewer reps today.');
  now = stepBack(now);
  expect([saveBody(now), canStepBack(now)]).toEqual([null, false]);
});
it.each([
  ['line breaks stay', null, 'Slow today.\nRest more.', 'Slow today.\nRest more.'], ['500 letters', null, 'x'.repeat(500), 'x'.repeat(500)],
  ['only spaces are no note', null, '   \n ', undefined], ['emptied', 'Go slow.', '', null], ['emptied to spaces', 'Go slow.', '  ', null], ['typed back as it was', 'Go slow.', 'Go slow.', undefined],
])('%s', async (_what, had, typed, sent) => {
  await show(had);
  await type('something else');
  await type(typed);
  expect(saveBody(now)?.note).toBe(sent); // undefined: there is nothing to send
  expect(box().props.value).toBe(typed); // the box keeps the words as they were typed
});
it('Done, Back and the Back of an Android phone do the same: they close, the words are in the day', async () => {
  const ways = [() => fireEvent.press(screen.getByTestId('plan-note-done')), () => fireEvent.press(screen.getByLabelText('Back')), () => fireEvent(screen.getByTestId('plan-note'), 'requestClose')];
  for (const way of ways) {
    await show();
    await type('Go slow.');
    await way();
    expect([close.mock.calls.length, saveBody(now)?.note]).toEqual([1, 'Go slow.']);
    await screen.unmount();
  }
});

/** For phoneScreen.ts: plain parts, and the upright letters, because it does not find the file of the italic; they are wider, on the same line height. */
const known = (p: Part): Part => {
  const style = { ...(StyleSheet.flatten(p.props.style as object) as Record<string, unknown>) };
  if (typeof style.fontFamily === 'string') style.fontFamily = style.fontFamily.replace('_Italic', '');
  return { type: p.type, props: { ...p.props, style }, children: p.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
};
const end = (p: Placed) => p.y + p.height;
const PHONES = [[320, 568, 20, 0, 216], [360, 640, 24, 0, 250], [375, 667, 20, 0, 260], [390, 844, 47, 34, 336]] as const;
describe('on the phone', () => {
  const before = Dimensions.get('window');
  afterAll(() => Dimensions.set({ window: before, screen: before }));

  it.each(PHONES)('%d by %d: with the keyboard up Done stands whole above it at every size of text, and there is room to write', async (width, height, top, bottom, keyboard) => {
    for (const fontScale of [1, 1.3, 2]) for (const [first, name] of [['Jordan', 'Full body A'], ['Bartholomew', 'Upper body strength with a very long name that the coach typed in']]) {
      const window = { width, height, scale: 3, fontScale };
      Dimensions.set({ window, screen: window });
      await show('Fewer reps today. Go slow.', { first, name, insets: { top, bottom }, frame: { width, height } });
      // The view that rises with the keyboard stands around the bar and the page, from the window's top on.
      let lift = screen.getByTestId('plan-note-done') as unknown as Node;
      while (!holds(lift, 'plan-note-back')) lift = lift.parent!;
      expect(typeof lift.props.onLayout).toBe('function');
      for (let n = lift; n.parent; n = n.parent) expect([n.parent.children.indexOf(n as never), flat(n.parent).paddingTop ?? 0]).toEqual([0, 0]);
      await fireEvent(lift as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } }, persist: () => undefined });
      await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: height - keyboard, width, height: keyboard } }); });
      const all = onPhone([known(screen.getByTestId('plan-note-page') as unknown as Part)], { width, height, fontScale });
      const at = (id: string) => all.find((p) => p.part.props.testID === id)!;
      const [area, done] = [at('plan-note-page-scroll'), at('plan-note-done')];
      expect([end(done) <= height - keyboard - 8, done.height >= 54, done.y >= end(area), Math.round(done.x), Math.round(done.x + done.width)]).toEqual([true, true, true, 24, width - 24]);
      // The page brings the line in use into this room (keepInView.ts): it holds a line of the box.
      expect(area.height).toBeGreaterThanOrEqual(32 * fontScale);
      await type('Go slow and rest. '.repeat(28).slice(0, 500));
      const long = onPhone([known(screen.getByTestId('plan-note-page') as unknown as Part)], { width, height, fontScale }).find((p) => p.part.props.testID === 'plan-note-box')!;
      expect(Math.abs(long.height - Math.max(168, height * 0.32))).toBeLessThan(1); // a long note scrolls in its box
      await screen.unmount();
    }
  }, 120_000);
});
