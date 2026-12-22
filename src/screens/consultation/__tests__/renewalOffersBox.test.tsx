/**
 * RENEWAL-BOX-M (owner #ALM-E168: "make a small second box to tick right under the first"): "Before we start"
 * asks for the agreement in box 1 and for plan renewal offers in a second, smaller box that may stay empty.
 *
 * The real screen runs against a small model of the server (growth-project-backend#1336, CONTRACT 7938615605):
 * the agreement and the choice arrive in one save, a P0 it does not know is refused with the body its error
 * filter really sends (`code` only, no `errors`), and Settings reads the time of the yes it kept.
 */
import React from 'react';
import { createHash } from 'crypto';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import ConsultationFlow, { ConsultationApi } from '../ConsultationFlow';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { makeApi, resetStores, seedLocal } from '../../../lib/consultation/__fixtures__/flowHarness';
import { CONSENT_PARAGRAPHS, CONSENT_PARAGRAPHS_COACH_FREE } from '../../../lib/consultation/copy';
import type { Answers, ConsentAnswer } from '../../../lib/consultation/types';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {},
  notificationsApi: { getPreferences: jest.fn(), updatePreferences: jest.fn() },
}));
jest.mock('../../../services/notificationsApi', () => ({
  KIND_PREFS_PREFIX: { message: 'message' },
  fetchNotificationPreferences: jest.fn(async () => ({
    muteAll: false,
    quietHours: { enabled: true, startTime: '21:00', endTime: '08:00' },
    channels: { message: { push: true, email: false, in_app: true } },
  })),
  saveNotificationPreferences: jest.fn(),
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ renewal: { state: 'none' } }) }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'u1', role: 'student' }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/sentry', () => ({ ...jest.requireActual('../../../services/sentry'), captureError: jest.fn() }));
jest.mock('../../../tutorial/tutorialStore', () => ({ startClientTutorial: jest.fn(() => true) }));

const { notificationsApi } = require('../../../services/api') as { notificationsApi: { getPreferences: jest.Mock } };

const BOX_1 =
  'I agree to the Terms of Service, Privacy Policy, Consumer Health Data Privacy Policy, community guidelines and training waiver. TGP Fitness and my coach may collect and use what I share, including health data I connect, to coach me. Photos I post in Community are checked for safety by OpenAI.';
const OFFERS_SENTENCE = 'TGP Fitness may send me plan renewal offers, which I can turn off in Settings.';
const BOX_2 = `Optional: ${OFFERS_SENTENCE}`;
const FOOTER = "Nothing is sent until you continue. Roman's AI is a separate choice the first time you open Roman.";
const noCoach = (label: string) => label.replace(' and my coach', '');

/** [who, no coach, version, digest]: the CONTRACT's table. */
const CLIENTS: Array<[string, boolean, string, string]> = [
  ['a client with a coach', false, 'consult-consent-v20', '1e6b18f6e480f59692eea6ff0e55e0d402ad6b62d734f8c66e99775f3d03a439'],
  ['a client with no coach', true, 'consult-consent-v19-coach-free', 'afb85fc314b288d1aee81e396d2a8b8bc84e0f641b90fdbc84f9c0c06a0e4935'],
];
const NEW_VERSIONS = CLIENTS.map((c) => c[2]);
/** An agreement made on an older app: the one box with the offers in it, and the screens before it. */
const OLDER = ['consult-consent-v19', 'consult-consent-v18-coach-free', 'consult-consent-v11', 'consult-consent-v7'];

const refusal = (status: number, code: string) =>
  Object.assign(new Error(code), { response: { status, data: { statusCode: status, code, message: 'Some answers are invalid' } } });
const offline = () => new Error('Network Error');

