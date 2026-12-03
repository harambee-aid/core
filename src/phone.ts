import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export type { CountryCode };
export { isSupportedCountry } from 'libphonenumber-js';

export type PhoneFailure = 'empty' | 'needs_country' | 'unparseable' | 'invalid';

export type PhoneResult =
  | { ok: true; e164: string }
  | { ok: false; reason: PhoneFailure };

export function normalizePhone(input: string, defaultCountry?: CountryCode): PhoneResult {
  const text = input.trim();
  if (text === '') return { ok: false, reason: 'empty' };

  // 00 is the international prefix in most of the world
  const dialled = text.startsWith('00') ? `+${text.slice(2)}` : text;

  if (!dialled.startsWith('+') && !defaultCountry) {
    return { ok: false, reason: 'needs_country' };
  }

  const parsed = parsePhoneNumberFromString(dialled, defaultCountry);
  if (!parsed) return { ok: false, reason: 'unparseable' };
  if (!parsed.isValid()) return { ok: false, reason: 'invalid' };
  return { ok: true, e164: parsed.number };
}
