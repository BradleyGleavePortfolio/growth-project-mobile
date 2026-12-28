import { QueryClient } from '@tanstack/react-query';
const client = new QueryClient();
beforeEach(() => { jest.useFakeTimers({ now: new Date('2026-12-28'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance', 'hrtime'] }); });
const settle = () => new Promise((r) => setTimeout(r, 5));
it('b', async () => { await settle(); expect(client).toBeTruthy(); });
