/** LO probe (throwaway): where the phone puts the line, Send and Not now of Home's sheet, before and after the change. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) } }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../ui/layout/Screen', () => ({ ...jest.requireActual('../ui/layout/Screen'), useScreenInsets: () => ({ top: 0, bottom: mockPhone.bottom, left: 0, right: 0 }) }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
import { PixelRatio } from 'react-native';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';
import * as server from '../testSupport/romanAnswers';
import { HomeSheet, type DraftAsk } from '../screens/coach/home-v11/DraftSheets';
import { HomeSheet as HomeSheetMain } from '../screens/coach/home-v11/DraftSheetsMainLO';
import { planEndedAsk } from '../screens/coach/home-v11/planEndedData';

jest.setTimeout(300_000);
const REPLY = 'That bench press on Monday was your best yet: 135 for 8. You earned it. How did the last two reps feel?';
const PLAIN: DraftAsk = { clientName: 'Jordan Ellis', about: 'A congratulations for Jordan: Jordan hit a 7-day check-in streak.', request: { capability: 'draft.coach_message', subject_user_id: 'c1', message: 'x' } as DraftAsk['request'] };
const ENDED: DraftAsk = planEndedAsk({ client_id: 'c1', name: 'Jordan Ellis', package_name: '12-week block', days_since: 3, ended_at: '2026-12-21T00:00:00Z' } as never);
const written = { data: { enabled: true, provider: 'anthropic', reply: REPLY, approval: { required: true, draft_id: 'dr-1' } } };
type V = Awaited<ReturnType<typeof render>>;
const press = (v: V, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
const say = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(say).join(''));
const SIZES: Array<[number, number, number]> = [[320, 568, 0], [375, 667, 0], [390, 844, 34]];
const SCALES = [1, 1.3, 2];

type State = 'ask' | 'ready' | 'lost' | 'lostOffline' | 'offline' | 'notSent' | 'client' | 'coach' | 'credits' | 'cannot';
const make = async (Sheet: typeof HomeSheet, ask: DraftAsk, state: State) => {
  mockPhone.online = true;
  mockPost.mockReset().mockResolvedValue(written);
  mockPatch.mockReset();
  const err = { client: server.clientSwitchOff(), coach: server.coachRomanOff(), credits: server.creditsUsedUp(), cannot: server.blockedPair() }[state as 'client'];
  if (err) mockPost.mockReset().mockRejectedValue(err);
  const node = () => <Sheet list={null} ask={ask} onCloseList={() => undefined} onCloseAsk={() => undefined} onSent={() => undefined} />;
  const v = await render(node());
  if (state === 'ask') return v;
  await press(v, 'home-draft-ask');
  if (err) return v;
  await waitFor(() => expect(v.getByTestId('home-draft-text')).toBeTruthy());
  if (state === 'ready') return v;
  if (state === 'offline') { mockPhone.online = false; await v.rerender(<Sheet list={{ title: 'x', rows: [] }} ask={{ ...ask }} onCloseList={() => undefined} onCloseAsk={() => undefined} onSent={() => undefined} />); return v; }
  mockPatch.mockImplementation(() => { if (state === 'lostOffline') mockPhone.online = false; return Promise.reject(state === 'notSent' ? server.tooMany() : server.noAnswer()); });
  await press(v, 'home-draft-send');
  return v;
};
const look = (v: V, height: number, bottom: number) => {
  const laid = onPhone(v.container.children as unknown as Part[], { width: mockPhone.width, height: mockPhone.height, fontScale: mockPhone.fontScale });
  const id = (t: string) => laid.find((p) => p.part.props.testID === t) as Placed | undefined;
  const list = laid.filter((p) => /ScrollView/.test(p.part.type)).pop() as Placed;
  const line = laid.find((p) => p.part.type === 'Text' && /may have sent|offline|Not sent to|credits for|right now\. Nothing/.test(say(p.part)));
  const turn = laid.find((p) => p.part.props.testID === 'draft-refusal-turn-on');
  const r = (n?: number) => (n === undefined ? '-' : Math.round(n));
  const over = (p?: Placed) => (p ? Math.max(0, Math.round(p.y + p.height - (height - bottom))) : null);
  const [send, no] = [id('home-draft-send') ?? id('home-draft-ask'), id('home-draft-close')];
  return `scroll ${r(list.height)} | line ${r(line?.y)}+${r(line?.height)} | send ${r(send?.y)}+${r(send?.height)} cut ${over(send)} | notNow ${r(no?.y)}+${r(no?.height)} cut ${over(no)}${turn ? ` | turnOn ${r(turn.y)}+${r(turn.height)}, list ends ${r(list.y + list.height)}` : ''}`;
};

it('LO table', async () => {
  const rows: string[] = [];
  for (const [which, Sheet, states] of [['MAIN', HomeSheetMain as unknown as typeof HomeSheet, ['ask', 'ready', 'lost', 'client']], ['HEAD', HomeSheet, ['ask', 'ready', 'lost', 'lostOffline', 'offline', 'notSent', 'client', 'coach', 'credits', 'cannot']]] as const) {
    for (const [name, ask] of [['plain', PLAIN], ['ended', ENDED]] as const) {
      for (const state of states) for (const [w, h, b] of SIZES) for (const f of SCALES) {
        Object.assign(mockPhone, { width: w, height: h, bottom: b, fontScale: f });
        jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(f);
        const v = await make(Sheet, ask, state as State);
        rows.push(`LOROW ${which} ${name} ${state} ${w}x${h}@${f}: ${look(v, h, b)}`);
        await v.unmount();
      }
    }
  }
  throw new Error(`\n${rows.join('\n')}`);
});
