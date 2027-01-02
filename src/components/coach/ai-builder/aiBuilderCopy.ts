/** Ask Roman copy (plan PART 1 "States"): no first person, emojis, exclamation marks or generic errors. */
import type { AiBuilderErrorCode, AiBuilderInjuryArea, AiBuilderQuickAction } from '../../../api/aiBuilderApi';
import { COACH_AI_CONSENT_COPY } from '../../../lib/ai/coachAiConsentCopy';
import { timeText } from '../../../utils/workout/exerciseUnit';

// U1 (SAFE-AIB-127): stage 2 names injuries only when the server really screens some (an injury area was chosen).
export const AI_STAGES = ['Reading the workout', 'Checking training limits', 'Choosing from your exercise library'] as const;
export const aiStages = (injuries: boolean): readonly string[] => (injuries ? [AI_STAGES[0], 'Checking limits and injuries', AI_STAGES[2]] : AI_STAGES);
export const QUICK_ACTIONS: Record<AiBuilderQuickAction, { label: string; instruction: string }> = {
  swap_for_injury: { label: 'Swap for injury', instruction: 'Swap exercises that load the selected area for safer options.' },
  progress: { label: 'Progress', instruction: 'Progress this workout by one step.' },
  deload: { label: 'Deload', instruction: 'Make this a deload: sets down about 40 percent, same exercises.' },
  shorten: { label: 'Shorten', instruction: 'Shorten this workout and keep the main lifts.' },
  more_volume: { label: 'More volume', instruction: 'Add volume to this workout inside safe limits.' },
  explain: { label: 'Explain', instruction: 'Explain this workout in a short summary for the coach.' },
};

export const INJURY_AREA_LABELS: Record<AiBuilderInjuryArea, string> = {
  knee: 'Knee', shoulder: 'Shoulder', lower_back: 'Lower back', hip: 'Hip', elbow_wrist: 'Elbow or wrist', ankle_foot: 'Ankle or foot', upper_back_neck: 'Upper back or neck',
};
export const KIND_LABELS = { added: 'Added', changed: 'Changed', removed: 'Removed', moved: 'Moved', meta: 'Details' } as const;
export const UNNAMED_CHANGE: Record<string, string> = { moved: 'New order', meta: 'Workout details' }; // b#809 sends exercise: null for these and removes
const CONTEXT_LABELS: Record<string, string> = { exercise_library: 'your exercise library', current_workout: 'this workout', schedule: 'training days' };
const CLIENT_KEYS = ['goal', 'experience', 'equipment', 'schedule', 'health_screening', 'injuries'];
const label = (k: string) => CONTEXT_LABELS[k] ?? k.replace(/_/g, ' ');
/** Job 6: with a client attached, the client's answers read as theirs ("Sam's goal, equipment"). */
export const contextLine = (keys: string[], client?: string) => {
  const theirs = client ? keys.filter((k) => CLIENT_KEYS.includes(k)).map(label) : [];
  const own = keys.filter((k) => !client || !CLIENT_KEYS.includes(k)).map(label);
  return `Using ${[...own, ...(theirs.length ? [`${client}'s ${theirs.join(', ')}`] : [])].join(', ')}`;
};
export const PAUSED_COPY = 'Ask Roman is paused for maintenance. Your workouts are unchanged.';
// U3 (AIB-FINISH-127): Ask Roman on a new workout saves it first (name left blank -> NEW_WORKOUT_NAME), then opens the field.
export const NEW_WORKOUT_PROMPT = 'Ask Roman to build this workout';
export const CHANGE_WORKOUT_PROMPT = 'Ask Roman to change this workout';
export const NEW_WORKOUT_NAME = 'New workout';
export const NEW_WORKOUT_SAVING = 'Saving the workout for Roman';
export const NEW_WORKOUT_SAVE_FAILED = 'The workout could not be saved, so Ask Roman did not open. Check your connection and tap again.';
export const WAIT_FOR_SAVE_COPY = 'Your last edit is still saving. Ask again in a moment.';
export const SCREENING_COPY = 'This client flagged a health screening question. Confirm medical clearance before increasing intensity.';