/** The onboarding server: what it keeps, and what it refuses. `knowsOffersBox` false is the server before b#1336. */
function makeServer(knowsOffersBox = true) {
  const kept = { answers: {} as Answers, optInAt: null as string | null, revision: 0, online: true };
  const save = jest.fn(async ({ answers }: { version: string; answers: Answers }) => {
    if (!kept.online) throw offline();
    const p0 = answers.P0 as ConsentAnswer | undefined;
    const isNew = !!p0 && NEW_VERSIONS.includes(p0.copy_version);
    if (p0 && 'plan_renewal_offers' in p0 && !(knowsOffersBox && isNew)) throw refusal(400, 'invalid_answers');
    if (isNew && !knowsOffersBox) throw refusal(409, 'consent_missing');
    const before = kept.answers.P0 as ConsentAnswer | undefined;
    if (!before && Object.keys(answers).join() !== 'P0') throw refusal(409, 'consent_missing');
    if (p0) {
      const [was, is] = [before?.plan_renewal_offers === true, p0.plan_renewal_offers === true];
      if (isNew ? is && !was : before?.copy_version !== p0.copy_version && OLDER.indexOf(p0.copy_version) < 2) kept.optInAt = NOW.toISOString();
      else if (isNew && was && !is) kept.optInAt = null;
    }
    kept.answers = { ...kept.answers, ...answers };
    kept.revision += 1;
    return { saved_at: NOW.toISOString(), completed_chapters: [], revision: kept.revision };
  });
  const getState = jest.fn(async () => {
    if (!kept.online) throw offline();
    if (!kept.revision) return null;
    return { answers: kept.answers, completed: false, consent_recorded: !!kept.answers.P0, saved_at: NOW.toISOString(), revision: kept.revision };
  });
  notificationsApi.getPreferences.mockImplementation(async () => ({ data: { plan_renewal_offers_opt_in_at: kept.optInAt } }));
  return { kept, save, api: makeApi({ save: save as jest.Mock, getState: getState as jest.Mock }), P0: () => kept.answers.P0 as ConsentAnswer };
}

const flowOf = (api: ConsultationApi, coachless = false, userId = 'u1') => (
  <ConsultationFlow
    userId={userId}
    firstName="Maya"
    coachName={coachless ? null : 'Bradley'}
    coachless={coachless}
    api={api}
    onFinished={jest.fn()}
    now={() => NOW}
    autoAdvanceMs={0}
    prepMinMs={0}
  />
);
const openFlow = (api: ConsultationApi, coachless = false) => render(flowOf(api, coachless));
type Shown = Awaited<ReturnType<typeof openFlow>>;

const settle = () => act(async () => { await new Promise((res) => setTimeout(res, 0)); });
const box1 = (r: Shown) => r.getByTestId('consent-checkbox');
const box2 = (r: Shown) => r.getByTestId('consent-offers-checkbox');
const ticks = (r: Shown) => [box1(r), box2(r)].map((b) => b.props.accessibilityState.checked);
const canContinue = (r: Shown) => r.getByTestId('consult-continue').props.accessibilityState.disabled === false;

async function toAgreement(api: ConsultationApi, coachless = false) {
  const r = await openFlow(api, coachless);
  await waitFor(() => r.getByTestId('consult-screen-W1'));
  await fireEvent.press(r.getByTestId('consult-continue'));
  await waitFor(() => r.getByTestId('consult-screen-P0'));
  return r;
}
async function goOn(r: Shown) {
  await fireEvent.press(r.getByTestId('consult-continue'));
  await waitFor(() => r.getByTestId('consult-screen-G1'));
  await settle();
}
async function agree(r: Shown, offers: boolean) {
  await fireEvent.press(box1(r));
  if (offers) await fireEvent.press(box2(r));
  await goOn(r);
}
async function backToAgreement(r: Shown) {
  await fireEvent.press(r.getByTestId('consult-back'));
  await waitFor(() => r.getByTestId('consult-screen-P0'));
}
/** The app is closed and opened again; the draft on the phone and the server are what is left. */
async function reopen(r: Shown, api: ConsultationApi, screenId = 'G1') {
  await settle();
  await r.unmount();
  const again = await openFlow(api);
  await waitFor(() => again.getByTestId(`consult-screen-${screenId}`));
  return again;
}
async function finishChapterOne(r: Shown) {
  await fireEvent.press(r.getByTestId('consult-option-fat_loss'));
  await waitFor(() => r.getByTestId('consult-screen-G2'));
  await fireEvent.press(r.getByTestId('consult-chip-energy'));
  await fireEvent.press(r.getByTestId('consult-continue'));
  await waitFor(() => r.getByTestId('consult-screen-B1'));
  await settle();
}
async function settingsSwitch(): Promise<boolean> {
  const Settings = require('../../notifications/NotificationPreferencesScreen').default as React.ComponentType;
  const r = await render(<Settings />);
  const value = (await r.findByLabelText('Plan renewal offers')).props.value;
  await r.unmount();
  return value;
}

beforeEach(async () => {
  await resetStores();
});

