// @ts-nocheck -- a seat's own tool, not for the branch
Object.assign(process.env, { WALK_FROM: '32001', WALK_COUNT: '160', WALK_STEPS: '60', WALK_TURNS: '1', WALK_SWAPS: '0' });
require('./lineSmallWalk.ls.test');
export {};
