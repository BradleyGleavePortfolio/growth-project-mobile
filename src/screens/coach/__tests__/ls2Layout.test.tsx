/** LS round 2: the failed state of the coach's packages by the newest layout helper (alm/phone-layout-2-m at c659888e), with the real icons. */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreenNew';
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn() }));
const mockList = jest.fn();
jest.mock('../../../api/packagesApi', () => ({ coachPackagesApi: { list: () => mockList() } }));
import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
let reads: { lose: (e: Error) => Promise<void> }[] = [];
beforeEach(() => { reads = []; mockList.mockReset().mockImplementation(() => new Promise((_ok, no) => { reads.push({ lose: (e) => act(async () => { no(e); }) }); })); });
const win = Dimensions.get('window');
afterEach(() => Dimensions.set({ window: win }));
// The newest layout helper (c659888e), the real icons, the real page: where each part of the failed state stands.
describe('the failed state on a phone, by the newest layout helper', () => {
  const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
  const end = (p: Placed) => p.y + p.height;
  const rows: string[] = [];
  afterAll(() => console.log(`LS2 TABLE\n${rows.join('\n')}`));
  const SIZES = [[320, 568, 20, 0], [360, 640, 24, 0], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
  it.each(SIZES.flatMap((s) => [1, 1.3, 2].map((f) => [...s, f] as const)))('%i by %i, clock %i, foot %i, text %f', async (width, height, top, bottom, fontScale) => {
    Dimensions.set({ window: { width, height, scale: 3, fontScale } });
    for (const [what, err] of [['no signal', lost()], ['time-out', Object.assign(new Error('t'), { code: 'ETIMEDOUT' })], ['500', Object.assign(new Error('x'), { response: { status: 503 } })]] as const) {
      reads = [];
      const v = await render(
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top, bottom, left: 0, right: 0 } }}>
          <CoachPackagesListScreen navigation={{ goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined } as never} />
        </SafeAreaProvider>,
      );
      await reads[0].lose(err);
      const bar = 60 + bottom; // CoachNavigator's tab bar
      const all = onPhone([v.toJSON() as unknown as Part], { width, height: height - bar, fontScale, insets: { top, bottom, left: 0, right: 0 } });
      const button = all.find((a) => a.part.props.accessibilityLabel === 'Try again')!;
      const card = all.find((a) => (StyleSheet.flatten(a.part.props.style as object) as { borderLeftWidth?: number } | undefined)?.borderLeftWidth === 3)!;
      const label = all.find((a) => a.part.type === 'Text' && said(a.part) === 'Try again')!;
      const line = all.find((a) => a.part.type === 'Text' && /try again\.$|Try again in a moment\.$/.test(said(a.part)))!;
      rows.push(`${width}x${height} ${fontScale} ${what}: line ${line.y.toFixed(0)}-${end(line).toFixed(0)}, button ${button.y.toFixed(0)}-${end(button).toFixed(0)}, card ends ${end(card).toFixed(0)}, bar begins ${height - bar}`);
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.y).toBeGreaterThanOrEqual(end(line));
      expect(end(card)).toBeGreaterThanOrEqual(end(button) + 20);
      expect(line.x + line.width).toBeLessThanOrEqual(card.x + card.width);
      expect(Math.round(label.height)).toBe(Math.round(22 * fontScale));
      if (fontScale < 2) expect(end(button)).toBeLessThanOrEqual(height - bar);
      await v.unmount();
    }
  });
});
