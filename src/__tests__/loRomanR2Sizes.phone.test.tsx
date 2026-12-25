/** LO lens, round 2 of growth-project-mobile#1231: Home's sheet for a plan that ended, and the health sheet, at the sizes phones have. */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockGet = jest.fn();
const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1, top: 47, bottom: 34, online: true };
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) },
}));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../ui/layout/Screen', () => ({ ...jest.requireActual('../ui/layout/Screen'), useScreenInsets: () => ({ top: 0, bottom: mockPhone.bottom, left: 0, right: 0 }) }));
jest.mock('../ui/layout/ScreenArea', () => ({ ...jest.requireActual('../ui/layout/ScreenArea'), useWindowInsets: () => ({ top: mockPhone.top, bottom: mockPhone.bottom, left: 0, right: 0 }) }));
jest.mock('../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});

import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';
import * as server from '../testSupport/romanAnswers';
import { HomeSheet } from '../screens/coach/home-v11/DraftSheets';
import { HomeSheet as MainSheet } from '../screens/coach/home-v11/DraftSheetsMain';
import { planEndedAsk } from '../screens/coach/home-v11/planEndedData';
import { WearableInsightPanel } from '../screens/coach/client-detail/WearableInsightPanel';

jest.setTimeout(600_000);
const REPLY = 'That bench press on Monday was your best yet: 135 for 8. You earned it. How did the last two reps feel?';
const row = (name: string, package_name: string) => planEndedAsk({ client_id: 'c1', name, days_since: 3, package_name, last_coach_message_at: null });
const NAMES = [['short', row('Jordan Ellis', '12-week block')], ['long', row('Alexandria Montgomery', '12-week strength and conditioning')]] as const;
const say = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(say).join(''));
const tell = (what: string, value: unknown) => process.stdout.write(`LOR2|${what}|${typeof value === 'string' ? value : JSON.stringify(value)}\n`);
const r = (n: number | undefined) => (n === undefined ? NaN : Math.round(n));
// width, height, bottom bar, text size: the steps an iPhone and an Android phone have.
const SIZES: number[][] = [
  [320, 568, 0, 1], [320, 568, 0, 1.235], [320, 568, 0, 1.353], [320, 568, 0, 2],
  [360, 640, 48, 1.3], [360, 640, 48, 1.4], [360, 640, 48, 1.5], [360, 640, 48, 2],
  [375, 667, 0, 1], [375, 667, 0, 1.353], [375, 667, 0, 1.45], [375, 667, 0, 1.643], [375, 667, 0, 2], [375, 667, 0, 3.1],
  [375, 812, 34, 1.643], [375, 812, 34, 1.8], [375, 812, 34, 2],
  [390, 844, 34, 1], [390, 844, 34, 1.3], [390, 844, 34, 1.8], [390, 844, 34, 1.941], [390, 844, 34, 3.1],
  [360, 800, 48, 1.5], [360, 800, 48, 1.75], [360, 800, 48, 2],
  [412, 915, 48, 1.8], [412, 915, 48, 2], [402, 874, 34, 1.941], [430, 932, 34, 1.941], [430, 932, 34, 2], [440, 956, 34, 2],
];

const lay = (view: Awaited<ReturnType<typeof render>>) => {
  const laid = onPhone(view.container.children as unknown as Part[], { width: mockPhone.width, height: mockPhone.height, fontScale: mockPhone.fontScale });
  return { laid, by: (id: string) => laid.find((p) => p.part.props.testID === id) as Placed | undefined };
};
const mount = async (Sheet: typeof HomeSheet, ask: ReturnType<typeof row>) => {
  mockPhone.online = true;
  return render(<Sheet list={null} ask={ask} onCloseList={() => undefined} onCloseAsk={() => undefined} onSent={() => undefined} />);
};

it.each([['this head', HomeSheet], ['main', MainSheet]] as const)('S1 a plan that ended, a lost answer and no signal, %s: Send and Not now on the glass, room for the draft', async (tree, Sheet) => {
  const out: string[] = [];
  for (const [who, ask] of NAMES) for (const [width, height, bottom, fontScale] of SIZES) {
    Object.assign(mockPhone, { width, height, bottom, fontScale });
    mockPost.mockReset().mockResolvedValue({ data: { enabled: true, provider: 'anthropic', reply: REPLY, approval: { required: true, draft_id: 'dr-1' } } });
    mockPatch.mockReset().mockImplementation(() => { mockPhone.online = false; return Promise.reject(server.noAnswer()); });
    const view = await mount(Sheet as typeof HomeSheet, ask);
    await act(async () => { fireEvent.press(view.getByTestId('home-draft-ask')); });
    await act(async () => { fireEvent.press(view.getByTestId('home-draft-send')); });
    const { laid, by } = lay(view);
    const list = laid.filter((p) => /ScrollView/.test(p.part.type)).pop() as Placed;
    const [send, later] = [by('home-draft-send') as Placed, by('home-draft-close') as Placed];
    const end = height - bottom;
    const good = send.y + send.height <= end + 0.5 && later.y + later.height <= end + 0.5 && list.height >= 40;
    if (!good) out.push(`${who} ${width}x${height}@${fontScale} ratio ${r(height / fontScale)}: room ${r(list.height)}, Send ${r(send.y)}-${r(send.y + send.height)}, Not now ${r(later.y)}-${r(later.y + later.height)} of ${end}`);
    await view.unmount();
  }
  tell(`S1 ${tree}`, `${out.length} of ${NAMES.length * SIZES.length} not good`);
  out.forEach((o) => tell(`S1 ${tree}`, o));
  if (tree === 'this head') expect(out).toEqual([]);
});

