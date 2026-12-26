/** LO review: the builder's own file with one part undone. It must be red. 3a: the grey days count at the top */
jest.mock('../calendarMonth', () => { const a = jest.requireActual('../calendarMonth'); return { ...a, monthLine: (days: object[]) => a.monthLine(days.map((d) => ({ ...d, own: true }))) }; });
require('./monthPage.test');
export {};
