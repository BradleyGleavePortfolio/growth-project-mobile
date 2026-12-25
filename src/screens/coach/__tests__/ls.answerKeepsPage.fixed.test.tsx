/**
 * An answer over Save or Add comes in sight when it is said, and moves the page never again. The phone tells a box its layout
 * again each time it stands in another place (React Native 0.85.3: YogaLayoutableShadowNode.cpp:690-735 and
 * BaseViewEventEmitter.cpp:37, a frame is x, y, width and height, in the order of the tree), so also when wheels open over it.
 * The page is laid out by the phone's own engine (testSupport/phoneScreen.ts); the real PhonePicker and the real answer move it.
 */
import React from 'react';
import { AccessibilityInfo, Dimensions, View } from 'react-native';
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

jest.mock('../calendar/PressAnswer', () => jest.requireActual('../calendar/PressAnswer.lsfixed'));
import { schedulingApi } from '../../../api/schedulingApi';
import CoachAvailabilityEditorScreen from '../CoachAvailabilityEditorScreen';
import CoachTimeOffScreen from '../CoachTimeOffScreen';

jest.setTimeout(300_000);
const ROOM = 667 - 108 - 64; // an iPhone SE between the bar and the tab bar
const PHONE = { width: 375, height: 667, scale: 3, fontScale: 1 };
const win = (day_of_week: number, start_minute: number, end_minute: number) => ({ id: `${day_of_week}-${start_minute}`, day_of_week, start_minute, end_minute, session_type_id: null });
const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));

/** The page on the phone: where it is rolled to, and what each of its two moving boxes is told. */
const phone = { at: 0, all: [] as Placed[], answer: /./, told: new Map<string, string>() };
const PICKER = /^(hours-wheels|time-off-picker)-box$/;
const parentOf = (part: Part) => phone.all.find((p) => (p.part.children ?? []).includes(part))!;
const picker = () => phone.all.find((p) => PICKER.test(String(p.part.props.testID)));
const answer = () => { const text = phone.all.filter((p) => p.part.type === 'Text' && phone.answer.test(words(p.part))).pop(); return text && parentOf(text.part); };
const before = (box: Placed): Placed | null => { const row = parentOf(box.part); const i = (row.part.children ?? []).indexOf(box.part); return i > 0 ? phone.all.find((p) => p.part === row.part.children![i - 1])! : null; };
const measured = (box: Placed) => ({ measureLayout: (_to: unknown, say: (...n: number[]) => void) => say(box.x, box.y, box.width, box.height) });
const page = { getInnerViewRef: () => 'inner', get scrollTop() { return phone.at; }, clientHeight: ROOM, scrollTo: ({ y }: { y: number }) => { phone.at = y; } };
type Me = { props: { testID?: string } };
const mine = (me: Me) => (PICKER.test(String(me.props.testID)) ? picker() : answer())!;
beforeAll(() => {
  Object.defineProperties(View.prototype, {
    parentElement: { configurable: true, get(this: Me) { const box = mine(this); return before(box) ? page : { ...measured(parentOf(box.part)), previousElementSibling: measured(before(parentOf(box.part))!), parentElement: page }; } },
    previousElementSibling: { configurable: true, get(this: Me) { const over = before(mine(this)); return over && measured(over); } },
    measureLayout: { configurable: true, value(this: Me, to: unknown, say: (...n: number[]) => void) { measured(mine(this)).measureLayout(to, say); } },
  });
});
beforeEach(() => {
  for (const all of [mockReads, mockSaves]) for (const name of Object.keys(all)) delete all[name];
  Object.assign(phone, { at: 0, all: [], told: new Map() });
  Object.assign(mockReads, { hours: { data: [win(1, 540, 1020), win(2, 540, 1020)] }, zone: { data: 'America/New_York' }, off: { data: [] } });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  Dimensions.set({ window: PHONE, screen: PHONE });
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });

