/**
 * NAME-FALLBACK-M (t1): the one name helper. The server saves the email address as the name when a Google or Apple
 * sign-up has no name, and the address's part before the @ when it adopts an unfinished email sign-up
 * (backend src/auth/auth.service.ts). Those are not names: the helper answers null, never the address.
 */
import { firstNameFor, firstNameOrNull, fullNameFor, initialsFor, isAddressName, nameOrNull } from '../userName';

const ADDRESS = 'sam.carter@example.org';

describe('a real name', () => {
  it('first and full name from firstName and lastName', () => {
    const person = { firstName: 'Sam', lastName: 'Carter', email: ADDRESS };
    expect(firstNameFor(person)).toBe('Sam');
    expect(fullNameFor(person)).toBe('Sam Carter');
    expect(initialsFor(person)).toBe('SC');
  });

  it('first and full name from name when the phone has no firstName (no server answer sends one)', () => {
    const person = { name: 'Sam Carter', email: ADDRESS };
    expect(firstNameFor(person)).toBe('Sam');
    expect(fullNameFor(person)).toBe('Sam Carter');
    expect(initialsFor(person)).toBe('SC');
  });

  it('firstName wins over name; a one-word name has one initial', () => {
    expect(firstNameFor({ firstName: 'Samantha', name: 'Sam Carter' })).toBe('Samantha');
    expect(fullNameFor({ firstName: 'Samantha', name: 'Sam Carter' })).toBe('Samantha');
    expect(initialsFor({ name: 'Sam' })).toBe('S');
  });

  it('surrounding spaces are trimmed and runs of spaces drawn as one', () => {
    expect(firstNameFor({ name: '  Sam   Carter  ' })).toBe('Sam');
    expect(fullNameFor({ name: '  Sam   Carter  ' })).toBe('Sam Carter');
    expect(nameOrNull('  Ana  Silva ')).toBe('Ana Silva');
    expect(firstNameOrNull(' Ana Silva')).toBe('Ana');
  });

  it('a name that differs from the address part only in case is a name the person typed', () => {
    expect(firstNameFor({ name: 'Sam', email: 'sam@example.org' })).toBe('Sam');
  });
});

describe('an address is never a name', () => {
  it.each([
    ['the address itself (Google sign-up with no Google name)', { name: ADDRESS, email: ADDRESS }],
    ['an Apple private relay address (Apple sign-up with no name)', { name: 'x7k2q9@privaterelay.example.org' }],
    ['an address with no account email to compare', { name: ADDRESS }],
    ['the account email in other letter case', { name: 'Sam.Carter@Example.org', email: ADDRESS }],
    ['the address with spaces around it', { name: `  ${ADDRESS} `, email: ADDRESS }],
    ['the part before the @ the server saved from the address', { name: 'sam.carter', email: ADDRESS }],
    ['an address in firstName', { firstName: ADDRESS, email: ADDRESS }],
    ['an address in firstName and in name', { firstName: ADDRESS, lastName: '', name: ADDRESS, email: ADDRESS }],
  ])('%s gives no name', (_label, person) => {
    expect(firstNameFor(person)).toBeNull();
    expect(fullNameFor(person)).toBeNull();
    expect(initialsFor(person)).toBe('');
  });

  it('a bare name string that is an address gives no name', () => {
    expect(nameOrNull('coach@example.org')).toBeNull();
    expect(firstNameOrNull('coach@example.org')).toBeNull();
    expect(firstNameOrNull('sam.carter', ADDRESS)).toBeNull();
    expect(isAddressName('coach@example.org')).toBe(true);
    expect(isAddressName('Sam Carter')).toBe(false);
    expect(isAddressName('Sam @ the gym')).toBe(false);
  });
});

describe('no name', () => {
  it.each([
    ['empty name', { name: '' }],
    ['spaces only', { name: '   ', firstName: '  ' }],
    ['no name fields', { email: ADDRESS }],
    ['no person', null],
    ['not loaded yet', undefined],
  ])('%s gives null', (_label, person) => {
    expect(firstNameFor(person)).toBeNull();
    expect(fullNameFor(person)).toBeNull();
    expect(initialsFor(person)).toBe('');
  });

  it('a missing bare name gives null', () => {
    expect(nameOrNull(undefined)).toBeNull();
    expect(nameOrNull(null)).toBeNull();
    expect(firstNameOrNull('')).toBeNull();
  });

  it.each<[string, unknown, unknown]>([
    ['a number', 42, ADDRESS],
    ['an object', { first: 'Sam' }, ADDRESS],
    ['true', true, undefined],
  ])('a damaged record: %s is no name', (_label, name, email) => {
    const person = { firstName: name, name, email } as unknown as Parameters<typeof fullNameFor>[0];
    expect(nameOrNull(name as string, email as string)).toBeNull();
    expect(firstNameFor(person)).toBeNull();
    expect(fullNameFor(person)).toBeNull();
    expect(initialsFor(person)).toBe('');
  });

  it('a damaged record: an address that is not text takes no name away', () => {
    expect(nameOrNull('Sam Carter', 42 as unknown as string)).toBe('Sam Carter');
  });
});
