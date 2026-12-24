// Runs inside Maestro, between two steps: tells walk.js, on this machine, which page to open, which step begins or has ended.
/* global http, TELL */
if (!http.get(TELL).ok) throw new Error('walk.js could not open the page or take the picture.');
