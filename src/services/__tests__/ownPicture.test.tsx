/**
 * PROFILE-PICTURE-M: the own picture, from the mark to the server and back. Pretended: the phone's library and files, the
 * server (in the contract's shapes) and who is signed in. The page, the store and the words are the real ones.
 */
import React from 'react';
import { Alert, Text, View } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AxiosError, AxiosHeaders } from 'axios';

const LINK = 'https://store.example.org/object/sign/pictures/face1.jpg?token=one';
const own = (picture: { url: string | null } | null, show = false) => ({ picture, expires_at: '2027-01-02T10:00:00Z', show_in_community: show, can_add: true });
const mockServer = {
  get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn(), patch: jest.fn(),
};
const mockPhone = { files: new Set<string>(), uploaded: [] as string[], size: 90_000 };
let mockMe: { id: string } | null = { id: 'me' };
jest.mock('../api', () => ({ __esModule: true, get default() { return mockServer; } }));
jest.mock('../../lib/userCache', () => ({ readUserCacheSync: () => mockMe }));
const mockPick = jest.fn();
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: (o: unknown) => mockPick(o) }));
const mockSteps: string[] = [];
let mockNever = false;
jest.mock('expo-image-manipulator', () => {
  const ref = (width: number, height: number) => ({ width, height, release: () => undefined, saveAsync: async () => { mockPhone.files.add('file:///tmp/anew.jpg'); return { uri: 'file:///tmp/anew.jpg' }; } });
  return {
    SaveFormat: { JPEG: 'jpeg' },
    ImageManipulator: { manipulate: () => { let size = [3000, 2000]; const work = {
      renderAsync: async () => (mockNever ? new Promise(() => undefined) : ref(size[0], size[1])), release: () => undefined,
      crop: (c: { width: number; height: number }) => { mockSteps.push('crop'); size = [c.width, c.height]; return work; },
      resize: (r: { width?: number; height?: number }) => { mockSteps.push('resize'); const side = (r.width ?? r.height)!; size = [side, side]; return work; },
    }; return work; } },
  };
});
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///app/Caches/', documentDirectory: 'file:///app/Documents/',
  FileSystemUploadType: { BINARY_CONTENT: 0 },
  makeDirectoryAsync: async () => undefined, readDirectoryAsync: async () => [],
  readAsStringAsync: async () => { throw new Error('none'); }, writeAsStringAsync: async () => undefined,
  getInfoAsync: async (f: string) => ({ exists: mockPhone.files.has(f), size: mockPhone.size }),
  downloadAsync: async (_l: string, to: string) => { mockPhone.files.add(to); return { status: 200 }; },
  uploadAsync: async (_l: string, f: string) => { mockPhone.uploaded.push(f); return { status: 200 }; },
  moveAsync: async ({ from, to }: { from: string; to: string }) => { mockPhone.files.delete(from); mockPhone.files.add(to); },
  deleteAsync: async (f: string) => { mockPhone.files.delete(f); },
}));

import { OWN_PICTURE_COPY, OwnMark, OwnPictureSwitch, OwnPictureWords } from '../../components/profile/OwnPicture';
import { authEvents } from '../../utils/authEvents';
import { clearPictures, openPictures } from '../profilePictures';

const fails = (status: number, code?: string) => new AxiosError('no', code, undefined, undefined, status ? { status, data: { code }, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } } : undefined);
const settle = () => act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => { setTimeout(r, 0); }); });
const Page = ({ who = 'client' as 'client' | 'coach' }) => (
  <>
    <OwnMark id="me" name="Ana Reyes" tile={{ width: 64, height: 64 }}><View><Text>A</Text></View></OwnMark>
    <OwnPictureWords who={who} />
    {who === 'client' ? <OwnPictureSwitch /> : null}
  </>
);
/** What the server answers about people: this one's picture, unless the test says otherwise. */
const mockPeople = jest.fn<Promise<Record<string, string>>, [string[]]>();
const open = async (who?: 'client' | 'coach') => {
  openPictures('me', mockPeople);
  const view = await render(<Page who={who} />);
  await settle();
  return view;
};

beforeEach(async () => {
  authEvents.emit('logout');
  await clearPictures();
  mockMe = { id: 'me' };
  mockSteps.length = 0;
  Object.assign(mockPhone, { files: new Set(['file:///picked.heic']), uploaded: [] });
  Object.values(mockServer).forEach((m) => m.mockReset());
  mockPick.mockReset().mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///picked.heic' }] });
  mockPeople.mockReset().mockResolvedValue({ me: LINK });
  mockServer.get.mockResolvedValue({ data: own(null) });
  mockServer.post.mockResolvedValue({ data: { upload_url: 'https://store.example.org/up', key: 'k1', expires_at: '' } });
  mockServer.put.mockResolvedValue({ data: own({ url: LINK }) });
});

