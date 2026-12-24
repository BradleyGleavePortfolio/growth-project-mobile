jest.mock('../../../lib/refusedRead', () => jest.requireActual('./mutatedRefusedRead').mutated('no410'));
require('./communityPagesStyleC.test');
export {};
