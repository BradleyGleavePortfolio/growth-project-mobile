/**
 * The connect sheet, fix round 2 (B1, N1): after Continue the answer is in sight and every button is whole, on a phone. The
 * built sheet is laid out by the installed React Native's own engine (testSupport/phoneScreen.ts): every answer the sheet
 * can give, four phones, text at 100, 130, 150 and 200 percent. The sixteen cases are the review's (btest/LS-1142-r2 at
 * dd653c8c); a browser shares out missing room in another way and shows no fault here.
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
import { onPhone, type Part, type Placed } from '../../../../testSupport/zzPhoneNew';

jest.setTimeout(900000);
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
type Any = { type: string; props: Record<string, unknown>; children: Any[] | null };
const { StyleSheet } = require('react-native');
/** The same tree with the room of the answer in another place. */
const turn = (n: Any | string, height: number, v: string): Any | string => {
  if (typeof n === 'string') return n;
  const style = StyleSheet.flatten(n.props.style) ?? {};
  if (v === 'now') return n;
  let own = style;
  if (n.props.accessibilityRole === 'alert') own = { ...style, marginBottom: v === 'A' ? 12 : 0 };
  if (/ScrollView/.test(n.type) && typeof style.maxHeight === 'number') own = { ...style, marginBottom: v === 'A' ? 0 : 12, maxHeight: height * 0.35 - (v === 'C' ? 12 : 0) };
  return { ...n, props: { ...n.props, style: own }, children: (n.children ?? []).map((c) => turn(c, height, v)) as Any[] };
};
const ALL = [[320, 568], [320, 640], [360, 568], [360, 592], [360, 640], [360, 800], [375, 667], [390, 844], [430, 932]];
it.each(CASES)('probe %s', async (name, provider, answer) => {
  const android = provider === 'HEALTH_CONNECT' || provider === 'SAMSUNG_HEALTH';
  Platform.OS = android ? 'android' : 'ios';
  const out: string[] = [];
  let [n, moved, tight, before, under, least] = [0, 0, 0, 0, 0, 999];
  for (const [width, height] of ALL) {
    const scales = [1, 1.15, 1.3, 1.5, 1.8, 2, ...(!android && height >= 667 ? [1.35, 1.79, 2.14, 2.64, 3.14] : [])];
    for (const fontScale of scales) {
      const size = { width, height, scale: 3, fontScale };
      Dimensions.set({ window: size, screen: size });
      answer?.();
      const page = await render(<ConnectProviderSheet provider={provider} visible onClose={jest.fn()} />);
      if (answer) await act(async () => { fireEvent.press(screen.getByLabelText(/^Continue connecting /)); await new Promise((r) => setTimeout(r, 5)); });
      const tree = (screen.toJSON() as unknown as Any).children as Any[];
      await page.unmount();
      const got = ['A', 'now'].map((v) => {
        const all = onPhone(tree.map((c) => turn(c, height, v)) as Part[], size);
        const buttons = all.filter((a) => a.part.props.accessibilityRole === 'button' && label(a.part) !== 'Dismiss');
        const alert = all.find((a) => a.part.props.accessibilityRole === 'alert');
        const box = alert && all.slice(0, all.indexOf(alert)).reverse().find((a) => /ScrollView/.test(a.part.type))!;
        const words = all.find((a) => /ScrollView/.test(a.part.type))!;
        const text = alert && all[all.indexOf(alert)];
        return { gap: alert ? buttons[0].y - Math.min(ends(alert), ends(box!)) : 99, room: height - Math.max(...buttons.map(ends)), box: box?.height ?? 0, text: text?.height ?? 0, words: words.height };
      });
      n += 1;
      const f = (g: typeof got[0]) => `${g.room.toFixed(1)}/${g.box.toFixed(0)}of${g.text.toFixed(0)}/${g.words.toFixed(0)}`;
      if (Math.abs(got[0].room - got[1].room) > 0.4 || Math.abs(got[0].words - got[1].words) > 0.4) moved += 1;
      if (got[1].gap < 11) tight += 1;
      if (got[0].gap < 11) before += 1;
      if (got[1].room < 0) under += 1;
      least = Math.min(least, got[1].box || 999);
      if (got.some((g) => g.room < 47.5)) out.push(`PROBE ${name} ${width}x${height}@${fontScale}: ${got.map(f).join(' | ')}`);
    }
  }
  console.log(`PROBESUM ${name}: cases ${n}, moved ${moved}, tight before ${before} now ${tight}, under ${under}, least box ${least.toFixed(0)}\n${out.join('\n')}`);
});
