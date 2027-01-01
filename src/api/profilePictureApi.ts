/**
 * PROFILE-PICTURE-M: an account's own profile picture, and other people's. Who may see whom is decided on the server: an id
 * that is missing in the answer of `people` has no picture for this viewer, for no stated reason. Upload link, key and
 * picture links are never logged and never kept.
 */
import { z } from 'zod';
import api from '../services/api';
import { call } from './apiCall';

const OwnSchema = z.object({
  /** Null: none. `url` null: there is one, but no link just now. */
  picture: z.object({ url: z.string().nullable() }).passthrough().nullable(),
  show_in_community: z.boolean(),
  can_add: z.boolean(),
}).passthrough();
export type OwnPicture = z.infer<typeof OwnSchema>;
const LinkSchema = z.object({ upload_url: z.string(), key: z.string() }).passthrough();
const PeopleSchema = z.object({ pictures: z.record(z.string(), z.string()) }).passthrough();

const OWN = '/me/profile-picture';
/** The server looks at the picture before it saves it: up to 25 seconds. */
const CHECK_MS = 40_000;

export const profilePictureApi = {
  own: (): Promise<OwnPicture> => call(OwnSchema, () => api.get<unknown>(OWN), 'profile_picture'),
  uploadLink: (sizeBytes: number) => call(LinkSchema, () => api.post<unknown>(`${OWN}/upload-url`, { mime: 'image/jpeg', size_bytes: sizeBytes }), 'profile_picture'),
  save: (key: string): Promise<OwnPicture> => call(OwnSchema, () => api.put<unknown>(OWN, { key }, { timeout: CHECK_MS }), 'profile_picture'),
  remove: (): Promise<OwnPicture> => call(OwnSchema, () => api.delete<unknown>(OWN), 'profile_picture'),
  showInCommunity: (on: boolean): Promise<OwnPicture> => call(OwnSchema, () => api.patch<unknown>(OWN, { show_in_community: on }), 'profile_picture'),
  people: (ids: string[]): Promise<Record<string, string>> =>
    call(PeopleSchema, () => api.get<unknown>('/me/people-pictures', { params: { ids: ids.join(',') } }), 'people_pictures').then((r) => r.pictures),
};
