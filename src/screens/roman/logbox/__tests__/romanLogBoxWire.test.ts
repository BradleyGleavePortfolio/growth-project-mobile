/**
 * ROMAN-LOGS-M: what the chat asks for and what it reads, at the wire. The boxes in boxes.json were made by the server's own
 * code (growth-project-backend, src/copilot/log-box.ts) from its own food list.
 */
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(async () => ({ data: {} })), delete: jest.fn() } }));
jest.mock('../../../../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => 'test-token') } }));
import api from '../../../../services/api';
import { listMessages, sendMessage } from '../../../../api/romanApi';
import { dismissLogBox, logBoxOf } from '../../../../api/romanLogBox';
import boxes from './boxes.json';

const { eggs } = boxes;
const wire = (more: object = {}) => ({ id: 'm-box', role: 'roman', content: eggs.say, interrupted: false, createdAt: '2027-01-02T16:10:00.000Z', ...more });
const getMock = api.get as jest.Mock;
const answer = (messages: object[]) => getMock.mockResolvedValue({ data: { messages, nextCursor: null } });
const realFetch = global.fetch;
const fetchMock = jest.fn();
const done = (more: object) => fetchMock.mockResolvedValue({
  ok: true, status: 200, headers: { get: () => null }, text: async () => `data: ${JSON.stringify({ type: 'done', text: eggs.say, messageId: 'm-box', interrupted: false, ...more })}\n\n`,
});
beforeEach(() => { jest.clearAllMocks(); global.fetch = fetchMock as unknown as typeof fetch; });
afterAll(() => { global.fetch = realFetch; });
const headersOf = (n = 0) => fetchMock.mock.calls[n][1].headers as Record<string, string>;

it('the chat asks with 5, "Your path" keeps 1, and nobody else asks', async () => {
  done({});
  await sendMessage('s1', 'Two eggs', { logBox: true });
  await sendMessage('s1', 'Two eggs', { copilot: true });
  await sendMessage('s1', 'Two eggs');
  expect([0, 1, 2].map((n) => headersOf(n)['x-roman-copilot'])).toEqual(['5', '1', undefined]);
  answer([]);
  await listMessages('s1', { limit: 30, logBox: true });
  await listMessages('s1', { limit: 30 });
  expect(getMock.mock.calls.map(([, c]) => c.headers?.['x-roman-copilot'])).toEqual(['5', undefined]);
  expect(getMock.mock.calls[0][1].params).toEqual({ limit: 30 });
});

it('reads the box of an answer and of a stored message', async () => {
  done({ copilot: { box: eggs.box } });
  const reply = await sendMessage('s1', 'Two eggs', { logBox: true });
  expect(reply.logBox?.lines.map((l) => [l.asked, l.food?.label, l.food?.kcal, l.amount_said])).toEqual([
    ['eggs', '2 large', 143, true], ['toast', '1 slice', 78, false], ['butter', '1 tablespoon', 100, false],
  ]);
  answer([wire({ copilot: { box: eggs.box } })]);
  const [message] = (await listMessages('s1', { logBox: true })).messages;
  expect(message.logBox?.id).toBe('m-box');
  expect(message.content).toBe(eggs.say);
});

it('the server of today sends no box: the message is exactly what it was', async () => {
  done({});
  expect(await sendMessage('s1', 'Hello', { logBox: true })).toEqual({ text: eggs.say, messageId: 'm-box', interrupted: false });
  answer([wire()]);
  expect((await listMessages('s1', { logBox: true })).messages).toEqual([
    { id: 'm-box', role: 'assistant', content: eggs.say, interrupted: false, createdAt: '2027-01-02T16:10:00.000Z' },
  ]);
});

it('a box that cannot be drawn whole is no box, and the words still show', async () => {
  const [first, ...rest] = eggs.box.lines;
  const bad = [
    { ...eggs.box, kind: 'water' }, { ...eggs.box, lines: [] }, { ...eggs.box, state: 'later' }, 'box', null,
    { ...eggs.box, lines: [{ ...first, food: { ...first.food, save: null } }, ...rest] }, // ready, with nothing to save
  ];
  expect(bad.map((box) => logBoxOf({ box }, 1))).toEqual(bad.map(() => undefined));
  answer([wire({ copilot: { box: { ...eggs.box, kind: 'water' } } })]);
  const [message] = (await listMessages('s1', { logBox: true })).messages;
  expect([message.content, message.logBox]).toEqual([eggs.say, undefined]);
});

it('a reply with safety actions never has a box, whatever the server sends', async () => {
  const marked = { safety_actions: ['call_911'], copilot: { box: eggs.box } };
  done(marked);
  expect((await sendMessage('s1', 'x', { logBox: true })).logBox).toBeUndefined();
  answer([wire(marked)]);
  expect((await listMessages('s1', { logBox: true })).messages[0].logBox).toBeUndefined();
});

it('Not now names the box, Remove the lines', async () => {
  await dismissLogBox('m-box');
  await dismissLogBox('m-box', [2]);
  expect((api.post as jest.Mock).mock.calls).toEqual([['/client/copilot/boxes/m-box/dismiss', {}], ['/client/copilot/boxes/m-box/dismiss', { lines: [2] }]]);
});
