/**
 * The connect sheet, fix round 2 (B1, N1): after Continue the answer is in sight and every button is whole, on a phone. The
 * built sheet is laid out by the installed React Native's own engine (testSupport/phoneScreen.ts): every answer the sheet
 * can give, four phones, text at 100, 130, 150 and 200 percent. The sixteen cases are the review's (btest/LS-1142-r2 at
 * dd653c8c); a browser shares out missing room in another way and shows no fault here. The last commit after round 3 adds
 * the room over the button while an answer scrolls, the least height of the words, and the way in for a screen reader.
 */
import React from 'react';
import { Dimensions, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockStart = jest.fn();
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useStartOauth: () => ({ mutateAsync: (p: unknown) => mockStart(p), isPending: false }),
  useInvalidateWearableConnections: () => jest.fn(),
}));
const mockAsk = jest.fn();
jest.mock('../../../../services/health/onDeviceConnect', () => ({
  connectOnDeviceProvider: (...a: unknown[]) => mockAsk(...a),
  openHealthConnectPermissions: async () => false,
  openHealthConnectStore: async () => false,
}));
jest.mock('../../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../../lib/consultation/report', () => ({ reportUnexpected: jest.fn() }));
jest.mock('../../../../config/healthConnect', () => ({ ...jest.requireActual('../../../../config/healthConnect'), isHealthConnectProviderDisabled: () => false }));
const mockImport = jest.fn();
jest.mock('../../../../services/health/onDeviceSync', () => ({
  ...jest.requireActual('../../../../services/health/onDeviceSync'),
  beginOnDeviceConnect: async () => ({ userId: 'u', assertCurrent: async () => undefined, throwIfStopped: () => undefined, cancel: () => undefined }),
  connectOnDevice: (...a: unknown[]) => mockImport(...a),
}));

import ConnectProviderSheet from '../ConnectProviderSheet';
import type { WearableProvider } from '../../../../api/wearablesConnectionsApi';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

jest.setTimeout(300000);
const PHONES = [[360, 640], [360, 800], [375, 667], [390, 844]] as const;
const TEXT = [1, 1.3, 1.5, 2] as const;
const http = (status: number) => Object.assign(new Error('x'), { isAxiosError: true, response: { status, data: {}, headers: {} } });
const offline = () => mockStart.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }));
const brought = (postedCount: number, complete: boolean) => () => { mockAsk.mockResolvedValue('granted'); mockImport.mockResolvedValue({ kind: 'imported', source: 'X', connectionId: 'c1', postedCount, complete }); };
const broke = () => { mockAsk.mockResolvedValue('granted'); mockImport.mockRejectedValue(http(500)); };

const CASES: Array<[string, WearableProvider, (() => void) | null]> = [
  ['Oura, as it opens', 'OURA', null],
  ['Oura, no signal', 'OURA', offline],
  ['Oura, an unexpected problem', 'OURA', () => mockStart.mockRejectedValue(http(500))],
  ['Garmin, an unexpected problem', 'GARMIN', () => mockStart.mockRejectedValue(http(500))],
  ['Apple Health, as it opens', 'APPLE_HEALTHKIT', null],
  ['Apple Health, bringing in', 'APPLE_HEALTHKIT', () => { mockAsk.mockResolvedValue('granted'); mockImport.mockReturnValue(new Promise(() => undefined)); }],
  ['Apple Health, not allowed', 'APPLE_HEALTHKIT', () => mockAsk.mockResolvedValue('denied')],
  ['Apple Health, the permission screen did not open', 'APPLE_HEALTHKIT', () => mockAsk.mockResolvedValue('error')],
  ['Apple Health, connected and nothing to bring in', 'APPLE_HEALTHKIT', brought(0, true)],
  ['Apple Health, part is in', 'APPLE_HEALTHKIT', brought(3, false)],
  ['Apple Health, an unexpected problem', 'APPLE_HEALTHKIT', broke],
  ['Health Connect, not allowed', 'HEALTH_CONNECT', () => mockAsk.mockResolvedValue('denied')],
  ['Health Connect, an unexpected problem', 'HEALTH_CONNECT', broke],
  ['Health Connect, connected and nothing to bring in', 'HEALTH_CONNECT', brought(0, true)],
  ['Samsung Health, not installed', 'SAMSUNG_HEALTH', () => mockAsk.mockResolvedValue('unavailable')],
  ['Samsung Health, connected and nothing to bring in', 'SAMSUNG_HEALTH', brought(0, true)],
];

const label = (p: Part) => String(p.props.accessibilityLabel ?? '');
const ends = (p: Placed) => p.y + p.height;
const os = Platform.OS;
afterEach(() => { Platform.OS = os; });

