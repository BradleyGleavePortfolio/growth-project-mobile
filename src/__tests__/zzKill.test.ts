it('KILL: this worker is killed from outside', () => { process.kill(process.pid, 'SIGKILL'); });
