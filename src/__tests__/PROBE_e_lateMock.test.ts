import { QueryClient } from '@tanstack/react-query';
const client = new QueryClient();
const save = jest.fn(() => new Promise((r) => setTimeout(r, 10)));
it('e', async () => { const sent = save(); expect(client).toBeTruthy(); await sent; });
