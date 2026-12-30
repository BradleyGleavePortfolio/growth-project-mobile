// @ts-nocheck -- a seat's own tool, not for the branch
Object.assign(process.env, { WALK_FROM: '30001', WALK_COUNT: '180', WALK_STEPS: '45', WALK_TURNS: '0', WALK_SWAPS: '0' });
require('./lineSmallWalk.ls.test');
export {};
