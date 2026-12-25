import { describe, expect, it } from 'vitest';
import { normalizePhone, phoneSchema, registerSchema } from './index';

describe('normalizePhone', () => {
  it.each([
    ['06 12345678', '+31612345678'],
    ['06-1234 5678', '+31612345678'],
    ['+31 6 12345678', '+31612345678'],
    ['+31 (0)6 12345678', '+31612345678'],
    ['0031612345678', '+31612345678'],
    ['+32 470 12 34 56', '+32470123456'],
    ['(020) 123 4567', '+31201234567'],
  ])('reads %s as %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(['', 'abc', '612345678', '06 123', '+0612345678', '+1234567890123456'])(
    'refuses %j',
    (input) => {
      expect(normalizePhone(input)).toBeNull();
    },
  );

  it('uses another country code for national numbers when asked', () => {
    expect(normalizePhone('0470 12 34 56', '32')).toBe('+32470123456');
  });
});

describe('phoneSchema', () => {
  it('turns an empty field into null and refuses nonsense with its own code', () => {
    expect(phoneSchema.parse('')).toBeNull();
    expect(phoneSchema.parse(null)).toBeNull();
    const result = phoneSchema.safeParse('hello');
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('invalid_phone');
  });

  it('is optional when registering', () => {
    const base = {
      email: 'a@b.nl',
      password: 'correct-horse-battery',
      firstName: 'A',
      username: 'abc',
      timezone: 'Europe/Amsterdam',
      language: 'nl',
      consent: { ageAndPolicy: true, healthData: true },
    };
    expect(registerSchema.parse(base).phone).toBeUndefined();
    expect(registerSchema.parse({ ...base, phone: '06 12345678' }).phone).toBe('+31612345678');
  });
});
