/**
 * PHONE-FINDS-3-M: the server has just taken notices as read. Every bell on the phone hears it and asks for its number again at
 * once; asked only every 30 seconds, a bell kept its old number after Mark all read.
 */
export const onNoticesRead = new Set<() => void>();
export const noticesWereRead = (): void => onNoticesRead.forEach((ask) => ask());
