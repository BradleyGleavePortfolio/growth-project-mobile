/**
 * DM-PARITY-KIT-PROPS-M (owner 203-D67, #ALM-E56): the space chat's send path reads its chat id as a chat key, so the
 * four 1:1 chats can share it (one-to-one/chatTransports.ts). A key with no prefix is a space and goes the space's way,
 * exactly as before; `dm:` and `cc:` keys go to the transport their chat registered, with the chat id alone; a 1:1 key
 * whose transport is not registered is never sent to a space route. Real outbox, photo queue, account binding and
 * session fence; only the wire, the device cache, the picker and the file system are stood in (as SCM4PhotoSend and
 * spaceChatOutbox.account have them). Made-up ids, files and links only.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';

const mockLibrary = jest.fn();
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...a: unknown[]) => mockLibrary(...a),
  UIImagePickerPreferredAssetRepresentationMode: { Automatic: 'automatic', Compatible: 'compatible', Current: 'current' },
}));
const mockInfo = jest.fn();
const mockUpload = jest.fn();
jest.mock('expo-file-system/legacy', () => ({
  FileSystemUploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
  getInfoAsync: (...a: unknown[]) => mockInfo(...a),
  deleteAsync: jest.fn(async () => undefined),
  uploadAsync: (...a: unknown[]) => mockUpload(...a),
}));
const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { post: (...a: unknown[]) => mockPost(...a), get: jest.fn(async () => ({ data: {} })), delete: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../../storage/mmkv', () => ({
  cacheStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] },
  prefsStorage: { getString: () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] },
}));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: jest.fn(() => jest.fn()), fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })) },
}));
jest.mock('../../../../store/clientStore', () => ({ useClientStore: { getState: () => ({ selectedDate: '2026-12-03' }) } }));
jest.mock('../../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'me-1' }) }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../../lib/analytics', () => ({ track: jest.fn() }));

import { authEvents } from '../../../../utils/authEvents';
import { setSpaceOutboxOnline, spaceOutbox, startSpaceOutbox, useSpaceOutbox } from '../spaceChatOutbox';
import { pickSpacePhoto, spacePhotoBusy } from '../spaceChatPhotos';
import { registerChatTransport, type ChatTransport } from '../one-to-one/chatTransports';

const FILE = 'file:///cache/ImagePicker/made-up-photo.jpg';
const SIZE = 2_000_000;
const settle = () => act(async () => { for (let i = 0; i < 15; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const fail = (status: number, data: Record<string, unknown>) =>
  Object.assign(new Error(`HTTP ${status}`), { status, isAxiosError: true, response: { status, data } });
const store = () => (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;
const publisher = expect.objectContaining({ binding: expect.anything(), session: expect.any(Number) });
const spaceSends = () => mockPost.mock.calls.filter(([u]) => /^\/community\/cohorts\/[^/]+\/(messages|images\/upload-url)$/.test(String(u)));

const transport = () => ({
  send: jest.fn(async (_chatId: string, _body: string) => ({ id: 'srv-text' })),
  onRefused: jest.fn(),
  reread: jest.fn(),
  issueUploadLink: jest.fn(async () => ({ url: 'https://storage.example.test/up/made-up.jpg?token=made-up', key: 'made-up/k1.jpg', expiresAt: Date.now() + 600_000 })),
  createPhoto: jest.fn(async () => ({ id: 'srv-photo' })),
}) satisfies ChatTransport;
let offs: (() => void)[] = [];
const register = <T extends ChatTransport>(prefix: 'dm' | 'cc', t: T): T => { offs.push(registerChatTransport(prefix, t)); return t; };

let alert: jest.SpyInstance;
beforeEach(() => {
  authEvents.emit('logout');
  jest.clearAllMocks();
  store().set('supabase_token', 'tok-me-1');
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockPost.mockImplementation(async (url: string) => ({
    status: 201,
    data: { message: { id: 'srv-space', cohort_id: String(url).split('/')[3], sender_user_id: 'me-1', body: 'x', kind: 'text', created_at: '2026-12-03T03:00:00Z' } },
  }));
  mockUpload.mockResolvedValue({ status: 200, headers: {}, body: '' });
  startSpaceOutbox('me-1');
  setSpaceOutboxOnline(true);
});
afterEach(async () => {
  offs.forEach((off) => off());
  offs = [];
  await act(async () => { authEvents.emit('logout'); });
  alert.mockRestore();
});

describe('DM-PARITY KIT-PROPS: the text outbox routes by chat key', () => {
  it('a dm: and a cc: key go to their own transports with the chat id; a space key still posts to the space route', async () => {
    const dm = register('dm', transport());
    const cc = register('cc', transport());
    spaceOutbox.add('dm:t-1', 'hello from a DM');
    spaceOutbox.add('cc:t-2', 'hello coach');
    spaceOutbox.add('c-a', 'hello space');
    await settle();
    expect(dm.send).toHaveBeenCalledTimes(1);
    expect(dm.send).toHaveBeenCalledWith('t-1', 'hello from a DM', expect.any(String), undefined, publisher);
    expect(cc.send).toHaveBeenCalledTimes(1);
    expect(cc.send).toHaveBeenCalledWith('t-2', 'hello coach', expect.any(String), undefined, publisher);
    expect(spaceSends().map(([u, b]) => [u, b])).toEqual([['/community/cohorts/c-a/messages', { body: 'hello space' }]]);
    expect(dm.reread).toHaveBeenCalledWith('dm:t-1');
    expect(cc.reread).toHaveBeenCalledWith('cc:t-2');
  });

  it('a 1:1 key with no transport is never sent the space way: it waits, and goes once its transport registers', async () => {
    spaceOutbox.add('dm:t-9', 'held until the DM is ready');
    await settle();
    expect(mockPost).not.toHaveBeenCalled();
    const held = await renderHook(() => useSpaceOutbox('dm:t-9'));
    expect(held.result.current.map((r) => r.state)).toEqual(['waiting']);
    const dm = register('dm', transport());
    await settle();
    expect(dm.send).toHaveBeenCalledWith('t-9', 'held until the DM is ready', expect.any(String), undefined, publisher);
    expect(mockPost).not.toHaveBeenCalled();
    await held.unmount();
  });

  it('onRefused hears the chat key with the refusal code and message, and so does the chat\'s transport', async () => {
    const dm = register('dm', transport());
    dm.send.mockRejectedValueOnce(fail(403, { code: 'community.dm.closed', message: 'This conversation is closed.' }));
    mockPost.mockRejectedValueOnce(fail(404, { code: 'community.cohort.not_found', message: 'Space not found' }));
    const heard: unknown[][] = [];
    offs.push(spaceOutbox.onRefused((...a: unknown[]) => { heard.push(a); }));
    spaceOutbox.add('dm:t-1', 'are you there');
    await settle();
    spaceOutbox.add('c-gone', 'anyone');
    await settle();
    const dmRefusal = { status: 403, code: 'community.dm.closed', message: 'This conversation is closed.' };
    expect(heard).toEqual([
      ['dm:t-1', dmRefusal],
      ['c-gone', expect.objectContaining({ status: 404, code: 'community.cohort.not_found' })],
    ]);
    expect(dm.onRefused).toHaveBeenCalledWith('dm:t-1', dmRefusal);
  });
});

/** One library pick of a made-up JPEG into chat `key`, the grid held until `release` when asked. */
function pickInto(key: string, held = false) {
  let release: (v: unknown) => void = () => undefined;
  mockLibrary.mockImplementationOnce(() => (held
    ? new Promise((resolve) => { release = resolve; })
    : Promise.resolve({ canceled: false, assets: [{ uri: FILE, width: 1200, height: 900, mimeType: 'image/jpeg' }] })));
  mockInfo.mockResolvedValueOnce({ exists: true, size: SIZE, uri: FILE, isDirectory: false, modificationTime: 1 });
  const done = pickSpacePhoto(key, 'me-1', true);
  return { done, release: (v: unknown = { canceled: true, assets: null }) => release(v) };
}

