jest.mock('../../../lib/refusedRead', () => jest.requireActual('./mutatedRefusedRead').mutated('none'));
require('./communityPagesStyleC.test');
export {};
