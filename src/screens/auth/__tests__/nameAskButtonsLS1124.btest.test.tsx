/** LS seat, round 1, growth-project-mobile#1124: every order of keyboard and connection, five steps deep. No button moves under a finger. */
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../../../services/api', () => ({ authApi: { me: jest.fn() }, usersApi: { saveName: jest.fn() } }));
jest.mock('../../../services/authActions', () => ({ unsentOnThisPhone: jest.fn(async () => null) }));
import React from 'react';
import { Keyboard, ScrollView } from 'react-native';
import { act, cleanup, render } from '@testing-library/react-native';
import NameAskScreen from '../NameAskScreen';
import { setUserCache } from '../../../lib/userCache';

type Step = 'up' | 'down' | 'off' | 'on' | 'bigger';
const STEPS: Step[] = ['up', 'down', 'off', 'on', 'bigger'];
const DEPTH = 5;

it.each([[false], [true]])('starting with offline=%s', async (startOffline) => {
  await setUserCache({ id: 'u1', email: 'jo.smith@example.com', role: 'student', name: '' });
  const on: Record<string, () => void> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, fn: () => void) => { on[event] = fn; return { remove: jest.fn() }; }) as unknown as typeof Keyboard.addListener);
  const toEnd = jest.spyOn(ScrollView.prototype as unknown as { scrollToEnd: () => void }, 'scrollToEnd');
  const bad: string[] = [];
  let walks = 0;
  const all: Step[][] = [];
  const grow = (path: Step[]) => { if (path.length === DEPTH) { all.push(path); return; } for (const s of STEPS) if (s !== path.at(-1)) grow([...path, s]); };
  grow([]);
  for (const path of all) {
    let offline = startOffline;
    let up = false;
    let offered = startOffline;
    const view = await render(<NameAskScreen onDone={jest.fn()} offline={offline} />);
    const seen = () => view.queryByRole('button', { name: 'Not now' }) !== null;
    for (const [i, step] of path.entries()) {
      const was = seen();
      const done = path.slice(0, i + 1).join(',');
      toEnd.mockClear();
      if (step === 'up' || step === 'bigger') { if (step === 'bigger' && !up) continue; up = true; await act(async () => on.keyboardDidShow()); }
      else if (step === 'down') { up = false; await act(async () => on.keyboardDidHide()); }
      else { const next = step === 'off'; if (next === offline) continue; offline = next; offered ||= offline; await view.rerender(<NameAskScreen onDone={jest.fn()} offline={offline} />); }
      const is = seen();
      if ((step === 'off' || step === 'on') && up && is !== was) bad.push(`moved over the keyboard: ${done}`);
      if ((step === 'off' || step === 'on') && !up && was && !is) bad.push(`went: ${done}`);
      if (step === 'bigger' && is !== was) bad.push(`moved with the keyboard's size: ${done}`);
      if (!up && is !== offered) bad.push(`keyboard down, offered ${offered}, seen ${is}: ${done}`);
      if (up && step === 'off' && !toEnd.mock.calls.length) bad.push(`no scroll: ${done}`);
    }
    walks += 1;
    await cleanup();
  }
  expect({ walks, bad: bad.slice(0, 10), n: bad.length }).toEqual({ walks: 1280, bad: [], n: 0 });
}, 600000);
