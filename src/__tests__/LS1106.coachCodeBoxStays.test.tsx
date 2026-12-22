/**
 * LS lens, round 1 on m#1106: on a short Android phone (360 x 640, one of this PR's own sizes, normal text) the coach
 * code box leaves the sheet by the top as soon as it is tapped. The new second scroll goes all the way to the end once
 * Android has shortened the sheet; what is above Join is taller than what is left. Sizes read from a web preview of the
 * real sheet: box 175 to 231, content 570, sheet 344 with the keyboard up. Before this PR the box stayed where it was.
 */
import React from 'react';
import { DeviceEventEmitter, ScrollView } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
  authApi: { getSignupPolicy: jest.fn(async () => ({ data: { invite_code_required: true, providers: ['email'] } })) },
}));
jest.mock('../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: async () => undefined }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../lib/userCache', () => ({ patchUserCache: async () => undefined }));

import CoachCodeSheet from '../components/coachless/CoachCodeSheet';

const BOX = { top: 175, height: 56 };
const CONTENT = 570;
const SHEET = 344;

it('the box just tapped stays in the sheet when Android shortens it', async () => {
  let offset = 0;
  jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => { offset = CONTENT - SHEET; });
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { offset = typeof to === 'object' ? to?.y ?? 0 : 0; });
  await render(<CoachCodeSheet visible onClose={jest.fn()} onAttached={jest.fn()} onChoosePlan={jest.fn()} onMessageCoach={jest.fn()} debounceMs={0} />);
  const layout = (id: string, y: number, height: number) => fireEvent(screen.getByTestId(id), 'layout', { nativeEvent: { layout: { x: 0, y, width: 360, height } } });
  await layout('coach-code-input', BOX.top, BOX.height);
  await fireEvent(screen.getByTestId('coach-code-sheet'), 'contentSizeChange', 360, CONTENT);
  await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: SHEET, width: 360, height: 248 } }); });
  offset = 0; // the sheet is still 640 tall when Android says so: all of it fits, nothing moves
  await layout('coach-code-sheet', 0, SHEET);
  expect(offset).toBeLessThanOrEqual(BOX.top);
  jest.restoreAllMocks();
});
