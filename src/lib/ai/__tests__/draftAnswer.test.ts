/** ROMAN-REFUSED-M: one place says why Roman wrote nothing, and what became of a Send. Answers are the server's own. */
import { askFault, sendAnswer } from '../draftAnswer';
import * as server from '../../../testSupport/romanAnswers';

describe('askFault: why Roman wrote nothing', () => {
  it.each([
    ["the client's switch", server.clientSwitchOff(), { kind: 'refusal', refusal: { kind: 'consent_required' } }],
    ["the coach's own Roman", server.coachRomanOff(), { kind: 'refusal', refusal: { kind: 'coach_consent_required' } }],
    ['the credits, with no day on the wire', server.creditsUsedUp(), { kind: 'credits', resetsAt: null }],
    ['the credits, with their day', server.creditsUsedUp('2027-01-01T00:00:00.000Z'), { kind: 'credits', resetsAt: '2027-01-01T00:00:00.000Z' }],
    ['a refused field, a list in message', server.refusedField(), { kind: 'cannot' }],
    ['a block', server.blockedPair(), { kind: 'cannot' }],
    ['a client who is not there', server.notFound(), { kind: 'cannot' }],
    ['nothing to draft', server.serverError(422, { code: 'CHECK_IN_NOTHING_TO_DRAFT', message: 'Nothing to draft.', error: 'Unprocessable Entity' }), { kind: 'cannot' }],
    ['too many asks', server.tooMany(), { kind: 'busy' }],
    ['no answer', server.noAnswer(), { kind: 'passing' }],
    ['a time-out', server.noAnswer('ECONNABORTED'), { kind: 'passing' }],
    ['a breakdown', server.brokeDown(), { kind: 'passing' }],
    ['anything else', new Error('x'), { kind: 'passing' }],
    ['nothing', undefined, { kind: 'passing' }],
  ])('%s', (_name, err, fault) => expect(askFault(err)).toEqual(fault));

  it('a service problem keeps its reference', () => {
    expect(askFault(server.egressBlocked())).toMatchObject({ kind: 'refusal', refusal: { kind: 'egress_blocked', reference: 'c0ffee00-1111-4222-8333-444455556666' } });
  });
});

describe('sendAnswer: what became of the message', () => {
  it.each([
    ['already approved', server.alreadyApproved(), 'sent'],
    ['turned down before', server.alreadyRejected(), 'refused'],
    ['a block', server.blockedPair(), 'refused'],
    ['no such draft', server.notFound(), 'refused'],
    ['no answer', server.noAnswer(), 'unknown'],
    ['a time-out', server.noAnswer('ECONNABORTED'), 'unknown'],
    ['the server broke down', server.materialiseFailed(), 'unknown'],
    ['an earlier Send is still at work', server.raceInFlight(), 'unknown'],
    ['an answer nobody can read', new Error('bad shape'), 'unknown'],
    ['a refused field', server.refusedField(), 'notSent'],
    ['too many', server.tooMany(), 'notSent'],
    ['"already approved" with another status is no proof', server.serverError(500, { message: 'Draft already approved', error: 'x' }), 'unknown'],
  ])('%s', (_name, err, answer) => expect(sendAnswer(err)).toBe(answer));

  it('after a lost answer, only an answer that read the draft says that nothing went', () => {
    const after = [server.tooMany(), server.notFound(), server.serverError(401, { message: 'Unauthorized', error: 'Unauthorized' }), server.noAnswer()];
    expect(after.map((err) => sendAnswer(err, true))).toEqual(['unknown', 'unknown', 'unknown', 'unknown']);
    expect([server.alreadyApproved(), server.alreadyRejected(), server.refusedField()].map((err) => sendAnswer(err, true))).toEqual(['sent', 'refused', 'notSent']);
  });
});
