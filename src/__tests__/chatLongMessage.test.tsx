/**
 * A reader at the newest message of a one-to-one chat, and something tall: a long message sent or received, or a picture
 * that loads late. The phone tells a list its new length first and the size of the new row after it, so the list's own
 * scrollToEnd guesses the new row at the usual height and stops short: the end of the message stays under the box.
 */
import React, { useRef } from 'react';
import { AccessibilityInfo, FlatList, Platform, Text, VirtualizedList } from 'react-native';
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
  return <FlatList testID="chat" ref={list} data={rows} keyExtractor={(r) => r.id} renderItem={({ item }) => <Text testID={item.id}>{item.id}</Text>} {...keepPlace} />;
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

// PHONE-FINDS-3-M: on Android a chat sometimes opened with its newest message under the writing line. There a scroll that is asked
// for in the same frame as a new layout is carried out before that layout (MountItemDispatcher: all commands first), so it stops at
// the old end. The phone below does the same: what a list is told to do in a frame, it does with the length of the frame before.
describe('Android, where a scroll is carried out before the layout of its own frame', () => {
  const phone = { content: 0, view: FULL };
  const bottom = () => phone.content - phone.view - went.to;
  const nextFrame = () => act(async () => { jest.advanceTimersByTime(16); });
  const rows: Row[] = Array.from({ length: 30 }, (_x, i) => ({ id: `r${i}`, height: 60 }));
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
    phone.content = 0;
    phone.view = FULL;
    went.to = 0;
    jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: () => { went.to = Math.max(0, phone.content - phone.view); } } as never);
  });
  const told = async (u: RenderResult, content: number, view: number) => {
    await fireEvent(u.getByTestId('chat'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: view } } });
    await fireEvent(u.getByTestId('chat'), 'contentSizeChange', 360, content);
    Object.assign(phone, { content, view }); // the frame ends: only now is the list as long as it said
  };
  const scrollTo = async (u: RenderResult, y: number) => {
    went.to = y;
    await fireEvent.scroll(u.getByTestId('chat'), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: phone.content }, layoutMeasurement: { width: 360, height: phone.view } } });
  };

  it('the chat opens, and then the writing line comes: the newest message is over it', async () => {
    const u = await render(<Chat rows={rows} />);
    await told(u, 1800, FULL);
    await nextFrame();
    await told(u, 1800, 320); // the writing line takes its room
    await act(async () => { jest.advanceTimersByTime(300); });
    expect(bottom()).toBe(0);
  });

  it('a reader who moves up in that moment is left alone, also with a finger that has just touched the list', async () => {
    const u = await render(<Chat rows={rows} />);
    await told(u, 1800, FULL);
    await act(async () => { jest.advanceTimersByTime(300); });
    await scrollTo(u, 1400);
    await told(u, 1860, FULL); // a message arrives: still at the newest
    await scrollTo(u, 1390);
    await scrollTo(u, 1200);
    await act(async () => { jest.advanceTimersByTime(300); });
    expect(went.to).toBe(1200);

    await scrollTo(u, 1460); // back at the newest, and another message arrives under a finger
    await told(u, 1920, FULL);
    await fireEvent(u.getByTestId('chat'), 'scrollBeginDrag', { nativeEvent: {} });
    went.to = 1440;
    await act(async () => { jest.advanceTimersByTime(300); });
    expect(went.to).toBe(1440);
  });

  it('a chat that is closed in that moment asks nothing more', async () => {
    const u = await render(<Chat rows={rows} />);
    await told(u, 1800, FULL);
    await u.unmount();
    went.to = 5;
    await act(async () => { jest.advanceTimersByTime(300); });
    expect(went.to).toBe(5);
  });
});
