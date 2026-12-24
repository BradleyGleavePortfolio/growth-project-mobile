/** Review seat LS, round 1, growth-project-mobile#1183: what the last sheet says while an iPhone slides it away. */
import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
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
