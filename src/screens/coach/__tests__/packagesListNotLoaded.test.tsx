/**
 * PACKAGE-CONTENT-M part j: the coach's list of packages. A list that did not load is not an empty list: the page says
 * what failed and offers Try again, never "No packages yet". Known packages stay under the error line.
 */
import React from 'react';
import { Dimensions, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn() }));
const mockList = jest.fn();
jest.mock('../../../api/packagesApi', () => ({ ...jest.requireActual('../../../api/packagesApi'), coachPackagesApi: { list: () => mockList() } }));
jest.mock('../../../api/coachSetupApi', () => ({ coachSetupApi: { connectStatus: async () => ({ state: 'active' }) } }));

import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';

const NO_SIGNAL = 'The service could not be reached. Check your connection and try again.';
const pack = (title: string) => ({ id: title, title, status: 'active', priceCents: 14900, currency: 'usd', billingInterval: 'monthly', intervalCount: 1, subscriberCount: 2, monthlyRevenueCents: 29800 });
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const noSignal = () => Promise.reject(lost());
const later = () => {
  let [answer, lose]: [(titles: string[]) => void, (why?: Error) => void] = [() => undefined, () => undefined];
  const read = new Promise((r, no) => { answer = (t) => r({ data: t.map(pack) }); lose = (why = lost()) => no(why); });
  return { read, answer, lose };
};

// The list and the question about Get paid each listen for the return.
let onFocus: (() => void)[];
const focus = () => onFocus.forEach((cb) => cb());
async function open() {
  onFocus = [];
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: (_e: string, cb: () => void) => { onFocus.push(cb); return () => undefined; } };
  const page = await render(<CoachPackagesListScreen navigation={navigation as never} />);
  return page;
}
const back = () => act(async () => { focus(); });
beforeEach(() => mockList.mockReset());
afterEach(() => jest.restoreAllMocks());

it('opened without a signal it says so with Try again, not "No packages yet", and Try again reads the list', async () => {
  mockList.mockImplementation(noSignal);
  const page = await open();
  expect(await page.findByText(NO_SIGNAL)).toBeTruthy();
  expect(page.queryByText('No packages yet')).toBeNull();
  expect(page.queryByText('Create your first package')).toBeNull();
  mockList.mockResolvedValue({ data: [pack('Twelve weeks')] });
  await fireEvent.press(page.getByLabelText('Try again'));
  expect(await page.findByText('Twelve weeks')).toBeTruthy();
  expect(page.queryByText(NO_SIGNAL)).toBeNull();
});

it('known packages stay on the page with the error line above them', async () => {
  mockList.mockResolvedValueOnce({ data: [pack('Twelve weeks')] });
  const page = await open();
  await page.findByText('Twelve weeks');
  const again = later();
  mockList.mockReturnValueOnce(again.read);
  await back();
  expect(page.getByText('Twelve weeks')).toBeTruthy(); // also while the list is read again
  await act(async () => again.answer(['Twelve weeks']));
  mockList.mockImplementation(noSignal);
  await back();
  expect(page.getByText(NO_SIGNAL)).toBeTruthy();
  expect(page.getByText('Twelve weeks')).toBeTruthy();
  expect(page.queryByLabelText('Try again')).toBeNull();
});

it('a coach without packages reads "No packages yet", and it is not said while the list is read again', async () => {
  mockList.mockResolvedValueOnce({ data: [] });
  const page = await open();
  expect(await page.findByText('No packages yet')).toBeTruthy();
  const again = later();
  mockList.mockReturnValueOnce(again.read);
  await back();
  expect(page.queryByText('No packages yet')).toBeNull();
  await act(async () => again.answer(['Made on another tab']));
  expect(page.getByText('Made on another tab')).toBeTruthy();
});

it('an old answer that comes late does not replace the newest one', async () => {
  const [first, second] = [later(), later()];
  mockList.mockReturnValueOnce(first.read).mockReturnValueOnce(second.read);
  const page = await open();
  await back();
  await act(async () => second.answer(['Twelve weeks']));
  await act(async () => first.answer([]));
  await waitFor(() => expect(page.getByText('Twelve weeks')).toBeTruthy());
  expect(page.queryByText('No packages yet')).toBeNull();
});

it('an old empty answer says nothing while the newest read still runs', async () => {
  const [first, second] = [later(), later()];
  mockList.mockReturnValueOnce(first.read).mockReturnValueOnce(second.read);
  const page = await open();
  await back();
  await act(async () => first.answer([]));
  expect(page.queryByText('No packages yet')).toBeNull();
  await act(async () => second.answer(['Twelve weeks']));
  expect(page.getByText('Twelve weeks')).toBeTruthy();
});

/** Packages as it opens: its own read and the one of the focus, both under way. */
async function twoReads() {
  const [first, second] = [later(), later()];
  mockList.mockReturnValueOnce(first.read).mockReturnValueOnce(second.read);
  const page = await open();
  await back();
  return { page, first, second };
}

