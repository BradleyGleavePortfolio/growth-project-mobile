it('is killed from outside', () => { process.kill(process.pid, 'SIGKILL'); for (;;); });
