import { QueryClient } from '@tanstack/react-query';
const client = new QueryClient();
function wait(ms: number) { return new Promise((r) => setTimeout(r, ms)); }
it('c', async () => { await wait(5); expect(client).toBeTruthy(); });
