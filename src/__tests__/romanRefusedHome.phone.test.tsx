/**
 * ROMAN-REFUSED-M, fix round 1: Home's sheet laid out by the phone's own engine (src/testSupport/phoneScreen.ts) after a Send
 * that did not go for sure. On a plan that ended Roman's head stands over the page; on a short phone with large text it
 * scrolls with the page, as on the check-in sheet, so the line, Send and Not now stay on the glass.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1, bottom: 34, online: true };
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) },
}));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../ui/layout/Screen', () => ({ ...jest.requireActual('../ui/layout/Screen'), useScreenInsets: () => ({ top: 0, bottom: mockPhone.bottom, left: 0, right: 0 }) }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});

import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';
import * as server from '../testSupport/romanAnswers';
import { HomeSheet, type DraftAsk } from '../screens/coach/home-v11/DraftSheets';

jest.setTimeout(300_000);
const REPLY = 'That bench press on Monday was your best yet: 135 for 8. You earned it. How did the last two reps feel?';
const ask = (look?: 'roman') => ({
  clientName: 'Jordan Ellis', about: 'Plan ended 3 days ago \u00B7 12-week block', look,
  request: { capability: 'draft.coach_message', subject_user_id: 'c1', message: 'x' },
}) as DraftAsk;
const say = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(say).join(''));
const inScroll = (part: Part | string, id: string, inside = false): boolean => typeof part !== 'string'
  && ((inside && part.props.testID === id) || (part.children ?? []).some((c) => inScroll(c, id, inside || /ScrollView/.test(part.type))));

async function sent(look: 'roman' | undefined, answer: () => Error, offline: boolean) {
  mockPhone.online = true;
  mockPost.mockReset().mockResolvedValue({ data: { enabled: true, provider: 'anthropic', reply: REPLY, approval: { required: true, draft_id: 'dr-1' } } });
  mockPatch.mockReset().mockImplementation(() => { mockPhone.online = !offline; return Promise.reject(answer()); });
  const view = await render(<HomeSheet list={null} ask={ask(look)} onCloseList={() => undefined} onCloseAsk={() => undefined} onSent={() => undefined} />);
  await act(async () => { fireEvent.press(view.getByTestId('home-draft-ask')); });
  await act(async () => { fireEvent.press(view.getByTestId('home-draft-send')); });
  const laid = onPhone(view.container.children as unknown as Part[], { width: mockPhone.width, height: mockPhone.height, fontScale: mockPhone.fontScale });
  const by = (id: string) => laid.find((p) => p.part.props.testID === id) as Placed;
  const line = laid.find((p) => p.part.type === 'Text' && /may have sent this|Not sent to/.test(say(p.part))) as Placed;
  const list = laid.filter((p) => /ScrollView/.test(p.part.type)).pop() as Placed;
  return { view, line, list, send: by('home-draft-send'), later: by('home-draft-close'), head: by('home-draft-head'), sheet: by('home-draft-sheet'), scrolls: (view.container.children as unknown as Part[]).some((p) => inScroll(p, 'home-draft-head')) };
}

it.each([
  ['a plan that ended, a lost answer', 'roman', server.noAnswer, false], ['a plan that ended, a lost answer and no signal', 'roman', server.noAnswer, true],
  ['a plan that ended, not sent', 'roman', server.tooMany, false], ['a win, a lost answer and no signal', undefined, server.noAnswer, true],
] as const)('%s: the line, Send and Not now are on the glass at every size, and the draft keeps room', async (_n, look, answer, offline) => {
  const wrong: string[] = [];
  for (const [width, height, bottom] of [[320, 568, 0], [360, 640, 48], [375, 667, 0], [390, 844, 34]]) for (const fontScale of [1, 1.3, 2]) {
    Object.assign(mockPhone, { width, height, bottom, fontScale });
    const { view, line, list, send, later, head, sheet, scrolls } = await sent(look, answer, offline);
    const end = height - bottom;
    const ok = line.y >= list.y + list.height - 0.5 && line.y + line.height <= send.y + 0.5 && send.y + send.height <= end && later.y + later.height <= end && list.height >= 60
      && (!look || (scrolls === height / fontScale < 450 && head.x === sheet.x && head.width === sheet.width));
    if (!ok) wrong.push(`${width} by ${height} at ${fontScale}: room ${list.height}, line ${line.y} to ${line.y + line.height}, Send ${send.y} to ${send.y + send.height}, Not now ends ${later.y + later.height} of ${end}${look ? `, head ${head.x} wide ${head.width}, scrolls ${scrolls}` : ''}`);
    await view.unmount();
  }
  expect(wrong).toEqual([]);
});
