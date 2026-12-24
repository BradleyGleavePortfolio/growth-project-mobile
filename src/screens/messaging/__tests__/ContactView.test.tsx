/**
 * Behavior coverage for the ContactView (iMessage-style contact-detail sheet):
 *
 *   - Tapping Block triggers POST /users/:id/block.
 *   - Local state only updates on success.
 *   - When the API throws, local state is NOT updated (no false confirmation).
 *
 * We drive the destructive Alert.alert confirmation by invoking the
 * destructive button handler directly via an Alert.alert spy. This is how
 * the rest of the suite tests destructive Alert flows.
 */
import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import ContactView from '../ContactView';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';

jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: {
      background: '#000',
      surface: '#111',
      border: '#222',
      primary: '#0af',
      primaryDark: '#08c',
      textPrimary: '#fff',
      textSecondary: '#ccc',
      textMuted: '#888',
      textOnPrimary: '#000',
      error: '#f33',
      success: '#3f3',
    },
  }),
  ThemeColors: {},
}));

jest.mock('../../../storage/mmkv', () => {
  const memory = new Map<string, string>();
  return {
    prefsStorage: {
      getString: (k: string) => memory.get(k),
      getStringAsync: async (k: string) => memory.get(k),
      set: async (k: string, v: string | number | boolean) => {
        memory.set(k, String(v));
      },
      delete: async (k: string) => {
        memory.delete(k);
      },
      clearNamespace: async () => {
        memory.clear();
      },
    },
  };
});

const mockBlock = jest.fn();
const mockUnblock = jest.fn();
jest.mock('../../../api/messagesApi', () => ({
  messagesModerationApi: {
    block: (...args: unknown[]) => mockBlock(...args),
    unblock: (...args: unknown[]) => mockUnblock(...args),
  },
}));

jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: {
    heavyImpact: jest.fn(),
    error: jest.fn(),
    selection: jest.fn(),
  },
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'me', email: 'me@example.com' }),
}));

const mockGoBack = jest.fn();
// FR-868: ContactView reaches the app's QueryClient to drop / restore the
// person's coach-inbox rows. A real, empty client stands in for it here.
jest.mock('../../../services/queryClient', () => {
  const { QueryClient } = jest.requireActual('@tanstack/react-query');
  return { queryClient: new QueryClient() };
});

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: mockGoBack, navigate: jest.fn(), isFocused: () => true }),
  useRoute: () => ({
    params: { contactId: 'u1', displayName: 'Alice Smith', role: 'coach' as const },
  }),
}));

beforeEach(async () => {
  mockBlock.mockReset();
  mockUnblock.mockReset();
  mockGoBack.mockReset();
  await useBlockedUsersStore.getState().reset();
});

async function pressDestructive(label: string, action: () => void | Promise<void>) {
  const spy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
    const list = (buttons ?? []) as Array<{ text?: string; onPress?: () => void }>;
    const btn = list.find((b) => b.text === label);
    btn?.onPress?.();
  });
  await action();
  spy.mockRestore();
}

describe('ContactView — block flow', () => {
  it('shows no Mute switch: it saved nothing, and message alerts are muted from Settings > Notifications', async () => {
    const { queryByLabelText, queryByText } = await render(<ContactView />);
    expect(queryByLabelText('Mute conversation')).toBeNull();
    expect(queryByText('Mute Conversation')).toBeNull();
  });

  it('calls POST /users/:id/block and updates local state on success', async () => {
    mockBlock.mockResolvedValueOnce({ ok: true });
    const { getByLabelText } = await render(<ContactView />);
    await waitFor(() =>
      expect(useBlockedUsersStore.getState().hydrated).toBe(true),
    );

    await pressDestructive('Block', async () => {
      await fireEvent.press(getByLabelText('Block user'));
    });

    await waitFor(() => expect(mockBlock).toHaveBeenCalledWith('u1'));
    await waitFor(() =>
      expect(useBlockedUsersStore.getState().isBlocked('u1')).toBe(true),
    );
  });

  it('does NOT update local state when the API throws (no false confirmation)', async () => {
    mockBlock.mockRejectedValueOnce(new Error('500'));
    const { getByLabelText } = await render(<ContactView />);
    await waitFor(() =>
      expect(useBlockedUsersStore.getState().hydrated).toBe(true),
    );

    await pressDestructive('Block', async () => {
      await fireEvent.press(getByLabelText('Block user'));
    });

    await waitFor(() => expect(mockBlock).toHaveBeenCalled());
    expect(useBlockedUsersStore.getState().isBlocked('u1')).toBe(false);
  });

  it('unblock flow: DELETE /users/:id/block + local state cleared only on success', async () => {
    await useBlockedUsersStore.getState().hydrate('me');
    await useBlockedUsersStore.getState().block({
      id: 'u1',
      displayName: 'Alice Smith',
      role: 'coach',
    });
    expect(useBlockedUsersStore.getState().isBlocked('u1')).toBe(true);

    mockUnblock.mockResolvedValueOnce({ ok: true });
    const { getByLabelText } = await render(<ContactView />);
    await waitFor(() => getByLabelText('Unblock user'));

    await pressDestructive('Unblock', async () => {
      await fireEvent.press(getByLabelText('Unblock user'));
    });

    await waitFor(() => expect(mockUnblock).toHaveBeenCalledWith('u1'));
    await waitFor(() =>
      expect(useBlockedUsersStore.getState().isBlocked('u1')).toBe(false),
    );
  });

  it('unblock failure: local state stays blocked when API throws', async () => {
    await useBlockedUsersStore.getState().hydrate('me');
    await useBlockedUsersStore.getState().block({
      id: 'u1',
      displayName: 'Alice Smith',
      role: 'coach',
    });

    mockUnblock.mockRejectedValueOnce(new Error('500'));
    const { getByLabelText } = await render(<ContactView />);
    await waitFor(() => getByLabelText('Unblock user'));

    await pressDestructive('Unblock', async () => {
      await fireEvent.press(getByLabelText('Unblock user'));
    });

    await waitFor(() => expect(mockUnblock).toHaveBeenCalled());
    expect(useBlockedUsersStore.getState().isBlocked('u1')).toBe(true);
  });
});

