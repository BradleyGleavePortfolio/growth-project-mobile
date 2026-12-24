/**
 * What the server answers when Roman or Ask AI cannot do something, as the phone gets it: status, code and message are
 * copied from the server (main 8165b4cf), put through the envelope of src/filters/http-exception.filter.ts. That filter
 * drops every field it does not know: `reason` of a 409 never arrives, and `budget.period_end` of the 402 does not today.
 * Used by tests only.
 */
type Body = { code?: string; message: string | string[]; error: string } & Record<string, unknown>;

export function serverError(status: number, body: Body): Error {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true,
    response: {
      status,
      headers: {},
      data: { statusCode: status, ...body, timestamp: '2026-12-24T12:00:00.000Z', path: '/ai/gateway', request_id: 'c0ffee00-1111-4222-8333-444455556666' },
    },
    config: { headers: {} },
  });
}

/** No answer at all: `src/services/api.ts` keeps the code and sets the message. */
export const noAnswer = (code = 'ERR_NETWORK'): Error =>
  Object.assign(new Error('Cannot reach server. Please check your connection and try again.'), { isAxiosError: true, code, config: { headers: {} } });

export const clientSwitchOff = () => serverError(403, {
  code: 'ai_consent_required', error: 'AiConsentRequired',
  message: "This client hasn't allowed AI help yet. They can turn it on in their app under Settings > Privacy.",
});
export const coachRomanOff = () => serverError(403, { code: 'coach_ai_consent_required', error: 'CoachAiConsentRequired', message: 'Turn on Roman' });
export const egressBlocked = () => serverError(503, {
  code: 'ai_egress_blocked', error: 'AiEgressPolicy',
  message: 'AI help is turned off for this request because of a problem on our side. Your account and privacy settings are fine. Contact support at help@example.com and include the reference shown with this message so we can fix it.',
});
export const creditsUsedUp = (periodEnd?: string) => serverError(402, {
  code: 'COACH_AI_BUDGET_EXHAUSTED', error: 'CoachAiBudgetExhausted',
  message: 'The AI credits on your coaching account are used up for this month. They renew on January 1.',
  ...(periodEnd ? { budget: { period_end: periodEnd } } : {}),
});
export const blockedPair = () => serverError(403, {
  code: 'messaging.blocked', error: 'Forbidden',
  message: 'This conversation is blocked, so messages cannot be sent, edited or pinned. Unblock in Settings to continue.',
});
export const refusedField = () => serverError(400, { message: ['subject_user_id must be a UUID'], error: 'Bad Request' });
export const notFound = () => serverError(404, { message: 'AI draft not found', error: 'Not Found' });
export const tooMany = () => serverError(429, { message: 'Too many attempts. Please wait before trying again.', error: 'Too Many Requests', retryAfter: 3600 });
export const brokeDown = () => serverError(500, { message: 'Internal server error', error: 'Internal Server Error' });

/** PATCH /ai/gateway/drafts/:id (src/ai/gateway/ai-approval.service.ts, decide). */
export const alreadyApproved = () => serverError(403, { message: 'Draft already approved', error: 'Forbidden' });
export const alreadyRejected = () => serverError(403, { message: 'Draft already rejected', error: 'Forbidden' });
export const raceInFlight = () => serverError(409, { message: 'Conflict Exception', error: 'AI_DRAFT_RACE_IN_FLIGHT' });
export const materialiseFailed = () => serverError(500, { message: 'Internal Server Error Exception', error: 'AI_MATERIALISATION_FAILED' });
/** src/ai/gateway/materialisers/edit-workout-plan.materialiser.ts: the first Apply is still at work; the workout has moved on. */
export const applyAtWork = () => serverError(409, { message: 'Conflict Exception', error: 'mwb_materialise_conflict' });
export const workoutMovedOn = () => serverError(409, { message: 'Conflict Exception', error: 'gateway_concurrent_edit_retry' });
/** POST /v1/wearables/insights/approve (src/wearables/insights/wearable-insights.controller.ts). */
export const suggestionChanged = () => serverError(400, { message: 'Bad Request Exception', error: 'WEARABLE_SUGGESTION_MISMATCH' });
