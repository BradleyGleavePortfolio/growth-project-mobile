/**
 * REDO-COACH-133 (c), QA-COACH-SET-129 visual pass, carried to Style C by COACH-SETTINGS-C-M: the page is made of the
 * shared parts of the pages behind You (green top, white cards), so no part of it brings a cream fill, a corner or a
 * text size of its own; text of 13 pt or more, sentence case, and a sign out that is not an alarm (SIGN-OUT: a button in outline). What is drawn is held
 * by coachSettingsStyleC.test.tsx; U5 and U9 stay in SettingsScreen.coachSettings131.test.tsx.
 */
import * as fs from 'fs';
import * as path from 'path';

const dir = path.join(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(dir, rel), 'utf8');
const SCREEN = read('SettingsScreen.tsx');
const PARTS = fs.readdirSync(path.join(dir, 'settings')).filter((f) => /\.tsx?$/.test(f)).map((f) => read(`settings/${f}`));
const ALL = [SCREEN, ...PARTS];

describe('coach Settings look', () => {
  it('the green top holds the title and the status bar, no fixed 60 pt top', () => {
    expect(SCREEN).toMatch(/<Screen edges=\{\['top'\]\} contentStyle=\{styleCYouContent\}/);
    expect(read('settings/CoachMasthead.tsx')).toMatch(/<StyleCYouMasthead title="Settings">/);
    for (const code of ALL) expect(code).not.toMatch(/paddingTop:\s*60/);
  });

  it('every section is a titled StyleCSection around one white card', () => {
    const count = (code: string, tag: RegExp) => (code.match(tag) ?? []).length;
    const sections = ALL.reduce((sum, code) => sum + count(code, /<StyleCSection title="/g), 0);
    expect(sections).toBe(13);
    // One card more: the version lines at the foot stand without a title.
    expect(ALL.reduce((sum, code) => sum + count(code, /<StyleCGroup>/g), 0)).toBe(sections + 1);
    for (const code of ALL) expect(code).not.toMatch(/<Overline|settings\/styles|makeStyles/);
  });

  it('no fill, corner or text size of its own: they come from the tokens', () => {
    for (const code of ALL) {
      expect(code).not.toMatch(/#[0-9A-Fa-f]{6}\b|\.cream\b|borderRadius:\s*\d|fontSize:/);
    }
  });

  it('sign out is the shared button at the foot, never beside the deletion', () => {
    expect(SCREEN).toContain('<SignOutButton onPress={handleSignOut} />');
    expect(read('settings/DangerZone.tsx')).not.toMatch(/label="Sign out"|SignOutButton/);
    expect(SCREEN).toContain("Alert.alert('Sign out'");
    expect(SCREEN).not.toContain("'Sign Out'");
  });

  it('visible labels are sentence case', () => {
    for (const code of ALL) {
      for (const title of ['Client Management', 'Active Clients', 'Coach Tools', 'Workout Builder', 'Booking Inbox', 'App Preferences',
        'Privacy & Data', 'Sign Out', 'Change Password', 'Edit Bio', 'Blocked Users', 'Invite Codes', 'Time Off', 'Appointment Types']) {
        expect(code).not.toMatch(new RegExp(`(label|title)="${title}"|>${title}<`));
      }
    }
  });
});
