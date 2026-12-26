/** LS lens: C1 of #1258 undone: the cases of moveInRow.test.tsx that hold it must turn red. */
jest.mock('../WeekPage', () => jest.requireActual('../ls1271WeekUndone'));
require('./moveInRow.test');

export {};
