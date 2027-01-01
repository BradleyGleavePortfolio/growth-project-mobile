/**
 * What Roman says on the three pages at the first opening (TOUR-STORIES-M), and at the top of each page the first time the
 * client opens it (TOUR-CARDS-C-M; sheet 49, owner #203-E208).
 * All the words are here, each under the id the account keeps (tourStore: 2 to 32 letters, digits or underscores, first a
 * small letter; an id outside that rule would stay unsent for ever). A client without a coach never reads of one.
 */
import { featureFlags } from '../config/featureFlags';
import { atStart, YOUR_COACH } from '../utils/userName';

/** Who reads the tip. `coachFirst` is the coach's first name, or YOUR_COACH while none is known. */
export interface TipReader {
  coached: boolean;
  coachFirst: string;
}

/** Null: nothing to say to this person on this page. */
type Tip = (who: TipReader) => string | null;

export const tourTips = {
  train: ({ coached, coachFirst }) => (coached
    ? `This is Train. ${atStart(coachFirst)}'s workouts appear here, one day at a time. Your own workout works any time.`
    : 'This is Train. Your own workout works any time. Your own routines live here too.'),
  food: ({ coached, coachFirst }) => (coached
    ? `This is Food. Meals ${coachFirst} plans for you appear here, ready to log. You can also search for any food.`
    : 'This is Food. Search for a food, or enter it by hand.'),
  calendar: ({ coached, coachFirst }) => (coached
    ? `This is Calendar. Your sessions with ${coachFirst} and your workouts live here.`
    : 'This is Calendar. Your workouts and check-ins live here, day by day.'),
  you: ({ coached }) => (coached
    ? 'This is You. Your coach, your plan and Settings live here.'
    : 'This is You. Join a coach from here when you are ready.'),
  community: ({ coached, coachFirst }) => (coached
    ? `This is Community. ${atStart(coachFirst)}'s spaces live here. Read first, and post when you like.`
    : 'This is Community. Spaces you join live here.'),
  // Roman answers a client with a coach, and only while that chat is on.
  home: ({ coached, coachFirst }) => (coached && featureFlags.romanChat
    ? `Ask me about your plan any time. I answer from ${coachFirst}'s guidance.`
    : null),
} satisfies Record<string, Tip>;

export type TipId = keyof typeof tourTips;
export const TIP_IDS = Object.keys(tourTips) as TipId[];

/** This client can come to meet the tip: there is a sentence for them, and the page opens to them (Community's own only with a coach). */
export const canMeet = (id: TipId, coached: boolean): boolean =>
  (coached || id !== 'community') && tourTips[id]({ coached, coachFirst: YOUR_COACH }) !== null;

/** One of Roman's full pages (components/tour/TourStory). */
export interface StoryPage {
  title: string;
  body: string;
}

/** The three pages of a client's first opening. `firstName` is the client's own, null while none is known. */
export function storyPages({ coached, coachFirst, firstName }: TipReader & { firstName: string | null }): StoryPage[] {
  const Coach = atStart(coachFirst);
  const chat = coached
    ? 'I am the assistant in this app. Ask me about your plan, your food or your week.'
    : "I am the assistant in this app. I work from a coach's guidance, so I open once you join a coach.";
  return [
    { title: firstName ? `Welcome, ${firstName}. I am Roman.` : 'Welcome. I am Roman.', body: featureFlags.romanChat ? chat : 'I show you around.' },
    coached
      ? { title: `${Coach} and Roman`, body: `${Coach} leads your plan, and I help you follow it. When you write to ${coachFirst} in Messages, ${coachFirst} reads it, not me.` }
      : { title: 'Start on your own', body: 'Food, workouts and check-ins are open today. A coach can join you at any time.' },
    { title: 'One thing at a time', body: 'The first time you open a page, a short tip says what it is for. That is the whole tour.' },
  ];
}
