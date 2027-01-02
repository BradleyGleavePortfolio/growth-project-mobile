/** INBOX-LOOK (WALK-SMALL S5): the client's number of new messages stays inside its 18 pt dot with the largest letters. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';

jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));

import UnreadBadge from '../UnreadBadge';

it.each([8, 140])('%i: a line of the grown number is never higher than the dot', async (n) => {
  const view = await render(<UnreadBadge count={n} testID="dot" />);
  const text = view.getByText(n > 99 ? '99+' : String(n));
  const dot = StyleSheet.flatten(view.getByTestId('dot').props.style) as { height: number };
  const line = (StyleSheet.flatten(text.props.style) as { lineHeight: number }).lineHeight;
  expect(line * (text.props.maxFontSizeMultiplier ?? 2)).toBeLessThanOrEqual(dot.height);
});
