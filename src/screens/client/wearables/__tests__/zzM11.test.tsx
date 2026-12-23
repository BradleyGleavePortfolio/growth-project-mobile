/**
 * The question before a device is disconnected, fix round 2 (point 3 of the ruling): its words scroll and its buttons stay
 * in sight, before and after a failed try, laid out by the phone's own engine (testSupport/phoneScreen.ts) on four phones
 * with text at 100, 130, 150 and 200 percent. The answer to a failed try stands right over the buttons, in sight.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('../../../../lib/consultation/report', () => ({ reportUnexpected: jest.fn() }));

import DisconnectConfirmDialog from '../zzM11DisconnectConfirmDialog';
import { disconnectConfirmCopy, disconnectFailureMessage } from '../disconnectCopy';
import { configFor, type WearableProvider } from '../../../../api/wearablesConnectionsApi';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

jest.setTimeout(300000);
const PHONES = [[360, 640], [360, 800], [375, 667], [390, 844]] as const;
const TEXT = [1, 1.3, 1.5, 2] as const;
const failed = (status?: number) => Object.assign(new Error('x'), { isAxiosError: true, ...(status ? { response: { status, data: {}, headers: {} } } : {}) });
const TRIES: Array<[string, unknown]> = [['asks', null], ['no signal', failed()], ['an unexpected problem', failed(500)], ['the session has ended', failed(401)]];
const CASES = (['APPLE_HEALTHKIT', 'SAMSUNG_HEALTH', 'OURA'] as const).flatMap((p) => TRIES.map(([name, err]) => [p, name, err] as const));

const ends = (p: Placed) => p.y + p.height;
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
/** The question as it stands on that phone; `all` runs from the outside in. */
async function ask(provider: WearableProvider, err: unknown, width: number, height: number, fontScale: number) {
  const size = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const { displayName } = configFor(provider);
  const failure = err ? disconnectFailureMessage(err, displayName) : null;
  const page = await render(
    <DisconnectConfirmDialog provider={provider} name={displayName} visible pending={false} errorText={failure?.text ?? null}
      canRetry={failure?.kind !== 'none'} onCancel={jest.fn()} onConfirm={jest.fn()} />,
  );
  const all = onPhone((screen.toJSON() as unknown as Part).children as Part[], size);
  await page.unmount();
  const buttons = all.filter((a) => /^disconnect-(cancel|confirm)$/.test(String(a.part.props.testID)));
  const alert = all.find((a) => a.part.props.accessibilityRole === 'alert');
  const holder = alert && all.slice(0, all.indexOf(alert)).reverse().find((a) => /ScrollView/.test(a.part.type));
  const card = all.find((a) => a.part.props.accessibilityViewIsModal && a.part.type !== 'Modal')!;
  return { all, buttons, alert, answer: holder ?? alert, card, texts: all.filter((a) => a.part.type === 'Text').map((a) => said(a.part)), copy: disconnectConfirmCopy(provider, displayName), failure };
}

it.each(CASES)('%s, %s: every button is whole on the screen, and so is the answer over it', async (provider, _try, err) => {
  const wrong: string[] = [];
  for (const [width, height] of PHONES) for (const fontScale of TEXT) {
    const at = `${width}x${height} at ${fontScale * 100} percent`;
    const { buttons, alert, answer, card, texts, copy, failure } = await ask(provider, err, width, height, fontScale);
    // Same words, same order.
    expect(texts).toEqual([copy.title, copy.body, ...(failure ? [failure.text] : []), 'Cancel', ...(failure?.kind === 'none' ? [] : ['Disconnect'])]);
    const under = Math.max(...buttons.map(ends)) - Math.min(height, ends(card));
    if (under > 0) wrong.push(`${at}: the last button ends ${Math.round(under)} pt under the lower edge`);
    if (card.y < 0) wrong.push(`${at}: ${Math.round(-card.y)} pt of the card are over the top edge`);
    for (const b of buttons) if (b.x < card.x || b.x + b.width > card.x + card.width) wrong.push(`${at}: a button stands from ${Math.round(b.x)} to ${Math.round(b.x + b.width)} on a card from ${card.x} to ${card.x + card.width}`);
    if (alert && answer!.height < Math.min(66 * fontScale, alert.height)) wrong.push(`${at}: ${Math.round(answer!.height)} of ${Math.round(alert.height)} pt of the answer are in sight`);
    if (alert && Math.round(buttons[0].y - ends(answer!)) < 12) wrong.push(`${at}: the answer ends ${Math.round(buttons[0].y - ends(answer!))} pt over the buttons`);
  }
  expect(wrong).toEqual([]);
});

it('at 100 percent nothing scrolls, but for the longest answer on the smallest phone, where the card filled the whole screen', async () => {
  const scrolls: string[] = [];
  for (const [provider, name, err] of CASES) for (const [width, height] of PHONES) {
    const { all, answer, buttons, copy } = await ask(provider, err, width, height, 1);
    const boxes = all.filter((a) => /ScrollView/.test(a.part.type));
    expect(boxes).toHaveLength(err ? 2 : 1);
    if (boxes.some((b) => all[all.indexOf(b) + 1].height > b.height)) scrolls.push(`${provider}, ${name}, ${width}x${height}`);
    // The room between the title, the words, the answer and the buttons is as it was: 12, 12 and 20 pt.
    const [title, body] = [copy.title, copy.body].map((t) => all.find((a) => a.part.type === 'Text' && said(a.part) === t)!);
    expect(Math.round(body.y - ends(title))).toBe(12);
    if (answer) expect(Math.round(buttons[0].y - ends(answer))).toBe(20);
    if (answer && scrolls.length === 0) expect(Math.round(answer.y - ends(body))).toBe(12);
    if (!answer) expect(Math.round(buttons[0].y - ends(body))).toBe(20);
  }
  expect(scrolls).toEqual(['SAMSUNG_HEALTH, an unexpected problem, 360x640']);
});

it('360x640, text at 200 percent, a long answer: it is 35 percent of the window high at most, and it scrolls', async () => {
  const { alert, answer } = await ask('SAMSUNG_HEALTH', failed(500), 360, 640, 2);
  expect(Math.round(answer!.height)).toBe(Math.round(640 * 0.35));
  expect(alert!.height).toBeGreaterThan(answer!.height);
});

it.each(['Disconnect Oura now', 'Cancel, keep Oura connected'])('a screen reader gets to "%s": no box around it is one stop; a tap beside the card still closes it, a tap on it does not', async (name) => {
  const onCancel = jest.fn();
  await render(<DisconnectConfirmDialog provider="OURA" name="Oura" visible pending={false} errorText={null} canRetry onCancel={onCancel} onConfirm={jest.fn()} />);
  const button = screen.getByRole('button', { name });
  // An iPhone does not go inside a box that is one stop.
  const closed: string[] = [];
  for (let at = button.parent; at; at = at.parent) if (at.props.accessible) closed.push(String(at.props.accessibilityLabel));
  expect(closed).toEqual([]);
  await fireEvent.press(screen.getByRole('header'));
  expect(onCancel).not.toHaveBeenCalled();
  await fireEvent.press(screen.getAllByLabelText('Cancel, keep Oura connected')[0]);
  expect(onCancel).toHaveBeenCalledTimes(1);
});
