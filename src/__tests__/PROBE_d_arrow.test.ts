import { QueryClient } from '@tanstack/react-query';
const client = new QueryClient();
const settle = () => new Promise<void>((r) => setTimeout(() => r(), 5));
it('d', async () => { await settle(); expect(client).toBeTruthy(); });