describe.each(CLIENTS)('the second box, %s', (_who, coachless, version, digest) => {
  const label1 = coachless ? noCoach(BOX_1) : BOX_1;

  it('opens empty, right under the first box, and box 1 loses only the offers sentence', async () => {
    const r = await toAgreement(makeServer().api, coachless);
    expect(ticks(r)).toEqual([false, false]);
    expect(r.getAllByRole('checkbox').map((b) => b.props.testID)).toEqual(['consent-checkbox', 'consent-offers-checkbox']);
    expect(r.getByText(label1)).toBeTruthy();
    expect(r.getByText(BOX_2)).toBeTruthy();
    expect(r.getByTestId('consent-footer').props.children).toBe(FOOTER);
  });

  it('the version and digest saved are the CONTRACT\'s, and the digest is the hash of what the screen shows', async () => {
    const server = makeServer();
    const r = await toAgreement(server.api, coachless);
    const paragraphs = coachless ? CONSENT_PARAGRAPHS_COACH_FREE : CONSENT_PARAGRAPHS;
    const shown = [r.getByText('Before we start'), ...paragraphs.map((p) => r.getByText(p)), r.getByText(label1), r.getByText(BOX_2), r.getByTestId('consent-footer')];
    const text = shown.map((t) => t.props.children).join('\n\n');
    await agree(r, false);
    expect(server.P0()).toMatchObject({ agreed: true, copy_version: version, text_sha256: digest });
    expect(createHash('sha256').update(text, 'utf8').digest('hex')).toBe(digest);
  });

  it.each([[false], [true]])('box 2 ticked = %s is saved once, in the same save as the agreement, and Settings shows it', async (offers) => {
    const server = makeServer();
    const r = await toAgreement(server.api, coachless);
    await fireEvent.press(box1(r));
    if (offers) await fireEvent.press(box2(r));
    expect(ticks(r)).toEqual([true, offers]);
    expect(server.save).not.toHaveBeenCalled();
    await goOn(r);
    expect(server.save).toHaveBeenCalledTimes(1);
    expect(server.save.mock.calls[0][0].answers).toEqual({
      P0: { agreed: true, copy_version: version, text_sha256: digest, agreed_at: expect.any(String), plan_renewal_offers: offers },
    });
    expect(await settingsSwitch()).toBe(offers);
  });
});

describe('what each box does', () => {
  it('Continue needs box 1 only: box 2 alone never opens it', async () => {
    const r = await toAgreement(makeServer().api);
    await fireEvent.press(box2(r));
    expect(ticks(r)).toEqual([false, true]);
    expect(canContinue(r)).toBe(false);
    expect(r.getByTestId('consent-tick-hint')).toBeTruthy();
    await fireEvent.press(box2(r));
    await fireEvent.press(box1(r));
    expect(ticks(r)).toEqual([true, false]);
    expect(canContinue(r)).toBe(true);
  });

  it('a screen reader finds two checkboxes, each with its own name and state, the second named optional', async () => {
    const r = await toAgreement(makeServer().api);
    await fireEvent.press(box2(r));
    const [first, second] = r.getAllByRole('checkbox');
    const says = (b: ReturnType<typeof box1>) => [b.props.accessibilityLabel, b.props.accessibilityState.checked];
    expect([says(first), says(second)]).toEqual([[BOX_1, false], [BOX_2, true]]);
  });

  it('box 2 is drawn smaller in the same style, is never cut and stays easy to tap', async () => {
    const r = await toAgreement(makeServer().api);
    const row = (b: ReturnType<typeof box1>) => StyleSheet.flatten(b.props.style) as Record<string, number | string>;
    const words = (label: string) => r.getByText(label);
    const size = (label: string) => StyleSheet.flatten(words(label).props.style).fontSize as number;
    expect(size(BOX_2)).toBeLessThan(size(BOX_1));
    expect(size(BOX_2)).toBeGreaterThanOrEqual(14);
    expect(words(BOX_2).props.numberOfLines).toBeUndefined();
    expect(row(box2(r)).minHeight).toBeGreaterThanOrEqual(44);
    // The square is smaller too, and the words of both boxes start at the same place.
    const square = (b: ReturnType<typeof box1>) => StyleSheet.flatten((b.children[0] as typeof b).props.style) as Record<string, number>;
    const room = (b: ReturnType<typeof box1>) => square(b).width + 2 * (square(b).marginHorizontal ?? 0);
    expect(square(box2(r)).width).toBeLessThan(square(box1(r)).width);
    expect(room(box2(r))).toBe(room(box1(r)));
    for (const k of ['borderRadius', 'borderWidth', 'borderColor', 'backgroundColor']) expect(row(box2(r))[k]).toBe(row(box1(r))[k]);
    await fireEvent.press(box1(r));
    await fireEvent.press(box2(r));
    for (const k of ['borderColor', 'backgroundColor']) expect(row(box2(r))[k]).toBe(row(box1(r))[k]);
  });

  it('two quick taps on Continue save the choice once', async () => {
    const server = makeServer();
    const r = await toAgreement(server.api);
    await fireEvent.press(box1(r));
    await fireEvent.press(box2(r));
    const button = r.getByTestId('consult-continue');
    await act(async () => { fireEvent.press(button); fireEvent.press(button); });
    await waitFor(() => r.getByTestId('consult-screen-G1'));
    await settle();
    expect(server.save).toHaveBeenCalledTimes(1);
    expect(server.P0().plan_renewal_offers).toBe(true);
  });
});

