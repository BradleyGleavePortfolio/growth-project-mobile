/** ASK-ROMAN-BESIDE-M: how the draft comes into the plan and what Roman's strip shows of it: one after another, haptics, Reduce Motion, the sizes. */
import React from 'react';
import { AccessibilityInfo, Dimensions, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { own, RomanBeside } from '../../../../testSupport/romanBeside';
import { heardOfRoman } from '../../../../testSupport/whatRomanIs';
import { ROMAN_DISCLOSURE, ROMAN_DISCLOSURE_LINES } from '../../../roman/romanVoice';
import RomanStrip, { useWish, type RomanStripProps } from '../RomanStrip';
import { useAiBuilder } from '../useAiBuilder';

const mockApi = { get: jest.fn(), post: jest.fn(), patch: jest.fn() };
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockApi.get(...a), post: (...a: unknown[]) => mockApi.post(...a), patch: (...a: unknown[]) => mockApi.patch(...a) },
}));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined), selectionAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
let mockReduceMotion = false;
jest.mock('../../../../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => mockReduceMotion }));

const STATUS_ON = { state: 'on', create: true, edit: true, credits: { remaining_pct: 80, resets_at: null }, label: 'AI-suggested, coach-approved' };
const NAMES = ['Goblet Squat', 'Dumbbell Bench Press', 'Dumbbell Row', 'Dumbbell Romanian Deadlift', 'Plank'];
const added = (name: string, i: number) => ({
  change_id: `c${i}`, kind: 'added', op: { op: 'add_exercise', client_ref: `n${i}` }, exercise: { id: `ex-${i}`, name, thumbnail_url: null }, reason: `Reason ${i}.`, warnings: [], before: null,
  after: { client_ref: `n${i}`, order: i, exercise_external_id: `ex-${i}`, sets: 3, reps_or_duration_seconds: 10, rest_seconds: 90 },
});
const minutes = { change_id: 'c5', kind: 'meta', op: { op: 'plan_meta', duration_estimate_minutes: 45 }, exercise: { id: '', name: 'Workout details', thumbnail_url: null }, reason: 'As asked.', warnings: [], before: null, after: null };
const PLAN = { draft_id: 'draft-1', summary: 'Five exercises, dumbbells only.', dropped: [], context_used: [], screening_flag: false, changes: [...NAMES.map(added), minutes] };

function Blank({ wide = false }: { wide?: boolean }) {
  const ai = useAiBuilder({ planId: 'plan-1', isBlank: true, prepare: async () => ({ ok: true }), onApplied: jest.fn() });
  return <RomanBeside ai={ai} rows={[]} wide={wide} />;
}
type Screen = Awaited<ReturnType<typeof render>>;
const press = (s: Screen, id: string) => act(async () => { fireEvent.press(s.getByTestId(id)); });
/** In small steps: each row sets the clock for the next one only once it is drawn. */
const tick = async (ms: number) => { for (let at = 0; at <= ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(at ? 50 : 0); }); };
const words = (s: Screen) => s.getByTestId('roman-words').props.children;
const shownRows = (s: Screen) => s.getAllByTestId(/^ai-change-c\d$/, { includeHiddenElements: true }).map((r) => [r.props.testID, !!r.props.accessibilityElementsHidden]);
const lights = () => (Haptics.impactAsync as jest.Mock).mock.calls.filter(([k]) => k === 'light').length;
const window0 = Dimensions.get('window');
const size = (width: number) => { const w = { width, height: 780, scale: 2, fontScale: 1 }; Dimensions.set({ window: w, screen: w }); };
async function ask(s: Screen, text = 'dumbbells only, about 45 minutes') {
  await tick(0);
  await press(s, 'ai-prompt-bar');
  await act(async () => { fireEvent.changeText(s.getByTestId('ai-builder-input'), text); });
  await press(s, 'ai-builder-send');
  await tick(0);
}

beforeEach(() => {
  jest.useFakeTimers();
  [jest.clearAllMocks(), (mockReduceMotion = false), mockApi.get.mockResolvedValue({ data: STATUS_ON }), mockApi.post.mockResolvedValue({ data: PLAN })];
  size(412);
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); Dimensions.set({ window: window0, screen: window0 }); });

