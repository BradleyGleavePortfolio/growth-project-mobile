/** K5-K8 pure rules (prototype 82-85): summary sentences, link text, copy rules. */
import { featureFlags } from '../../../../../config/featureFlags';
import { PROGRAMMING_STYLE_OPTIONS } from '../../../../../lib/coachConsultation/flow';
import {
  K5_COPY,
  K6_COPY,
  K7_COPY,
  K8_COPY,
  cardSentence,
  displayUrl,
  handOff,
  joinSentence,
  practiceSummary,
  shareMessage,
  specialtyLabels,
} from '../practiceCopy';

describe('K8 summary sentences', () => {
  it('leaves out a section the coach skipped and never prints an empty sentence', () => {
    const out = practiceSummary({ name: 'Jordan Reyes', business: '  ', specialtyLabels: [] });
    expect(out.map((s) => s.key)).toEqual(['card', 'link']);
    expect(out[0].sentence).toBe('Jordan Reyes.');
    expect(practiceSummary({}).map((s) => s.key)).toEqual(['link']);
    expect(practiceSummary({}).slice(-1)[0].sentence).toBe('Your link is in Settings > Invite codes.');
    expect(practiceSummary({ linkLoaded: true }).slice(-1)[0].sentence).toBe('Your link is ready to share.');
  });

  it('joins one, two and many labels', () => {
    expect(joinSentence(['Mobility'])).toBe('Mobility.');
    expect(joinSentence(['Strength', 'Mobility'])).toBe('Strength and mobility.');
    expect(joinSentence([])).toBe('');
  });

  it('names specialties in the order chosen and drops unknown keys', () => {
    expect(specialtyLabels(['strength', 'fat_loss', 'beginners', 'unknown'])).toEqual(['Strength', 'Fat loss', 'Beginners']);
    expect(specialtyLabels(undefined)).toEqual([]);
  });

  // COACH-MENDS-M 9: "Something else" is an answer, no specialty to print.
  it('leaves "Something else" out of the sentence, and the section when it stands alone', () => {
    expect(joinSentence(specialtyLabels(['strength', 'other', 'older']))).toBe('Strength and older adults.');
    expect(practiceSummary({ name: 'Jordan Reyes', specialtyLabels: specialtyLabels(['other']) }).map((s) => s.key)).not.toContain('specialties');
  });

  it('does not double the full stop', () => {
    expect(cardSentence('Jordan Reyes', 'Reyes Strength Co.')).toBe('Jordan Reyes, Reyes Strength Co.');
    expect(cardSentence('', '')).toBe('');
  });
});

describe('K8 hand-off (COACH-WORDS-M): the page that opens next is named, whatever the tabs', () => {
  it.each([
    [false, false, 'Next is Home. Share your link there to bring in your first client.'],
    [true, false, 'Next is Home. Finish Get paid there to bring in your first client.'],
    [true, true, 'Next is Home.'],
  ])('stopped %s, member %s', (stopped, member, home) => {
    const tabs = jest.replaceProperty(featureFlags, 'coachTabsV2', false);
    expect(handOff(stopped, member)).toEqual({ roman: home.replace('Home', 'your Clients page'), cta: 'Go to my clients' });
    tabs.replaceValue(true); // what the store build has: the coach lands on Home
    expect(handOff(stopped, member)).toEqual({ roman: home, cta: 'Open Home' });
    tabs.restore();
  });
});

describe('K6 link text', () => {
  it('prints the link without the scheme and shares the real url', () => {
    expect(displayUrl('https://thegrowthproject.app/join/RS7K2Q/')).toBe('thegrowthproject.app/join/RS7K2Q');
    expect(shareMessage('https://thegrowthproject.app/join/RS7K2Q')).toBe(
      'Join my coaching on TGP Fitness: https://thegrowthproject.app/join/RS7K2Q',
    );
  });
});

describe('copy rules', () => {
  const all = [
    ...Object.values(K5_COPY),
    ...PROGRAMMING_STYLE_OPTIONS.map((o) => o.label),
    ...Object.values(K6_COPY),
    ...Object.values(K7_COPY),
    ...Object.values(K8_COPY),
    ...[false, true].flatMap((stopped) => [false, true].flatMap((member) => Object.values(handOff(stopped, member)))),
  ];
  // Roman speaks in the first person; the K5 options and the button labels
  // ("Share my link", "Go to my clients") are the coach's own voice.
  const appVoice = [
    ...Object.values(K6_COPY).filter((t) => t !== K6_COPY.roman),
    ...Object.values(K7_COPY),
    ...Object.values(K8_COPY),
  ];

  it('has no exclamation marks or emojis', () => {
    for (const t of all) {
      expect(t).not.toMatch(/!/);
      expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it('never speaks as "I" outside Roman', () => {
    for (const t of appVoice) expect(t).not.toMatch(/(^|\s)(I|I'm|I'll|I've|I'd)(\s|$)/);
  });
});
