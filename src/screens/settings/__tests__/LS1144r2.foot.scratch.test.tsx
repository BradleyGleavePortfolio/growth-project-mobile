import React from 'react';
import * as fs from 'fs';
import { Alert } from 'react-native';
import { act, fireEvent } from '@testing-library/react-native';
import { deletionApi } from '../../../services/api';
import DeleteAccountScreen from '../DeleteAccountScreen';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { mockState, open, PHONES, sides } from './LS1144r2.kit';

const mockNavigation = {
  goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => (mockState.tabs ? { getState: () => ({ type: 'tab' }), getParent: () => undefined } : undefined),
};
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size, style }: { size: number; style?: unknown }) => require('react').createElement(require('react-native').View, { style: [{ width: size, height: size }, style] }),
}));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(null), useNavigation: () => mockNavigation, useFocusEffect: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockState.user }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => true), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => mockState.providers) }));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(), post: jest.fn() }, isAccountDeletedError: () => false,
  deletionApi: { getDeletionStatus: jest.fn(async () => ({ data: mockState.deletion })), cancelDeletion: jest.fn() },
}));

const said = (n: Part | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(said).join(''));
const by = (all: Placed[], id: string) => all.find((l) => l.part.props.testID === id) as Placed;
const end = (l: Placed) => l.y + l.height;
const answered = (status: number, data: object = { request_id: '3f2b8c1e-0000' }) => ({ isAxiosError: true, message: 'no', response: { status, data } });
const REFUSED: Array<[string, unknown]> = [
  ['none', null],
  ['no signal', { isAxiosError: true, message: 'Network Error' }],
  ['429', answered(429)],
  ['401 session', answered(401, { message: 'Invalid or expired token' })],
  ['401 other', answered(401, {})],
  ['403', answered(403)],
  ['409', answered(409)],
  ['500 ref', answered(500)],
  ['500 no ref', answered(500, {})],
];
const TEXTS = [0.85, 1, 1.15, 1.3, 1.35, 1.5, 1.64, 1.8, 1.95, 2, 2.35, 2.76, 3.12];

it('feet', async () => {
  const lines: string[] = [];
  let cases = 0; const bad: string[] = [];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const ask = Alert.alert as jest.Mock;
  for (const tabs of [true, false]) for (const phone of PHONES) for (const text of TEXTS) for (const day of ['2027-09-28T12:00:00Z']) {
    mockState.tabs = tabs; mockState.deletion = { state: 'confirmed', grace_days: 14, purge_after: day, cancellable: true };
    const ui = await open(<DeleteAccountScreen navigation={mockNavigation as never} />, phone, text);
    for (const [why, refusal] of REFUSED) {
      if (refusal) {
        (deletionApi.cancelDeletion as jest.Mock).mockRejectedValue(refusal);
        ask.mockClear();
        await act(async () => { fireEvent.press(ui.getByTestId('keep-account-button')); });
        await act(async () => { await ask.mock.calls[0][2]?.[1].onPress?.(); });
      }
      // the offline band: 9 + 9 and its lines of 18 at 130 percent at most (iPhone: the inset is the band's, the area starts under it)
      for (const band of why === 'no signal' || why === 'none' ? [0, 1] : [0]) {
        const [w, h, top, bottom] = phone;
        const lost = band ? top + 18 + 3 * 18 * Math.min(1.3, text) : 0; // the area starts under the band; its own top inset is then 0
        const edge = h - (tabs ? 64 + bottom : 0);
        const tree = sides(ui.toJSON() as unknown as Part);
        const all = onPhone([tree], { width: w, height: edge - (band ? lost - top : 0), fontScale: text });
        const low = edge - (band ? lost - top : 0);
        cases += 1;
        const keep = by(all, 'keep-account-button'); const out = by(all, 'sign-out-button'); const foot = by(all, 'delete-account-footer'); const area = by(all, 'delete-account-scroll'); const date = by(all, 'deletion-date');
        const answer = all.find((l) => l.part.type === 'Text' && l.part.props.accessibilityLiveRegion === 'assertive');
        const holder = all.find((l, i) => /ScrollView$/.test(l.part.type) && i > all.indexOf(foot));
        const at = `${w}x${h}${tabs ? '' : ' no tabs'}${band ? ' band' : ''} ${Math.round(text * 100)} ${why}`;
        const over: string[] = [];
        if (end(keep) > low + 0.4) over.push(`keep ends ${Math.round(end(keep))} of ${Math.round(low)}`);
        if (end(out) > low + 0.4) over.push(`sign out ends ${Math.round(end(out))} of ${Math.round(low)}`);
        if (keep.height < 44 || out.height < 44) over.push('small button');
        if (refusal && !answer) over.push('no answer');
        if (answer && holder) { const line = 22 * text; if (answer.y < foot.y - 0.4 || answer.y + line > end(holder) + 0.4 || end(holder) > keep.y + 0.4) over.push(`first line not whole: ${Math.round(answer.y)}+${Math.round(line)} in ${Math.round(holder.y)}-${Math.round(end(holder))}`); }
        if (answer && !holder) over.push('answer not in a scroll');
        if (area.height < 44) over.push(`page left ${Math.round(area.height)}`);
        if (end(date) > foot.y + 0.4) over.push(`date ends ${Math.round(end(date))} foot ${Math.round(foot.y)}`);
        lines.push(`${at} | edge ${Math.round(low)} | page ${Math.round(area.height)} | answer ${holder ? Math.round(holder.height) : '-'} of ${answer ? Math.round(answer.height + 24) : '-'} | keep ${Math.round(keep.y)}-${Math.round(end(keep))} | out ${Math.round(end(out))} | date ${Math.round(date.y)}-${Math.round(end(date))} ${over.length ? `BAD ${over.join('; ')}` : ''}`);
        if (over.length) bad.push(`${at}: ${over.join('; ')}`);
      }
    }
    await ui.unmount();
  }
  fs.writeFileSync('scratch-ls/feet.txt', lines.join('\n'));
  fs.writeFileSync('scratch-ls/feet-bad.txt', `${cases} cases, ${bad.length} bad\n${bad.join('\n')}`);
}, 1500000);