describe('the rows come into the plan', () => {
  it('one after another, 200 ms apart, the next one pale and not yet there for a screen reader; each of the first five is a light haptic, and no button stands before all are in', async () => {
    const s = await render(<Blank />);
    await ask(s);
    expect(Haptics.impactAsync).toHaveBeenCalledWith('medium');
    const before = lights();
    const pale = within(s.getByTestId('ai-change-c1', { includeHiddenElements: true }));
    // It comes in with its cross, not as one that was taken out, and waits for its turn.
    expect([pale.queryByText('Put back', { includeHiddenElements: true }), pale.getByTestId('ai-keep-c1', { includeHiddenElements: true }).props.accessibilityState]).toEqual([null, { disabled: true }]);
    [expect(shownRows(s)).toEqual([['ai-change-c0', false], ['ai-change-c1', true]]), expect(words(s)).toBe('Here is your plan. One of five is in.')];
    await tick(400);
    [expect(words(s)).toBe('Here is your plan. Three of five are in.'), expect(s.queryByTestId('ai-builder-apply')).toBeNull()];
    const bars = within(s.getByTestId('roman-bars', { includeHiddenElements: true })).queryAllByText(/./);
    expect(bars).toHaveLength(0); // drawn only: the words say it
    expect(s.getByTestId('roman-bars', { includeHiddenElements: true }).props.children).toHaveLength(5);
    await tick(600);
    expect(words(s)).toBe('Five exercises, about 45 minutes. Take out what you do not want.');
    [expect(s.queryByTestId('roman-bars', { includeHiddenElements: true })).toBeNull(), expect(lights() - before).toBeGreaterThanOrEqual(4)];
    // The button counts the changes, the minutes with them; Roman counts the exercises.
    [expect(s.getByText('Apply 6 changes')).toBeTruthy(), expect(s.getByText('45 min')).toBeTruthy()];
  });

  it('Reduce Motion: all at once, and read out once', async () => {
    mockReduceMotion = true;
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const s = await render(<Blank />);
    await ask(s);
    expect(s.getByText('Apply 6 changes')).toBeTruthy();
    await tick(2_000);
    expect(announce.mock.calls.filter(([w]) => /exercises|are in/.test(w))).toEqual([['Five exercises, about 45 minutes. Take out what you do not want.']]);
  });

  it('with motion it is read out once as well: what comes in between is not', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const s = await render(<Blank />);
    await ask(s);
    await tick(2_000);
    expect(announce.mock.calls.filter(([w]) => /exercises|are in/.test(w))).toEqual([['Five exercises, about 45 minutes. Take out what you do not want.']]);
  });

  it('one taken out is struck through and white, says so in words, and leaves the minutes unsaid; put back it is as before', async () => {
    const s = await render(<Blank />);
    await ask(s);
    await tick(2_000);
    await press(s, 'ai-keep-c4');
    const plank = within(s.getByTestId('ai-change-c4'));
    [expect(words(s)).toBe('The plank is out. Four are left.'), expect(StyleSheet.flatten(plank.getByText('Plank').props.style).textDecorationLine).toBe('line-through')];
    [expect(plank.getByLabelText(/^E, Plank.*Not applied/)).toBeTruthy(), expect(s.getByText('Apply 5 changes')).toBeTruthy()];
    await press(s, 'ai-keep-c3');
    await press(s, 'ai-keep-c4');
    expect(words(s)).toBe('Four exercises. Take out what you do not want.');
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('warning');
  });

  it('nothing left: the button says what it needs, and cannot be tapped', async () => {
    const s = await render(<Blank />);
    await ask(s);
    await tick(2_000);
    for (const id of ['c0', 'c1', 'c2', 'c3', 'c4', 'c5']) await press(s, `ai-keep-${id}`);
    expect(s.getByText('Keep at least one change')).toBeTruthy();
    expect(s.getByTestId('ai-builder-apply').props.accessibilityState).toMatchObject({ disabled: true });
    // The minutes alone are back: Roman counts changes then, not "None exercises".
    await press(s, 'ai-keep-c5');
    expect([words(s), !!s.getByText('Apply 1 change')]).toEqual(['Here is 1 change. Take out what you do not want.', true]);
  });
});

describe('the sizes', () => {
  const face = (s: Screen) => StyleSheet.flatten(within(s.getByLabelText('Roman, AI assistant')).getByLabelText('Roman', { includeHiddenElements: true }).props.style).width;
  it('under 380 wide: a smaller face, fewer words and no bars', async () => {
    size(360);
    const s = await render(<Blank />);
    await ask(s);
    await tick(400);
    [expect(face(s)).toBe(40), expect(words(s)).toBe('Three of five are in.'), expect(s.queryByTestId('roman-bars', { includeHiddenElements: true })).toBeNull()];
    await tick(600);
    expect(words(s)).toBe('Five exercises, 45 min.');
  });
  it('beside the plan: the portrait, who it is in words, the wish at the foot, and both buttons', async () => {
    size(673);
    const s = await render(<Blank wide />);
    await ask(s);
    await tick(400);
    [expect(face(s)).toBe(112), expect(s.getByText('AI assistant')).toBeTruthy(), expect(within(s.getByTestId('ai-prompt-bar')).getByText('dumbbells only, about 45 minutes')).toBeTruthy()];
    expect(s.getByTestId('ai-prompt-bar').props.accessibilityState).toMatchObject({ disabled: true });
    await tick(600);
    [expect(s.getByTestId('ai-builder-discard')).toBeTruthy(), expect(s.getByText('Apply 6 changes')).toBeTruthy()];
  });
  it('resting: the gray face, 48, on every width', async () => {
    mockApi.get.mockResolvedValue({ data: { ...STATUS_ON, state: 'no_credits', credits: { remaining_pct: 0, resets_at: '2026-11-01T12:00:00Z' } } });
    size(360);
    const s = await render(<Blank />);
    await tick(0);
    [expect(face(s)).toBe(48), expect(s.getByTestId('ai-builder-blocked').props.children).toBe('AI credits for this month are used up. They reset on November 1.')];
    expect(s.queryByTestId('ai-prompt-bar')).toBeNull();
  });
});