it('S2 the same sheet before Roman is asked: Ask Roman and Not now on the glass', async () => {
  const out: string[] = [];
  for (const [who, ask] of NAMES) for (const [width, height, bottom, fontScale] of SIZES) {
    Object.assign(mockPhone, { width, height, bottom, fontScale });
    const view = await mount(HomeSheet, ask);
    const { by } = lay(view);
    const [go, later] = [by('home-draft-ask') as Placed, by('home-draft-close') as Placed];
    const end = height - bottom;
    if (go.y + go.height > end + 0.5 || later.y + later.height > end + 0.5) out.push(`${who} ${width}x${height}@${fontScale}: Ask ${r(go.y)}-${r(go.y + go.height)}, Not now ends ${r(later.y + later.height)} of ${end}`);
    await view.unmount();
  }
  out.forEach((o) => tell('S2', o));
  expect(out).toEqual([]);
});

it.each([['the coach\'s own Roman is off', server.coachRomanOff], ['the client\'s switch', server.clientSwitchOff], ['no credits', server.creditsUsedUp]] as const)(
  'S3 the same sheet, %s: the reason is reached by a scroll at most and Not now is on the glass', async (_n, answer) => {
    const out: string[] = [];
    for (const [width, height, bottom, fontScale] of SIZES) {
      Object.assign(mockPhone, { width, height, bottom, fontScale });
      mockPost.mockReset().mockRejectedValue(answer());
      const view = await mount(HomeSheet, NAMES[0][1]);
      await act(async () => { fireEvent.press(view.getByTestId('home-draft-ask')); });
      const { laid, by } = lay(view);
      const list = laid.filter((p) => /ScrollView/.test(p.part.type)).pop() as Placed;
      const later = by('home-draft-close') as Placed;
      const seen = laid.find((p) => p.part.type === 'Text' && /^(Roman is off|AI help is off|AI credits|Your AI credits|This month)/i.test(say(p.part))) as Placed | undefined;
      if (later.y + later.height > height - bottom + 0.5 || list.height < 40) out.push(`${width}x${height}@${fontScale}: Not now ends ${r(later.y + later.height)} of ${height - bottom}, room ${r(list.height)}`);
      if (seen && seen.y + seen.height > list.y + list.height + 0.5) tell(`S3 ${_n}: first words under the fold`, `${width}x${height}@${fontScale}: ${r(seen.y)}-${r(seen.y + seen.height)}, page shows to ${r(list.y + list.height)}`);
      await view.unmount();
    }
    expect(out).toEqual([]);
  });

it('S4 the health sheet after a lost answer, and opened again with the coach\'s own words: the line and the buttons on the glass', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const out: string[] = [];
  for (const [width, height, top, bottom] of [[320, 568, 20, 0], [360, 640, 24, 48], [375, 667, 20, 0], [390, 844, 47, 34]]) for (const fontScale of [1, 1.3, 2]) {
    Object.assign(mockPhone, { width, height, top, bottom, fontScale });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    mockGet.mockReset().mockResolvedValue({ data: { observation: 'Deep sleep down 40% this week', hypothesis: 'Late caffeine', suggested_action: 'Ask about evenings', suggested_message_draft: REPLY, confidence_level: 'fairly_sure', source_metrics: ['SLEEP_DEEP_MIN'] } });
    mockPost.mockReset().mockRejectedValue(server.noAnswer());
    const view = await render(<QueryClientProvider client={qc}><WearableInsightPanel side="coach" bucket="SLEEP_RECOVERY" clientId="c1" /></QueryClientProvider>);
    await waitFor(() => expect(view.getByTestId('coach-insight-panel')).toBeTruthy());
    await act(async () => { fireEvent.press(view.getByTestId('coach-insight-panel')); });
    await act(async () => { fireEvent.press(view.getByTestId('coach-insight-review-cta')); });
    await act(async () => { fireEvent.changeText(view.getByTestId('coach-insight-draft-input'), `${REPLY} ${REPLY}`); });
    await act(async () => { fireEvent.press(view.getByTestId('coach-insight-edit-send')); });
    await waitFor(() => expect(view.getByTestId('coach-insight-sheet-error')).toBeTruthy());
    for (const state of ['lost', 'opened again']) {
      if (state === 'opened again') {
        await act(async () => { fireEvent.press(view.getByLabelText('Dismiss the review sheet')); });
        await act(async () => { fireEvent.press(view.getByTestId('coach-insight-review-cta')); });
      }
      const { by } = lay(view);
      const [page, words, approve, edit, dismiss] = ['coach-insight-sheet-body', 'coach-insight-sheet-error', 'coach-insight-approve', 'coach-insight-edit-send', 'coach-insight-dismiss'].map(by) as Placed[];
      const facts = `${state} ${width}x${height}@${fontScale}: room ${r(page.height)}, line ${r(words.y)}-${r(words.y + words.height)}, Approve ${r(approve.y)}-${r(approve.y + approve.height)}, Edit ${r(edit.y)}-${r(edit.y + edit.height)}, Dismiss ends ${r(dismiss.y + dismiss.height)} of ${height - bottom}`;
      if (edit.y + edit.height > height - bottom + 0.5 || page.height < 40) out.push(facts);
    }
    await view.unmount();
    qc.clear();
  }
  out.forEach((o) => tell('S4', o));
  expect(out).toEqual([]);
});