type Drawn = Awaited<ReturnType<typeof render>>;
/** The phone lays the page out and tells each box that has a new frame, in the order of the tree: the picker, then the answer. */
async function lay(view: Drawn) {
  phone.all = onPhone([view.toJSON() as unknown as Part], PHONE);
  for (const [name, box] of [['picker', picker()], ['answer', answer()]] as const) {
    if (!box) { phone.told.delete(name); continue; }
    const row = parentOf(box.part);
    const layout = { x: box.x - row.x, y: box.y - row.y, width: box.width, height: box.height };
    if (phone.told.get(name) === JSON.stringify(layout)) continue;
    phone.told.set(name, JSON.stringify(layout));
    await act(async () => { (box.part.props.onLayout as ((e: object) => void) | undefined)?.({ nativeEvent: { layout } }); });
  }
}
const at = (name: string) => phone.all.find((p) => p.part.props.accessibilityLabel === name)!;
const press = async (view: Drawn, name: string) => { await fireEvent.press(view.getAllByRole('button', { name })[0]); await lay(view); };
const seen = (box: Placed) => box.y >= phone.at && box.y + box.height <= phone.at + ROOM;
const done = () => phone.all.find((p) => /-done$/.test(String(p.part.props.testID)))!;

const refused = { isError: true, error: { response: { status: 500, data: {} } } };
const MONDAY = 'Monday, start time';
describe('Weekly availability: an answer stands over Save and the coach goes back up to Monday', () => {
  it.each([['"Saved."', /^Saved\.$/, { isSuccess: true }, 1020], ['a refused Save', /save weekly availability/, refused, 1020], ['"Fix the times marked above, then save again."', /^Fix the times/, {}, 480]] as const)(
    '%s: a tap on a time opens its wheels in sight, and the page stays with them', async (_name, says, how, end) => {
      mockReads.hours = { data: [win(1, 540, end), win(2, 540, 1020)] };
      mockSaves.hours = how;
      phone.answer = says;
      const view = await render(<CoachAvailabilityEditorScreen route={{ key: 'a', name: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' } }} />);
      await lay(view);
      await press(view, 'Save availability');
      expect(seen(answer()!)).toBe(true); // said, and in sight
      phone.at = at(MONDAY).y - 200; // the coach rolls back up to Monday
      await press(view, MONDAY);
      expect([seen(at(MONDAY)), seen(done())]).toEqual([true, true]);
      phone.at = at(MONDAY).y - 200;
      await press(view, MONDAY); // closed again
      expect(seen(at(MONDAY))).toBe(true);
    });

  it('Add window on Monday after a refused Save: the new hours stay in sight', async () => {
    mockSaves.hours = refused;
    phone.answer = /save weekly availability/;
    const view = await render(<CoachAvailabilityEditorScreen route={{ key: 'a', name: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' } }} />);
    await lay(view);
    phone.at = at(MONDAY).y - 200;
    await fireEvent.press(view.getAllByRole('button', { name: 'Add window' })[1]);
    await lay(view);
    expect(seen(at(MONDAY))).toBe(true);
  });
});

describe('Time off', () => {
  const added = () => { mockSaves.off = { mutate: (_input: unknown, on: { onSuccess: () => void }) => on.onSuccess() }; phone.answer = /^Time off added/; };
  it('after "Time off added" a tap on the date opens the calendar in sight, and the page stays with it', async () => {
    added();
    (schedulingApi.getCoachCalendar as jest.Mock).mockResolvedValue({ sessions: [] });
    const view = await render(<CoachTimeOffScreen />);
    await lay(view);
    await press(view, 'Add time off');
    expect(seen(answer()!)).toBe(true);
    await press(view, 'Date');
    expect([seen(at('Date')), seen(done())]).toEqual([true, true]);
  });

  it('the sessions of that day are read only after the coach has opened the calendar again: the page stays with it', async () => {
    added();
    let say: (c: object) => void = () => undefined;
    (schedulingApi.getCoachCalendar as jest.Mock).mockImplementation(() => new Promise((ok) => { say = ok; }));
    const view = await render(<CoachTimeOffScreen />);
    await lay(view);
    await press(view, 'Add time off');
    await press(view, 'Date');
    const now = new Date();
    const over = { status: 'scheduled', start_at: new Date(+now - 86_400_000).toISOString(), end_at: new Date(+now + 86_400_000).toISOString() };
    await act(async () => { say({ sessions: [over, over, over] }); });
    await lay(view);
    expect([seen(at('Date')), seen(done())]).toEqual([true, true]);
  });
});
