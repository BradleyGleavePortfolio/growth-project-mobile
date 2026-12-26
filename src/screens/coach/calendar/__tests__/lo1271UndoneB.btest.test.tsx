/** LO review: the builder's own file with one part undone. It must be red. 2a: the month is read while another tab stands */
jest.mock('../../../../hooks/useCoachMonth', () => { const a = jest.requireActual('../../../../hooks/useCoachMonth'); return { ...a, useCoachMonth: (first: Date) => a.useCoachMonth(first, true) }; });
require('./monthPage.test');
export {};
