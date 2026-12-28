jest.mock('../../../config/importAvailability', () => ({ IMPORT_FROM_OTHER_APPS_READY: true }));
/**
 * CREDITBUILD-143 and ROMAN-MEET-M: KR "Meet Roman." and KC "Your AI credits."
 * sit after K6/K7 and before K8, in chapter 5, only for a head coach whose pool
 * loaded; the server stores K7 for both (its PUT accepts K0-K8 only).
 */
const mockPut = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), put: (...a: unknown[]) => mockPut(...a), post: jest.fn() },
}));
jest.mock('../../../api/coachSetupApi', () => ({ advanceWizardTo: jest.fn(), coachSetupApi: { complete: jest.fn() } }));

import { STEP_ORDER, nextStep, previousStep, progressFor, resumeStep, segmentFill, visibleSteps, wireStep, type FlowContext } from '../flow';
import { coachConsultApi } from '../api';

const on: FlowContext = { built: new Set(STEP_ORDER), importOn: true, creditsOn: true };
const off: FlowContext = { built: new Set(STEP_ORDER), importOn: true, creditsOn: false };
const notBuilt: FlowContext = { built: new Set(STEP_ORDER.filter((s) => s !== 'KR' && s !== 'KC')), importOn: true, creditsOn: true };
const romanOff: FlowContext = { built: new Set(STEP_ORDER.filter((s) => s !== 'KR')), importOn: true, creditsOn: true };
const withClients = { clients_today: '1_10' as const };
const noClients = { clients_today: 'none' as const };

describe('KR and KC in the coach consultation order', () => {
  it('come after K7 and before K8, Roman first, for a head coach with a pool', () => {
    expect(visibleSteps(withClients, on)).toEqual(['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'KR', 'KC', 'K8']);
    expect(nextStep('K6', noClients, on)).toBe('KR');
    expect(nextStep('KR', noClients, on)).toBe('KC');
    expect(nextStep('KC', noClients, on)).toBe('K8');
    expect(previousStep('K8', noClients, on)).toBe('KC');
    expect(previousStep('KC', withClients, on)).toBe('KR');
    expect(previousStep('KR', withClients, on)).toBe('K7');
    expect(previousStep('KR', noClients, on)).toBe('K6');
  });

  it('are skipped without a pool (sub-coach, loading, failed) or with the flag off', () => {
    for (const ctx of [off, notBuilt, { built: new Set(STEP_ORDER), importOn: true }]) {
      expect(visibleSteps(withClients, ctx)).toEqual(['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8']);
      expect(nextStep('K6', noClients, ctx)).toBe('K8');
    }
  });

  it("with Roman's switch off the credits still come, after K7 as before", () => {
    expect(visibleSteps(withClients, romanOff)).toEqual(['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'KC', 'K8']);
    expect(previousStep('KC', withClients, romanOff)).toBe('K7');
  });

  it('are the last parts of chapter 5: the bar on KR is part full, on KC full', () => {
    expect(progressFor('KR', withClients, on)).toEqual({ chapter: 5, position: 3, count: 4, total: 5 });
    expect(progressFor('KR', noClients, on)).toEqual({ chapter: 5, position: 2, count: 3, total: 5 });
    expect(segmentFill(progressFor('KR', noClients, on)!)).toEqual([1, 1, 1, 1, 2 / 3]);
    expect(progressFor('KC', withClients, on)).toEqual({ chapter: 5, position: 4, count: 4, total: 5 });
    expect(progressFor('KC', noClients, on)).toEqual({ chapter: 5, position: 3, count: 3, total: 5 });
    expect(progressFor('K6', noClients, on)).toEqual({ chapter: 5, position: 1, count: 3, total: 5 });
  });

  it.each(['KR', 'KC'] as const)('%s: a draft resumes there when it is shown, else at the step before it', (step) => {
    expect(resumeStep(step, withClients, on)).toBe(step);
    expect(resumeStep(step, withClients, off)).toBe('K7');
    expect(resumeStep(step, noClients, off)).toBe('K6');
  });
});

describe('KR and KC on the wire: the server knows only K0 to K8', () => {
  it('maps both to K7 and leaves the other steps alone', () => {
    const own = STEP_ORDER.filter((s) => s !== 'KR' && s !== 'KC');
    expect(own).toHaveLength(9);
    own.forEach((s) => expect(wireStep(s)).toBe(s));
    expect([wireStep('KR'), wireStep('KC')]).toEqual(['K7', 'K7']);
    expect(STEP_ORDER.map(wireStep)).not.toContain('KR');
  });

  it.each(['KR', 'KC'] as const)('saves a draft paused on %s as K7', async (step) => {
    mockPut.mockReset().mockResolvedValueOnce({ data: {} });
    await coachConsultApi.saveDraft({ display_name: 'Jordan' }, step);
    expect(mockPut).toHaveBeenCalledWith('/coach/consultation', expect.objectContaining({ step: 'K7' }));
  });
});