export function noCreditsCopy(resetsAt: string | null): string {
  const d = resetsAt ? new Date(resetsAt) : null;
  return d && !Number.isNaN(d.getTime())
    ? `AI credits for this month are used up. They reset on ${d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.`
    : 'AI credits for this month are used up. They reset at the start of the next billing period.';
}

const ERROR_COPY: Record<Exclude<AiBuilderErrorCode, 'no_credits'>, string> = {
  consent_required: 'This client has not allowed AI to use their data. Edit by hand, or build from a template without client data.',
  coach_consent_required: COACH_AI_CONSENT_COPY.off.body, // the pages show the CAC-5 card (AiRefusalNotice) instead
  stale: 'This workout changed on another screen. Reload it and ask again.',
  no_safe_proposal: 'No safe change found for that request. Try: swap squats for a knee-friendly option.',
  over_limits: 'Those changes together go past a training limit for this workout. Keep the matching removal too, or take out an addition.',
  paused: PAUSED_COPY,
  not_available: PAUSED_COPY,
  rate_limited: 'That is a lot of requests in an hour. Try again in a few minutes.',
  forbidden: 'This account cannot use Ask Roman on this workout.',
  timeout: 'This is taking longer than usual. Ask again in a minute.',
  network: 'No connection. Your workout is unchanged. Check your connection and ask again.',
  contract: "Roman's answer arrived in a format this app version cannot read. Your workout is unchanged.",
  server: 'Roman did not answer. Your workout is unchanged. Ask again in a minute.',
};

/** ROMAN-REFUSED-M: an Apply without an answer may stand in the workout; the proposal and its ticks stay under this line. */
export const APPLY_LOST = 'The answer did not arrive. Tap Apply again. Nothing is applied twice.';

export function describeAiBuilderError(code: AiBuilderErrorCode, resetsAt: string | null = null): string {
  return code === 'no_credits' ? noCreditsCopy(resetsAt) : ERROR_COPY[code];
}

type RowLike = { sets?: number | null; reps_or_duration_seconds?: number | null; unit?: string | null; weight_lbs?: number | null } | null | undefined;
export function formatRow(row: RowLike): string {
  if (!row) return '';
  const base = row.sets != null && row.reps_or_duration_seconds != null ? `${row.sets} x ${row.unit === 'seconds' ? timeText(row.reps_or_duration_seconds) : row.reps_or_duration_seconds}` : row.sets != null ? `${row.sets} sets` : '';
  return `${base}${row.weight_lbs != null ? ` @ ${row.weight_lbs} lb` : ''}`.trim();
}

const changes = (n: number) => (n === 1 ? '1 change' : `${n} changes`);
export const applyLabel = (n: number) => (n === 0 ? 'Keep at least one change' : `Apply ${changes(n)}`);
export const appliedToast = (n: number) => `Applied ${changes(n)}.`;
export const droppedLine = (n: number, reason: string | null) =>
  `${n === 1 ? '1 suggestion removed' : `${n} suggestions removed`}${reason ? `: ${reason}` : '.'}`;

// ASK-ROMAN-BESIDE-M: what Roman says over the plan. In a workout that was empty Roman counts exercises, in any other one changes;
// the button always counts changes.
export const DRAFT_WORDS = {
  waits: 'Not applied yet', draft: "Roman's draft", minute: 'This can take a minute.', takesOut: 'Roman takes this out', needsAll: 'Needs all the other changes.',
  leave: "Leave without Roman's draft?", stay: 'Keep looking', go: 'Leave',
  leaveLost: 'Leave without an answer?', mayStand: "Roman's changes may already be in this workout.",
} as const;
const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen'];
const word = (n: number) => WORDS[n] ?? String(n);
const start = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const areIn = (n: number) => `${n === 1 ? 'is' : 'are'} in`;
const TAKE_OUT = 'Take out what you do not want.';
export type Counts = { blank: boolean; narrow: boolean };

