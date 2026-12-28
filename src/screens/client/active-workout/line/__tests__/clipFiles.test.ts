/**
 * LINE-CLIPS-M: the clips of a workout as files on the phone. The phone's folder is a list in memory here, and the downloads
 * wait until a test lets them through. Only with KEEP_CLIPS on; as it is built now nothing is written.
 */
import { authEvents } from '../../../../../utils/authEvents';
import * as clipFiles from '../clipFiles';

interface Kept { size: number; lastModified: number }
interface Download { url: string; to: string; done: (size?: number) => void; fail: (message: string) => void }
const mockDisk = new Map<string, Kept>();
const mockDownloads: Download[] = [];
let mockWrites = 0;
jest.mock('expo-file-system', () => {
  const join = (parts: Array<string | { uri: string }>) => parts.map((one) => (typeof one === 'string' ? one : one.uri)).join('/').replace(/([^:/])\/+/g, '$1/');
  class MockFile {
    uri: string;
    constructor(...parts: Array<string | { uri: string }>) { this.uri = join(parts); }
    get exists() { return mockDisk.has(this.uri); }
    get size() { return mockDisk.get(this.uri)?.size ?? 0; }
    get lastModified() { return mockDisk.get(this.uri)?.lastModified ?? null; }
    delete() { if (!mockDisk.delete(this.uri)) throw new Error('no such file'); }
    rename(name: string) {
      const to = this.uri.replace(/[^/]+$/, name);
      if (mockDisk.has(to)) throw new Error('the name is taken'); // as on an iPhone
      mockDisk.set(to, mockDisk.get(this.uri)!);
      mockDisk.delete(this.uri);
      this.uri = to;
    }
    static downloadFileAsync(url: string, to: MockFile) {
      mockWrites += 1;
      return new Promise((resolve, reject) => {
        mockDownloads.push({
          url, to: to.uri,
          done: (size = 3_000_000) => { mockDisk.set(to.uri, { size, lastModified: Date.now() }); resolve(to); },
          // Android leaves what came before the line broke.
          fail: (message) => { mockDisk.set(to.uri, { size: 1000, lastModified: Date.now() }); reject(new Error(message)); },
        });
      });
    }
  }
  class MockDirectory {
    uri: string;
    constructor(...parts: Array<string | { uri: string }>) { this.uri = join(parts); }
    get exists() { return [...mockDisk.keys()].some((name) => name.startsWith(`${this.uri}/`)); }
    create() { mockWrites += 1; }
    delete() { [...mockDisk.keys()].filter((name) => name.startsWith(`${this.uri}/`)).forEach((name) => mockDisk.delete(name)); }
    list() { return [...mockDisk.keys()].filter((name) => name.startsWith(`${this.uri}/`)).map((name) => new MockFile(name)); }
  }
  return { File: MockFile, Directory: MockDirectory, Paths: { cache: { uri: 'file:///cache' } } };
});

const at = (id: string) => `file:///cache/exercise-clips/${id}.mp4`;
const DAY = 24 * 60 * 60_000;
const link = jest.fn(async (id: string, again: boolean): Promise<string | null> => `https://files.example/${id}.mp4?token=${again ? 2 : 1}`);
const settle = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
const keep = async (...ids: string[]) => { clipFiles.keepClips(ids, link); await settle(); };

beforeEach(() => {
  mockDisk.clear();
  mockDownloads.length = 0;
  mockWrites = 0;
  link.mockClear();
  clipFiles.clipsKept(true);
});

it('as it is built now nothing is written to the phone and nothing is looked for there', async () => {
  expect(clipFiles.KEEP_CLIPS).toBe(false);
  clipFiles.clipsKept(clipFiles.KEEP_CLIPS);
  mockDisk.set(at('legs-027'), { size: 1, lastModified: Date.now() });
  await keep('seed:legs-027', 'seed:mob-009');
  expect([mockWrites, mockDownloads.length, link.mock.calls.length]).toEqual([0, 0, 0]);
  expect(clipFiles.keptClip('seed:legs-027')).toBeNull();
});

it('two at a time, the first exercise first, each once', async () => {
  await keep('seed:a-1', 'seed:a-2', 'seed:a-1', 'seed:a-3');
  expect(mockDownloads.map((one) => one.url)).toEqual(['https://files.example/seed:a-1.mp4?token=1', 'https://files.example/seed:a-2.mp4?token=1']);
  mockDownloads[1].done();
  await settle();
  expect(mockDownloads).toHaveLength(3);
  expect(mockDownloads[2].url).toContain('a-3');
  mockDownloads[0].done();
  mockDownloads[2].done();
  await settle();
  expect([...mockDisk.keys()].sort()).toEqual([at('a-1'), at('a-2'), at('a-3')]);
  await keep('seed:a-1', 'seed:a-2', 'seed:a-3');
  expect(mockDownloads).toHaveLength(3);
});

