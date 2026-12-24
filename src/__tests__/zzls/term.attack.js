it('is ended from outside with SIGTERM', async () => { process.kill(process.pid, 'SIGTERM'); await new Promise((r) => setTimeout(r, 5000)); });
