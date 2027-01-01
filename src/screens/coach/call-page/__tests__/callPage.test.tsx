/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * CALL-PAGE: the page before the weekly call and its private notes. The page, its note and the queue are the real ones; the server is a
 * small one in memory that keeps one note for one id, as backend src/coach/call-page.service.ts does.
 */
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import type { CallNote, CallPage } from '../../../../api/callPageApi';
import { readUserCacheSync } from '../../../../lib/userCache';
import { authEvents } from '../../../../utils/authEvents';

const mockBack = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: mockBack }), useRoute: () => ({ params: { clientId: 'c1', clientName: 'Jordan Miles' } }), useFocusEffect: jest.fn() }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: jest.fn() }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn(), delete: jest.fn() }, coachApi: {} }));

import api from '../../../../services/api';
import { queryClient } from '../../../../services/queryClient';
import CallPageScreen from '../CallPageScreen';
import { CLIENT_NOTES_KEY_PREFIX, NOTE_MAX, countNotes, sendNotes } from '../notes';

const http = api as unknown as Record<'get' | 'put' | 'delete', jest.Mock>;
const NOW = new Date('2027-01-01T14:00:00Z'); // Friday, January 1, 9:00 AM on the coach's phone
const noSignal = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const refusal = (status: number, message: string) => Object.assign(new Error(message), { response: { status, data: { message } } });
const note = (id: string, body: string, day: string, agreed = false): CallNote => ({ id, body, agreed, written_at: `${day}T20:00:00.000Z` });
const KNEE = note('n1', 'Left knee felt fine on split squats.', '2026-12-30');

