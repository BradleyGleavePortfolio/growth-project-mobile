/**
 * IMPORT-NOTE-M (#ALM-D84 op 3): setup stops offering K7 while import from
 * another app is not ready, even with the import switch on and clients today.
 * importOn is set here, never read from the env.
 */
import {
  STEP_ORDER,
  isStepVisible,
  nextStep,
  previousStep,
  progressFor,
  resumeStep,
  visibleSteps,
  type FlowContext,
} from '../flow';
import type { ClientsToday, CoachConsultAnswers } from '../types';

const on: FlowContext = { built: new Set(STEP_ORDER), importOn: true };
const onCredits: FlowContext = { ...on, creditsOn: true };
const withClients: CoachConsultAnswers = { clients_today: '1_10' };

describe('setup without K7 (import switch on)', () => {
  it.each<ClientsToday>(['1_10', '11_25', '26_50', '50_plus'])('F1 hides K7 for clients today %s', (clients) => {
    const a: CoachConsultAnswers = { clients_today: clients };
    expect(isStepVisible('K7', a, on)).toBe(false);
    expect(visibleSteps(a, on)).not.toContain('K7');
    expect(visibleSteps(a, onCredits)).not.toContain('K7');
  });

  it('F2 Continue on K6 reaches K8, or KR when the credit pool loaded', () => {
    expect(nextStep('K6', withClients, on)).toBe('K8');
    expect(nextStep('K6', withClients, onCredits)).toBe('KR');
    expect(nextStep('KR', withClients, onCredits)).toBe('KC');
  });

  it('F3 a draft saved on K7 resumes on K6', () => {
    expect(resumeStep('K7', withClients, on)).toBe('K6');
    expect(resumeStep('K7', withClients, onCredits)).toBe('K6');
  });

  it('F4 Back from K8, and from KR with the credit pool, lands on K6', () => {
    expect(previousStep('K8', withClients, on)).toBe('K6');
    expect(previousStep('KC', withClients, onCredits)).toBe('KR');
    expect(previousStep('KR', withClients, onCredits)).toBe('K6');
  });

  it('F5 the chapter 5 bar on K6 counts 1, or 3 with KR and KC', () => {
    expect(progressFor('K6', withClients, on)).toEqual({ chapter: 5, position: 1, count: 1, total: 5 });
    expect(progressFor('K6', withClients, onCredits)).toEqual({ chapter: 5, position: 1, count: 3, total: 5 });
  });

  it.each<[string, CoachConsultAnswers]>([
    ['unset', {}],
    ['none', { clients_today: 'none' }],
  ])('F6 clients today %s is unchanged: K7 hidden, K6 goes to K8', (_label, a) => {
    expect(isStepVisible('K7', a, on)).toBe(false);
    expect(nextStep('K6', a, on)).toBe('K8');
    expect(resumeStep('K7', a, on)).toBe('K6');
  });

  it('F7 a draft saved on K6, KR or KC (credit pool) or K8 resumes where it was', () => {
    expect(resumeStep('K6', withClients, on)).toBe('K6');
    expect(resumeStep('KR', withClients, onCredits)).toBe('KR');
    expect(resumeStep('KC', withClients, onCredits)).toBe('KC');
    expect(resumeStep('K8', withClients, on)).toBe('K8');
  });
});
