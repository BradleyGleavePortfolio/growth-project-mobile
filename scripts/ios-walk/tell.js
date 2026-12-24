// Runs inside Maestro, between two steps: tells walk.js, on this machine, which step begins or has ended.
/* global http, TELL */
if (!http.get(TELL).ok) throw new Error('The walk could not take its picture.');
