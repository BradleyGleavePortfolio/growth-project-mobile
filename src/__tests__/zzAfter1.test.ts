it('AFTER: runs, and says whether its worker is new', () => { console.log('ZZAFTER', process.pid, (require('fs') as { zzLeak?: unknown }).zzLeak ? 'old worker' : 'clean worker'); });
