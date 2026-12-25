import React, { useState } from 'react';
import { AccessibilityInfo, Pressable, Text, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: object) => require('react').createElement(require('react-native').View, props) }));
import { HapticService } from '../../haptics/haptics.service';
import { PhonePicker } from '../PhonePicker';

it.each([false, true])('two times of one row share one place under it (key given: %s): each opening ticks once', async (keyed) => {
  const tick = jest.spyOn(HapticService, 'selection').mockResolvedValue();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const Row = () => {
    const [open, setOpen] = useState<'From' | 'To' | null>(null);
    return (
      <View>
        {(['From', 'To'] as const).map((w) => <Pressable key={w} onPress={() => setOpen(open === w ? null : w)}><Text>{w}</Text></Pressable>)}
        {open ? <PhonePicker key={keyed ? open : undefined} mode="time" value={new Date(2000, 0, 1, open === 'From' ? 9 : 17)} onPicked={() => undefined} onClose={() => setOpen(null)} testID="p" /> : null}
      </View>
    );
  };
  const r = await render(<Row />);
  await fireEvent.press(r.getByText('From'));
  await fireEvent.press(r.getByText('To'));
  await act(async () => undefined);
  expect([r.getByTestId('p').props.value.getHours(), tick.mock.calls.length]).toEqual([17, 2]);
  jest.restoreAllMocks();
});
