/** Review seat LS, round 1, growth-project-mobile#1183: what the last sheet says while an iPhone slides it away. */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

// React Native's own Modal: on an iPhone it keeps its page drawn until the phone says that the sheet is gone.
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
import PushConfirmModal from '../payments/contents/PushConfirmModal';

const noop = () => undefined;
const at = (over: object) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
    <Text>page</Text>
    <PushConfirmModal visible contentTitle="Strength foundations" audienceCount={12} audienceLabel="active clients" buyerNotify onChangeBuyerNotify={noop} fireAt={new Date(2099, 0, 5)} onChangeFireAt={noop} onConfirm={noop} onCancel={noop} {...over} />
  </SafeAreaProvider>
);
it('the sheet that slides away does not say that nobody matches', async () => {
  const view = await render(at({}));
  expect(view.getByText(/to 12 active clients/)).toBeTruthy();
  // What the page passes after Cancel and after a good send (resetPushState).
  await act(async () => { await view.rerender(at({ visible: false, contentTitle: '', audienceCount: 0, fireAt: null })); });
  expect(view.queryByText(/No clients match yet/)).toBeNull();
});

// An iPhone shows no second sheet while the first one is still sliding away (RenewalHome.tsx, CoachlessHomeSlot.tsx say so
// in this app, and wait for it): the last sheet may be asked for only when the question is gone.
jest.mock('../../../services/api', () => {
  const verb = (method: string) => async (url: string) => ({ data: /preview$/.test(url) ? { count: 12 } : /contents$/.test(url) && method === 'get' ? { contents: [{ id: 'r1', package_id: 'pkg1', asset_type: 'pdf', asset_id: 'a', display_order: 0, cadence_kind: 'immediate', cadence_payload: {}, display_title: 'House rules', display_caption: null, updated_at: 'b' }] } : {} });
  return { __esModule: true, coachApi: {}, default: { get: verb('get'), post: verb('post'), patch: verb('patch'), delete: verb('delete') } };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, StatusBarBand: () => null, useStatusBarBand: () => undefined }));
import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';
it('the last sheet is asked for only when the question has slid away', async () => {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: jest.fn(() => () => undefined) };
  const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
    <QueryClientProvider client={new QueryClient()}><CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Strength' } } as never} /></QueryClientProvider></SafeAreaProvider>);
  await fireEvent.press(view.getByTestId('content-row-push-r1'));
  await fireEvent.press(view.getByTestId('push-prompt-existing'));
  await act(async () => undefined);
  // The phone has not said yet that the question is gone: React Native still draws it.
  expect(view.queryByTestId('push-prompt-panel')).toBeTruthy();
  expect(view.queryByTestId('push-confirm-modal')).toBeNull();
});
