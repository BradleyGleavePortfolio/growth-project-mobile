/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 */
import React from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { useLast30Days } from '../../../../hooks/useLast30Days';

const Show = () => { const { span } = useLast30Days(undefined); return <Text testID="s">{`${span.from} ${span.to}`}</Text>; };
it.each([
  ['the second 1:30 of 1 Nov 2026', Date.UTC(2026, 10, 1, 6, 30)],
  ['the first 1:30 of 1 Nov 2026', Date.UTC(2026, 10, 1, 5, 30)],
  ['2:30 of 1 Nov 2026', Date.UTC(2026, 10, 1, 7, 30)],
  ['3:30 of 8 Mar 2026', Date.UTC(2026, 2, 8, 7, 30)],
])('DST %s', async (name, now) => {
  jest.spyOn(Date, 'now').mockReturnValue(now);
  await render(<Show />);
  const [from, to] = String(screen.getByTestId('s').props.children).split(' ');
  process.stdout.write(`LOSEE DST ${name}: now ${new Date(now).toISOString()} asks ${from} to ${to} holds now: ${Date.parse(to) > now}\n`);
  jest.restoreAllMocks();
});