describe('ContactView — coach inbox follows block and unblock (FR-868)', () => {
  const { queryClient } = jest.requireMock('../../../services/queryClient');
  const { coachCommunityKeys } = jest.requireActual('../../../hooks/useCoachCommunity');
  const row = (id: string, client: string) => ({ id, client_user_id: client });
  const seed = () =>
    queryClient.setQueryData([...coachCommunityKeys.inbox(), 'all'], {
      pages: [{ items: [row('m1', 'u1'), row('m2', 'u2')], next_cursor: null }],
      pageParams: [null],
    });
  const rows = () =>
    (queryClient.getQueryData([...coachCommunityKeys.inbox(), 'all']) as {
      pages: Array<{ items: Array<{ client_user_id: string }> }>;
    }).pages[0].items.map((i) => i.client_user_id);

  it('blocking drops the person from the cached coach inbox at once', async () => {
    seed();
    mockBlock.mockResolvedValueOnce({ ok: true });
    const { getByLabelText } = await render(<ContactView />);
    await waitFor(() => expect(useBlockedUsersStore.getState().hydrated).toBe(true));
    await pressDestructive('Block', async () => {
      await fireEvent.press(getByLabelText('Block user'));
    });
    await waitFor(() => expect(rows()).toEqual(['u2']));
  });

  it('unblocking invalidates the coach community queries so rows come back', async () => {
    const spy = jest.spyOn(queryClient, 'invalidateQueries');
    await useBlockedUsersStore.getState().hydrate('me');
    await useBlockedUsersStore.getState().block({ id: 'u1', displayName: 'Alice Smith', role: 'coach' });
    mockUnblock.mockResolvedValueOnce({ ok: true });
    const { getByLabelText } = await render(<ContactView />);
    await waitFor(() => getByLabelText('Unblock user'));
    await pressDestructive('Unblock', async () => {
      await fireEvent.press(getByLabelText('Unblock user'));
    });
    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith({ queryKey: coachCommunityKeys.all }),
    );
    spy.mockRestore();
  });
});

describe('ContactView — an answer after an account change stays with its account (LS-914 B1)', () => {
  function held<T>() {
    let release!: (value: T) => void;
    const promise = new Promise<T>((resolve) => {
      release = resolve;
    });
    return { promise, release };
  }
  const nextRow = { blockedId: 'u1', displayName: 'Next account name', blockedAt: '2026-10-30T09:00:00.000Z' };
  async function nextAccountSignsIn(reset: boolean, rows: Array<typeof nextRow>) {
    if (reset) await useBlockedUsersStore.getState().reset();
    await useBlockedUsersStore.getState().hydrate('next-account');
    await useBlockedUsersStore.getState().addFromServer(rows, { replace: true });
  }

  it.each([false, true])('a named block answered late never reaches the next account (reset=%s)', async (reset) => {
    const request = held<{ ok: true }>();
    mockBlock.mockImplementationOnce(() => request.promise);
    const { getByLabelText } = await render(<ContactView />);
    await waitFor(() => expect(useBlockedUsersStore.getState().hydrated).toBe(true));
    await pressDestructive('Block', async () => {
      await fireEvent.press(getByLabelText('Block user'));
    });
    await waitFor(() => expect(mockBlock).toHaveBeenCalledWith('u1'));

    await nextAccountSignsIn(reset, []);
    request.release({ ok: true });
    await waitFor(() => expect(getByLabelText('Block user')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 0));

    expect(useBlockedUsersStore.getState().userId).toBe('next-account');
    expect(useBlockedUsersStore.getState().blocked).toEqual([]);
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it.each([false, true])('an unblock answered late never unblocks in the next account (reset=%s)', async (reset) => {
    await useBlockedUsersStore.getState().hydrate('me');
    await useBlockedUsersStore.getState().block({ id: 'u1', displayName: 'Alice Smith', role: 'coach' });
    const request = held<{ ok: true }>();
    mockUnblock.mockImplementationOnce(() => request.promise);
    const { getByLabelText } = await render(<ContactView />);
    await waitFor(() => getByLabelText('Unblock user'));
    await pressDestructive('Unblock', async () => {
      await fireEvent.press(getByLabelText('Unblock user'));
    });
    await waitFor(() => expect(mockUnblock).toHaveBeenCalledWith('u1'));

    await nextAccountSignsIn(reset, [nextRow]);
    request.release({ ok: true });
    await new Promise((r) => setTimeout(r, 0));

    expect(useBlockedUsersStore.getState().userId).toBe('next-account');
    expect(useBlockedUsersStore.getState().blocked.map((b) => b.displayName)).toEqual(['Next account name']);
  });
});
