export class BadRequestException extends Error { constructor(public body: unknown) { super(JSON.stringify(body)); } }
export const isCheckIn = (p: { asset_type: string; asset_id: string }) => p.asset_type === 'auto_message' && p.asset_id === 'check_in';
export const realNameOrEmpty = (name?: string | null, _email?: string | null) => name ?? '';
export const firstNameOf = (name: string) => name.split(' ')[0];
