import { QueryClient } from '@tanstack/react-query';
const client = new QueryClient();
const settle = () => new Promise((r) => setTimeout(r, 5));
it('a', async () => { await settle(); expect(client).toBeTruthy(); });