let notes: CallNote[]; // what the server has
let numbers: Partial<CallPage>;
let signal: boolean;
let refuse: Error | null;
const newest = () => [...notes].sort((a, b) => (a.written_at < b.written_at ? 1 : -1));
const page = () => ({
  client: { id: 'c1', name: 'Jordan Miles' }, today: '2027-01-01', period: { from: '2026-12-25', to: '2026-12-31' },
  shares: { workouts: true, food: true, weight: true, check_ins: true },
  next_session: { id: 's1', title: 'Weekly call', start_at: '2027-01-01T18:00:00Z', end_at: '2027-01-01T18:30:00Z' },
  notes: { latest: newest().filter((n) => !n.agreed).slice(0, 3), agreed: newest().find((n) => n.agreed) ?? null, total: notes.length },
  targets: { calories: 2150, protein_g: 170, carbs_g: 220, fat_g: 65 },
  food: { logged_days: 5, average: { calories: 2106, protein_g: 148, carbs_g: 212, fat_g: 74 } },
  movements: { planned: 30, done: 24, partly: 0, days_not_known: 0 },
  weight: { latest: { date: '2026-12-31', weight_lbs: 182.4 }, before: { date: '2026-12-24', weight_lbs: 183.6 } },
  check_in: { date: '2026-12-31', mood: 4, energy: 3, sleep_hours: 6.5, notes: 'Long week.', answers: null }, ...numbers,
});
const through = () => { if (!signal) throw noSignal(); if (refuse) throw refuse; };

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  await AsyncStorage.clear();
  authEvents.emit('logout');
  [notes, numbers, signal, refuse] = [[KNEE, note('n2', 'Hotel gym only from January 6.', '2026-12-27'), note('n3', 'Protein at breakfast, every day.', '2026-12-24', true)], {}, true, null];
  jest.mocked(readUserCacheSync).mockReturnValue({ id: 'kim' } as never);
  http.get.mockReset().mockImplementation(async (url: string) => {
    through();
    return { data: url.endsWith('/call-page') ? page() : { notes: newest(), more: false } };
  });
  http.put.mockReset().mockImplementation(async (url: string, body: Omit<CallNote, 'id'>) => {
    through();
    const id = url.split('/').pop()!;
    notes = [...notes.filter((n) => n.id !== id), { ...body, id }];
  });
  http.delete.mockReset().mockImplementation(async (url: string) => { through(); notes = notes.filter((n) => n.id !== url.split('/').pop()); });
});
afterEach(async () => { await cleanup(); queryClient.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

/** The clock of the phone goes on by itself here, so nothing waits on the machine; without a signal a read is asked three times. */
const settle = async () => { for (let i = 0; i < 12; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(signal ? 20 : 2000); }); };
async function open() {
  const view = await render(<QueryClientProvider client={queryClient}><CallPageScreen /></QueryClientProvider>);
  await settle();
  const words = (id: string) => (view.queryByTestId(id) ? within(view.getByTestId(id)).queryAllByText(/./).map((n) => [n.props.children].flat(3).join('').replace(/\u00A0/g, ' ')).filter((w) => !/^[\uE000-\uF8FF]*$/.test(w)) : []);
  return {
    view, words,
    press: async (id: string) => { await fireEvent.press(view.getByTestId(id)); await settle(); },
    write: async (body: string) => {
      await fireEvent.press(view.getByTestId('call-add-note'));
      await fireEvent.changeText(view.getByTestId('call-note-box'), body);
      await fireEvent.press(view.getByTestId('call-note-done'));
      await settle();
    },
  };
}
const kept = async () => JSON.parse((await AsyncStorage.getItem(`${CLIENT_NOTES_KEY_PREFIX}kim`)) ?? '[]') as CallNote[];

describe('the page', () => {
  it('tells who and when, the notes, what was agreed, and every number with its period', async () => {
    const p = await open();
    expect(p.words('call-when')).toEqual([]); // the line itself is the text
    expect(String(p.view.getByTestId('call-when').props.children).replace(/\u00A0/g, ' ')).toBe('Today, 1:00 to 1:30 PM');
    expect(p.words('call-notes')).toEqual(['Your notes', 'Only you see these', KNEE.body, 'Dec 30', 'Hotel gym only from January 6.', 'Dec 27']);
    expect(p.words('call-agreed')).toEqual(['Agreed last time', 'Protein at breakfast, every day.', 'Dec 24']);
    expect(p.words('call-macros')).toEqual(['Macros, Dec 25 to 31', 'Average of the 5 days logged, of 7', 'Protein', '148 of 170 g', '87%', 'Carbs', '212 of 220 g', '96%',
      'Fat', '74 of 65 g', '114%', 'Calories', '2,106 of 2,150', '98%']);
    expect(p.words('call-movements')).toEqual(['Movements, Dec 25 to 31', '24 of 30 done', '80%']);
    expect(p.words('call-weight')).toEqual(['Weight', '182.4 lb', 'Dec 31. 1.2 lb less than on Dec 24.']);
    expect(p.words('call-check-in').join(' ')).toMatch(/^Last check-in Dec 31 Long week\. Mood 4\/5/);
  });

  it('nothing logged, planned, weighed or agreed is said, and never a 0', async () => {
    notes = [];
    numbers = { next_session: null, food: { logged_days: 0, average: null }, movements: { planned: 0, done: 0, partly: 0, days_not_known: 0 }, weight: null, check_in: null };
    const p = await open();
    expect(p.view.getByText('No session booked')).toBeTruthy();
    expect(['call-notes', 'call-agreed', 'call-macros', 'call-movements', 'call-weight', 'call-check-in'].map((id) => p.words(id).pop())).toEqual(['No notes yet.',
      'Nothing yet. Mark a note as agreed on the call and it stands here.', 'Nothing logged on these seven days.', 'Nothing planned on these seven days.', 'No weigh-in yet.', 'No check-in yet.']);
  });

  it('what the client does not share says so; without targets no percent; a workout that cannot be counted is told', async () => {
    numbers = { shares: { workouts: true, food: true, weight: false, check_ins: false }, weight: null, check_in: null, targets: null, movements: { planned: 6, done: 2, partly: 1, days_not_known: 1 } };
    let p = await open();
    expect(p.words('call-macros')).toEqual(['Macros, Dec 25 to 31', 'Average of the 5 days logged, of 7. No targets set', 'Protein', '148 g', 'Carbs', '212 g', 'Fat', '74 g', 'Calories', '2,106']);
    expect(p.words('call-movements').slice(1)).toEqual(['2 of 6 done', '33%', '1 more partly done. 1 finished workout could not be held against the plan and is not counted.']);
    expect([p.words('call-weight')[1], p.words('call-check-in')[1]]).toEqual(['Jordan does not share weigh-ins.', 'Jordan does not share check-ins.']);
    await cleanup();
    numbers = { shares: { workouts: false, food: false, weight: true, check_ins: true }, food: null, movements: null };
    p = await open();
    expect([p.words('call-macros')[1], p.words('call-movements')[1]]).toEqual(['Jordan does not share food.', 'Jordan does not share workouts.']);
  });

  it('once the client is not the coach’s any more nothing of the page is left, and no note can be added', async () => {
    const p = await open();
    refuse = refusal(404, 'Client not found');
    await act(async () => { void queryClient.invalidateQueries({ queryKey: ['call-page', 'c1'] }); });
    await settle();
    expect(p.view.getByTestId('call-gone')).toBeTruthy();
    for (const id of ['call-notes', 'call-agreed', 'call-macros', 'call-weight', 'call-check-in', 'call-add-note']) expect(p.view.queryByTestId(id)).toBeNull();
  });
});

describe('a note', () => {
  it('takes one tap and typing, stands first at once, and Android’s Back keeps it too', async () => {
    const p = await open();
    await p.write('  Sleep is better.  ');
    expect(p.words('call-notes').slice(2, 4)).toEqual(['Sleep is better.', 'Jan 1']);
    await fireEvent.press(p.view.getByTestId('call-add-note'));
    expect(p.view.getByTestId('call-note-box').props).toMatchObject({ autoFocus: true, maxLength: NOTE_MAX });
    await fireEvent.changeText(p.view.getByTestId('call-note-box'), 'Ask about work.');
    await act(async () => p.view.getByTestId('call-note').props.onRequestClose());
    await settle();
    expect(newest().map((n) => n.body).slice(0, 2).sort()).toEqual(['Ask about work.', 'Sleep is better.']);
    expect(await kept()).toEqual([]);
  });

  it('opened and left empty is no note; leaving the app in the middle keeps the words, as one note', async () => {
    const leave: Array<(s: string) => void> = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, f) => { leave.push(f as never); return { remove: jest.fn() } as never; });
    const p = await open();
    await p.write('   ');
    expect(http.put).not.toHaveBeenCalled();
    await fireEvent.press(p.view.getByTestId('call-add-note'));
    await fireEvent.changeText(p.view.getByTestId('call-note-box'), 'Half a');
    await act(async () => leave.forEach((f) => f('background')));
    await settle();
    expect(notes.map((n) => n.body)).toContain('Half a');
    await fireEvent.changeText(p.view.getByTestId('call-note-box'), 'Half a thought');
    await p.press('call-note-done');
    expect(notes.filter((n) => n.body.startsWith('Half')).map((n) => n.body)).toEqual(['Half a thought']);
  });

  it('is changed, marked as agreed and deleted; a change keeps the day it was written', async () => {
    const p = await open();
    await p.press('call-note-n1');
    await fireEvent.changeText(p.view.getByTestId('call-note-box'), 'Box at 12 inches.');
    await fireEvent(p.view.getByLabelText('Agreed on the call'), 'valueChange', true);
    await p.press('call-note-done');
    expect(p.words('call-agreed').pop()).toBe('Dec 30');
    expect(http.put.mock.calls).toEqual([['/coach/clients/c1/notes/n1', { body: 'Box at 12 inches.', agreed: true, written_at: KNEE.written_at }]]);
    expect(p.words('call-agreed').slice(1)).toEqual(['Box at 12 inches.', 'Dec 30']);
    expect(p.view.getByText('All 3 notes')).toBeTruthy();
    await p.press('call-all-notes');
    expect(p.words('call-notes').slice(2)).toEqual(['Box at 12 inches.', 'Dec 30, agreed', 'Hotel gym only from January 6.', 'Dec 27', 'Protein at breakfast, every day.', 'Dec 24, agreed']);
    const asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await p.press('call-note-n2');
    await p.press('call-note-delete');
    await act(async () => asked.mock.calls[0][2]?.[1].onPress?.());
    await settle();
    expect(notes.map((n) => n.id).sort()).toEqual(['n1', 'n3']);
    expect(p.view.queryByText('Hotel gym only from January 6.')).toBeNull();
  });
});

