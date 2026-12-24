require('fs').appendFileSync(`/tmp/zzheap-${process.pid}`, `${Math.round(process.memoryUsage().heapUsed / 1e6)}\n`);
