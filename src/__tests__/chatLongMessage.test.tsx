/**
 * A reader at the newest message of a one-to-one chat, and something tall: a long message sent or received, or a picture
 * that loads late. The phone tells a list its new length first and the size of the new row after it, so the list's own
 * scrollToEnd guesses the new row at the usual height and stops short: the end of the message stays under the box.
 */
import React, { useRef } from 'react';
import { AccessibilityInfo, FlatList, Text, VirtualizedList } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { useNewestInView } from '../ui/layout/keepInView';

type Row = { id: string; height: number };
type Host = NonNullable<ReturnType<RenderResult['getByTestId']>>;
const FULL = 400;
const went = { to: 0, view: FULL };
const page = { content: 0, own: { current: () => undefined as void } };

function Chat({ rows }: { rows: Row[] }) {
  const list = useRef<FlatList<Row>>(null);
  const { toNewest, keepPlace } = useNewestInView(list);
  page.own.current = toNewest;
  return <FlatList testID="chat" ref={list} data={rows} initialNumToRender={50} keyExtractor={(r) => r.id} renderItem={({ item }) => <Text testID={item.id}>{item.id}</Text>} {...keepPlace} />;
}

const cellOf = (u: RenderResult, id: string) => {
  let node: Host = u.getByTestId(id);
  while (!node.props.onLayout) node = node.parent as Host;
  return node;
};
async function drawn(u: RenderResult, rows: Row[], fresh: Row[]) {
  page.content = rows.reduce((sum, r) => sum + r.height, 0);
  await fireEvent(u.getByTestId('chat'), 'contentSizeChange', 360, page.content);
  for (const r of fresh) {
    const y = rows.slice(0, rows.indexOf(r)).reduce((sum, x) => sum + x.height, 0);
    await fireEvent(cellOf(u, r.id), 'layout', { nativeEvent: { layout: { x: 0, y, width: 360, height: r.height } } });
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  went.view = FULL;
  const stop = (y: number) => { went.to = Math.max(0, Math.min(y, page.content - went.view)); };
  jest.spyOn(VirtualizedList.prototype, 'scrollToOffset').mockImplementation(({ offset }: { offset: number }) => stop(offset));
  // the phone's own way to the end knows the real length: a fix may use it
  jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: () => stop(Infinity) } as never);
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

const tall = async (u: RenderResult, height: number) => { went.view = height; await fireEvent(u.getByTestId('chat'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height } } }); };
const scrolled = (u: RenderResult) => fireEvent.scroll(u.getByTestId('chat'), { nativeEvent: { contentOffset: { x: 0, y: went.to }, contentSize: { width: 360, height: page.content }, layoutMeasurement: { width: 360, height: went.view } } });
const under = () => page.content - went.view - went.to; // what is left under the box
async function atNewest() {
  const rows: Row[] = Array.from({ length: 30 }, (_x, i) => ({ id: `r${i}`, height: 60 }));
  const u = await render(<Chat rows={rows} />);
  await tall(u, FULL);
  await drawn(u, rows, rows);
  went.to = page.content - FULL;
  await scrolled(u);
  return { u, rows };
}

it.each([
  ['a message of the usual height arrives', 60, false, false, FULL],
  ['a long message arrives', 320, false, false, FULL],
  ['a long message arrives, with the keyboard up', 320, false, false, 180],
  ['a long message arrives, with reduced motion', 320, false, true, FULL],
  ['the reader sends a long message', 320, true, false, FULL],
  ['the reader sends a long message, with reduced motion', 320, true, true, FULL],
])('%s: all of it is in view', async (_what, height, own, reduced, view) => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  const { u, rows } = await atNewest();
  await tall(u, view);
  await scrolled(u);
  const more = [...rows, { id: 'new', height }];
  await u.rerender(<Chat rows={more} />);
  if (own) page.own.current();
  await drawn(u, more, [more[30]]);
  if (own) await act(async () => { jest.advanceTimersByTime(60); });
  await scrolled(u);
  expect(under()).toBe(0);
});

it('a picture in the newest message loads late and makes it taller: all of it is in view', async () => {
  const { u, rows } = await atNewest();
  const more = [...rows, { id: 'new', height: 60 }];
  await u.rerender(<Chat rows={more} />);
  await drawn(u, more, [more[30]]);
  await scrolled(u);
  more[30] = { id: 'new', height: 300 };
  await drawn(u, more, [more[30]]);
  await scrolled(u);
  expect(under()).toBe(0);
});
