/**
 * CRISIS-LINE-CALL-M, for tests: the buttons an alert that holds a 911 / 988 line carries (Android has room for three),
 * and the whole text a part draws, the words inside a link too.
 */
type Drawn = { children: readonly unknown[] };
export const drawnText = (part: Drawn): string => part.children.map((c) => (typeof c === 'string' ? c : drawnText(c as Drawn))).join('');

const call = (text: string) => ({ text, onPress: expect.any(Function) as unknown });
export const crisisButtons = (os: 'ios' | 'android' = 'ios') => [
  call('Call 911'), call('Call 988'), ...(os === 'ios' ? [call('Text 988')] : []), { text: 'OK', style: 'cancel' },
];
