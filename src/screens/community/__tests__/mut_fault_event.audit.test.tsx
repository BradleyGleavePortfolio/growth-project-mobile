jest.mock('../../../lib/refusedRead', () => jest.requireActual('./mutatedRefusedRead').mutated('fault'));
require('./communityPagesStyleC.test');
export {};
