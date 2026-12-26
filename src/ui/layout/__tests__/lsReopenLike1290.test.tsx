/** The sheet in a Modal that stays drawn as an iPhone does: closed while it moves, opened again before it is gone, opened after it is gone. */
import React from 'react';
import { ScrollView } from 'react-native';
import { act, render } from '@testing-library/react-native';
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const R = jest.requireActual('react'); const { View } = jest.requireActual('react-native');
  function Modal({ visible, children, onDismiss }: { visible: boolean; children: unknown; onDismiss?: () => void }) {
    const [drawn, setDrawn] = R.useState(visible);
    R.useEffect(() => { if (visible) setDrawn(true); }, [visible]);
    return visible || drawn ? R.createElement(View, { onDismiss: () => { setDrawn(false); onDismiss?.(); } }, children) : null;
  }
  return { __esModule: true, default: Modal };
});
jest.mock('../../haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), error: jest.fn() } }));
import { StyleCSheet } from '../StyleCPage';

type Host = { type: string; props: Record<string, unknown>; parent: Host | null };
const sheet = (visible: boolean) => <StyleCSheet visible={visible} icon="cart-outline" title="Skip the tips?" body="B" action="Skip tips" link="Keep going" onAction={jest.fn()} onClose={jest.fn()} />;
it('LS6 a Modal that stays drawn as an iPhone does', async () => {
  const to = ScrollView.prototype.scrollTo as jest.Mock;
  to.mockClear();
  const v = await render(sheet(false));
  const seen = () => v.queryByText('Skip the tips?', { includeHiddenElements: true }) as unknown as Host | null;
  const up = (is: (one: Host) => boolean) => { let at = seen()?.parent ?? null; while (at && !is(at)) at = at.parent; return at; };
  const area = () => up((one) => /ScrollView/.test(one.type));
  const frame = () => up((one) => typeof one.props.onDismiss === 'function');
  expect(seen()).toBeNull(); expect(to).not.toHaveBeenCalled();
  await v.rerender(sheet(true));
  const first = area(); expect(first).not.toBeNull(); expect(to).toHaveBeenCalledTimes(1);
  await v.rerender(sheet(false)); // it slides away and is still drawn
  expect(area()).toBe(first); expect(to).toHaveBeenCalledTimes(1);
  await v.rerender(sheet(true)); // opened again before it is gone: the same scroll area goes to its top
  expect(area()).toBe(first); expect(to).toHaveBeenCalledTimes(2); expect(to).toHaveBeenLastCalledWith({ y: 0, animated: false });
  await act(async () => { (frame()!.props.onDismiss as () => void)(); }); // the first closing is told late
  expect(seen()).not.toBeNull();
  await v.rerender(sheet(false)); await v.rerender(sheet(true)); await v.rerender(sheet(false));
  if (frame()) await act(async () => { (frame()!.props.onDismiss as () => void)(); });
  expect(seen()).toBeNull();
  await v.rerender(sheet(true));
  expect(seen()).not.toBeNull(); expect(area()).not.toBe(first);
  expect(to).toHaveBeenLastCalledWith({ y: 0, animated: false }); expect(to).toHaveBeenCalledTimes(4);
  await v.unmount();
});
