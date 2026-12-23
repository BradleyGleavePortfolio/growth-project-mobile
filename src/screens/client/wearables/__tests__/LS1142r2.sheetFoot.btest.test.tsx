/**
 * LS-1142-r2 B1: on a phone the buttons of the connect sheet, and the answer over them, stay in sight.
 *
 * The built sheet is laid out by the installed React Native's own Yoga (LS1142r2.phoneLayout.ts), with every word measured
 * from the app's font files: every answer the sheet can give, four phones, text at 100, 130, 150 and 200 percent.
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
jest.mock('../../../../services/health/onDeviceSync', () => {
  const actual = jest.requireActual('../../../../services/health/onDeviceSync');
  return {
    ...actual,
    beginOnDeviceConnect: async () => ({ userId: 'u', assertCurrent: async () => undefined, throwIfStopped: () => undefined, cancel: () => undefined }),
    connectOnDevice: (...a: unknown[]) => mockImport(...a),
  };
});

import ConnectProviderSheet from '../ConnectProviderSheet';
import type { WearableProvider } from '../../../../api/wearablesConnectionsApi';
import { layOut, type Host } from './LS1142r2.phoneLayout';

jest.setTimeout(300000);
const PHONES = [[360, 640], [360, 800], [375, 667], [390, 844]] as const;
const TEXT = [1, 1.3, 1.5, 2] as const;
const imported = (postedCount: number, complete: boolean) => ({ kind: 'imported', source: 'X', connectionId: 'c1', postedCount, complete });
const http = (status: number) => Object.assign(new Error('x'), { isAxiosError: true, response: { status, data: {}, headers: {} } });

type Case = [string, WearableProvider, (() => void) | null];
const CASES: Case[] = [
  ['Oura, as it opens', 'OURA', null],
  ['Oura, no signal', 'OURA', () => mockStart.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }))],
  ['Oura, an unexpected problem', 'OURA', () => mockStart.mockRejectedValue(http(500))],
  ['Garmin, an unexpected problem', 'GARMIN', () => mockStart.mockRejectedValue(http(500))],
  ['Apple Health, as it opens', 'APPLE_HEALTHKIT', null],
  ['Apple Health, bringing in', 'APPLE_HEALTHKIT', () => { mockAsk.mockResolvedValue('granted'); mockImport.mockReturnValue(new Promise(() => undefined)); }],
  ['Apple Health, not allowed', 'APPLE_HEALTHKIT', () => mockAsk.mockResolvedValue('denied')],
  ['Apple Health, the permission screen did not open', 'APPLE_HEALTHKIT', () => mockAsk.mockResolvedValue('error')],
  ['Apple Health, connected and nothing to bring in', 'APPLE_HEALTHKIT', () => { mockAsk.mockResolvedValue('granted'); mockImport.mockResolvedValue(imported(0, true)); }],
  ['Apple Health, part is in', 'APPLE_HEALTHKIT', () => { mockAsk.mockResolvedValue('granted'); mockImport.mockResolvedValue(imported(3, false)); }],
  ['Apple Health, an unexpected problem', 'APPLE_HEALTHKIT', () => { mockAsk.mockResolvedValue('granted'); mockImport.mockRejectedValue(http(500)); }],
  ['Health Connect, not allowed', 'HEALTH_CONNECT', () => mockAsk.mockResolvedValue('denied')],
  ['Health Connect, an unexpected problem', 'HEALTH_CONNECT', () => { mockAsk.mockResolvedValue('granted'); mockImport.mockRejectedValue(http(500)); }],
  ['Health Connect, connected and nothing to bring in', 'HEALTH_CONNECT', () => { mockAsk.mockResolvedValue('granted'); mockImport.mockResolvedValue(imported(0, true)); }],
  ['Samsung Health, not installed', 'SAMSUNG_HEALTH', () => mockAsk.mockResolvedValue('unavailable')],
  ['Samsung Health, connected and nothing to bring in', 'SAMSUNG_HEALTH', () => { mockAsk.mockResolvedValue('granted'); mockImport.mockResolvedValue(imported(0, true)); }],
];

const label = (n: Host) => String(n.props.accessibilityLabel ?? '');
const isButton = (n: Host) => n.props.accessibilityRole === 'button' && label(n) !== 'Dismiss';
export const rows: string[] = [];

describe.each(CASES)('%s', (name, provider, answer) => {
  it('every button ends above the lower edge, and the answer is in sight, at four phone sizes and four text sizes', async () => {
    mockStart.mockReset(); mockAsk.mockReset(); mockImport.mockReset();
    // Health Connect and Samsung Health connect on Android only.
    (Platform as { OS: string }).OS = provider === 'HEALTH_CONNECT' || provider === 'SAMSUNG_HEALTH' ? 'android' : 'ios';
    const wrong: string[] = [];
    for (const [width, height] of PHONES) for (const fontScale of TEXT) {
      // The sheet may ask the window for its size, so it is opened anew on each phone.
      const size = { width, height, scale: 3, fontScale };
      Dimensions.set({ window: size, screen: size });
      answer?.();
      const page = await render(<ConnectProviderSheet provider={provider} visible onClose={jest.fn()} />);
      if (answer) await act(async () => { fireEvent.press(screen.getByLabelText(/^Continue connecting /)); await new Promise((r) => setTimeout(r, 5)); });
      const tree = (screen.toJSON() as unknown as Host).children as Host[];
      const laid = layOut({ type: 'View', props: { style: { flex: 1 } }, children: tree }, { width, height, fontScale });
      const at = `${width}x${height} at ${fontScale * 100}%`;
      const buttons = laid.all.filter((a) => isButton(a.node));
      const sheet = laid.all.find((a) => (a.node.props.style as { maxHeight?: string } | undefined)?.maxHeight === '92%')!;
      const alert = laid.all.find((a) => a.node.props.accessibilityRole === 'alert');
      const box = alert && laid.all.slice(0, laid.all.indexOf(alert)).reverse().find((a) => /ScrollView/.test(a.node.type));
      const low = Math.max(...buttons.map((b) => b.frame.y + b.frame.height));
      const edge = Math.min(height, sheet.frame.y + sheet.frame.height);
      const words = laid.all.find((a) => /ScrollView/.test(a.node.type))!;
      rows.push([name, at, `sheet ${sheet.frame.y.toFixed(0)}-${(sheet.frame.y + sheet.frame.height).toFixed(0)}`, `words ${words.frame.height.toFixed(0)}`,
        alert ? `answer ${box!.frame.height.toFixed(0)} of ${alert.frame.height.toFixed(0)}` : '', ...buttons.map((b) => `${label(b.node).slice(0, 14)} ${b.frame.y.toFixed(0)}-${(b.frame.y + b.frame.height).toFixed(0)}`)].join(' | '));
      if (low > edge) wrong.push(`${at}: the last button ends ${Math.round(low - edge)} pt under the lower edge`);
      if (alert && box!.frame.height < Math.min(44, alert.frame.height)) wrong.push(`${at}: ${Math.round(box!.frame.height)} of ${Math.round(alert.frame.height)} pt of the answer are in sight`);
      await page.unmount();
    }
    expect(wrong).toEqual([]);
  });
});
afterAll(() => { if (process.env.LS_TABLE) require('fs').writeFileSync(process.env.LS_TABLE, rows.join('\n')); });
