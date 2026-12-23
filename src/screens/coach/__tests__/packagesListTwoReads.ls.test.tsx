/**
 * LS round 1 on PACKAGE-CONTENT-M part j, a C. When Packages opens it reads the list twice at once: its own read and the
 * one of the focus. When one of the two is lost on a weak signal, the good answer of the other is enough: the coach sees
 * the packages (as on main), not "could not be reached" with nothing under it.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn() }));
const mockList = jest.fn();
jest.mock('../../../api/packagesApi', () => ({ coachPackagesApi: { list: () => mockList() } }));

import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';

const pack = { id: 'p1', title: 'Twelve weeks', status: 'active', priceCents: 14900, currency: 'usd', billingInterval: 'monthly', intervalCount: 1, subscriberCount: 2, monthlyRevenueCents: 29800 };

it('the first read answers with packages and the second is lost: the packages are on the page', async () => {
  let answer: () => void = () => undefined;
  let lose: () => void = () => undefined;
  mockList
    .mockReturnValueOnce(new Promise((done) => { answer = () => done({ data: [pack] }); }))
    .mockReturnValueOnce(new Promise((_done, fail) => { lose = () => fail(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })); }));
  let focus: () => void = () => undefined;
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: (_e: string, cb: () => void) => { focus = cb; return () => undefined; } };
  const page = await render(<CoachPackagesListScreen navigation={navigation as never} />);
  await act(async () => { focus(); });
  await act(async () => { answer(); });
  await act(async () => { lose(); });
  expect(page.getByText('Twelve weeks')).toBeTruthy();
});
