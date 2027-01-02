/**
 * FR-868 round 2: the coach community stack shows ONE header per screen.
 * A screen that draws its own title (the K2 inbox) keeps only the back control
 * in the bar, with no shadow.
 */
import * as fs from 'fs';
import * as path from 'path';

const NAV = fs.readFileSync(
  path.join(__dirname, '..', 'CoachCommunityNavigator.tsx'),
  'utf8',
);

function screenBlock(name: string): string {
  const start = NAV.indexOf(`name="${name}"`);
  expect(start).toBeGreaterThan(-1);
  const end = NAV.indexOf('/>', start);
  return NAV.slice(start, end);
}

describe('coach community headers (FR-868)', () => {
  // COACH-BARS-C-M (owner #DYN-E31): the Inbox's bar is the shared forest bar, no longer the bone one.
  it('the Inbox bar keeps only the back control, in the masthead forest with no shadow', () => {
    const block = screenBlock('CoachCommunityInbox');
    expect(block).toMatch(/title: 'Inbox'/);
    expect(block).toMatch(/headerTitle: ''/);
    expect(block).toMatch(/\.\.\.forestBar/);
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    expect(require('../forestBar').forestBar).toMatchObject({ headerShadowVisible: false, headerStyle: { backgroundColor: '#2C4A36' } });
  });

  // FR-865R4 (Sol R3 #865 B7, Opus R3 #865 C3): the voice note page draws its own deep Studio bar with Back
  // (frame 05b), so the stack draws no bar over it: one header, never a light bar above a second title.
  it('the voice note page has no stack bar: its own deep bar is the only header', () => {
    const block = screenBlock('CommunityVoiceNoteDetail');
    expect(block).toMatch(/headerShown: false/);
    expect(block).not.toMatch(/title: ''/);
  });
});
