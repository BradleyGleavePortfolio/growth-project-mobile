it('OOM: this worker fills its memory', () => { const keep: number[][] = []; for (;;) keep.push(new Array(1_000_000).fill(1.5)); }, 600000);
