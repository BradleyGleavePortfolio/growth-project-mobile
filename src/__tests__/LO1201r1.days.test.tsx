/**
 * @jest-environment ./src/__tests__/helpers/profileDateZones.cjs
 *
 * LO round 1 of growth-project-mobile#1201 (LO lens): 400 days of birth in nine time zones: the row of the server, the
 * box, the request and the row again hold one day; the age counts by the day on the phone.
 */
import { dayAgain } from './helpers/LO1201days';
import { ageOn } from '../lib/consultation/engine';
import { buildProfileUpdatePayload, resolveProfileFields } from '../lib/profileCompletion';
import { calculateAge } from '../utils/nutrition';
import { confirmsMinClientAge } from '../lib/ageGate';
import { formatBirthDate } from '../screens/client/profileDisplay';

const setZone = (globalThis as unknown as { setZone: (zone: string) => void }).setZone;
const ZONES = ['Pacific/Honolulu', 'America/Los_Angeles', 'America/New_York', 'America/Sao_Paulo', 'Europe/Berlin', 'Africa/Cairo', 'Asia/Kolkata', 'Pacific/Auckland', 'Pacific/Kiritimati'];
afterAll(() => setZone('UTC'));

it.each(ZONES)('%s', (zone) => {
  setZone(zone);
  let seed = 7;
  const r = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let i = 0; i < 400; i++) {
    const y = 1917 + r(97), m = 1 + r(12), d = 1 + r(new Date(Date.UTC(y, m, 0)).getUTCDate());
    const day = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const stored = new Date(`${day}T00:00:00.000Z`).toISOString(); // consultation-answers.ts
    for (const p of [{ date_of_birth: stored }, { dob: stored, date_of_birth: stored }, { dob: day, date_of_birth: day }, { dob: day, date_of_birth: stored }]) {
      expect(resolveProfileFields(p).dob).toBe(day);
    }
    expect(dayAgain(buildProfileUpdatePayload, day)).toBe(stored); // sent, and kept by profile.service.ts
    expect(formatBirthDate(stored)).toMatch(new RegExp(` ${d}, ${y}$`));
    const now = new Date();
    let years = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) years -= 1;
    expect([calculateAge(stored), calculateAge(day), ageOn(day, now)]).toEqual([years, years, years]);
    // The gate: the same yes or no for the text with a time and without, and never yes before the server says yes.
    for (const shift of [-1, 0, 1]) {
      const at = new Date(Date.UTC(y + 16, m - 1, d + shift, 12));
      const server = at.getUTCFullYear() - y - ((at.getUTCMonth() + 1 < m || (at.getUTCMonth() + 1 === m && at.getUTCDate() < d)) ? 1 : 0) >= 16;
      expect([confirmsMinClientAge(stored, at), confirmsMinClientAge(day, at)]).toEqual([server, server]);
    }
  }
});
