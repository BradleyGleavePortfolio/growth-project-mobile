/** LS lens: the month is read while another tab stands: monthPage.test.tsx must turn red. */
jest.mock('../../../../hooks/useCoachMonth', () => { const real = jest.requireActual('../../../../hooks/useCoachMonth'); return { ...real, useCoachMonth: (first: Date) => real.useCoachMonth(first, true) }; });
require('./monthPage.test');

export {};
