/** LS lens: a request counts as a session: monthPage.test.tsx must turn red. */
jest.mock('../calendarMonth', () => { const real = jest.requireActual('../calendarMonth'); return { ...real, monthDays: (...a: unknown[]) => real.monthDays(...a).map((d: { list: unknown[] }) => ({ ...d, sessions: d.list.length })) }; });
require('./monthPage.test');

export {};
