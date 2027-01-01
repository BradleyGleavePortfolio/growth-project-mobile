#define _GNU_SOURCE
#include <stdlib.h>
#include <sys/syscall.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>
static long off(void) { static long o; static int r; if (!r) { const char *s = getenv("CLOCK_OFFSET"); o = s ? atol(s) : 0; r = 1; } return o; }
int clock_gettime(clockid_t c, struct timespec *t) { int r = syscall(SYS_clock_gettime, c, t); if (!r && (c == CLOCK_REALTIME || c == CLOCK_REALTIME_COARSE)) t->tv_sec += off(); return r; }
int gettimeofday(struct timeval *restrict v, void *restrict z) { struct timespec t; clock_gettime(CLOCK_REALTIME, &t); if (v) { v->tv_sec = t.tv_sec; v->tv_usec = t.tv_nsec / 1000; } return 0; }
time_t time(time_t *p) { struct timespec t; clock_gettime(CLOCK_REALTIME, &t); if (p) *p = t.tv_sec; return t.tv_sec; }
