/**
 * STORE-CAPTURE-M: the Home dial's ring on the web, where the App Store frames are taken. react-native-svg's web step
 * turns `origin` into a `transform-origin` attribute, which React refuses with a console error, and the capture
 * fails a frame on any console error (scripts/capture-screenshots-web.js). Here the props HomeDial gives its Circle go
 * through that same web step and through react-dom, and the native drawing keeps the matrix it had.
 */
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import HomeDial from '../HomeDial';

const mockCircles: Record<string, unknown>[] = [];
jest.mock('react-native-svg', () => {
  const actual = jest.requireActual('react-native-svg');
  const R = jest.requireActual<typeof import('react')>('react');
  const Circle = (props: Record<string, unknown>) => {
    mockCircles.push(props);
    return R.createElement(actual.Circle, props);
  };
  return { ...actual, __esModule: true, default: actual.default, Circle };
});
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn() } }));

/* eslint-disable @typescript-eslint/no-var-requires -- neither the library's web step nor react-dom/server has types here */
const { prepare } = require('react-native-svg/lib/commonjs/web/utils/prepare') as {
  prepare: (self: object, props: Record<string, unknown>) => Record<string, unknown>;
};
const { renderToStaticMarkup } = require('react-dom/server') as { renderToStaticMarkup: (el: React.ReactElement) => string };
/* eslint-enable @typescript-eslint/no-var-requires */

async function ringProps(): Promise<Record<string, unknown>> {
  mockCircles.length = 0;
  await render(<HomeDial label="Calories" view={{ value: '930', unit: 'kcal left', sub: '', progress: 0.5 }}
    onPress={jest.fn()} accessibilityLabel="Calories" testID="dial" />);
  const ring = mockCircles.find((c) => c.testID === 'dial-fill');
  if (!ring) throw new Error('HomeDial drew no filled ring');
  return ring;
}

describe('HomeDial ring', () => {
  it('reaches the web as one SVG transform, with no attribute React refuses', async () => {
    const { ref: _ref, testID: _testID, ...web } = prepare({ elementRef: { current: null } }, await ringProps());
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const html = renderToStaticMarkup(React.createElement('circle', web));
    const errors = errorSpy.mock.calls.map((args) => args.join(' '));
    errorSpy.mockRestore();
    expect(errors).toEqual([]);
    expect(web).not.toHaveProperty('transform-origin');
    expect(html).toContain('transform="rotate(-90 46 46)"');
  });

  it('still starts at 12 o\'clock on the phone: a quarter turn back about the centre of the 92 pt ring', async () => {
    await ringProps();
    const { matrix } = screen.getByTestId('dial-fill').props as { matrix: number[] };
    // x' = y, y' = 92 - x: the matrix the ring always had.
    [0, -1, 1, 0, 0, 92].forEach((n, i) => expect(matrix[i]).toBeCloseTo(n, 6));
  });
});