describe('what Roman is (ROMAN-NOTICE-M)', () => {
  it.each([false, true])('stands in the strip (beside the plan: %s) while Roman can be asked, thinks and answers; it is heard with the field, before the tap, and by itself where no field is, always once', async (wide) => {
    size(wide ? 673 : 360);
    const s = await render(<Blank wide={wide} />);
    const heard = () => heardOfRoman(s);
    const withField = `Ask Roman to build this workout. ${ROMAN_DISCLOSURE}`;
    await tick(0);
    const strip = within(s.getByTestId('roman-strip'));
    [expect(strip.getByTestId('ai-prompt-bar')).toBeTruthy(), expect(strip.getByText(ROMAN_DISCLOSURE_LINES)).toBeTruthy(), expect(heard()).toEqual([withField])];
    await press(s, 'ai-prompt-bar');
    [expect(strip.getByTestId('ai-builder-input')).toBeTruthy(), expect(heard()).toEqual([withField])];
    await act(async () => { fireEvent.changeText(s.getByTestId('ai-builder-input'), 'dumbbells only'); });
    await press(s, 'ai-builder-send');
    const answers = [wide ? `${withField} dumbbells only` : ROMAN_DISCLOSURE_LINES]; // beside the plan the field stays, with the coach's words
    expect(heard()).toEqual(answers);
    await tick(2_000);
    [expect(s.getByText('Apply 6 changes')).toBeTruthy(), expect(heard()).toEqual(answers)];
  });
  it.each([false, true])('after an error the field is back under what Roman says (beside the plan: %s): heard with it, once', async (wide) => {
    mockApi.post.mockRejectedValue(new Error('offline'));
    const s = await render(<Blank wide={wide} />);
    await ask(s, 'dumbbells only');
    expect(s.getByTestId('ai-builder-error')).toBeTruthy();
    expect(heardOfRoman(s)).toEqual([`Ask Roman to build this workout. ${ROMAN_DISCLOSURE} dumbbells only`]);
  });
  it('not while Roman rests: there is nothing to ask', async () => {
    mockApi.get.mockResolvedValue({ data: { ...STATUS_ON, state: 'paused' } });
    const s = await render(<Blank />);
    await tick(0);
    [expect(s.getByTestId('ai-builder-blocked')).toBeTruthy(), expect(heardOfRoman(s)).toEqual([])];
  });
});

describe('done', () => {
  function Done(props: Pick<RomanStripProps, 'done' | 'onUndo'>) {
    const ai = useAiBuilder({ planId: 'plan-1', isBlank: false, prepare: async () => ({ ok: true }), onApplied: jest.fn() });
    return <RomanStrip ai={ai} wish={useWish(ai)} blank={false} prompt="Ask Roman to change this workout" busy={false} off={false} onOpen={() => undefined} undoOff={false} wide={false} {...props} />;
  }
  it('Roman says it, it is announced, and Undo stands beside it', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const onUndo = jest.fn();
    const s = await render(<Done done={{ words: 'Done. 3 changes are in your plan.', undo: true }} onUndo={onUndo} />);
    [expect(words(s)).toBe('Done. 3 changes are in your plan.'), expect(announce).toHaveBeenCalledWith('Done. 3 changes are in your plan.')];
    expect(s.getByLabelText("Undo Roman's change")).toBeTruthy();
    await press(s, 'ai-toast-undo');
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
  it('no Undo when the server copy was only read again', async () => {
    const s = await render(<Done done={{ words: 'Done. 1 change is in your plan.', undo: false }} onUndo={jest.fn()} />);
    expect(s.queryByTestId('ai-toast-undo')).toBeNull();
  });
});

it('no page and no spoken word of the coach says the old label', () => {
  const fs = jest.requireActual<typeof import('fs')>('fs');
  const path = jest.requireActual<typeof import('path')>('path');
  const root = path.resolve(__dirname, '../../../..');
  const found: string[] = [];
  const walk = (dir: string) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const at = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/^(__tests__|testSupport|screenshots)$/.test(e.name)) walk(at); }
    else if (/\.tsx?$/.test(e.name) && /AI-suggested, coach-approved/i.test(fs.readFileSync(at, 'utf8'))) found.push(path.relative(root, at));
  });
  walk(root);
  expect(found).toEqual([]);
});