it('half a file is never played, and does not stay', async () => {
  await keep('seed:a-1');
  expect(mockDownloads[0].to).toMatch(/exercise-clips\/a-1[^/]*\.part$/);
  mockDisk.set(mockDownloads[0].to, { size: 1000, lastModified: Date.now() });
  expect(clipFiles.keptClip('seed:a-1')).toBeNull();
  mockDownloads[0].fail('The network connection was lost.');
  await settle();
  expect(clipFiles.keptClip('seed:a-1')).toBeNull();
  expect(mockDisk.size).toBe(0);
  expect(link).toHaveBeenCalledTimes(1);
  // An empty answer is no clip either; the next workout tries again.
  await keep('seed:a-1');
  mockDownloads[1].done(0);
  await settle();
  expect(mockDisk.size).toBe(0);
  await keep('seed:a-1');
  mockDownloads[2].done();
  await settle();
  expect(clipFiles.keptClip('seed:a-1')).toBe(at('a-1'));
});

it.each(['response has status 403', 'response has status: 400'])('a refused link (%s) is read again once', async (refused) => {
  await keep('seed:a-1');
  mockDownloads[0].fail(refused);
  await settle();
  expect(mockDownloads[1].url).toContain('token=2');
  mockDownloads[1].done();
  await settle();
  expect(clipFiles.keptClip('seed:a-1')).toBe(at('a-1'));

  await keep('seed:a-2');
  mockDownloads[2].fail(refused);
  await settle();
  mockDownloads[3].fail(refused);
  await settle();
  expect(mockDownloads).toHaveLength(4);
  expect(clipFiles.keptClip('seed:a-2')).toBeNull();
});

it('over 300 MB the oldest files go', async () => {
  const MB = 1024 * 1024;
  mockDisk.set(at('old-1'), { size: 100 * MB, lastModified: Date.now() - 3 * DAY });
  mockDisk.set(at('old-3'), { size: 100 * MB, lastModified: Date.now() - 1 * DAY });
  mockDisk.set(at('old-2'), { size: 98 * MB, lastModified: Date.now() - 2 * DAY });
  await keep('seed:a-1');
  mockDownloads[0].done(4 * MB);
  await settle();
  expect([...mockDisk.keys()].sort()).toEqual([at('a-1'), at('old-2'), at('old-3')]);
});

it('a file of over 30 days plays on, and is fetched again', async () => {
  mockDisk.set(at('a-1'), { size: 5, lastModified: Date.now() - 31 * DAY });
  mockDisk.set(at('a-2'), { size: 5, lastModified: Date.now() - 29 * DAY });
  await keep('seed:a-1', 'seed:a-2');
  expect(mockDownloads).toHaveLength(1);
  expect(clipFiles.keptClip('seed:a-1')).toBe(at('a-1'));
  mockDownloads[0].done(7);
  await settle();
  expect(mockDisk.get(at('a-1'))?.size).toBe(7);
});

it('an exercise that lost its clip loses the old file too', async () => {
  mockDisk.set(at('a-1'), { size: 5, lastModified: Date.now() - 31 * DAY });
  link.mockResolvedValueOnce(null);
  await keep('seed:a-1');
  expect(mockDownloads).toHaveLength(0);
  expect(clipFiles.keptClip('seed:a-1')).toBeNull();
});

it('signing out empties the folder, and nothing that was on its way comes after it', async () => {
  mockDisk.set(at('old-1'), { size: 5, lastModified: Date.now() });
  await keep('seed:a-1', 'seed:a-2', 'seed:a-3');
  authEvents.emit('logout');
  expect(mockDisk.size).toBe(0);
  mockDownloads[0].done();
  mockDownloads[1].done();
  await settle();
  expect(mockDisk.size).toBe(0);
  expect(mockDownloads).toHaveLength(2);
  // The next client's workout begins anew.
  await keep('seed:a-1');
  mockDownloads[2].done();
  await settle();
  expect(clipFiles.keptClip('seed:a-1')).toBe(at('a-1'));
});

it('a phone that does not let go of the folder does not hold up a sign out', () => {
  mockDisk.set(at('a-1'), { size: 5, lastModified: Date.now() });
  const held = jest.spyOn(mockDisk, 'keys').mockImplementation(() => { throw new Error('busy'); });
  expect(() => authEvents.emit('logout')).not.toThrow();
  held.mockRestore();
});
