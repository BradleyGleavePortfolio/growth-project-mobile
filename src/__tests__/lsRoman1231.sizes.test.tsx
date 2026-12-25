/** LS lens, growth-project-mobile#1231: Home's sheet laid out by the phone's own engine (src/testSupport/phoneScreen.ts). */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) },
}));
const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../ui', () => ({ ...jest.requireActual('../ui'), useScreenInsets: () => ({ top: 0, bottom: mockPhone.bottom, left: 0, right: 0 }) }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));

import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';
import { HomeSheet, type DraftAsk } from '../screens/coach/home-v11/DraftSheets';
import { HomeSheet as MainSheet } from '../screens/coach/home-v11/DraftSheetsMainLS';
import * as server from '../testSupport/romanAnswers';

jest.setTimeout(300_000);
const ask = (look?: 'roman'): DraftAsk => ({ clientName: 'Jordan Ellis', about: 'A congratulations for Jordan: Jordan hit a 7-day check-in streak.', request: { capability: 'draft.coach_message', subject_user_id: 'c1', message: 'x' } as DraftAsk['request'], look });
const REPLY = 'Proud of you, Jordan. Seven days in a row, and you did it in a busy week. '.repeat(4).trim();
const SIZES = [[320, 568, 0], [375, 667, 0], [390, 844, 34]] as const;
const say = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(say).join(''));
type View = Awaited<ReturnType<typeof render>>;
const press = (v: View, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
const lay = (v: View) => onPhone(v.container.children as unknown as Part[], { width: mockPhone.width, height: mockPhone.height, fontScale: mockPhone.fontScale });
const byId = (laid: Placed[], id: string) => laid.find((p) => p.part.props.testID === id) as Placed;
const r = Math.round;

beforeEach(() => {
  mockPost.mockReset().mockResolvedValue({ data: { enabled: true, provider: 'anthropic', reply: REPLY, approval: { required: true, draft_id: 'dr-1' } } });
  mockPatch.mockReset().mockRejectedValue(server.noAnswer());
  mockPhone.online = true;
});

it.each([['wins', undefined], ['plan ended', 'roman']] as const)('LS10 %s, after a lost answer: the line, Send and Not now are on the glass, and the draft keeps room', async (_n, look) => {
  const wrong: string[] = [];
  const table: string[] = [];
  for (const online of [true, false]) for (const [width, height, bottom] of SIZES) for (const fontScale of [1, 1.3, 2]) {
    Object.assign(mockPhone, { width, height, bottom, fontScale, online: true });
    const v = await render(<HomeSheet list={null} ask={ask(look)} onCloseList={() => undefined} onCloseAsk={() => undefined} onSent={() => undefined} />);
    await press(v, 'home-draft-ask');
    mockPatch.mockImplementation(() => { mockPhone.online = online; return Promise.reject(server.noAnswer()); });
    await press(v, 'home-draft-send');
    const laid = lay(v);
    const sheet = byId(laid, 'home-draft-sheet');
    const send = byId(laid, 'home-draft-send');
    const later = byId(laid, 'home-draft-close');
    const line = laid.find((p) => p.part.type === 'Text' && /may have sent this already/.test(say(p.part))) as Placed;
    const list = laid.filter((p) => /ScrollView/.test(p.part.type)).pop() as Placed;
    const row = `${look ?? 'wins'} ${online ? 'on' : 'off'}line ${width}x${height} at ${fontScale}: sheet ${r(sheet.y)}..${r(sheet.y + sheet.height)}, draft room ${r(list.height)}, line ${r(line.y)}..${r(line.y + line.height)}, Send ${r(send.y)}..${r(send.y + send.height)}, Not now ends ${r(later.y + later.height)}`;
    table.push(row);
    if (!(line.y >= list.y + list.height - 0.5 && line.y + line.height <= send.y + 0.5 && send.y + send.height <= later.y + 0.5 && later.y + later.height <= height - bottom + 0.5 && sheet.y >= 0 && line.y >= sheet.y)) wrong.push(row);
    await v.unmount();
  }
  process.stdout.write(`${table.join('\n')}\n`);
  expect(wrong).toEqual([]);
});

it('LS11 a reason with a button, and one without: what is on the glass before a finger scrolls', async () => {
  const table: string[] = [];
  const wrong: string[] = [];
  for (const [name, err, id] of [['Roman off', server.coachRomanOff(), 'draft-refusal-turn-on'], ['client switch', server.clientSwitchOff(), 'draft-refusal-title'], ['service', server.egressBlocked(), 'draft-refusal-copy-reference']] as const) {
    for (const look of [undefined, 'roman'] as const) for (const [width, height, bottom] of SIZES) for (const fontScale of [1, 1.3, 2]) {
      Object.assign(mockPhone, { width, height, bottom, fontScale, online: true });
      mockPost.mockReset().mockRejectedValue(err);
      const v = await render(<HomeSheet list={null} ask={ask(look)} onCloseList={() => undefined} onCloseAsk={() => undefined} onSent={() => undefined} />);
      await press(v, 'home-draft-ask');
      const laid = lay(v);
      const list = laid.filter((p) => /ScrollView/.test(p.part.type)).pop() as Placed;
      const it_ = byId(laid, id);
      const later = byId(laid, 'home-draft-close');
      const under = r(it_.y + it_.height - (list.y + list.height));
      const row = `${name} ${look ?? 'wins'} ${width}x${height} at ${fontScale}: page ${r(list.y)}..${r(list.y + list.height)}, ${id} ends ${under} ${under > 0 ? 'UNDER the edge' : 'inside'}, Not now ends ${r(later.y + later.height)} of ${height - bottom}`;
      table.push(row);
      if (later.y + later.height > height - bottom + 0.5 || list.height < 60) wrong.push(row);
      await v.unmount();
    }
  }
  process.stdout.write(`${table.join('\n')}\n`);
  expect(wrong).toEqual([]);
});

it('LS12 the plan-ended sheet after a failed Send, on main before this change', async () => {
  const table: string[] = [];
  for (const [name, Sheet] of [['main', MainSheet], ['head', HomeSheet]] as const) for (const state of ['ready', 'offline', 'failed'] as const) for (const [width, height, bottom] of SIZES) for (const fontScale of [1.3, 2]) {
    Object.assign(mockPhone, { width, height, bottom, fontScale, online: state !== 'offline' });
    const v = await render(<Sheet list={null} ask={ask('roman')} onCloseList={() => undefined} onCloseAsk={() => undefined} onSent={() => undefined} />);
    await press(v, 'home-draft-ask');
    if (state === 'failed') await press(v, 'home-draft-send');
    const laid = lay(v);
    const send = byId(laid, 'home-draft-send');
    const later = byId(laid, 'home-draft-close');
    const list = laid.filter((p) => /ScrollView/.test(p.part.type)).pop() as Placed;
    table.push(`LS12 ${name} ${state} ${width}x${height} at ${fontScale}: draft room ${r(list.height)}, Send ${r(send.y)}..${r(send.y + send.height)}, Not now ends ${r(later.y + later.height)} of ${height - bottom}`);
    await v.unmount();
  }
  process.stdout.write(`${table.join('\n')}\n`);
});
