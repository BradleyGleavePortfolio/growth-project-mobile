/** LO review: the builder's own file with one part undone. It must be red. 4d: a request counts as a session */
jest.mock('../calendarMonth', () => { const a = jest.requireActual('../calendarMonth'); return { ...a, monthDays: (...x: unknown[]) => a.monthDays(...x).map((d: { list: unknown[] }) => ({ ...d, sessions: d.list.length })) }; });
require('./monthPage.test');
export {};
