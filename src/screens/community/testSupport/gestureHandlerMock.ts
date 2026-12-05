/**
 * COACH-LAYOUT-DRAG-M: react-native-gesture-handler under jest, as the chart tests stub it (tgpCharts.test.tsx,
 * ProgressChartCard.test.tsx): the detector draws its child, the root view is a plain View, and each Pan keeps its
 * callbacks under its test id (withTestId), so a test drives a drag by calling them. Use it from a test file:
 * jest.mock('react-native-gesture-handler', () => require('<path>/testSupport/gestureHandlerMock')).
 */
import React from 'react';
import { View, type ViewProps } from 'react-native';

type Callback = (...args: never[]) => void;
/** A Pan's callbacks and its last enabled(), by test id. */
export const pans = new Map<string, { [name: string]: Callback | boolean | undefined; enabled?: boolean }>();

function pan() {
  const kept: { [name: string]: Callback | boolean | undefined } = {};
  const keep = (name: string) => (fn: Callback) => { kept[name] = fn; return gesture; };
  const same = () => gesture;
  const gesture = {
    runOnJS: same, minDistance: same, activeOffsetY: same, shouldCancelWhenOutside: same,
    enabled: (on: boolean) => { kept.enabled = on; return gesture; },
    withTestId: (id: string) => { pans.set(id, kept); return gesture; },
    onBegin: keep('begin'), onStart: keep('start'), onUpdate: keep('update'), onEnd: keep('end'), onFinalize: keep('finalize'),
  };
  return gesture;
}

export const Gesture = { Pan: pan };
export const GestureDetector = ({ children }: { children: React.ReactNode }) => children;
export const GestureHandlerRootView = (props: ViewProps) => React.createElement(View, props);
