/**
 * PROFILE-PICTURE-M: a picture is kept on the phone under its key. The phone's folder and the store of the pictures are
 * pretend ones that keep what they were given; the mark is the real one.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { act, render, screen, fireEvent } from '@testing-library/react-native';

const mockPhone = { files: new Set<string>(), index: '', asked: [] as string[], status: 200, signal: true, hold: undefined as Promise<void> | undefined };
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///app/Caches/',
  makeDirectoryAsync: async () => undefined,
  readAsStringAsync: async (f: string) => { if (!mockPhone.files.has(f)) throw new Error('none'); return mockPhone.index; },
  writeAsStringAsync: async (f: string, text: string) => { mockPhone.files.add(f); mockPhone.index = text; },
  readDirectoryAsync: async (d: string) => [...mockPhone.files].filter((f) => f.startsWith(d)).map((f) => f.slice(d.length)),
  downloadAsync: async (link: string, to: string) => {
    mockPhone.asked.push(link);
    await mockPhone.hold;
    if (!mockPhone.signal) throw new Error('offline');
    mockPhone.files.add(to);
    return { status: mockPhone.status };
  },
  moveAsync: async ({ from, to }: { from: string; to: string }) => { mockPhone.files.delete(from); mockPhone.files.add(to); },
  deleteAsync: async (f: string) => { [...mockPhone.files].filter((k) => k.startsWith(f)).forEach((k) => mockPhone.files.delete(k)); },
}));

import MonogramBadge from '../../components/community/coach/MonogramBadge';
import DmCoachCard from '../../components/community/DmCoachCard';
import DmRow from '../../components/community/DmRow';
import { askAgain, clearPictures, openPictures, pictureName } from '../profilePictures';
import { authEvents } from '../../utils/authEvents';

const link = (key: string, sign: string) => `https://store.example.org/object/sign/pictures/${key}.jpg?token=${sign}`;
const settle = () => act(async () => { for (let i = 0; i < 10; i += 1) await new Promise((r) => { setTimeout(r, 0); }); });
const Face = ({ url }: { url?: string | null }) => (
  <MonogramBadge name="Ana Reyes" avatarUrl={url} tile={{ width: 40, height: 40, borderRadius: 12 }} testID="face">
    <View testID="initials"><Text>AR</Text></View>
  </MonogramBadge>
);
const signedIn = () => openPictures('client-1', async () => ({}));

beforeEach(async () => {
  await clearPictures();
  Object.assign(mockPhone, { files: new Set(), index: '', asked: [], status: 200, signal: true, hold: undefined });
});

it('draws the initials until the picture is on the phone, then the picture in their shape', async () => {
  signedIn();
  let arrive = () => {};
  mockPhone.hold = new Promise<void>((r) => { arrive = () => r(); });
  await render(<Face url={link('a1', 'one')} />);
  expect(screen.getByTestId('initials')).toBeTruthy();
  arrive();
  await settle();
  expect(screen.queryByTestId('initials')).toBeNull();
  const face = screen.getByTestId('face', { includeHiddenElements: true });
  expect(face.props.source.uri).toMatch(/^file:\/\/\/app\/Caches\/ProfilePictures\//);
  expect(face).toHaveStyle({ width: 40, height: 40, borderRadius: 12 });
  // Beside a name that is read out the picture says nothing, and never "image".
  expect(face.props).toMatchObject({ accessible: false, importantForAccessibility: 'no-hide-descendants' });
  expect(face.props.accessibilityRole).toBeUndefined();
});

it('a new link to the same picture loads nothing and never goes back to the initials', async () => {
  signedIn();
  const view = await render(<Face url={link('a1', 'one')} />);
  await settle();
  const before = screen.getByTestId('face', { includeHiddenElements: true }).props.source.uri;
  await view.rerender(<Face url={link('a1', 'two')} />);
  expect(screen.getByTestId('face', { includeHiddenElements: true }).props.source.uri).toBe(before);
  await settle();
  expect(mockPhone.asked).toHaveLength(1);
});

it.each([['no link', null], ['a field an older server does not send', undefined], ['a link that is not secure', 'http://store.example.org/a.jpg']])(
  'keeps the initials and asks for nothing with %s', async (_what, url) => {
    await render(<Face url={url} />);
    await settle();
    expect(screen.getByTestId('initials')).toBeTruthy();
    expect(mockPhone.asked).toEqual([]);
  });

it('with no signal or a link that ended the initials stand; the next link brings the picture', async () => {
  signedIn();
  mockPhone.status = 400;
  const view = await render(<Face url={link('a1', 'ended')} />);
  await settle();
  expect(screen.getByTestId('initials')).toBeTruthy();
  expect([...mockPhone.files]).toEqual([]);
  mockPhone.status = 200;
  await view.rerender(<Face url={link('a1', 'fresh')} />);
  await settle();
  expect(screen.queryByTestId('initials')).toBeNull();
});

it('a picture taken back by the server is gone at once', async () => {
  signedIn();
  const view = await render(<Face url={link('a1', 'one')} />);
  await settle();
  await view.rerender(<Face url={null} />);
  expect(screen.getByTestId('initials')).toBeTruthy();
});

it('a file that does not open leaves the initials', async () => {
  signedIn();
  await render(<Face url={link('a1', 'one')} />);
  await settle();
  await fireEvent(screen.getByTestId('face', { includeHiddenElements: true }), 'error');
  expect(screen.getByTestId('initials')).toBeTruthy();
});

it('sign-out erases every picture, one still on its way too', async () => {
  signedIn();
  const view = await render(<Face url={link('a1', 'one')} />);
  await settle();
  let arrive = () => {};
  mockPhone.hold = new Promise<void>((r) => { arrive = () => r(); });
  await view.rerender(<Face url={link('b2', 'one')} />);
  await settle();
  await view.unmount();
  await act(async () => { await clearPictures(); });
  arrive();
  await settle();
  expect([...mockPhone.files]).toEqual([]);
});

it.each([['a community row, with its link only', undefined], ["the coach's row on You, with person and link", 'coach-9']])(
  'sign-out with the page still up leaves no picture, and loads none again: %s', async (_what, id) => {
    openPictures('client-1', async () => ({ 'coach-9': link('a1', 'one') }));
    const view = await render(<MonogramBadge personId={id} avatarUrl={link('a1', 'one')} name="Ana"><Text>A</Text></MonogramBadge>);
    await settle();
    expect(mockPhone.asked).toHaveLength(1);
    await act(async () => { authEvents.emit('logout'); });
    await settle();
    expect([...mockPhone.files]).toEqual([]);
    expect(mockPhone.asked).toHaveLength(1);
    await act(async () => openPictures('client-2', async () => ({}))); // the next one signs in
    await settle();
    expect(mockPhone.asked).toHaveLength(2);
    await view.unmount();
  });

it('two people never share a file', () => {
  expect(pictureName(link('x/a1', 's'))).not.toBe(pictureName(link('y/a1', 's')));
});

describe('by person', () => {
  const ask = jest.fn<Promise<Record<string, string>>, [string[]]>();
  const Page = ({ ids }: { ids: string[] }) => <>{ids.map((id) => <MonogramBadge key={id} personId={id} name={id} testID={id}><Text>{`initials ${id}`}</Text></MonogramBadge>)}</>;
  const shown = (id: string) => screen.queryByTestId(id, { includeHiddenElements: true })?.props.source.uri as string | undefined;
  /** The app was closed and is opened again: the folder stays, what was in memory does not. */
  const again = async () => { const { files, index } = mockPhone; const kept = new Set(files); await clearPictures(); Object.assign(mockPhone, { files: kept, index }); };
  beforeEach(() => { ask.mockReset().mockResolvedValue({ ana: link('a1', 'one') }); });
  afterEach(() => { jest.restoreAllMocks(); });

  it('asks once for a whole list; who is not in the answer keeps the initials', async () => {
    openPictures('coach-1', ask);
    await render(<Page ids={['ana', 'ben', 'ana2']} />);
    await act(async () => { await new Promise((r) => { setTimeout(r, 80); }); });
    await settle();
    expect(ask.mock.calls).toEqual([[['ana', 'ben', 'ana2']]]);
    expect(shown('ana')).toMatch(/a1\.jpg$/);
    expect(screen.getByText('initials ben')).toBeTruthy();
  });

  it('asks an older server once, until the app is opened anew', async () => {
    ask.mockRejectedValue(Object.assign(new Error('none'), { status: 404 }));
    const wait = () => act(async () => { await new Promise((r) => { setTimeout(r, 80); }); });
    openPictures('coach-1', ask);
    const view = await render(<Page ids={['ana']} />);
    await wait();
    await view.rerender(<Page ids={['ana', 'ben']} />);
    await wait();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(screen.getByText('initials ana')).toBeTruthy();
    await act(async () => askAgain());
    await wait();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('forgets the picture, and its file, when the person is no longer in the answer; no answer forgets nothing', async () => {
    openPictures('coach-1', ask);
    await render(<Page ids={['ana']} />);
    const wait = async () => { await act(async () => { await new Promise((r) => { setTimeout(r, 80); }); }); await settle(); };
    await wait();
    ask.mockRejectedValue(new Error('offline'));
    await act(async () => askAgain([], true));
    await wait();
    expect(shown('ana')).toBeTruthy();
    ask.mockResolvedValue({});
    await act(async () => askAgain([], true));
    await wait();
    expect(ask).toHaveBeenCalledTimes(3);
    expect(screen.getByText('initials ana')).toBeTruthy();
    expect([...mockPhone.files].filter((f) => f.endsWith('.jpg'))).toEqual([]);
  });

  it('a person who is blocked loses the picture at once', async () => {
    openPictures('coach-1', ask);
    await render(<Page ids={['ana']} />);
    await act(async () => { await new Promise((r) => { setTimeout(r, 80); }); });
    await settle();
    await act(async () => askAgain(['ana']));
    expect(screen.getByText('initials ana')).toBeTruthy();
  });

  it('opens with the kept pictures and no signal, for the same account only', async () => {
    openPictures('coach-1', ask);
    const view = await render(<Page ids={['ana']} />);
    await act(async () => { await new Promise((r) => { setTimeout(r, 80); }); });
    await settle();
    await view.unmount();
    expect(mockPhone.index).not.toContain('token');
    await again();
    mockPhone.signal = false;
    ask.mockRejectedValue(new Error('offline'));
    openPictures('coach-1', ask);
    const next = await render(<Page ids={['ana']} />);
    await settle();
    expect(shown('ana')).toMatch(/a1\.jpg$/);
    await next.unmount();
    await again();
    openPictures('coach-2', ask);
    await render(<Page ids={['ana']} />);
    await settle();
    expect(screen.getByText('initials ana')).toBeTruthy();
  });

  it('"Active now" keeps its ring beside a picture, on the coach\'s card and on a row', async () => {
    openPictures('client-1', ask);
    const now = new Date().toISOString();
    const thread = { thread_id: 't', workspace_id: 'w', other_user_id: 'ana', created_at: now, last_message_at: now };
    await render(<><DmCoachCard coachId="ana" name="Ana" letter="A" lastMessageAt={now} onPress={() => undefined} /><DmRow thread={thread} participantLabel="Ana" initials="A" coachFirst onPress={() => undefined} testID="row" /></>);
    await act(async () => { await new Promise((r) => { setTimeout(r, 80); }); });
    await settle();
    expect(screen.queryByText('A')).toBeNull();
    expect(screen.getByTestId('dm-coach-card-ring')).toBeTruthy();
    expect(screen.getByTestId('ring-row')).toBeTruthy();
  });
});
