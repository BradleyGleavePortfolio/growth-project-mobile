import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { colors, lightTokens, darkTokens, radius } from '../../../theme/tokens';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { RESULT } from '../../../lib/consultation/__fixtures__/flowHarness';
import { Checkbox, Chip, Frame, LabeledInput, OptionRow, PrimaryButton, UnitTabs, Wheel, STEP_MS } from '../components';
import { CompleteProblemScreen, MacroRevealScreen, PausedScreen, PlanRevealScreen, SummaryScreen } from '../RevealScreens';

let mockTokens = lightTokens;
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ semanticColors: mockTokens }) }));
// The shared src/ui primitives read the theme from ThemeProvider directly.
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: mockTokens }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
const mockOpen = jest.fn();
jest.mock('../../../components/support/SupportEmailFallback', () => ({
  useSupportEmail: () => ({ open: mockOpen }),
  SupportEmailFallback: () => null,
}));
const ctx = { firstName: 'Maya', coachName: 'Bradley' };
beforeEach(() => { mockTokens = lightTokens; mockOpen.mockClear(); });

it.each([lightTokens, darkTokens])('uses active semantic tokens and unfilled hairline choices', async (tokens) => {
  mockTokens = tokens;
  const r = await render(<Frame testID="frame"><OptionRow option={{ value: 'a', label: 'A' }} selected onPress={jest.fn()} testID="row" /><Chip option={{ value: 'b', label: 'B' }} selected onPress={jest.fn()} testID="chip" /><PrimaryButton label="Continue" onPress={jest.fn()} testID="cta" /></Frame>);
  expect(StyleSheet.flatten(r.getByTestId('frame').props.style).backgroundColor).toBe(tokens.bgPrimary);
  const row = StyleSheet.flatten(r.getByTestId('row').props.style);
  const chip = StyleSheet.flatten(r.getByTestId('chip').props.style);
  expect(row).toMatchObject({ borderBottomWidth: StyleSheet.hairlineWidth, backgroundColor: tokens.bgPrimary });
  // The merged Chip style (components.tsx `chip`) reads radius.chip: chips are pills (owner 17:07).
  expect(chip).toMatchObject({ borderWidth: StyleSheet.hairlineWidth, backgroundColor: tokens.bgPrimary, borderRadius: radius.chip });
  expect(StyleSheet.flatten(r.getByTestId('cta').props.style).backgroundColor).toBe(tokens.accent);
  expect(STEP_MS).toBe(280);
});

