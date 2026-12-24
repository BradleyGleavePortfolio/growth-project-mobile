import { value } from './envRead';
it('reads the switch of this run, not the one of the run that filled the cache', () => { console.log('LS-ENV', value); expect(value).toBe(process.env.LS_WANT); });