it.each([
  ['an older server', () => { mockServer.get.mockRejectedValue(fails(404)); mockPeople.mockRejectedValue(Object.assign(new Error('none'), { status: 404 })); }],
  ['a server that cannot check pictures', () => mockServer.get.mockResolvedValue({ data: { ...own(null), can_add: false } })],
  ['no answer', () => mockServer.get.mockRejectedValue(fails(0))],
])('%s: the initials as they were, and no door', async (_what, answers) => {
  answers();
  await open();
  expect(screen.getByText('A')).toBeTruthy();
  expect(screen.queryByText('Add a picture')).toBeNull();
  expect(screen.queryByText('Only your coaches see it.')).toBeNull();
});

it('adds a picture: a square written anew, uploaded, checked, then it stands with Change, Remove and the switch off', async () => {
  let answer = (_: unknown) => {};
  mockServer.put.mockReturnValue(new Promise((r) => { answer = r; }));
  await open();
  expect(screen.queryByText('Show it in the community')).toBeNull();
  expect(screen.getByText('Only your coaches see it.')).toBeTruthy();
  expect(screen.getByText('An automatic safety check by OpenAI looks at it before it is saved.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Add a picture'));
  await settle();
  expect(mockPick).toHaveBeenCalledWith(expect.objectContaining({ allowsEditing: true, aspect: [1, 1], exif: false }));
  expect(screen.getByText('Checking your picture')).toBeTruthy();
  expect(mockSteps).toEqual(['crop', 'resize']);
  expect(mockPhone.uploaded).toEqual(['file:///tmp/anew.jpg']); // never the phone's own file, which may hold a place
  expect(mockServer.post).toHaveBeenCalledWith('/me/profile-picture/upload-url', { mime: 'image/jpeg', size_bytes: 90_000 });
  expect(mockServer.put).toHaveBeenCalledWith('/me/profile-picture', { key: 'k1' }, expect.anything());
  answer({ data: own({ url: LINK }) });
  await settle();
  expect(screen.getByText('Change')).toBeTruthy();
  expect(screen.getByText('Remove')).toBeTruthy();
  expect(screen.queryByText('A')).toBeNull();
  expect(screen.getByRole('switch').props.accessibilityState ?? { checked: screen.getByRole('switch').props.value }).toMatchObject({ checked: false });
  expect(mockPhone.files.has('file:///tmp/anew.jpg')).toBe(false);
  expect(mockPhone.files.has('file:///picked.heic')).toBe(false);
});

it.each([
  ['the check said no', 422, 'PHOTO_NOT_ALLOWED', OWN_PICTURE_COPY.refused],
  ['the check did not answer', 503, 'PHOTO_CHECK_UNAVAILABLE', OWN_PICTURE_COPY.noAnswer],
  ['not a picture it takes', 422, 'profile.picture.not_jpeg', OWN_PICTURE_COPY.unusable],
  ['a key that is used', 422, 'profile.picture.key_used', OWN_PICTURE_COPY.notSaved],
])('%s: says so, and the one before stays', async (_what, status, code, words) => {
  mockServer.get.mockResolvedValue({ data: own({ url: LINK }) });
  mockServer.put.mockRejectedValue(fails(status, code));
  await open();
  await fireEvent.press(screen.getByText('Change'));
  await settle();
  expect(screen.getByTestId('own-picture-trouble')).toHaveTextContent(words);
  expect(screen.queryByText('A')).toBeNull();
  expect(mockServer.put).toHaveBeenCalledTimes(1);
});

it('a phone that never finishes the picture: it ends by itself, says so, and the mark of before stays', async () => {
  mockServer.get.mockResolvedValue({ data: own(null) });
  await open();
  jest.useFakeTimers();
  try {
    mockNever = true;
    await fireEvent.press(screen.getByText('Add a picture'));
    await act(() => jest.advanceTimersByTimeAsync(29_000));
    expect(screen.getByText('Checking your picture')).toBeTruthy();
    await act(() => jest.advanceTimersByTimeAsync(1_000));
    expect(screen.queryByText('Checking your picture')).toBeNull();
    expect(screen.getByTestId('own-picture-trouble')).toHaveTextContent(OWN_PICTURE_COPY.notSaved);
    expect(screen.getByText('Add a picture')).toBeTruthy();
    expect([mockPhone.files.has('file:///picked.heic'), mockServer.post.mock.calls.length]).toEqual([false, 0]);
  } finally {
    mockNever = false;
    jest.useRealTimers();
  }
});