it.each(CASES)('%s: every button ends above the lower edge and the answer is in sight, on four phones at four text sizes', async (name, provider, answer) => {
  // Health Connect and Samsung Health connect on Android only.
  Platform.OS = provider === 'HEALTH_CONNECT' || provider === 'SAMSUNG_HEALTH' ? 'android' : 'ios';
  const wrong: string[] = [];
  for (const [width, height] of PHONES) for (const fontScale of TEXT) {
    // The sheet asks the window for its height, so it is opened anew on each phone.
    const size = { width, height, scale: 3, fontScale };
    Dimensions.set({ window: size, screen: size });
    answer?.();
    const page = await render(<ConnectProviderSheet provider={provider} visible onClose={jest.fn()} />);
    if (answer) await act(async () => { fireEvent.press(screen.getByLabelText(/^Continue connecting /)); await new Promise((r) => setTimeout(r, 5)); });
    const all = onPhone((screen.toJSON() as unknown as Part).children as Part[], size);
    const at = `${width}x${height} at ${fontScale * 100} percent`;
    const buttons = all.filter((a) => a.part.props.accessibilityRole === 'button' && label(a.part) !== 'Dismiss');
    const sheet = all.find((a) => (a.part.props.style as { maxHeight?: string } | undefined)?.maxHeight === '92%')!;
    const edge = Math.min(height, ends(sheet));
    const lowest = Math.max(...buttons.map(ends));
    if (lowest > edge) wrong.push(`${at}: the last button ends ${Math.round(lowest - edge)} pt under the lower edge`);
    const alert = all.find((a) => a.part.props.accessibilityRole === 'alert');
    const box = alert && all.slice(0, all.indexOf(alert)).reverse().find((a) => /ScrollView/.test(a.part.type))!;
    // What a person sees of the answer ends 12 pt over the button, also while the answer scrolls (each end is rounded to a
    // third of a point, so two of them may be 11.3 apart).
    const over = alert && buttons[0].y - Math.min(ends(alert), ends(box!));
    if (over != null && over < 11) wrong.push(`${at}: the answer ends ${Math.round(over)} pt over the button`);
    if (alert && box!.height < Math.min(44, alert.height)) wrong.push(`${at}: ${Math.round(box!.height)} of ${Math.round(alert.height)} pt of the answer are in sight`);
    const line = all.find((a) => a.part.children?.some((c) => /^Bringing in your last 30 days/.test(String(c))));
    expect(!!line).toBe(name === 'Apple Health, bringing in');
    // The engine rounds each place to the phone's own pixels, a third of a point.
    if (line && Math.round(buttons[0].y - ends(line)) < 12) wrong.push(`${at}: ${Math.round(buttons[0].y - ends(line))} pt between the import line and the button`);
    await page.unmount();
  }
  expect(wrong).toEqual([]);
});

it('360x592, text at 200 percent, a long answer: the words of the sheet keep their least height of 40 pt, and they scroll', async () => {
  Platform.OS = 'android';
  const size = { width: 360, height: 592, scale: 3, fontScale: 2 };
  Dimensions.set({ window: size, screen: size });
  mockAsk.mockResolvedValue('denied');
  await render(<ConnectProviderSheet provider="HEALTH_CONNECT" visible onClose={jest.fn()} />);
  await act(async () => { fireEvent.press(screen.getByLabelText('Continue connecting Health Connect')); await new Promise((r) => setTimeout(r, 5)); });
  const all = onPhone((screen.toJSON() as unknown as Part).children as Part[], size);
  const [words, inside] = all.slice(all.findIndex((a) => /ScrollView/.test(a.part.type)));
  expect(Math.round(words.height)).toBe(40);
  expect(inside.height).toBeGreaterThan(words.height);
});

it.each(['Continue connecting Oura', 'Cancel'])('a screen reader gets to "%s": no box around it is one stop; a tap beside the sheet still closes it, a tap on it does not', async (name) => {
  const onClose = jest.fn();
  await render(<ConnectProviderSheet provider="OURA" visible onClose={onClose} />);
  const button = screen.getByRole('button', { name });
  // An iPhone does not go inside a box that is one stop.
  const closed: string[] = [];
  for (let at = button.parent; at; at = at.parent) if (at.props.accessible) closed.push(String(at.props.accessibilityLabel));
  expect(closed).toEqual([]);
  await fireEvent.press(screen.getByRole('header', { name: 'Connect Oura' }));
  expect(onClose).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText('Dismiss'));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('opened by the watch guide (WATCH-GUIDE-M): what, when and who, and both buttons above the lower edge on every phone and text size', async () => {
  Platform.OS = 'android';
  const wrong: string[] = [];
  for (const [width, height] of PHONES) for (const fontScale of TEXT) {
    const size = { width, height, scale: 3, fontScale };
    Dimensions.set({ window: size, screen: size });
    const page = await render(<ConnectProviderSheet provider="HEALTH_CONNECT" visible onClose={jest.fn()} guided={{ who: 'Sam, your coach' }} />);
    expect(screen.getByRole('header', { name: 'Let this app read your numbers' })).toBeTruthy();
    expect(screen.getByLabelText(/^What\. All it can find in Health Connect/)).toBeTruthy();
    const all = onPhone((screen.toJSON() as unknown as Part).children as Part[], size);
    const sheet = all.find((a) => (a.part.props.style as { maxHeight?: string } | undefined)?.maxHeight === '92%')!;
    const buttons = all.filter((a) => a.part.props.accessibilityRole === 'button' && label(a.part) !== 'Dismiss');
    expect(buttons.map((b) => label(b.part))).toEqual(['Continue connecting Health Connect', 'Cancel']);
    const over = Math.max(...buttons.map(ends)) - Math.min(height, ends(sheet));
    if (over > 0) wrong.push(`${width}x${height} at ${fontScale * 100} percent: ${Math.round(over)} pt under the edge`);
    await page.unmount();
  }
  expect(wrong).toEqual([]);
});
