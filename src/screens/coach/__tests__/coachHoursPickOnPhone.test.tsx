/**
 * COACH-HOURS-PICK-M: Weekly availability and Time off laid out by the phone's own engine (testSupport/phoneScreen.ts): no word
 * is broken, nothing leaves the page, every button is 44 or more, and the tapped button with Done, and an answer with its
 * button, have room between the bar and the tab bar of a small phone.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) => {
  const size = props.display === 'inline' ? { width: 295, height: 380 } : { width: 290, height: 216 };
  return require('react').createElement(require('react-native').View, { ...props, style: [props.style, size] });
} }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(async () => undefined), softImpact: jest.fn(async () => undefined) } }));
const mockReads: Record<string, object> = {};
const mockSaves: Record<string, object> = {};
function mockRead(name: string) { return () => ({ isLoading: false, isError: false, error: null, refetch: () => undefined, ...mockReads[name] }); }
function mockSave(name: string) { return () => ({ mutate: () => undefined, isPending: false, isError: false, isSuccess: false, error: null, ...mockSaves[name] }); }
jest.mock('../../../hooks/useScheduling', () => ({ useCoachAvailability: mockRead('hours'), useSetAvailability: mockSave('hours') }));
jest.mock('../../../hooks/useCalendar', () => ({
  ...jest.requireActual('../../../hooks/useCalendar'), useSchedulingTimezone: mockRead('zone'), useMyAvailabilityOverrides: mockRead('off'),
  useCreateAvailabilityOverride: mockSave('off'), useDeleteAvailabilityOverride: mockSave('removeOff'),
}));
jest.mock('../../../api/schedulingApi', () => ({ ...jest.requireActual('../../../api/schedulingApi'), schedulingApi: { getCoachCalendar: jest.fn() } }));

import { schedulingApi } from '../../../api/schedulingApi';
import CoachAvailabilityEditorScreen from '../CoachAvailabilityEditorScreen';
import CoachTimeOffScreen from '../CoachTimeOffScreen';

jest.setTimeout(300_000);
const win = (day_of_week: number, start_minute: number, end_minute: number) => ({ id: `${day_of_week}-${start_minute}`, day_of_week, start_minute, end_minute, session_type_id: null });
const failed = { isError: true, error: { response: { status: 500, data: {} } } };
const ROOM = 667 - 108 - 64; // an iPhone SE between the bar and the tab bar
beforeEach(() => {
  for (const all of [mockReads, mockSaves]) for (const name of Object.keys(all)) delete all[name];
  Object.assign(mockReads, {
    hours: { data: [win(1, 655, 750), win(1, 780, 1439), win(3, 540, 480)] }, zone: { data: 'America/Argentina/ComodRivadavia' },
    off: { data: [{ id: 'o', date: '2099-12-23', start_minute: 655, end_minute: 750, kind: 'block', note: 'Dentist' }] },
  });
});
afterEach(async () => { await cleanup(); });

const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
const under = (p: Placed) => p.y + p.height;
const right = (p: Placed) => p.x + p.width;
type View = Awaited<ReturnType<typeof render>>;
async function open(page: 'hours' | 'off', width: number, fontScale: number, height = 667) {
  const phone = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const view = await render(page === 'hours' ? <CoachAvailabilityEditorScreen route={{ key: 'a', name: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' } }} /> : <CoachTimeOffScreen />);
  return { view, laid: () => lay(view, phone) };
}
function lay(view: View, phone: { width: number; height: number; fontScale: number }) {
  const all = onPhone([view.toJSON() as unknown as Part], phone);
  const said = all.filter((p) => p.part.type === 'Text' && /[a-z0-9]/i.test(words(p.part)));
  const each = said.flatMap((p) => words(p.part).split(/[ \n]+|(?<=\/)/).filter((word) => word && !/^support@|^CAL-/.test(word)).map((word) => ({ p, word })));
  const alone = onPhone([{ type: 'View', props: { style: { width: 90_000, flexDirection: 'row', alignItems: 'flex-start' } }, children: each.map(({ p, word }) => ({
    ...p.part, props: { ...p.part.props, style: [p.part.props.style, { flexBasis: 'auto', flexGrow: 0, flexShrink: 0 }] }, children: [word] })) }], phone).filter((p) => p.part.type === 'Text');
  const labelled = (name: string) => all.filter((p) => p.part.props.accessibilityLabel === name);
  return { all, said, labelled, broken: each.filter(({ p }, i) => alone[i].width > p.width + 0.5).map(({ word }) => word), text: (line: string) => said.filter((p) => words(p.part) === line)[0] };
}
const SIZES = [320, 375, 390].flatMap((width) => [1, 1.3, 2].map((scale) => [width, scale] as const));

describe.each(['hours', 'off'] as const)('%s', (page) => {
  it.each(SIZES)('%i wide, text at %d: every word whole and on the page, every button 44 or more', async (width, scale) => {
    const { view, laid } = await open(page, width, scale);
    if (page === 'off') await fireEvent(view.getByTestId('time-off-full-day'), 'valueChange', false);
    const { all, said, broken } = laid();
    expect(broken).toEqual([]);
    for (const p of said) expect([words(p.part), p.x >= 24, right(p) <= width - 24 + 0.5]).toEqual([words(p.part), true, true]);
    const buttons = all.filter((p) => p.part.props.accessibilityRole === 'button');
    expect(buttons.length).toBeGreaterThanOrEqual(5);
    for (const b of buttons) expect([b.part.props.accessibilityLabel, b.height >= 44, b.width >= 44, right(b) <= width - 24 + 0.5]).toEqual([b.part.props.accessibilityLabel, true, true, true]);
  });
});

it.each(SIZES)('3: %i wide, text at %d: "10:55 AM to 12:30 PM" and Remove are one line, or the end time and Remove go to the next together', async (width, scale) => {
  const { laid } = await open('hours', width, scale);
  const { labelled, text } = laid();
  const [start, end, remove] = [labelled('Monday, start time')[0], labelled('Monday, end time')[0], labelled('Remove window')[0]];
  const oneLine = scale === 1 && width >= 375;
  expect([end.y === start.y, end.y >= under(start)]).toEqual([oneLine, !oneLine]);
  if (scale < 2) expect(Math.abs(remove.y + remove.height / 2 - end.y - end.height / 2)).toBeLessThan(1);
  expect(Math.abs(text('to').y + text('to').height / 2 - start.y - start.height / 2)).toBeLessThan(1);
});

describe.each([1, 1.3])('375 by 667, text at %d', (scale) => {
  it.each([['hours', 'Monday, start time'], ['hours', 'Monday, end time'], ['off', 'Date'], ['off', 'From'], ['off', 'To']] as const)('1: %s, %s: the button and Done have room together', async (page, name) => {
    const { view, laid } = await open(page, 375, scale);
    if (page === 'off') await fireEvent(view.getByTestId('time-off-full-day'), 'valueChange', false);
    await fireEvent.press(view.getAllByRole('button', { name })[0]);
    const { labelled, all } = laid();
    const done = all.find((p) => /-done$/.test(String(p.part.props.testID)))!;
    expect(done.y).toBeGreaterThan(under(labelled(name)[0]));
    expect(under(done) - labelled(name)[0].y).toBeLessThanOrEqual(ROOM - 12);
  });

  it.each(['saved', 'refused', 'wrong'])('3: the answer to Save (%s) stands right over the button and both have room together', async (how) => {
    mockReads.hours = { data: [win(1, 540, how === 'wrong' ? 480 : 600)] };
    mockSaves.hours = how === 'refused' ? failed : { isSuccess: true };
    const { view, laid } = await open('hours', 375, scale);
    await fireEvent.press(view.getByRole('button', { name: 'Save availability' }));
    const { labelled, said } = laid();
    const save = labelled('Save availability')[0];
    const answer = said.filter((p) => under(p) <= save.y).pop()!;
    expect(words(answer.part)).toMatch({ saved: /^Saved\.$/, refused: /save weekly availability/, wrong: /^Fix the times/ }[how]!);
    expect([save.y - under(answer) <= 28, under(save) - answer.y <= ROOM]).toEqual([true, true]);
  });

  it('4: the longest answer to Add stands right over the button and both have room together', async () => {
    mockSaves.off = { mutate: (_input: unknown, on: { onSuccess: () => void }) => on.onSuccess() };
    const now = new Date();
    const over = { status: 'scheduled', start_at: new Date(+now - 86_400_000).toISOString(), end_at: new Date(+now + 86_400_000).toISOString() };
    (schedulingApi.getCoachCalendar as jest.Mock).mockResolvedValue({ sessions: Array(12).fill(over) });
    const { view, laid } = await open('off', 375, scale);
    await fireEvent.press(view.getByTestId('time-off-add'));
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
    const { labelled, said } = laid();
    const add = labelled('Add time off')[0];
    const answer = said.filter((p) => under(p) <= add.y).pop()!;
    expect(words(answer.part)).toMatch(/^Time off added: .* 12\u00A0sessions still stand that day\. Move or cancel them in Calendar\.$/);
    expect([add.y - under(answer) <= 28, under(add) - answer.y <= ROOM]).toEqual([true, true]);
  });
});
