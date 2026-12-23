/**
 * Review LO round 1 on PACKAGE-CONTENT-M, B1. Every day plan starts without a meal (DayPlanBuilderScreen makes it with
 * slots: []), and "Assign to a client" stays shut until it has one. "Add content" of a package is a second way to a
 * client: a day plan without a meal must not go out there either. How it is held back is left open: not in the list, or
 * refused on the page.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), warningTap: jest.fn(), successTap: jest.fn() }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }),
}));
jest.mock('../services/api', () => ({
  __esModule: true,
  coachApi: {},
  default: {
    get: jest.fn(async () => ({
      data: [
        { id: 'plan-1', name: 'Training day', notes: null, slots: [{ id: 's1' }, { id: 's2' }] },
        { id: 'plan-2', name: 'Travel day', notes: null, slots: [] },
      ],
    })),
  },
}));

import ContentAttachForm from '../screens/coach/payments/contents/ContentAttachForm';

it('a day plan without a meal does not go out with a package', async () => {
  const onSubmitAttach = jest.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const page = await render(
    <QueryClientProvider client={client}>
      <ContentAttachForm visible content={null} onCancel={jest.fn()} onSubmitAttach={onSubmitAttach} onSubmitPatch={jest.fn()} />
    </QueryClientProvider>,
  );
  await fireEvent.press(page.getByLabelText('Meal plan'));
  await waitFor(() => expect(page.getByLabelText('Training day, 2 meals')).toBeTruthy());
  const empty = page.queryByLabelText(/^Travel day/);
  if (empty) await fireEvent.press(empty);
  await fireEvent.press(page.getByTestId('content-attach-submit'));
  expect(onSubmitAttach.mock.calls.map(([body]) => body)).toEqual([]);

  // The plan with meals still goes out.
  await fireEvent.press(page.getByLabelText('Training day, 2 meals'));
  await fireEvent.press(page.getByTestId('content-attach-submit'));
  expect(onSubmitAttach.mock.calls.map(([body]) => body.asset_id)).toEqual(['plan-1']);
  client.clear();
});