it('preserves all building-block handlers, roles and disabled consent behaviour', async () => {
  const action = jest.fn();
  const change = jest.fn();
  const r = await render(<Frame onBack={action} onFinishLater={action}>
    <OptionRow option={{ value: 'a', label: 'A', sub: 'Detail' }} selected onPress={action} testID="row" />
    <Chip option={{ value: 'b', label: 'B' }} selected single onPress={action} testID="chip" />
    <Checkbox label="Consent unchanged" checked onToggle={action} testID="consent" />
    <Checkbox label="Waiting" checked={false} disabled onToggle={action} testID="waiting" />
    <LabeledInput label="Notes" value="" onChange={change} maxLength={200} testID="notes" />
    <UnitTabs unit="imperial" onChange={change} />
    <Wheel label="Number" values={[1, 2, 3]} value={2} onChange={change} testID="wheel" />
    <PrimaryButton label="Continue" onPress={action} testID="cta" />
    <PrimaryButton label="Wait" disabled onPress={action} testID="disabled" />
  </Frame>);
  for (const id of ['consult-back', 'consult-finish-later', 'row', 'chip', 'consent', 'cta']) await fireEvent.press(r.getByTestId(id));
  expect(action).toHaveBeenCalledTimes(6);
  await fireEvent.press(r.getByTestId('waiting')); await fireEvent.press(r.getByTestId('disabled'));
  expect(action).toHaveBeenCalledTimes(6);
  expect(r.getByTestId('consent').props.accessibilityState).toMatchObject({ checked: true });
  expect(r.getByTestId('waiting').props.accessibilityState).toMatchObject({ checked: false, disabled: true, busy: true });
  await fireEvent.changeText(r.getByTestId('notes'), 'Note');
  await fireEvent.press(r.getByTestId('unit-metric'));
  await fireEvent.press(r.getByTestId('unit-imperial'));
  await fireEvent(r.getByTestId('wheel'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  await fireEvent(r.getByTestId('wheel'), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
  expect(change.mock.calls).toEqual([['Note'], ['metric'], ['imperial'], [3], [1]]);
  expect(r.getByTestId('consult-scroll').props['ph-no-capture']).toBe(true);
});

it('the tan Checkbox only changes the fill; default, selection and disabled behaviour stay the same', async () => {
  const action = jest.fn();
  const r = await render(<>
    <Checkbox label="Default" checked={false} onToggle={action} testID="default" />
    <Checkbox variant="tan" label="Tan" checked={false} onToggle={action} testID="tan" />
    <Checkbox variant="tan" label="Checked" checked onToggle={action} testID="checked" />
    <Checkbox variant="tan" label="Disabled" checked={false} disabled onToggle={action} testID="disabled" />
  </>);
  expect(StyleSheet.flatten(r.getByTestId('default').props.style).backgroundColor).toBe(lightTokens.bgPrimary);
  for (const id of ['tan', 'checked', 'disabled']) {
    expect(StyleSheet.flatten(r.getByTestId(id).props.style).backgroundColor).toBe(colors.cream);
  }
  expect(r.getByTestId('tan').props.accessibilityState).toMatchObject({ checked: false });
  expect(StyleSheet.flatten(r.getByTestId('checked').props.style).borderColor).toBe(lightTokens.accent);
  await fireEvent.press(r.getByTestId('tan'));
  await fireEvent.press(r.getByTestId('disabled'));
  expect(action).toHaveBeenCalledTimes(1);
});

it('keeps every summary edit, back, prepare and preparing guard', async () => {
  const edit = jest.fn(); const action = jest.fn();
  const props = { answers: fullAnswers(), ctx, now: NOW, onEdit: edit, onBack: action, onPrepare: action };
  const r = await render(<SummaryScreen {...props} />);
  for (const chapter of [1, 2, 3, 4, 6]) await fireEvent.press(r.getByTestId(`summary-edit-${chapter}`));
  expect(edit.mock.calls).toEqual([[1], [2], [3], [4], [6]]);
  await fireEvent.press(r.getByTestId('consult-back')); await fireEvent.press(r.getByTestId('consult-prepare'));
  expect(action).toHaveBeenCalledTimes(2);
  await r.rerender(<SummaryScreen {...props} preparing />);
  expect(r.queryByTestId('consult-back')).toBeNull();
  await fireEvent.press(r.getByTestId('consult-prepare'));
  expect(action).toHaveBeenCalledTimes(2);
  expect(r.getByTestId('consult-preparing')).toBeTruthy();
});

it.each(['full', 'simple'] as const)('keeps %s macro targets, explanation toggle and next', async (mode) => {
  const action = jest.fn();
  const r = await render(<MacroRevealScreen result={{ ...RESULT, macro_display_mode: mode }} answers={fullAnswers()} ctx={ctx} held={false} onNext={action} />);
  expect(r.getByTestId('macro-calories').props.children).toBe('1,789');
  expect(r.getByTestId('macro-protein')).toBeTruthy();
  expect(!!r.queryByTestId('macro-carbs')).toBe(mode === 'full');
  expect(!!r.queryByTestId('macro-fat')).toBe(mode === 'full');
  expect(StyleSheet.flatten(r.getByText('Protein').props.style).fontFamily).toBe('Inter_400Regular');
  await fireEvent.press(r.getByTestId('macro-why'));
  expect(r.getByTestId('macro-why').props.accessibilityState.expanded).toBe(true);
  expect(r.getByText(/Method: Mifflin/)).toBeTruthy();
  await fireEvent.press(r.getByTestId('macro-why'));
  expect(r.queryByText(/Method: Mifflin/)).toBeNull();
  await fireEvent.press(r.getByTestId('consult-macro-next')); expect(action).toHaveBeenCalledTimes(1);
});

it('names the method in words, not as the server writes it (FIRST-WEEK-M)', async () => {
  const r = await render(<MacroRevealScreen result={{ ...RESULT, macros: { ...RESULT.macros, method: 'mifflin_st_jeor' } }} answers={fullAnswers()} ctx={ctx} held={false} onNext={jest.fn()} />);
  await fireEvent.press(r.getByTestId('macro-why'));
  expect(r.getByText('Method: Mifflin-St Jeor.')).toBeTruthy();
});

it('says each reason of the plan once, and none about a coach to a client who has none (FIRST-WEEK-M)', async () => {
  const why = ['Your extra-care answers call for a measured starting point.', 'We have kept the first month to two supported sessions a week.', 'Your coach will review your answers and adapt the movements with you.'];
  const page = async (coachless: boolean) => {
    const r = await render(<PlanRevealScreen result={{ ...RESULT, program: { ...RESULT.program, why } }} answers={fullAnswers()} ctx={{ ...ctx, coachless }} now={NOW} onBack={jest.fn()} onFinish={jest.fn()} />);
    expect(r.getByLabelText(`Roman says: ${why[0]}`)).toBeTruthy();
    await fireEvent.press(r.getByTestId('plan-why'));
    const said = [r.queryAllByText(why[0]).length, r.queryAllByText(why[1]).length, r.queryAllByText(why[2]).length];
    await r.unmount();
    return said;
  };
  expect(await page(false)).toEqual([1, 1, 1]);
  expect(await page(true)).toEqual([1, 1, 0]);
});

it('keeps plan back, explanation, screening guidance and finish', async () => {
  const action = jest.fn();
  const r = await render(<PlanRevealScreen result={RESULT} answers={fullAnswers({ P1: 'yes' })} ctx={ctx} now={NOW} onBack={action} onFinish={action} />);
  expect(r.getByTestId('plan-physician-line')).toBeTruthy();
  expect(r.getByTestId('plan-week-strip').props.accessibilityLabel).toMatch(/^Suggested training days:/);
  expect(r.getByText('Suggested training days')).toBeTruthy();
  await fireEvent.press(r.getByTestId('plan-why'));
  expect(r.getByTestId('plan-why').props.accessibilityState.expanded).toBe(true);
  await fireEvent.press(r.getByTestId('plan-why'));
  expect(r.getByTestId('plan-why').props.accessibilityState.expanded).toBe(false);
  await fireEvent.press(r.getByTestId('consult-back')); await fireEvent.press(r.getByTestId('consult-finish'));
  expect(action).toHaveBeenCalledTimes(2);
});

it('keeps paused/problem primary, support, reference and confirmed sign out', async () => {
  const action = jest.fn(); const signOut = jest.fn();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const r = await render(<PausedScreen ctx={ctx} onResume={action} onSignOut={signOut} />);
  await fireEvent.press(r.getByTestId('consult-resume')); await fireEvent.press(r.getByTestId('consult-support')); await fireEvent.press(r.getByTestId('consult-sign-out'));
  expect(mockOpen).toHaveBeenCalledTimes(1); expect(signOut).not.toHaveBeenCalled();
  alert.mock.calls[0][2]?.find((button) => button.text === 'Sign out')?.onPress?.();
  expect(signOut).toHaveBeenCalledTimes(1);
  await r.rerender(<CompleteProblemScreen problem="unknown" onAction={action} onBack={action} onSignOut={signOut} reference="ref12345" />);
  expect(r.getByTestId('consult-problem-reference').props.children).toContain('ref12345');
  await fireEvent.press(r.getByTestId('consult-problem-action')); await fireEvent.press(r.getByTestId('consult-back'));
  await fireEvent.press(r.getByTestId('consult-support')); await fireEvent.press(r.getByTestId('consult-sign-out'));
  expect(action).toHaveBeenCalledTimes(3); expect(mockOpen).toHaveBeenCalledTimes(2);
  alert.mockRestore();
});

it.each(['not_attached', 'consultation_incomplete', 'consent_missing', 'consent_version_mismatch', 'clinic_not_configured', 'completion_in_progress', 'invalid_answers', 'network', 'unknown'] as const)('keeps the %s recovery action and back', async (problem) => {
  const action = jest.fn();
  const r = await render(<CompleteProblemScreen problem={problem} onAction={action} onBack={action} />);
  await fireEvent.press(r.getByTestId('consult-problem-action'));
  await fireEvent.press(r.getByTestId('consult-back'));
  expect(action).toHaveBeenCalledTimes(2);
  expect(r.getByTestId('consult-support')).toBeTruthy();
  expect(r.queryByTestId('consult-sign-out')).toBeNull();
  expect(r.queryByText(/still being set up|still setting things up|ready to prepare shortly/)).toBeNull();
});

// CLIENT-NAME-2-M: the server has saved an address as the name (a Google or Apple sign-up with no name), or saves none.
it.each([['coach.sam@example.org', 'your coach'], ['', 'your coach'], ['Sam Carter', 'Sam Carter']])(
  'the setup reveals name a coach saved as "%s" as %s', async (display_name, who) => {
    const [result, noHost] = [{ ...RESULT, coach: { id: 'coach-1', display_name } }, { firstName: 'Maya', coachName: null }];
    const macros = await render(<MacroRevealScreen result={result} answers={fullAnswers()} ctx={noHost} held={false} onNext={jest.fn()} />);
    await fireEvent.press(macros.getByTestId('macro-why'));
    expect(macros.getByText(new RegExp(`Message ${who} any time`))).toBeTruthy();
    await macros.unmount();
    const plan = await render(<PlanRevealScreen result={result} answers={fullAnswers()} ctx={noHost} now={NOW} onBack={jest.fn()} onFinish={jest.fn()} />);
    await fireEvent.press(plan.getByTestId('plan-why'));
    expect(plan.getByText(new RegExp(`Message ${who}\\.`))).toBeTruthy();
    expect(plan.queryByText(/@/)).toBeNull();
  });

it('a coach saved as an address on the result: the name the setup already holds is drawn', async () => {
  const [result, held] = [{ ...RESULT, coach: { id: 'coach-1', display_name: 'coach.sam@example.org' } }, { firstName: 'Maya', coachName: 'Sam Carter' }];
  const macros = await render(<MacroRevealScreen result={result} answers={fullAnswers()} ctx={held} held={false} onNext={jest.fn()} />);
  await fireEvent.press(macros.getByTestId('macro-why'));
  expect(macros.getByText(/Message Sam Carter any time/)).toBeTruthy();
  await macros.unmount();
  const plan = await render(<PlanRevealScreen result={result} answers={fullAnswers()} ctx={held} now={NOW} onBack={jest.fn()} onFinish={jest.fn()} />);
  await fireEvent.press(plan.getByTestId('plan-why'));
  expect(plan.getByText(/Message Sam Carter\./)).toBeTruthy();
});