describe('without a signal', () => {
  it('a note is kept on the phone and says so, over a restart; with the signal it goes out once, also when the answer was lost', async () => {
    let p = await open();
    signal = false;
    await p.write('Written in the parking lot.');
    expect(p.words('call-notes').slice(2, 4)).toEqual(['Written in the parking lot.', 'Jan 1, on this phone, not sent yet']);
    expect([(await kept()).length, await countNotes('kim'), await countNotes('somebody else')]).toEqual([1, 1, 0]);
    await cleanup();
    authEvents.emit('logout'); // the app starts anew: nothing in memory, the key of this account still there
    queryClient.clear();
    signal = true;
    http.put.mockImplementationOnce(async (url: string, body: Omit<CallNote, 'id'>) => { notes = [...notes, { ...body, id: url.split('/').pop()! }]; throw noSignal(); });
    await act(sendNotes);
    expect(await countNotes('kim')).toBe(1);
    await act(sendNotes);
    expect([http.put.mock.calls.length, new Set(http.put.mock.calls.map(([url]) => url)).size, await countNotes('kim'), await kept()]).toEqual([3, 1, 0, []]);
    expect(notes.filter((n) => n.body === 'Written in the parking lot.')).toHaveLength(1);
    p = await open();
    expect(p.words('call-notes').slice(2, 4)).toEqual(['Written in the parking lot.', 'Jan 1']);
  });

  it('the page that did not load says so, still takes a note, and written and deleted there leaves nothing to send', async () => {
    signal = false;
    const p = await open();
    expect(p.view.getByText('This page did not load. Check the connection and try again.')).toBeTruthy();
    await p.write('First call.');
    expect(p.words('call-notes').slice(2)).toEqual(['First call.', 'Jan 1, on this phone, not sent yet']);
    const [id] = (await kept()).map((n) => n.id);
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1].onPress?.());
    await p.press(`call-note-${id}`);
    await p.press('call-note-delete');
    expect(p.view.queryByText('First call.')).toBeNull();
    signal = true;
    await act(sendNotes);
    expect(notes).toHaveLength(3);
  });

  it.each([[404, 'Cannot PUT /coach/clients/c1/notes/x'], [403, 'Not now'], [500, 'Internal server error']])('an answer %i "%s" loses no note; the next account on this phone sees none', async (status, words) => {
    const p = await open();
    refuse = refusal(status, words);
    await p.write('Kept.');
    expect((await kept()).map((n) => n.body)).toEqual(['Kept.']);
    await cleanup();
    refuse = null;
    jest.mocked(readUserCacheSync).mockReturnValue({ id: 'lee' } as never);
    await act(sendNotes);
    expect([await countNotes('lee'), notes.some((n) => n.body === 'Kept.')]).toEqual([0, false]);
  });

  it('a note for a client who has left is refused and is gone from the phone', async () => {
    const p = await open();
    refuse = refusal(404, 'Client not found');
    await p.write('Too late.');
    expect([await kept(), await countNotes('kim')]).toEqual([[], 0]);
    expect(p.view.queryByText('Too late.')).toBeNull();
  });
});
