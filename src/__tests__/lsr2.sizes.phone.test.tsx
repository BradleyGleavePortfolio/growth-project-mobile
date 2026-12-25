/** LS lens round 2, throwaway: the plan-ended sheet at every step of an iPhone's text size, this head beside round 1 and main. Never merged. */
import React from 'react';
import { writeSync } from 'fs';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockPost = jest.fn(); const mockPatch = jest.fn(); const mockGet = jest.fn();
const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1, bottom: 34, online: true };
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) } }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../ui/layout/Screen', () => ({ ...jest.requireActual('../ui/layout/Screen'), useScreenInsets: () => ({ top: 0, bottom: mockPhone.bottom, left: 0, right: 0 }) }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
const mockGrant = jest.fn();
jest.mock('../api/coachAiConsentApi', () => ({ coachAiConsentApi: { grant: () => mockGrant(), decline: jest.fn(async () => ({ kind: 'ok' })) } }));
import { makeAccessibilitySubscription } from '../screens/client/wearables/testSupport/accessibilityMocks';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';
import * as server from '../testSupport/romanAnswers';
import { HomeSheet as Head } from '../screens/coach/home-v11/DraftSheets';
import { HomeSheet as Main } from '../screens/coach/home-v11/DraftSheetsMain';
import { HomeSheet as One } from '../screens/coach/home-v11/DraftSheetsR1';
import { WearableInsightPanel } from '../screens/coach/client-detail/WearableInsightPanel';

jest.setTimeout(1_200_000);
const out = (l: string) => writeSync(1, `\n##[error]LSR2 sizes ${l}\n`);
const REPLY = 'That bench press on Monday was your best yet: 135 for 8. You earned it. How did the last two reps feel? I would love to hear where you want to go next, and I kept your last block so we can pick it up where you left it. Tell me which mornings work for you and I will put the first week together.';
const ask = { clientName: 'Jordan Ellis', about: 'Plan ended 3 days ago \u00B7 12-week block', look: 'roman', request: { capability: 'draft.coach_message', subject_user_id: 'c1', message: 'x' } };
const say = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(say).join(''));
const PHONES: [number, number, number, string][] = [[320, 568, 0, 'SE1'], [375, 667, 0, 'SE'], [375, 812, 34, 'mini'], [390, 844, 34, '14'], [430, 932, 34, 'Max'], [360, 640, 48, 'A360x640'], [360, 740, 48, 'A360x740'], [411, 891, 48, 'A411']];
const TEXT = [1, 1.118, 1.235, 1.3, 1.353, 1.5, 1.786, 2, 2.143, 2.643, 3.143, 3.571];
type Sheet = React.ComponentType<Record<string, unknown>>;
const STATES: [string, (() => Error) | null, boolean, boolean][] = [['lost', server.noAnswer, false, false], ['lost, no signal', server.noAnswer, true, false], ['not sent', server.tooMany, false, false], ['a draft', null, false, false], ['client off', server.clientSwitchOff, false, true], ['Roman off', server.coachRomanOff, false, true], ['sent', null, false, false]];

async function lay(S: Sheet, state: (typeof STATES)[number]) {
  mockPhone.online = true;
  mockPost.mockReset();
  if (state[3]) mockPost.mockRejectedValue((state[1] as () => Error)()); else mockPost.mockResolvedValue({ data: { enabled: true, provider: 'anthropic', reply: REPLY, approval: { required: true, draft_id: 'dr-1' } } });
  mockPatch.mockReset().mockImplementation(() => { mockPhone.online = !state[2]; return state[1] ? Promise.reject(state[1]()) : Promise.resolve({ data: { status: 'approved' } }); });
  const view = await render(<S list={null} ask={ask} onCloseList={() => undefined} onCloseAsk={() => undefined} onSent={() => undefined} />);
  await act(async () => { fireEvent.press(view.getByTestId('home-draft-ask')); });
  if (!state[3] && state[0] !== 'a draft') await act(async () => { fireEvent.press(view.getByTestId('home-draft-send')); });
  const laid = onPhone(view.container.children as unknown as Part[], { width: mockPhone.width, height: mockPhone.height, fontScale: mockPhone.fontScale });
  const by = (id: string) => laid.find((p) => p.part.props.testID === id) as Placed | undefined;
  const list = laid.filter((p) => /ScrollView/.test(p.part.type)).pop() as Placed;
  const end = mockPhone.height - mockPhone.bottom;
  const send = by('home-draft-send'); const later = by('home-draft-close'); const head = by('home-draft-head');
  const line = laid.find((p) => p.part.type === 'Text' && /may have sent this|Not sent to/.test(say(p.part)));
  await view.unmount();
  return { end, room: Math.round(list.height), send: send ? Math.round(send.y + send.height) : 0, later: later ? Math.round(later.y + later.height) : 0, line: line ? Math.round(line.y) : 0, headTop: head ? Math.round(head.y) : -1, sheetEdge: head ? [head.x, head.width] : [] };
}

