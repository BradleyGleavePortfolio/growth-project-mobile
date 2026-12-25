/**
 * UNPAID-CHOICE-M, points 16 and 17: the content page of a plan that closed on day 10. The server leaves the pieces out and
 * says why; the page says it in the place of "No content listed". The phone hides nothing itself and keeps no closed list.
 */
import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';

const mockGet = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn() } }));
let mockFront: () => void;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { purchaseId: 'p1', packageName: 'Strength Coaching' } }),
  useFocusEffect: (back: () => void) => { mockFront = back; jest.requireActual('react').useEffect(() => { back(); }, [back]); },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import DeliverablesScreen from '../screens/client/DeliverablesScreen';
import { clientPaymentsApi } from '../api/clientPaymentsApi';

const DROP = {
  id: 'd1', asset_type: 'pdf', asset_id: 'a1', asset_revision_id: null, cadence_kind: 'immediate', display_title: 'Week one', display_caption: null,
  fire_at: null, fired_at: '2026-12-01T10:00:00.000Z', status: 'fired', materialised_ref: null,
};
const page = async () => { const v = await render(<DeliverablesScreen />); await waitFor(() => expect(v.queryByTestId('deliverables-skeleton')).toBeNull()); return v; };

it('point 16: the reader hands closed_unpaid on when it is true, and adds nothing to any other answer', async () => {
  mockGet.mockResolvedValue({ data: { drops: [], closed_unpaid: true } });
  expect(await clientPaymentsApi.getPurchaseDrops('p1')).toEqual({ ok: true, data: [], closed_unpaid: true });
  for (const data of [{ drops: [] }, { drops: [], closed_unpaid: false }, { drops: [], closed_unpaid: 'true' }, [], null]) {
    mockGet.mockResolvedValue({ data });
    expect(await clientPaymentsApi.getPurchaseDrops('p1')).toStrictEqual({ ok: true, data: [] });
  }
});

it('point 16: a closed plan says that it is closed for now and how its content comes back', async () => {
  mockGet.mockResolvedValue({ data: { drops: [], closed_unpaid: true } });
  const v = await page();
  expect(v.getByText('Closed for now')).toBeTruthy();
  expect(v.getByText('The content is back when the plan is paid.')).toBeTruthy();
  expect(v.queryByText(/No content/)).toBeNull();
});

it('point 16: an older server, or a plan without content: as today', async () => {
  mockGet.mockResolvedValue({ data: { drops: [] } });
  const v = await page();
  expect(v.getByText('No content listed')).toBeTruthy();
  expect(v.getByText('No content is listed for this purchase.')).toBeTruthy();
});

it('point 17: the phone keeps nothing: open, then closed, then paid, the page is what the server says now', async () => {
  mockGet.mockResolvedValue({ data: { drops: [DROP] } });
  const v = await page();
  expect(v.getByText('Week one')).toBeTruthy();
  mockGet.mockResolvedValue({ data: { drops: [], closed_unpaid: true } });
  await act(async () => { mockFront(); });
  await waitFor(() => expect(v.getByText('Closed for now')).toBeTruthy());
  expect(v.queryByText('Week one')).toBeNull();
  mockGet.mockResolvedValue({ data: { drops: [DROP] } });
  await act(async () => { mockFront(); });
  await waitFor(() => expect(v.getByText('Week one')).toBeTruthy());
  expect(v.queryByText('Closed for now')).toBeNull();
});
