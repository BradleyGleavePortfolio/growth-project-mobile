/**
 * COACH-START-C-M: the setup pages as a phone lays them out (testSupport/phoneScreen.ts, the phone's own layout engine).
 * The first screenful, the room over the keyboard, no jump between two steps, nothing cut at 320 to 390 wide.
 */
import React from 'react';
import { DeviceEventEmitter, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1' }) }));
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => false }));
jest.mock('../../../../api/coachSetupApi', () => ({ coachSetupApi: { inviteLink: () => new Promise(() => undefined) } }));

import OfflineBanner from '../../../../components/OfflineBanner';
import CoachConsultationFlow from '../CoachConsultationFlow';
import { STEP_COMPONENTS } from '../registry';
import KCAICredits from '../steps/KCAICredits';
import { draftKey } from '../../../../lib/coachConsultation/draft';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

jest.setTimeout(180000); // the engine is built once, by the first case
type R = Awaited<ReturnType<typeof render>>;
/** Width, height, what the phone keeps at the top and the bottom, and the height of its keyboard. */
const PHONES = { '320 by 568': [320, 568, 20, 0, 253], '360 by 740': [360, 740, 47, 34, 291], '375 by 667': [375, 667, 20, 0, 260], '390 by 844': [390, 844, 47, 34, 336] } as const;
type Phone = keyof typeof PHONES;
const ALL = Object.keys(PHONES) as Phone[];
const SIZES = ALL.flatMap((phone) => [1, 1.3, 2].map((text) => [phone, text] as const));
const BUDGET = { period_end: '2026-11-01T00:00:00.000Z', base_displayed_cents: 12500, total_displayed_cents: 12500, used_displayed_cents: 0 };
const FULL = { display_name: 'Jordan Reyes', clients_today: '1_10' };

async function open(phone: Phone, fontScale: number, step: string, { answers = FULL as object, name = 'Jordan Reyes', band = false, fails = '' } = {}): Promise<R> {
  const [width, height, top, bottom] = PHONES[phone];
  mockWindow = { width, height, scale: 3, fontScale };
  await AsyncStorage.setItem(draftKey('c1'), JSON.stringify({ v: 1, step, updatedAt: '2026-12-23T20:00:00.000Z', answers }));
  const edges = { top, bottom, left: 0, right: 0 };
  const complete = async () => { throw Object.assign(new Error('x'), { response: { status: 400, data: { code: 'PACKAGE_INVALID', message: fails } } }); };
  const r = await render(
    <View style={{ flex: 1 }}>
      {band ? <SafeAreaInsetsContext.Provider value={edges}><OfflineBanner /></SafeAreaInsetsContext.Provider> : null}
      <SafeAreaInsetsContext.Provider value={band ? { ...edges, top: 0 } : edges}>
        <CoachConsultationFlow userId="c1" user={{ name }} onComplete={jest.fn()} onSignOut={jest.fn()} api={{ load: async () => null, saveDraft: async () => 'saved', complete }}
          steps={{ ...STEP_COMPONENTS, KC: KCAICredits }} credits={{ budget: BUDGET, packsSold: true } as never} />
      </SafeAreaInsetsContext.Provider>
    </View>,
  );
  await waitFor(() => expect(r.queryByTestId('coach-consult-loading')).toBeNull());
  return r;
}
const lay = (r: R): Placed[] => onPhone([r.toJSON() as unknown as Part], { ...mockWindow });
const at = (all: Placed[], id: string) => all.find((p) => p.part.props.testID === id)!;
const end = (p: Placed) => p.y + p.height;
const bottomOf = (phone: Phone) => PHONES[phone][1] - PHONES[phone][3];
const css = (p: Placed) => (StyleSheet.flatten(p.part.props.style as object) ?? {}) as Record<string, number>;
const PAGE: Record<string, string> = { K1: 'coach-consult-K1', K2: 'coach-consult-K2', K3: 'coach-consult-K3', K4: 'coach-consult-K4', K5: 'coach-step-K5', K6: 'coach-step-K6', KC: 'coach-step-KC', K8: 'coach-step-K8' };