it('plan ended: Send and Not now on the glass, at every step of the text size', async () => {
  const lost: Record<string, string[]> = { head: [], one: [], main: [] };
  const stops = new Set<string>();
  for (const state of STATES) for (const [width, height, bottom, name] of PHONES) for (const fontScale of TEXT) {
    Object.assign(mockPhone, { width, height, bottom, fontScale });
    for (const [who, S] of [['head', Head], ['one', One], ['main', Main]] as unknown as [string, Sheet][]) {
      if (who === 'one' && state[0] !== 'lost') continue;
      let r: Awaited<ReturnType<typeof lay>>;
      try { r = await lay(S, state); } catch (e) { stops.add(`${who} ${state[0]}: ${(e as Error).message.slice(0, 160)}`); continue; }
      if (Math.max(r.send, r.later) > r.end || (r.send > 0 && r.room < 24) || (who === 'head' && (r.sheetEdge[0] !== 0 || r.sheetEdge[1] !== width))) lost[who].push(`${state[0]}/${name}@${fontScale}: room ${r.room} Send ends ${r.send} Not now ends ${r.later} of ${r.end}${r.sheetEdge[1] !== width ? ` head ${r.sheetEdge}` : ''}`);
    }
  }
  for (const who of ['head', 'one', 'main']) { out(`${who}: ${lost[who].length} short`); for (let i = 0; i < lost[who].length && i < 60; i += 6) out(`${who} ${lost[who].slice(i, i + 6).join(' ; ')}`); }
  out(`stopped: ${[...stops].slice(0, 6).join(' ; ') || 'none'}`);
  const mainShort = new Set(lost.main.map((l) => l.split(':')[0]));
  out(`short at the head and not on main: ${lost.head.map((l) => l.split(':')[0]).filter((l) => !mainShort.has(l)).join(' ; ') || 'none'}`);
  expect([...stops].filter((x) => /^head/.test(x))).toEqual([]);
  expect(lost.head.filter((l) => /@(1|1\.3|2):/.test(l) && /(SE1|SE|14)@/.test(l))).toEqual([]);
});

it('INFO the health sheet after a lost answer', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue(makeAccessibilitySubscription());
  const short: string[] = [];
  try {
    for (const [width, height, bottom, name] of PHONES.slice(0, 4)) for (const fontScale of [1, 1.3, 2]) {
      Object.assign(mockPhone, { width, height, bottom, fontScale, online: true });
      const qc = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } });
      mockGet.mockReset().mockResolvedValue({ data: { observation: 'o', hypothesis: 'h', suggested_action: 'a', suggested_message_draft: REPLY, confidence_level: 'fairly_sure', source_metrics: ['STEPS'] } });
      mockPost.mockReset().mockRejectedValue(server.noAnswer());
      const v = await render(<QueryClientProvider client={qc}><WearableInsightPanel side="coach" bucket="HEALTH_FITNESS" clientId="c1" clientFirstName="Jordan" /></QueryClientProvider>);
      const go = async (id: string) => { await act(async () => { fireEvent.press(v.getByTestId(id)); }); await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      await go('coach-insight-panel'); await go('coach-insight-review-cta'); await go('coach-insight-approve');
      const modal = (v.container.children as unknown as Part[]).flatMap(function find(p: Part | string): Part[] { return typeof p === 'string' ? [] : p.type === 'Modal' ? [p] : (p.children ?? []).flatMap(find); });
      const laid = onPhone(modal, { width, height, fontScale });
      const at = (id: string) => { const p = laid.find((q) => q.part.props.testID === id); return p ? `${Math.round(p.y)}-${Math.round(p.y + p.height)}` : 'none'; };
      short.push(`${name}@${fontScale} body ${at('coach-insight-sheet-body')} line ${at('coach-insight-sheet-error')} approve ${at('coach-insight-approve')} dismiss ${at('coach-insight-dismiss')} of ${height}`);
      await v.unmount(); qc.clear();
    }
  } catch (e) { short.push(`stopped: ${(e as Error).message.slice(0, 200)}`); }
  for (let i = 0; i < short.length; i += 4) out(`health ${short.slice(i, i + 4).join(' ; ')}`);
});