/** While the rows come in: "Here is your plan. Three of five are in." */
export const comingWords = (n: number, of: number, { blank, narrow }: Counts) => {
  const so = `${start(word(n))} of ${word(of)}`;
  return blank ? `${narrow ? '' : 'Here is your plan. '}${so} ${areIn(n)}.` : `${so} changes ${areIn(n)}.`;
};
/** All of it is there. `minutes`: Roman's own, or none. */
export const fullWords = (n: number, minutes: number | null, { blank, narrow }: Counts) => {
  if (!blank) return `Here ${n === 1 ? 'is 1 change' : `are ${n} changes`}. ${TAKE_OUT}`;
  const exercises = `${start(word(n))} ${n === 1 ? 'exercise' : 'exercises'}`;
  if (minutes === null) return `${exercises}. ${TAKE_OUT}`;
  return narrow ? `${exercises}, ${minutes} min.` : `${exercises}, about ${minutes} minutes. ${TAKE_OUT}`;
};
/** Names of people and places in our list keep their capital inside a sentence. */
const PROPER = /^(Romanian|Bulgarian|Turkish|Russian|Nordic|Copenhagen|Spanish|Cuban|Swiss|Smith|Arnold|Pallof|Pendlay|Meadows|Zottman|Zercher|Jefferson|Svend|Tibetan)$/;
const inSentence = (name: string) => name.split(' ').map((w) => (PROPER.test(w) || /^[A-Z][A-Z0-9-]*$|^[A-Z]-/.test(w) ? w : w.charAt(0).toLowerCase() + w.slice(1))).join(' ');
/** After one was taken out. `name`: the exercise that is out; null: only a change of it is. */
export const outWords = (name: string | null, left: number) => {
  const what = name === null ? 'That change is' : `The ${inSentence(name)} ${/[^su]s$/i.test(name) ? 'are' : 'is'}`;
  return `${what} out.${left ? ` ${start(word(left))} ${left === 1 ? 'is' : 'are'} left.` : ''}`;
};
/** After Apply. `exercises`: how many the workout has, when it was empty before. */
export const doneWords = (changed: number, exercises?: number) => {
  if (exercises === undefined) return `Done. ${changed === 1 ? '1 change is' : `${changed} changes are`} in your plan.`;
  return exercises === 1 ? 'Done. 1 exercise is in your plan.' : `Done. ${exercises === 2 ? 'Both' : `All ${word(exercises)}`} are in your plan.`;
};

// ROMAN-WEEK (ASK-ROMAN-BESIDE-M, part 2): a whole week on the program's page. Roman counts the days there, the button and each row the changes.
export const WEEK_WISHES = {
  progress: { button: 'One step up', says: 'One step up for the week.', day: 'one step up' },
  deload: { button: 'Deload week', says: 'Fewer sets this week.', day: 'fewer sets' },
} as const;
export const WEEK_WORDS = {
  safe: 'Nothing changes until you apply.', minute: 'Each day can take a minute.', on: 'Roman is on this day', none: 'No changes for this week.',
  ownCopies: 'Clients already on this program keep their own copies. Change theirs from each client.',
  noSafe: 'No safe change found for this day.', noUndo: 'There is no Undo for a whole week.', mayStand: "Roman's changes may already be in these workouts.",
} as const;
export const weekAsks = (week: number) => `What does week ${week + 1} need?`;
/** While the days come in: "Two of three days are in." */
export const daysIn = (n: number, of: number) => `${start(word(n))} of ${word(of)} days ${areIn(n)}.`;
/** What stands in a day's row: "4 changes", the same words the button counts with. */
export const changesIn = (n: number) => (n ? changes(n) : 'No changes');
export const weekApplied = (n: number, days: number, week: number) => `Applied ${changes(n)} across ${days === 1 ? '1 day' : `${days} days`} in week ${week + 1}.`;
export const notChanged = (days: number) => `${start(word(days))} ${days === 1 ? 'day was' : 'days were'} not changed.`;