describe('DM-PARITY KIT-PROPS: photos route by chat key', () => {
  it('a 1:1 photo asks its own transport for the link and the message, by chat id, and its chat reads again', async () => {
    const dm = register('dm', transport());
    await act(async () => { await pickInto('dm:t-1').done; });
    await settle();
    expect(dm.issueUploadLink).toHaveBeenCalledWith('t-1', SIZE, publisher);
    expect(dm.createPhoto).toHaveBeenCalledWith('t-1', { key: 'made-up/k1.jpg', width: 1200, height: 900 }, expect.any(String), publisher);
    expect(dm.reread).toHaveBeenCalledWith('dm:t-1');
    expect(spaceSends()).toEqual([]);
  });

  it('a 1:1 pick and a space pick never block each other; a second tap in the same chat still starts nothing', async () => {
    register('dm', transport());
    const dmPick = pickInto('dm:t-1', true);
    await settle();
    expect(spacePhotoBusy('dm:t-1')).toBe(true);
    expect(spacePhotoBusy()).toBe(false);
    const spacePick = pickInto('c-a', true);
    await settle();
    expect(mockLibrary).toHaveBeenCalledTimes(2);
    expect(spacePhotoBusy()).toBe(true);
    await act(async () => { await pickSpacePhoto('dm:t-1', 'me-1', true); });
    await act(async () => { await pickSpacePhoto('c-b', 'me-1', true); });
    expect(mockLibrary).toHaveBeenCalledTimes(2);
    dmPick.release();
    spacePick.release();
    await act(async () => { await Promise.all([dmPick.done, spacePick.done]); });
    expect(spacePhotoBusy('dm:t-1')).toBe(false);
    expect(spacePhotoBusy()).toBe(false);
  });
});