describe('two reads at once: one good answer is enough', () => {
  it('the first brings the packages and the second is lost: they stand under the error line', async () => {
    const { page, first, second } = await twoReads();
    await act(async () => first.answer(['Twelve weeks']));
    expect(page.getByText('Twelve weeks')).toBeTruthy(); // at once, and a pull reads again although the second still runs
    expect(Platform.OS).toBe('ios');
    expect(page.getByTestId('coach-packages-list').props.refreshControl).toBeTruthy();
    await act(async () => second.lose());
    expect(page.getByText('Twelve weeks')).toBeTruthy();
    expect(page.getByText(NO_SIGNAL)).toBeTruthy();
    expect(page.queryByLabelText('Try again')).toBeNull();
  });

  it('the second is lost and the first brings the packages after it: they take the place of Try again', async () => {
    const { page, first, second } = await twoReads();
    await act(async () => second.lose());
    expect(page.getByLabelText('Try again')).toBeTruthy();
    await act(async () => first.answer(['Twelve weeks']));
    expect(page.getByText('Twelve weeks')).toBeTruthy();
    expect(page.getByText(NO_SIGNAL)).toBeTruthy();
    expect(page.queryByLabelText('Try again')).toBeNull();
  });

  it.each(['before', 'after'])('the first is lost %s the second brings the packages: no error line', async (when) => {
    const { page, first, second } = await twoReads();
    if (when === 'before') await act(async () => first.lose());
    expect(page.queryByText(NO_SIGNAL)).toBeNull();
    await act(async () => second.answer(['Twelve weeks']));
    if (when === 'after') await act(async () => first.lose());
    expect(page.queryByText(NO_SIGNAL)).toBeNull();
    expect(page.getByText('Twelve weeks')).toBeTruthy();
  });

  it('"not in this version" is an answer too: an older one does not change it', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { page, first, second } = await twoReads();
    await act(async () => second.lose(Object.assign(new Error('gone'), { response: { status: 404, data: { error: 'PACKAGES_DISABLED' } } })));
    await act(async () => first.answer(['Twelve weeks']));
    expect(page.getByText('Packages unavailable')).toBeTruthy();
    expect(page.queryByText('Twelve weeks')).toBeNull();
  });
});

// Laid out by the phone's own engine. The page keeps 90 pt at its foot for the tab bar and the phone's own edge.
describe('the page that did not load, on a phone', () => {
  const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
  const end = (p: Placed) => p.y + p.height;
  type Edge = { borderLeftWidth?: number; borderWidth: number; padding: number };
  const edge = (p: Part) => (StyleSheet.flatten(p.props.style as object) ?? {}) as Edge;
  /** The engine is not told of a wider edge at one side: the same room as padding. */
  const told = (p: Part): Part => {
    const { borderLeftWidth: red, borderWidth, padding } = edge(p);
    const style = red ? { ...edge(p), borderLeftWidth: undefined, paddingLeft: padding + red - borderWidth } : p.props.style;
    return { ...p, props: { ...p.props, style, red }, children: p.children && p.children.map((c) => (typeof c === 'string' ? c : told(c))) };
  };
  const real = Dimensions.get('window');
  afterEach(() => Dimensions.set({ window: real }));

  it.each([[320, 568, 20], [360, 640, 24], [375, 667, 20], [390, 844, 47]])('%i by %i: the error line and Try again stand whole in one white card, in sight without a scroll', async (width, height, top) => {
    mockList.mockImplementation(noSignal);
    for (const fontScale of [1, 1.3, 2]) {
      Dimensions.set({ window: { width, height, scale: 3, fontScale } });
      const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
      const page = await render(
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top, bottom: 0, left: 0, right: 0 } }}>
          <CoachPackagesListScreen navigation={navigation as never} />
        </SafeAreaProvider>,
      );
      await page.findByText(NO_SIGNAL);
      const all = onPhone([told(page.toJSON() as unknown as Part)], { width, height, fontScale, insets: { top, bottom: 0, left: 0, right: 0 } });
      const text = (words: string) => all.find((a) => a.part.type === 'Text' && said(a.part) === words)!;
      const [line, label] = [text(NO_SIGNAL), text('Try again')];
      const button = all.find((a) => a.part.props.accessibilityLabel === 'Try again')!;
      const card = all.find((a) => a.part.props.red === 3)!;
      expect([card.x, card.width]).toEqual([24, width - 48]);
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.y).toBeGreaterThanOrEqual(end(line));
      expect(Math.round(label.height)).toBe(Math.round(22 * fontScale)); // one line
      expect(button.x + button.width).toBeLessThanOrEqual(card.x + card.width - 20);
      expect(label.width).toBeLessThan(button.width);
      expect(end(card)).toBeGreaterThanOrEqual(end(button) + 20);
      if (fontScale < 2) expect(end(card)).toBeLessThanOrEqual(height - 90);
      await page.unmount();
    }
  });
});