it('what went wrong is gone when the page opens again', async () => {
  mockServer.put.mockRejectedValue(fails(422, 'PHOTO_NOT_ALLOWED'));
  const view = await open();
  await fireEvent.press(screen.getByText('Add a picture'));
  await settle();
  expect(screen.getByTestId('own-picture-trouble')).toBeTruthy();
  await view.unmount();
  await open();
  expect(screen.getByText('Add a picture')).toBeTruthy();
  expect(screen.queryByTestId('own-picture-trouble')).toBeNull();
});

it('a lost answer asks once more with the same key', async () => {
  mockServer.put.mockRejectedValueOnce(fails(0)).mockResolvedValue({ data: own({ url: LINK }) });
  await open();
  await fireEvent.press(screen.getByText('Add a picture'));
  await settle();
  expect(mockServer.put.mock.calls.map((c) => c[1])).toEqual([{ key: 'k1' }, { key: 'k1' }]);
  expect(screen.getByText('Change')).toBeTruthy();
});

it('a picture not chosen changes nothing', async () => {
  mockPick.mockResolvedValue({ canceled: true, assets: null });
  await open();
  await fireEvent.press(screen.getByText('Add a picture'));
  await settle();
  expect(mockServer.post).not.toHaveBeenCalled();
  expect(screen.getByText('Add a picture')).toBeTruthy();
});

it('the switch goes back when it was not saved', async () => {
  mockServer.get.mockResolvedValue({ data: own({ url: LINK }) });
  mockServer.patch.mockResolvedValueOnce({ data: own({ url: LINK }, true) }).mockRejectedValueOnce(fails(500));
  await open();
  await fireEvent(screen.getByRole('switch'), 'valueChange', true);
  await settle();
  expect(mockServer.patch).toHaveBeenCalledWith('/me/profile-picture', { show_in_community: true });
  expect(screen.getByText('Your coaches and your community see it.')).toBeTruthy();
  await fireEvent(screen.getByRole('switch'), 'valueChange', false);
  await settle();
  expect(screen.getByText('Your coaches and your community see it.')).toBeTruthy();
});

it('a lost answer to the switch: the own picture is read again, and the page says what the server holds', async () => {
  mockServer.get.mockResolvedValueOnce({ data: own({ url: LINK }) }).mockResolvedValue({ data: own({ url: LINK }, true) });
  mockServer.patch.mockRejectedValue(fails(0));
  await open();
  await fireEvent(screen.getByRole('switch'), 'valueChange', true);
  await settle();
  expect(screen.getByText('Your coaches and your community see it.')).toBeTruthy();
  expect(screen.queryByTestId('own-picture-trouble')).toBeNull();
  // Not heard by the server either: back to what it holds, and the page says that it did not work.
  mockServer.get.mockResolvedValue({ data: own({ url: LINK }, true) });
  await fireEvent(screen.getByRole('switch'), 'valueChange', false);
  await settle();
  expect(screen.getByText('Your coaches and your community see it.')).toBeTruthy();
  expect(screen.getByTestId('own-picture-trouble')).toBeTruthy();
});

it('one opening of the page reads the own picture once, the next opening once more', async () => {
  const view = await open();
  expect(mockServer.get).toHaveBeenCalledTimes(1);
  await view.unmount();
  await open();
  expect(mockServer.get).toHaveBeenCalledTimes(2);
});

it('removes it after one question', async () => {
  mockServer.get.mockResolvedValue({ data: own({ url: LINK }) });
  mockServer.delete.mockResolvedValue({ data: own(null) });
  const asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await open();
  await fireEvent.press(screen.getByText('Remove'));
  expect(mockServer.delete).not.toHaveBeenCalled();
  await act(async () => { asked.mock.calls[0][2]!.find((b) => b.style === 'destructive')!.onPress!(); });
  await settle();
  expect(screen.getByText('Add a picture')).toBeTruthy();
  expect(screen.getByText('A')).toBeTruthy();
});

it('a coach is told who sees it and has no switch', async () => {
  mockServer.get.mockResolvedValue({ data: own({ url: LINK }) });
  await open('coach');
  expect(screen.getByText('Your clients see it, and so does anyone who opens your invite link.')).toBeTruthy();
  expect(screen.queryByRole('switch')).toBeNull();
});

it('a sign-out while it is on its way saves nothing', async () => {
  let linkComes = (_: unknown) => {};
  mockServer.post.mockReturnValue(new Promise((r) => { linkComes = r; }));
  await open();
  await fireEvent.press(screen.getByText('Add a picture'));
  await settle();
  mockMe = null;
  await act(async () => { authEvents.emit('logout'); });
  linkComes({ data: { upload_url: 'https://store.example.org/up', key: 'k1' } });
  await settle();
  expect(mockPhone.uploaded).toEqual([]);
  expect(mockServer.put).not.toHaveBeenCalled();
  expect(mockPhone.files.has('file:///tmp/anew.jpg')).toBe(false);
});