describe('neither answer is lost', () => {
  it.each([[true], [false]])('offline, then the app closed: the agreement and box 2 ticked = %s go together on the next save', async (offers) => {
    const server = makeServer();
    const r = await toAgreement(server.api);
    server.kept.online = false;
    await agree(r, offers);
    expect(server.kept.revision).toBe(0);
    const again = await reopen(r, server.api);
    server.kept.online = true;
    server.save.mockClear();
    await finishChapterOne(again);
    expect(server.save.mock.calls[0][0].answers).toEqual({ P0: expect.objectContaining({ agreed: true, plan_renewal_offers: offers }) });
    expect(server.P0().plan_renewal_offers).toBe(offers);
    expect(server.kept.optInAt !== null).toBe(offers);
  });
});

describe('going back to the page', () => {
  it.each([[true], [false]])('box 2 ticked = %s is shown as it was saved, also after the app was closed, and Continue keeps it', async (offers) => {
    const server = makeServer();
    const r = await toAgreement(server.api);
    await agree(r, offers);
    const saved = server.P0();
    await backToAgreement(r);
    expect(ticks(r)).toEqual([true, offers]);
    await goOn(r);
    const again = await reopen(r, server.api);
    await backToAgreement(again);
    expect(ticks(again)).toEqual([true, offers]);
    await goOn(again);
    expect(server.P0()).toEqual(saved);
    expect(await settingsSwitch()).toBe(offers);
  });

  it.each([[true, false], [false, true]])('changing box 2 from %s to %s saves the new choice; the agreement keeps its time', async (from, to) => {
    const server = makeServer();
    const r = await toAgreement(server.api);
    await agree(r, from);
    const saved = server.P0();
    await backToAgreement(r);
    await fireEvent.press(box2(r));
    await goOn(r);
    expect(server.P0()).toEqual({ ...saved, plan_renewal_offers: to });
    expect(await settingsSwitch()).toBe(to);
  });

  it('a change made offline goes with the next save after the app was closed', async () => {
    const server = makeServer();
    const r = await toAgreement(server.api);
    await agree(r, true);
    server.kept.online = false;
    await backToAgreement(r);
    await fireEvent.press(box2(r));
    await goOn(r);
    const again = await reopen(r, server.api);
    server.kept.online = true;
    await finishChapterOne(again);
    expect(server.P0().plan_renewal_offers).toBe(false);
    expect(await settingsSwitch()).toBe(false);
  });
});

