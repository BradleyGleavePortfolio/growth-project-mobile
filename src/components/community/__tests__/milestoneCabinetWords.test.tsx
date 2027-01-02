/** PHONE-LOOKS-3-M: the line of an empty list of milestones has no long dash (the house rule for dashes). */
import React from 'react';
import { render } from '@testing-library/react-native';
import MilestoneCabinet from '../MilestoneCabinet';

jest.mock('../../../hooks/useApi', () => ({ useMilestones: () => ({ data: [], isLoading: false }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

it('two plain sentences', async () => {
  const view = await render(<MilestoneCabinet />);
  expect(view.getByText('Keep training. Milestones will appear here.')).toBeTruthy();
});
