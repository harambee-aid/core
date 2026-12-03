import { describe, expect, it } from 'vitest';
import { isSupportedCountry, normalizePhone, type CountryCode } from '../src/index.js';

describe('isSupportedCountry', () => {
  it.each([
    ['KE', true],
    ['ZZ', false],
    ['ke', false],
  ] as const)('checks the country code %s', (code, supported) => {
    expect(isSupportedCountry(code)).toBe(supported);
  });

  it('narrows an arbitrary string to CountryCode for callers', () => {
    const supportedCode = (code: string): CountryCode | undefined => {
      if (isSupportedCountry(code)) return code;
      return undefined;
    };
    expect(supportedCode('KE')).toBe('KE');
    expect(supportedCode('ZZ')).toBeUndefined();
  });
});

describe('normalizePhone', () => {
  it('keeps a valid international number', () => {
    expect(normalizePhone('+254712345678')).toEqual({ ok: true, e164: '+254712345678' });
    expect(normalizePhone('+380501234567')).toEqual({ ok: true, e164: '+380501234567' });
  });

  it('strips spaces, dashes and brackets', () => {
    expect(normalizePhone('+254 712-345 678')).toEqual({ ok: true, e164: '+254712345678' });
    expect(normalizePhone('(050) 123 45 67', 'UA')).toEqual({ ok: true, e164: '+380501234567' });
  });

  it('uses the default country for local numbers', () => {
    expect(normalizePhone('0712 345 678', 'KE')).toEqual({ ok: true, e164: '+254712345678' });
    expect(normalizePhone('0701 234 5678', 'NG')).toEqual({ ok: true, e164: '+2347012345678' });
  });

  it('turns a 00 prefix into a plus', () => {
    expect(normalizePhone('00254712345678')).toEqual({ ok: true, e164: '+254712345678' });
  });

  it('asks for a country when the number is local and none is set', () => {
    expect(normalizePhone('0712345678')).toEqual({ ok: false, reason: 'needs_country' });
  });

  it('rejects empty, garbage and impossible numbers', () => {
    expect(normalizePhone('   ')).toEqual({ ok: false, reason: 'empty' });
    expect(normalizePhone('call me', 'KE')).toEqual({ ok: false, reason: 'unparseable' });
    expect(normalizePhone('+2547123')).toEqual({ ok: false, reason: 'invalid' });
    expect(normalizePhone('+254000000000')).toEqual({ ok: false, reason: 'invalid' });
  });
});
