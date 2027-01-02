import React from 'react';
import { BackHandler, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import CoachConsultationFlow from '../CoachConsultationFlow';
import { STEP_COMPONENTS } from '../registry';
import KRMeetRoman from '../steps/KRMeetRoman';
import KCAICredits from '../steps/KCAICredits';
import { draftKey } from '../../../../lib/coachConsultation/draft';
import type { CoachConsultApi } from '../../../../lib/coachConsultation/api';
import { radius } from '../../../../theme/tokens';

jest.mock('../../../../services/api', () => ({ __esModule: true, default: {} }));

const USER = { name: 'Jordan Reyes' };

const makeApi = (over: Partial<CoachConsultApi> = {}): jest.Mocked<CoachConsultApi> =>
  ({ load: jest.fn().mockResolvedValue(null), saveDraft: jest.fn().mockResolvedValue('unavailable'), complete: jest.fn().mockResolvedValue(undefined), ...over }) as jest.Mocked<CoachConsultApi>;

async function mount(api = makeApi(), onComplete = jest.fn()) {
  const utils = await render(<CoachConsultationFlow userId="c1" user={USER} api={api} onComplete={onComplete} />);
  await waitFor(() => expect(utils.queryByTestId('coach-consult-loading')).toBeNull());
  return { ...utils, api, onComplete };
}

const seed = (step: string, answers: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  AsyncStorage.setItem(draftKey('c1'), JSON.stringify({ v: 1, step, updatedAt: '2026-10-08T20:00:00.000Z', answers, ...extra }));
const stored = async () => JSON.parse((await AsyncStorage.getItem(draftKey('c1'))) ?? 'null');

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('coach consultation flow (prototype 77-79)', () => {
  it('K0 greets the coach by first name with one forest button', async () => {
    const { getByTestId, getByText } = await mount();
    expect(getByTestId('coach-consult-K0-title').props.children).toBe('Welcome,\nJordan.');
    expect(getByText(/I am Roman\. Allow me to help you set up your practice/)).toBeTruthy();
    expect(getByTestId('coach-consult-K0-cta').props.accessibilityLabel).toBe('Set up my practice');
  });

  it('K1 opens prefilled from sign-up, previews the card and needs a name', async () => {
    const { getByTestId } = await mount();
    await fireEvent.press(getByTestId('coach-consult-K0-cta'));
    expect(getByTestId('coach-consult-K1-name').props.value).toBe('Jordan Reyes');
    await fireEvent.changeText(getByTestId('coach-consult-K1-business'), 'Reyes Strength');
    expect(getByTestId('coach-consult-K1-preview').props.accessibilityLabel).toBe(
      'Preview of your card: Jordan Reyes, Reyes Strength',
    );
    await fireEvent.changeText(getByTestId('coach-consult-K1-name'), '  ');
    expect(getByTestId('coach-consult-K1-cta').props.accessibilityState.disabled).toBe(true);
    const field = StyleSheet.flatten(getByTestId('coach-consult-K1-name').props.style);
    expect(field.borderRadius).toBe(radius.input);
  });

  it('K2 caps specialties at five with pill chips, then opens K3', async () => {
    const { getByTestId, queryByTestId, api, onComplete } = await mount();
    await fireEvent.press(getByTestId('coach-consult-K0-cta'));
    await fireEvent.press(getByTestId('coach-consult-K1-cta'));
    expect(getByTestId('coach-consult-K2-cta').props.accessibilityState.disabled).toBe(true);
    for (const v of ['strength', 'fat_loss', 'muscle', 'beginners', 'older', 'sports']) {
      await fireEvent.press(getByTestId(`coach-consult-K2-${v}`));
    }
    expect(getByTestId('coach-consult-K2-cap')).toBeTruthy();
    expect(getByTestId('coach-consult-K2-sports').props.accessibilityState.checked).toBe(false);
    expect(StyleSheet.flatten(getByTestId('coach-consult-K2-strength').props.style).borderRadius).toBe(radius.chip);
    // K3 (clients today) is required, so Continue opens it and nothing is sent yet.
    await fireEvent.press(getByTestId('coach-consult-K2-cta'));
    expect(api.complete).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
    expect(queryByTestId('coach-consult-K3')).toBeTruthy();
  });

  it('completes with every answer once the required ones are given', async () => {
    await seed('K8', { display_name: 'Jordan Reyes', clients_today: 'none', specialties: [] });
    const { getByTestId, api, onComplete } = await mount();
    await fireEvent.press(getByTestId('k8-show-me-around')); // K8 Practice ready is the last step (COACH-CONSULT-M2-134)
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(api.complete).toHaveBeenCalledWith(expect.objectContaining({ display_name: 'Jordan Reyes', clients_today: 'none', specialties: [] }));
    expect(await AsyncStorage.getItem(draftKey('c1'))).toBeNull();
  });

  it('shows a specific problem with Try again when completion fails, and keeps the answers', async () => {
    await seed('K8', { display_name: 'Jordan', clients_today: 'none' });
    const api = makeApi({ complete: jest.fn().mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 429 } })).mockResolvedValueOnce(undefined) });
    const { getByTestId, getByText, onComplete } = await mount(api);
    await fireEvent.press(getByTestId('k8-show-me-around'));
    await waitFor(() => expect(getByTestId('coach-consult-problem')).toBeTruthy());
    expect(getByText('Too many tries in a row')).toBeTruthy();
    expect(getByText(/Your answers are kept on this phone\./)).toBeTruthy();
    await fireEvent.press(getByTestId('coach-consult-retry'));
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
  });

  it('Finish later saves and pauses; Continue returns to the same step', async () => {
    const { getByTestId, api } = await mount();
    await fireEvent.press(getByTestId('coach-consult-K0-cta'));
    await fireEvent.press(getByTestId('coach-consult-finish-later'));
    expect(getByTestId('coach-consult-paused')).toBeTruthy();
    await waitFor(() => expect(api.saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ display_name: 'Jordan Reyes' }), 'K1'));
    await fireEvent.press(getByTestId('coach-consult-resume'));
    expect(getByTestId('coach-consult-K1')).toBeTruthy();
  });

  it('resumes from the server draft when the phone draft was already synced (another phone)', async () => {
    await seed('K1', { display_name: 'Old' }, { synced: true });
    const server = { status: 'in_progress', step: 'K2', updatedAt: 'x', answers: { display_name: 'Jordan Reyes', specialties: ['strength'] } };
    const { getByTestId } = await mount(makeApi({ load: jest.fn().mockResolvedValue(server) }));
    expect(getByTestId('coach-consult-K2-strength').props.accessibilityState.checked).toBe(true);
  });

  it('typing while a step save is in flight leaves the phone draft unsynced (B-621-B2-1)', async () => {
    const { getByTestId } = await mount(makeApi({ saveDraft: jest.fn(() => new Promise<'saved'>(() => undefined)) }));
    await fireEvent.press(getByTestId('coach-consult-K0-cta'));
    await fireEvent.changeText(getByTestId('coach-consult-K1-business'), 'Reyes Strength');
    await waitFor(async () => expect((await stored())?.answers?.business_name).toBe('Reyes Strength'));
    expect((await stored()).synced).toBe(false);
  });

  it('an unsynced phone draft wins over a later-arriving older server snapshot (B-621-B2-1)', async () => {
    await seed('K1', { display_name: 'Jordan Reyes', business_name: 'Reyes Strength' }, { synced: false });
    // The old K1-entry snapshot reached the server last, so its arrival time is the newest.
    const server = { status: 'in_progress', step: 'K1', updatedAt: '2099-01-01T00:00:00.000Z', answers: { display_name: 'Jordan Reyes', bio: 'Old' } };
    const { getByTestId } = await mount(makeApi({ load: jest.fn().mockResolvedValue(server) }));
    expect(getByTestId('coach-consult-K1-business').props.value).toBe('Reyes Strength');
    expect(getByTestId('coach-consult-K1-bio').props.value).toBe('');
  });

  it('sends draft saves one at a time, latest last, and marks the phone draft synced', async () => {
    let release: (v: 'saved') => void = () => undefined;
    const saveDraft = jest.fn(() => new Promise<'saved'>((res) => (release = res)));
    const { getByTestId } = await mount(makeApi({ saveDraft }));
    await fireEvent.press(getByTestId('coach-consult-K0-cta'));
    await fireEvent.changeText(getByTestId('coach-consult-K1-business'), 'Reyes Strength');
    await fireEvent.press(getByTestId('coach-consult-finish-later'));
    expect(saveDraft).toHaveBeenCalledTimes(1);
    release('saved');
    await waitFor(() => expect(saveDraft).toHaveBeenCalledTimes(2));
    expect(saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ business_name: 'Reyes Strength' }), 'K1');
    release('saved');
    await waitFor(async () => expect((await stored())?.synced).toBe(true));
  });

  it('Android back goes to the previous step and leaves K0 to the system (B-621-1)', async () => {
    let back: (() => boolean | null | undefined) | undefined;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, cb) => ((back = cb), { remove: jest.fn() }));
    const { getByTestId } = await mount();
    expect(back?.()).toBe(false);
    await fireEvent.press(getByTestId('coach-consult-K0-cta'));
    await fireEvent.press(getByTestId('coach-consult-K1-cta'));
    await act(async () => void expect(back?.()).toBe(true));
    expect(getByTestId('coach-consult-K1')).toBeTruthy();
    await fireEvent.press(getByTestId('coach-consult-finish-later'));
    await act(async () => void expect(back?.()).toBe(true));
    expect(getByTestId('coach-consult-K1')).toBeTruthy();
    jest.restoreAllMocks();
  });
});

