import type { ClientTabParamList } from '../navigation/ClientNavigator';

export interface ScreenshotTarget {
  slug: string;
  audience: 'client' | 'coach';
  route: string;
  /** The tab it stands in, on the client's bar or the coach's. */
  tab?: keyof ClientTabParamList | 'CalendarStack' | 'Templates';
  /** The page it was opened from, which gives it its way back where the bar above the page draws one. */
  from?: string;
  /** Existing screen content which must be visible before capture. */
  readyText: string;
  /**
   * The same content as the frame's screen draws it with its v1 switch on, when that screen differs
   * (06: coach Home v11, EXPO_PUBLIC_FF_COACH_HOME_V11 with COACH_TABS_V2). Either text means ready.
   */
  readyTextSwitchOn?: string;
  /**
   * The other main texts of the picture, one for each read that can fail while the ready text still shows (an empty food
   * day on 01, no plan on 04, no win on 06). A page without one of them is a failed frame, not a picture.
   */
  alsoReadyText?: string[];
  /** Roman's face is in the picture. A face that did not load leaves the page, so a page with no image is a failed frame. */
  face?: boolean;
}

// One manifest for the app and both capture drivers. No caption is rendered.
export const SCREENSHOT_TARGETS: ScreenshotTarget[] = [
  { slug: '01-home', audience: 'client', route: 'HomeMain', tab: 'Home', readyText: 'Message Sam', face: true,
    alsoReadyText: ['930', '77 g', '0 of 8', 'Fat 34 g of 70', '67 of 100 oz', 'h asleep', 'lb in 30 days', 'Last fast', '2 of 3', '8,412'] },
  { slug: '02-roman', audience: 'client', route: 'RomanChat', tab: 'MoreTab', readyText: 'top of your food log', face: true },
  { slug: '03-workout', audience: 'client', route: 'ActiveWorkout', tab: 'WorkoutTab', readyText: 'Bench press',
    alsoReadyText: ['Set 3 of 3', 'Last time'] },
  { slug: '04-food', audience: 'client', route: 'FoodDay', tab: 'Log', readyText: 'Oats with berries',
    alsoReadyText: ["Sam's plan for today", '930 kcal and 77 g protein left', 'Salmon, sweet potato', '67 of 100 oz'] },
  { slug: '05-messages', audience: 'client', route: 'Messages', tab: 'Home', readyText: 'Traveling Thursday',
    alsoReadyText: ['Sam Carter'] },
  { slug: '06-coach-overview', audience: 'coach', route: 'CommandCenter', readyText: 'All fourteen', readyTextSwitchOn: 'All 14 clients', face: true,
    // "1 new message" is also on the Clients page behind this one, so it does not hold the Needs you card.
    alsoReadyText: ['win this week', '100%', 'REACH-OUTS', 'Plan ended last 7 days', 'Needs you, 1', '1 new message', '2,850'] },
  { slug: '07-shopping', audience: 'client', route: 'GroceryList', tab: 'Log', readyText: 'Shopping list',
    alsoReadyText: ['days of your plan', 'Chicken breast', 'on Sun, Mon and Tue'] },
  { slug: '08-recipe', audience: 'client', route: 'RecipeDetail', tab: 'Log', readyText: 'Salmon Rice Bowl',
    alsoReadyText: ['635', '42 g', 'Salmon fillets', 'Add to shopping list'] },
  { slug: '09-book', audience: 'coach', route: 'CoachBook', tab: 'CalendarStack', readyText: 'Book a session',
    alsoReadyText: ['Riley Hartwell', 'Weekly call', 'Riley will be told', 'Book Mon, May 11'] },
  { slug: '10-program', audience: 'coach', route: 'ProgramEditor', tab: 'Templates', from: 'ProgramsLibrary', readyText: 'Upper and lower, four weeks', face: true,
    alsoReadyText: ['Ask Roman', 'Lower light', 'Assign to clients'] },
];

// Apple's two iPhone slots: large display (6.9") and the required medium display (6.3"). Google Play's phone slot: 9:16 with
// 1080 x 1920 or more, which it asks for to show an app in its own lists. `scale`: pixels for one point of the page.
export const SCREENSHOT_SIZES = [
  { store: 'apple', width: 1320, height: 2868, scale: 3 },
  { store: 'apple', width: 1206, height: 2622, scale: 3 },
  { store: 'google', width: 1080, height: 1920, scale: 2.5 },
] as const;

// Owner approved (#162-3, 10-20): option A (MOCK-STORESHOTS-<id>) per frame; B options dropped.
// Data only, never baked into PNGs. `id: null`: proposed, the owner has not chosen yet.
export const SCREENSHOT_CAPTIONS: { slug: string; id: number | null; text: string }[] = [
  { slug: '01-home', id: 1, text: 'Start every day knowing what to do.' },
  { slug: '02-roman', id: 3, text: 'Clear answers, built on your own numbers.' },
  { slug: '03-workout', id: 5, text: 'Every set builds on the last.' },
  { slug: '04-food', id: 7, text: "Always know what's left for today." },
  { slug: '05-messages', id: 9, text: 'Your coach is one message away.' },
  { slug: '06-coach-overview', id: 11, text: 'Coaches see who needs them today.' },
  { slug: '07-shopping', id: null, text: 'Your planned week, as one list.' },
  { slug: '08-recipe', id: null, text: 'Recipes that count toward your day.' },
  { slug: '09-book', id: null, text: 'Book a client in one press.' },
  { slug: '10-program', id: null, text: 'Plan the week, then hand it out.' },
];

export function screenshotTarget(url: string | null): ScreenshotTarget {
  const slug = url?.match(/screenshot\/([^/?#]+)/)?.[1] ?? '01-home';
  const target = SCREENSHOT_TARGETS.find((entry) => entry.slug === slug);
  if (!target) throw new Error(`Unknown screenshot: ${slug}`);
  return target;
}

export function screenshotState(target: ScreenshotTarget, params?: object) {
  const leaf = { name: target.route, ...(params ? { params } : {}) };
  const routes = [...(target.from ? [{ name: target.from }] : []), leaf];
  return { routes: target.tab && target.tab !== target.route
    ? [{ name: target.tab, state: { index: routes.length - 1, routes } }]
    : [leaf] };
}