describe('as today otherwise', () => {
  it.each(OLDER)('a client who agreed to %s on an older app is not asked again, and the page is the one box', async (copy_version) => {
    const server = makeServer();
    const P0 = { agreed: true as const, copy_version, agreed_at: '2026-12-01T10:00:00.000Z' };
    server.kept.answers = { P0 };
    server.kept.revision = 1;
    const r = await openFlow(server.api);
    await waitFor(() => r.getByTestId('consult-screen-G1'));
    await backToAgreement(r);
    expect(r.getAllByRole('checkbox')).toHaveLength(1);
    expect(box1(r).props.accessibilityState.checked).toBe(true);
    expect(r.getByText(`${BOX_1} ${OFFERS_SENTENCE}`)).toBeTruthy();
    await goOn(r);
    expect(server.P0()).toEqual(P0);
    expect(server.kept.optInAt).toBeNull();
  });

  it('a person under the age limit still meets the stop screen, with box 2 ticked too', async () => {
    const server = makeServer();
    const { B2: _born, ...rest } = fullAnswers();
    delete rest.P0;
    await seedLocal(rest, 'P0');
    const r = await openFlow(server.api);
    await waitFor(() => r.getByTestId('consult-screen-P0'));
    await agree(r, true);
    const again = await reopen(r, server.api, 'G1');
    await fireEvent.press(again.getByTestId('consult-option-fat_loss'));
    await waitFor(() => again.getByTestId('consult-screen-G2'));
    await fireEvent.press(again.getByTestId('consult-continue'));
    await waitFor(() => again.getByTestId('consult-screen-B1'));
    await fireEvent.press(again.getByTestId('consult-option-female'));
    await waitFor(() => again.getByTestId('consult-screen-B2'));
    const wheel = (id: string) => fireEvent(again.getByTestId(id), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    for (let i = 0; i < 16; i += 1) await wheel('wheel-dob-year');
    await wheel('wheel-dob-month');
    await wheel('wheel-dob-day');
    const saves = server.save.mock.calls.length;
    await fireEvent.press(again.getByTestId('consult-continue'));
    expect(again.getByTestId('consult-screen-UNDER_AGE')).toBeTruthy();
    await settle();
    expect(server.save).toHaveBeenCalledTimes(saves);
  });
});

describe('a server without the new versions', () => {
  it.each([[false], [true]])('refuses the new page once; today\'s one box is shown, empty, and works (box 2 was %s)', async (offers) => {
    const server = makeServer(false);
    const r = await toAgreement(server.api);
    await fireEvent.press(box1(r));
    if (offers) await fireEvent.press(box2(r));
    await fireEvent.press(r.getByTestId('consult-continue'));
    await waitFor(() => expect(r.getAllByRole('checkbox')).toHaveLength(1));
    expect(r.getByTestId('consult-screen-P0')).toBeTruthy();
    expect(box1(r).props.accessibilityState.checked).toBe(false);
    expect(r.getByText(`${BOX_1} ${OFFERS_SENTENCE}`)).toBeTruthy();
    expect(r.queryByTestId('consent-error')).toBeNull();
    expect(server.kept.revision).toBe(0);
    await fireEvent.press(box1(r));
    await goOn(r);
    expect(server.P0()).toMatchObject({ agreed: true, copy_version: 'consult-consent-v19', text_sha256: '0959f38db47448d99d943c995b0a857454d181f3ec803e96967882b3d575ccea' });
    expect(server.P0()).not.toHaveProperty('plan_renewal_offers');
    await finishChapterOne(r);
    expect(server.kept.answers).toMatchObject({ G1: 'fat_loss', G2: ['energy'] });
  });

  it('the one-box page refused as well is as today: the client goes on and is not asked a third time', async () => {
    const server = makeServer(false);
    const r = await toAgreement(server.api);
    await fireEvent.press(box1(r));
    await fireEvent.press(r.getByTestId('consult-continue'));
    await waitFor(() => expect(r.getAllByRole('checkbox')).toHaveLength(1));
    server.save.mockRejectedValue(refusal(400, 'invalid_answers'));
    await fireEvent.press(box1(r));
    await goOn(r);
    expect(r.getByTestId('consult-screen-G1')).toBeTruthy();
    expect(server.save).toHaveBeenCalledTimes(2);
  });

  it('the next person on this phone starts with the two boxes', async () => {
    const r = await toAgreement(makeServer(false).api);
    await fireEvent.press(box1(r));
    await fireEvent.press(r.getByTestId('consult-continue'));
    await waitFor(() => expect(r.getAllByRole('checkbox')).toHaveLength(1));
    await r.rerender(flowOf(makeServer().api, false, 'u2'));
    await waitFor(() => r.getByTestId('consult-screen-W1'));
    await fireEvent.press(r.getByTestId('consult-continue'));
    await waitFor(() => r.getByTestId('consult-screen-P0'));
    expect(ticks(r)).toEqual([false, false]);
  });

  it('a refused chapter save on a new server is not that: the page keeps its two boxes and its answer', async () => {
    const server = makeServer();
    const r = await toAgreement(server.api);
    await agree(r, true);
    server.save.mockRejectedValueOnce(refusal(400, 'invalid_answers'));
    await finishChapterOne(r);
    for (const id of ['G2', 'G1', 'P0']) {
      await fireEvent.press(r.getByTestId('consult-back'));
      await waitFor(() => r.getByTestId(`consult-screen-${id}`));
    }
    expect(ticks(r)).toEqual([true, true]);
  });
});
