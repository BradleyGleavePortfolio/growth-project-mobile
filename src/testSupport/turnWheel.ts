import { fireEvent } from '@testing-library/react-native';

/** A finger turns a wheel of the questions until it rests at `y`: what a phone says of it, in its order. */
export async function turnWheel(scroll: Parameters<typeof fireEvent>[0], y: number) {
  await fireEvent(scroll, 'scrollBeginDrag', { nativeEvent: { contentOffset: { x: 0, y: 0 } } });
  await fireEvent(scroll, 'scrollEndDrag', { nativeEvent: { contentOffset: { x: 0, y: y / 2 }, velocity: { x: 0, y: 1.8 } } });
  await fireEvent(scroll, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 0, y } } });
}