describe('"Meet Roman." in the flow (ROMAN-MEET-M)', () => {
  const steps = { ...STEP_COMPONENTS, KR: KRMeetRoman, KC: KCAICredits };
  const credits = { budget: { base_displayed_cents: 12500, period_end: '2026-11-01T00:00:00.000Z' }, packsSold: false } as never;
  const ANSWERS = { display_name: 'Jordan Reyes', clients_today: '1_10' };
  const onServer = { load: jest.fn().mockResolvedValue({ status: 'in_progress', step: 'K7', updatedAt: 'x', answers: ANSWERS }) };
  async function open(api = makeApi()) {
    const utils = await render(<CoachConsultationFlow userId="c1" user={USER} api={api} onComplete={jest.fn()} steps={steps} credits={credits} />);
    await waitFor(() => expect(utils.queryByTestId('coach-consult-loading')).toBeNull());
    return { ...utils, api };
  }

  it('Finish later keeps the place; Continue setting up opens it again', async () => {
    await seed('KR', ANSWERS);
    const { getByTestId, queryByTestId, api } = await open();
    await fireEvent.press(getByTestId('coach-consult-finish-later'));
    expect(getByTestId('coach-consult-paused')).toBeTruthy();
    expect(queryByTestId('coach-step-KR')).toBeNull();
    await waitFor(() => expect(api.saveDraft).toHaveBeenLastCalledWith(expect.objectContaining(ANSWERS), 'KR'));
    await fireEvent.press(getByTestId('coach-consult-resume'));
    expect(getByTestId('coach-step-KR')).toBeTruthy();
  });

  it.each([
    ['a draft the server has not saved wins over its answer', { synced: false }, onServer],
    ['no answer from the server: the draft of the phone', { synced: true }, {}],
  ])('after a restart it opens again: %s', async (_name, extra, api) => {
    await seed('KR', ANSWERS, extra);
    const { getByTestId } = await open(makeApi(api));
    expect(getByTestId('coach-step-KR')).toBeTruthy();
  });

  it('after a restart with the draft saved on the server, which says K7, "Your personal link." opens and one tap leads to Roman', async () => {
    await seed('KR', ANSWERS, { synced: true });
    const { getByTestId } = await open(makeApi(onServer));
    expect(getByTestId('coach-step-K6')).toBeTruthy();
    await fireEvent.press(getByTestId('k6-later'));
    expect(getByTestId('coach-step-KR')).toBeTruthy();
  });

  // The app asks for the credits when the setup opens, so they are never there when the place is chosen (as for KC).
  it('after a restart in the app the credits come later than the draft: "Your personal link." opens and one tap leads to Roman', async () => {
    await seed('KR', ANSWERS);
    let answer: (v: null) => void = () => undefined;
    const api = makeApi({ load: jest.fn(() => new Promise<null>((done) => { answer = done; })) });
    const flow = (own: typeof credits | null) => <CoachConsultationFlow userId="c1" user={USER} api={api} onComplete={jest.fn()} steps={steps} credits={own} />;
    const ui = await render(flow(null));
    await ui.rerender(flow(credits));
    await act(async () => answer(null));
    await waitFor(() => expect(ui.getByTestId('coach-step-K6')).toBeTruthy());
    await fireEvent.press(ui.getByTestId('k6-later'));
    expect(ui.getByTestId('coach-step-KR')).toBeTruthy();
  });

  it('the Back of an Android phone leads to the page before', async () => {
    let back: (() => boolean | null | undefined) | undefined;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, cb) => ((back = cb), { remove: jest.fn() }));
    await seed('KR', ANSWERS);
    const { getByTestId } = await open();
    await act(async () => void expect(back?.()).toBe(true));
    expect(getByTestId('coach-step-K6')).toBeTruthy();
    jest.restoreAllMocks();
  });
});
