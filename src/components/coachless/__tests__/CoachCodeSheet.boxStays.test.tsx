/**
 * KEYBOARD-FOLLOWUP-M fix round 1 (from the LS seat's LS1106.coachCodeBoxStays and the LO seat's seven sizes): Android
 * shortens the sheet after it says the keyboard is up, and the sheet then scrolls towards its end. On a short phone, or at
 * large text, what is between the code box and Cancel is taller than what is left, so going all the way to the end sent
 * the box just tapped out by the top. Now it stops just above the box. Sizes read from a web preview of the real sheet.
 */
import React from 'react';
import { DeviceEventEmitter, ScrollView } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: (...a: unknown[]) => mockPost(...a) },
  authApi: { getSignupPolicy: jest.fn(async () => ({ data: { invite_code_required: true, providers: ['email'] } })) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: async () => undefined }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null, patchUserCache: async () => undefined }));

import CoachCodeSheet from '../CoachCodeSheet';

const CLOCK = 24; // the status bar, drawn over the top of the sheet
/** phone, text size, the box from the top of the content, its height, the whole content, the sheet with the keyboard up. */
const SIZES: Array<[string, number, number, number, number]> = [
  ['360 x 640, 100%', 175, 56, 570, 344],
  ['360 x 640, 130%', 237, 64, 693, 344],
  ['360 x 640, 150%', 262, 69, 774, 344],
  ['360 x 720, 130%', 237, 64, 693, 424],
  ['320 x 711, 130%', 237, 64, 718, 415],
  ['360 x 740, 100%', 175, 56, 570, 444],
  ['360 x 800, 100%', 175, 56, 570, 504],
  ['360 x 800, 130%', 237, 64, 693, 504],
  ['360 x 800, 150%', 262, 69, 774, 504],
  ['360 x 800, 200%', 486, 82, 1200, 504],
];

let offset = 0;
let view = { content: 0, sheet: 0 };
const end = () => Math.max(0, view.content - view.sheet);
beforeEach(() => {
  offset = 0;
  // The phone's own two answers: to the end, and to a place, never past the end (ScrollView.scrollTo on both phones).
  jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => { offset = end(); });
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { offset = Math.min(end(), typeof to === 'object' ? to?.y ?? 0 : 0); });
});
afterEach(() => jest.restoreAllMocks());

const layout = (id: string, y: number, height: number) => fireEvent(screen.getByTestId(id), 'layout', { nativeEvent: { layout: { x: 0, y, width: 360, height } } });
const grow = (content: number) => { view = { ...view, content }; return fireEvent(screen.getByTestId('coach-code-sheet'), 'contentSizeChange', 360, content); };
const shorten = (sheet: number) => { view = { ...view, sheet }; return layout('coach-code-sheet', 0, sheet); };
const keyboardUp = (top: number) => act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: top, width: 360, height: 248 } }); });
const openAt = async (box: number, height: number, content: number, tall: number) => {
  await render(<CoachCodeSheet visible onClose={jest.fn()} onAttached={jest.fn()} onChoosePlan={jest.fn()} onMessageCoach={jest.fn()} debounceMs={0} />);
  await shorten(tall);
  await layout('coach-code-input', box, height);
  await grow(content);
};

it.each(SIZES)('%s: the box just tapped is in view, under the clock and over the keyboard', async (name, box, height, content, sheet) => {
  await openAt(box, height, content, Number(/x (\d+)/.exec(name)?.[1]));
  await keyboardUp(sheet);
  await shorten(sheet);
  const [top, bottom] = [box - offset, box + height - offset];
  expect({ top, inView: top >= CLOCK && bottom <= sheet }).toEqual({ top, inView: true });
  expect(offset).toBeGreaterThan(0); // it still goes towards Join and Cancel
});

it('a coach found by the code grows the sheet under the box: the box stays where it is', async () => {
  await openAt(175, 56, 570, 640);
  await keyboardUp(344);
  await shorten(344);
  const before = offset;
  await grow(690);
  expect({ offset, inView: 175 - offset >= CLOCK }).toEqual({ offset: before, inView: true });
});

it('where all of it fits over the keyboard the sheet still goes to its end, Join and Cancel in view', async () => {
  await openAt(175, 56, 570, 800);
  await keyboardUp(504);
  await shorten(504);
  expect(offset).toBe(end());
});

it('the welcome has no box: it goes to its own end', async () => {
  mockPost.mockImplementation(async (url: string) => ({ data: url === '/coachless/coach-code/redeem'
    ? { status: 'attached', already_attached: false, coach: { id: 'coach-1', name: 'Alex Rivera', photo_url: null, business_name: null, bio: null },
        next: { featured_package: null, packages_available: 0 }, grant: null, replayed: false }
    : { valid: false, code: 'not_found' } }));
  await openAt(175, 56, 570, 640);
  await fireEvent.changeText(screen.getByTestId('coach-code-input'), 'GP-A1B2C3');
  await keyboardUp(344);
  await shorten(344);
  await fireEvent.press(screen.getByTestId('coach-code-join'));
  await waitFor(() => expect(screen.getByTestId('coach-code-welcome')).toBeTruthy());
  await grow(900);
  expect(offset).toBe(end());
});
