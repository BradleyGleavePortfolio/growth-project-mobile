/**
 * LO round 2 on PACKAGE-CONTENT-M, a C: an upload begun in the PDF list that the coach left for another kind still chooses
 * when the coach is back at PDF, in the same opening of the form. The guard names opening and kind, and both are the same
 * again. The cure is one line in changeKind: setOpening((n) => n + 1). The form itself; only the coach's files, the upload
 * and the file picker are stand-ins.
 */
import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), warningTap: jest.fn(), successTap: jest.fn() }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('../services/api', () => ({ __esModule: true, coachApi: {}, default: { get: jest.fn(async () => ({ data: [] })) } }));
let mockUploaded: (id: string) => void = () => undefined;
jest.mock('../api/coachMediaApi', () => ({
  ...jest.requireActual('../api/coachMediaApi'),
  coachMediaApi: {
    list: jest.fn(async (kind: string) => ({ data: { media: [{ id: 'pdf-1', kind, title: 'House rules', status: 'ready' }] } })),
    upload: jest.fn(() => new Promise<string>((done) => { mockUploaded = done; })),
  },
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///a.pdf', name: 'Late.pdf' }] })) }));

import ContentAttachForm from '../screens/coach/payments/contents/ContentAttachForm';

afterEach(cleanup);

async function startAndLeave() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const onSubmitAttach = jest.fn();
  const page = await render(
    <QueryClientProvider client={client}>
      <ContentAttachForm visible content={null} onCancel={jest.fn()} onSubmitAttach={onSubmitAttach} onSubmitPatch={jest.fn()} />
    </QueryClientProvider>,
  );
  await fireEvent.press(page.getByLabelText('PDF'));
  // A large file: it stays under way, so the tap does not wait for what it starts.
  const upload = await page.findByTestId('media-upload-pdf');
  await act(async () => { (upload.props.onClick as (e: unknown) => void)({ stopPropagation: () => undefined }); });
  return { page, client, onSubmitAttach };
}

it('PDF, then Video, then PDF again: the late file does not replace the one the coach picks now', async () => {
  const { page, client, onSubmitAttach } = await startAndLeave();
  await fireEvent.press(page.getByLabelText('Video'));
  await fireEvent.press(page.getByLabelText('PDF'));
  await fireEvent.press(await page.findByText('House rules'));
  await act(async () => { mockUploaded('late-pdf'); });
  await fireEvent.press(page.getByTestId('content-attach-submit'));
  expect(onSubmitAttach).toHaveBeenCalledWith(expect.objectContaining({ asset_type: 'pdf', asset_id: 'pdf-1', display_title: 'House rules' }));
  client.clear();
});

it('a list that is still on the page takes its upload', async () => {
  const { page, client, onSubmitAttach } = await startAndLeave();
  await act(async () => { mockUploaded('new-pdf'); });
  await fireEvent.press(page.getByTestId('content-attach-submit'));
  expect(onSubmitAttach).toHaveBeenCalledWith(expect.objectContaining({ asset_type: 'pdf', asset_id: 'new-pdf', display_title: 'Late' }));
  client.clear();
});
