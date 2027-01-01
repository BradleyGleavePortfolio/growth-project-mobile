import React from 'react';
import { Animated, PanResponder, StyleSheet, type GestureResponderEvent, type PanResponderGestureState } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import MessageBubble from '../MessageBubble';
import { StyleBBubble, timeB } from '../StyleBThread';
import { RomanDraftSheet } from '../RomanDraftSheet';
import { ROMAN_DRAFT_HINT } from '../RomanDraftMark';
import { YOUR_COACH } from '../../../utils/userName';
import { bubbleV2Fields, readThreadV2Fields } from '../threadV2';
import { featureFlags } from '../../../config/featureFlags';
import { HapticService } from '../../../ui/haptics/haptics.service';

let mockReduced = false;
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 34 }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn() },
}));
const context = { coach: 'Sam', client: 'Jordan', isSender: false };
const setFlag = (value: boolean) => Object.defineProperty(featureFlags, 'romanDraftMark', { value });
const base = { id: 'message', body: 'Keep the next run easy.', created_at: '2026-10-15T07:40:00Z' };
const time = new RegExp(new Date(base.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
const cases: Array<[string, Record<string, unknown>, boolean]> = [
  ['draft', { ai_draft_id: 'draft' }, true],
  ['edited draft', { ai_draft_id: 'draft', edited_at: '2026-10-15T07:41:00Z' }, true],
  ['typed', {}, false],
  ['null id', { ai_draft_id: null }, false],
  ['voice', { ai_draft_id: 'draft', voice_url: 'voice.m4a' }, false],
  ['deleted', { ai_draft_id: 'draft', deleted: true }, false],
  ['legacy deleted', { ai_draft_id: 'draft', deleted_at: '2026-10-15T07:41:00Z' }, false],
  ['client authored', { ai_draft_id: 'draft', sender_role: 'client' }, false],
  ['reply quote only', { reply_to: { id: 'parent', kind: 'text', preview: 'Quote', ai_draft_id: 'draft' } }, false],
];
beforeEach(() => {
  setFlag(true);
  mockReduced = false;
  jest.clearAllMocks();
  jest.spyOn(PanResponder, 'create');
  jest.spyOn(Animated, 'timing').mockImplementation(() => ({
    start: (done) => done?.({ finished: true }), stop: jest.fn(), reset: jest.fn(),
  }));
});
afterEach(() => { jest.restoreAllMocks(); setFlag(false); });

it('defaults off even in development', () => {
  // Pins EXPO_PUBLIC_FF_ROMAN_DRAFT_MARK off: this test checks the shipped default.
  const saved = process.env.EXPO_PUBLIC_FF_ROMAN_DRAFT_MARK;
  delete process.env.EXPO_PUBLIC_FF_ROMAN_DRAFT_MARK;
  try {
    jest.isolateModules(() => expect(require('../../../config/featureFlags').featureFlags.romanDraftMark).toBe(false));
  } finally {
    if (saved !== undefined) process.env.EXPO_PUBLIC_FF_ROMAN_DRAFT_MARK = saved;
  }
});

it.each([false, true])('walks every governed message path on side isMe=%s', async (isMe) => {
  for (const [name, row, expected] of cases) {
    const message = { ...base, ...bubbleV2Fields(readThreadV2Fields(row), 'client', null) };
    const u = await render(<MessageBubble message={message} isMe={isMe} onLongPress={jest.fn()}
      draftContext={row.sender_role === 'client' ? undefined : { ...context, isSender: isMe }} />);
    expect({ path: name, marked: Boolean(u.queryByTestId('roman-draft-mark')) }).toEqual({ path: name, marked: expected });
    if (expected) expect(u.getByTestId('roman-draft-mark').props.accessibilityHint).toBe(ROMAN_DRAFT_HINT);
    expect(u.queryByText('Drafted by Roman')).toBeNull();
    // One placement for time, Edited and Pinned on every row, marked or not: inside the bubble, once.
    expect(u.getAllByText(time)).toHaveLength(1);
    expect(within(u.getByLabelText(/^Message/)).getByText(time)).toBeTruthy();
    await u.unmount();
  }
  setFlag(false);
  const u = await render(<MessageBubble message={{ ...base, drafted: true }} isMe={isMe}
    onLongPress={jest.fn()} draftContext={context} />);
  expect(u.queryByTestId('roman-draft-mark')).toBeNull();
});

// COACH-CHAT-WHITE-M: the time stands inside the bubble as drawn, where it stood under it ("keeps its bubbles", #203-E74).
it('walks the same paths through the C3 Style B client bubble: the mark, and the time inside every bubble alike', async () => {
  const timeInside = new RegExp(timeB(base.created_at));
  const styleB = (message: Parameters<typeof StyleBBubble>[0]['message'], ctx?: typeof context) => render(
    <StyleBBubble message={message} isMe={false} state="sent" groupEnd animateIn={false} reduceMotion={false}
      onLongPress={jest.fn()} onRetry={jest.fn()} draftContext={ctx} />);
  for (const [name, row, expected] of cases) {
    const message = { ...base, ...bubbleV2Fields(readThreadV2Fields(row), 'client', null) };
    const u = await styleB(message, row.sender_role === 'client' ? undefined : context);
    expect({ path: name, marked: Boolean(u.queryByTestId('roman-draft-mark')) }).toEqual({ path: name, marked: expected });
    expect(u.getAllByText(timeInside)).toHaveLength(1);
    expect(within(u.getByLabelText(/^Message/)).getByText(timeInside)).toBeTruthy();
    await u.unmount();
  }
  const u = await styleB({ ...base, drafted: true }, context);
  expect(StyleSheet.flatten(u.getByTestId('roman-draft-mark').props.style)).toMatchObject({ width: 44, height: 44, right: 0 });
  expect(StyleSheet.flatten(u.getByLabelText(/^Message/).props.style)).toMatchObject({ paddingBottom: 26, paddingHorizontal: 16 });
  await fireEvent.press(u.getByTestId('roman-draft-mark'));
  await fireEvent.press(u.getByLabelText('Drafted by Roman'));
  expect(u.getByText(/Sam chose to send it to you/)).toBeTruthy();
  setFlag(false);
  await u.rerender(<StyleBBubble message={{ ...base, drafted: true }} isMe={false} state="sent" groupEnd animateIn={false}
    reduceMotion={false} onLongPress={jest.fn()} onRetry={jest.fn()} draftContext={context} />);
  expect(u.queryByTestId('roman-draft-mark')).toBeNull();
});

it.each([false, true])('two taps reveal then explain, with long press forwarded on side %s', async (isMe) => {
  const onLongPress = jest.fn();
  const message = { ...base, drafted: true };
  const u = await render(<MessageBubble message={message} isMe={isMe} onLongPress={onLongPress}
    draftContext={{ ...context, isSender: isMe }} />);
  const mark = u.getByTestId('roman-draft-mark');
  expect(mark.props.accessibilityLabel).toBe(`Roman helped draft this message. ${isMe ? 'You' : 'Sam'} sent it.`);
  expect(StyleSheet.flatten(mark.props.style)).toMatchObject({ width: 44, height: 44, bottom: 0, [isMe ? 'left' : 'right']: 0 });
  const frame = StyleSheet.flatten(u.getByTestId('roman-draft-frame').props.style);
  expect(frame).toMatchObject({ paddingBottom: 18, paddingHorizontal: 16 });
  expect(frame.maxWidth).toBeUndefined(); // the row's 22% gutter keeps the typed bubble's 78% limit
  expect(StyleSheet.flatten(u.getByTestId('roman-draft-ring', { includeHiddenElements: true }).props.style)).toMatchObject({ width: 24, height: 24, top: 18, left: 10 });
  expect(u.queryByRole('image', { name: 'Roman' })).toBeNull();
  await fireEvent(mark, 'longPress');
  expect(onLongPress).toHaveBeenCalledWith(message);
  expect(u.queryByText('Drafted by Roman')).toBeNull();
  await fireEvent.press(mark);
  const line = u.getByText('Drafted by Roman');
  expect(StyleSheet.flatten(line.props.style)).toMatchObject({ fontStyle: 'italic', textDecorationLine: 'underline' });
  expect(within(u.getByLabelText(/^Message/)).getByText(time)).toBeTruthy();
  expect(u.queryByText('Drafted with Roman')).toBeNull();
  await fireEvent.press(u.getByLabelText('Drafted by Roman'));
  expect(u.getByRole('header', { name: 'Drafted with Roman' })).toBeTruthy();
  expect(u.getByText(isMe ? /Jordan sees this mark/ : /Sam chose to send it to you/)).toBeTruthy();
  expect(HapticService.selection).toHaveBeenCalledTimes(3);
  await fireEvent.press(u.getByTestId('roman-draft-ok'));
  expect(u.queryByText('Drafted with Roman')).toBeNull();
  expect(u.getByTestId('roman-draft-mark').props.accessibilityState).toEqual({ expanded: true });
  // A second tap on the mark is never dead: it folds the line away again.
  await fireEvent.press(u.getByTestId('roman-draft-mark'));
  expect(u.queryByText('Drafted by Roman')).toBeNull();
  expect(u.getByTestId('roman-draft-mark').props.accessibilityState).toEqual({ expanded: false });
});

it.each([false, true])('sheet motion, content and every dismissal (reduced=%s)', async (reduced) => {
  mockReduced = reduced;
  for (const path of ['ok', 'scrim', 'back', 'swipe', 'escape']) {
    const onClose = jest.fn();
    const onDismiss = jest.fn();
    const u = await render(<RomanDraftSheet context={context} onClose={onClose} onDismiss={onDismiss} />);
    expect(Animated.timing).toHaveBeenLastCalledWith(expect.anything(),
      expect.objectContaining({ toValue: 1, duration: reduced ? 150 : 250, useNativeDriver: true }));
    const sheet = u.getByTestId('roman-draft-sheet');
    expect(StyleSheet.flatten(sheet.props.style)).toMatchObject({ borderTopLeftRadius: 24, paddingBottom: 34 });
    if (reduced) expect(StyleSheet.flatten(sheet.props.style).transform).toEqual([{ translateY: 0 }]);
    expect(u.getByText(/only while you allow AI help/)).toBeTruthy();
    expect(u.getAllByLabelText('OK')).toHaveLength(1); // the scrim is not a second spoken OK
    if (path === 'ok' || path === 'scrim') await fireEvent.press(u.getByTestId(`roman-draft-${path}`));
    if (path === 'back') await fireEvent(u.getByTestId('roman-draft-modal'), 'requestClose');
    if (path === 'swipe') {
      const handlers = jest.mocked(PanResponder.create).mock.calls.slice(-1)[0][0];
      await act(async () => handlers.onPanResponderRelease?.(
        {} as GestureResponderEvent, { dy: 80, dx: 0 } as PanResponderGestureState,
      ));
    }
    if (path === 'escape') await fireEvent(sheet, 'accessibilityEscape');
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onDismiss).toHaveBeenCalledTimes(1));
    expect(Animated.timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: 0, duration: reduced ? 150 : 250 }));
    await u.unmount();
  }
});

// NAME-LEFTOVERS-M: a coach with no name is "your coach" inside a sentence and "Your coach" where one begins.
it.each([
  [YOUR_COACH, 'your coach', 'Your coach'],
  ['Sam', 'Sam', 'Sam'],
])('a client reads the sheet and hears the mark for "%s"', async (coach, inside, first) => {
  const u = await render(<MessageBubble message={{ ...base, drafted: true }} isMe={false} onLongPress={jest.fn()}
    draftContext={{ ...context, coach }} />);
  expect(u.getByTestId('roman-draft-mark').props.accessibilityLabel).toBe(`Roman helped draft this message. ${first} sent it.`);
  await fireEvent.press(u.getByTestId('roman-draft-mark'));
  await fireEvent.press(u.getByLabelText('Drafted by Roman'));
  expect(u.getByText(`Roman, the assistant in this app, wrote a first draft of this message for ${inside}. ${first} chose to send it to you.`)).toBeTruthy();
  expect(u.getByText(`Roman drafts for ${inside} only while you allow AI help. You can change this later in Settings > Privacy.`)).toBeTruthy();
});
