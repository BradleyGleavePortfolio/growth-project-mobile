import type { buildProfileUpdatePayload } from '../../lib/profileCompletion';

/** The day of a box, sent by Edit profile, as the server keeps it (new Date(data.dob), profile.service.ts). */
export function dayAgain(build: typeof buildProfileUpdatePayload, dob: string): string {
  const sent = build({ sex: null, dob, targetWeight: '', dietType: null, workoutDaysPerWeek: null, gymMembership: null, currentWeight: '', heightCm: '', activityLevel: null, primaryGoal: null, dietRestrictions: [], dietRestrictionsAnswered: false });
  return new Date(String(sent.dob)).toISOString();
}
