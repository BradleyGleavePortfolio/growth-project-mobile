jest.mock('../../../lib/refusedRead', () => jest.requireActual('./mutatedRefusedRead').mutated('meGone'));
require('./COMMUNITYCM.unsent.test');
export {};
