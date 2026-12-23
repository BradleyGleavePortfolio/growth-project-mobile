/**
 * AUDIT LO round 1 of growth-project-mobile#1165, C1. "Assign to Sam for today" is stored, its answer is lost, the page says
 * that it was not assigned and to try again, and the coach does. The stand-in keeps the server's own rule (withIdempotency in
 * workout-builder.service.ts): the same Idempotency-Key gets the assignment it made, another key makes one more.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClientCopyBar } from '../ClientCopyBar';

const mockServer = { given: new Map<string, { id: string }>(), lose: [] as ('before' | 'answer')[] };
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: {
    post: async (_url: string, _body: unknown, config: { headers: Record<string, string> }) => {
      const lost = mockServer.lose.shift();
      const noAnswer = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
      if (lost === 'before') throw noAnswer();
      const key = config.headers['Idempotency-Key'];
      const made = mockServer.given.get(key) ?? { id: `assignment-${mockServer.given.size + 1}` };
      mockServer.given.set(key, made);
      if (lost === 'answer') throw noAnswer();
      return { data: made };
    },
  },
}));
jest.mock('../../ai-builder/useAiBuilder', () => ({ fireAiHaptic: () => undefined }));

describe('Assign to (first name) for today, tapped again after no answer came', () => {
  it.each([
    ['the request never left', 'before'],
    ['the server had stored it', 'answer'],
  ] as const)('%s: the client has the workout once', async (_, lost) => {
    mockServer.given.clear();
    mockServer.lose = [lost];
    const client = new QueryClient();
    const page = await render(
      <QueryClientProvider client={client}>
        <ClientCopyBar planId="copy-1" clientId="client-1" firstName="Sam" prepare={async () => ({ ok: true })} />
      </QueryClientProvider>,
    );
    const tap = () => act(async () => { await fireEvent.press(page.getByTestId('client-copy-assign')); });
    const said = () => page.getByTestId('client-copy-note').props.children as string;
    await tap();
    expect(said()).toBe('The workout was not assigned to Sam. Check your connection and try again.');
    await tap();
    expect(said()).toBe('Assigned to Sam for today.');
    expect(mockServer.given.size).toBe(1);
    client.clear();
  });
});