describe('every step', () => {
  it.each(SIZES)('%s, text times %d: the row and the title stand at one height, nothing leaves the page', async (phone, text) => {
    const rows = new Set<string>();
    const titles = new Set<number>();
    for (const step of Object.keys(PAGE)) {
      const r = await open(phone, text, step);
      const all = lay(r);
      const [row, head] = [at(all, 'coach-consult-topbar'), all.find((p) => p.part.props.accessibilityRole === 'header')!];
      rows.add(`${row.y} ${row.height}`);
      titles.add(Math.round(head.y));
      const [bars, link] = [at(all, 'coach-consult-progress'), at(all, 'coach-consult-finish-later')];
      if (bars) expect([bars.width >= 100, link.height >= 44, link.x + link.width <= PHONES[phone][0]]).toEqual([true, true, true]);
      const out = all.filter((p) => p.part.type === 'Text' && (p.x < 0 || p.x + p.width > PHONES[phone][0] + 0.5));
      expect(out.map((p) => p.part.children)).toEqual([]);
      const foot = at(all, `${PAGE[step]}-footer`);
      if (foot) expect(end(foot)).toBeLessThanOrEqual(PHONES[phone][1] + 0.5);
      else expect(css(at(all, `${PAGE[step]}-scroll`)).flex).toBe(1);
      await r.unmount();
    }
    expect([[...rows][0].split(' ')[0], rows.size, titles.size]).toEqual(['0', 1, 1]);
  });

  it.each([['K2', 'coach-consult-K2-fat_loss', 'coach-consult-K2-strength'], ['K3', 'coach-consult-K3-none', 'coach-consult-K3-1_10'], ['K4', 'coach-consult-K4-close', 'coach-consult-K4-balanced'], ['K5', 'k5-own', 'k5-templates']])(
    '%s at 375 by 667: two answers and the whole foot are in sight without a scroll', async (step, ...two) => {
      const all = lay(await open('375 by 667', 1, step));
      const scroll = at(all, `${PAGE[step]}-scroll`);
      for (const id of two) expect(end(at(all, id))).toBeLessThanOrEqual(end(scroll));
    });

  it('Clients today has no foot: its page keeps the room for the home bar', async () => {
    const all = lay(await open('390 by 844', 1, 'K3'));
    const inside = all[all.indexOf(at(all, `${PAGE.K3}-scroll`)) + 1];
    expect((StyleSheet.flatten(at(all, `${PAGE.K3}-scroll`).part.props.contentContainerStyle as object) as { paddingBottom: number }).paddingBottom).toBeGreaterThanOrEqual(34);
    expect(at(all, 'coach-consult-K3-none').x).toBe(24);
    expect(inside.height).toBeGreaterThan(0);
  });

  it('under the offline band the green starts at its edge, with no sand between', async () => {
    const r = await open('375 by 667', 1, 'K1', { band: true });
    const all = lay(r);
    expect(at(all, 'coach-consult-topbar').y).toBeCloseTo(at(all, 'coach-consult-K1').y, 1);
    expect(at(all, 'coach-consult-K1').y).toBeGreaterThan(20);
  });

  it.each(ALL)('%s: a pull shows green over the title, as wide as the page', async (phone) => {
    const all = lay(await open(phone, 1, 'K1'));
    const pull = at(all, 'coach-consult-pull');
    expect([pull.x, pull.width, Math.round(end(pull) - end(at(all, 'coach-consult-topbar'))), pull.height]).toEqual([0, PHONES[phone][0], 0, 1000]);
  });
});

describe('Your card with the keyboard open', () => {
  it.each(ALL.flatMap((phone) => [1, 1.3].map((text) => [phone, text] as const)))('%s, text times %d: Continue ends over the keyboard and every field has room there', async (phone, text) => {
    const r = await open(phone, text, 'K1');
    const keys = PHONES[phone][1] - PHONES[phone][4];
    const page = r.getByTestId('coach-consult-K1').children[0] as Parameters<typeof fireEvent>[0]; // the keyboard's own view
    const it0 = lay(r).find((p) => p.part.props.onLayout && p.y > 0 && end(p) >= PHONES[phone][1] - 0.5)!;
    await fireEvent(page, 'layout', { nativeEvent: { layout: { x: 0, y: it0.y, width: it0.width, height: it0.height } }, persist: () => undefined });
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: keys, width: PHONES[phone][0], height: PHONES[phone][4] } }); });
    const all = lay(r);
    expect(end(at(all, 'coach-consult-K1-cta'))).toBeLessThanOrEqual(keys);
    const room = at(all, 'coach-consult-K1-scroll');
    const inside = all[all.indexOf(room) + 1];
    for (const id of ['name', 'business', 'bio']) {
      const field = at(all, `coach-consult-K1-${id}`);
      expect([id, field.height <= room.height, end(field) <= end(inside)]).toEqual([id, true, true]);
    }
  });
});

describe('the welcome', () => {
  it.each(SIZES)('%s, text times %d: a first name of 24 letters breaks inside no word, and the button is on the screen', async (phone, text) => {
    for (const name of ['Jordan Reyes', 'Christophoralexanderson X', 'Maximiliana-Theodorakopoulou X']) {
      const r = await open(phone, text, 'K0', { name });
      const all = lay(r);
      const title = at(all, 'coach-consult-K0-title');
      const lines = title.height / (css(title).lineHeight * Math.min(1.4, text));
      const words = name.split(' ')[0].split('-').length;
      expect([name, Math.round(lines) <= 1 + words, end(at(all, 'coach-consult-K0-cta')) <= bottomOf(phone)]).toEqual([name, true, true]);
      await r.unmount();
    }
  });
});

describe('the pause and the page that could not save', () => {
  it.each(SIZES)('%s, text times %d: both buttons on the screen, a long answer of the server scrolls over them', async (phone, text) => {
    const r = await open(phone, text, 'K1');
    await fireEvent.press(r.getByTestId('coach-consult-finish-later'));
    expect(end(at(lay(r), 'coach-consult-paused-link'))).toBeLessThanOrEqual(bottomOf(phone));
    await r.unmount();
    const p = await open(phone, text, 'K8', { fails: 'The name of the business holds letters that a card cannot show. '.repeat(6) });
    await fireEvent.press(p.getByTestId('k8-show-me-around'));
    await waitFor(() => p.getByTestId('coach-consult-problem'));
    const all = lay(p);
    expect(end(at(all, 'coach-consult-problem-link'))).toBeLessThanOrEqual(bottomOf(phone));
    expect(at(all, 'coach-consult-problem-scroll').height).toBeGreaterThan(100);
  });
});
