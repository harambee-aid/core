import { normalizePhone, type CountryCode } from './phone.js';
import type { Beneficiary, Rejection, RejectionCode } from './types.js';

export type ContactType = 'PHONE_NUMBER' | 'EMAIL';

export type VerificationField = 'DATE_OF_BIRTH' | 'YEAR_MONTH' | 'PIN' | 'NATIONAL_ID_NUMBER';

export type DateFormat = 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY';

export interface ValidationRules {
  contact: ContactType;
  defaultCountry?: CountryCode;
  verification?: VerificationField;
  dateFormat?: DateFormat;
  now?: Date;
}

export type ValidationResult =
  | { ok: true; beneficiary: Beneficiary }
  | { ok: false; rejection: Rejection };

// these mirror what the stellar disbursement platform accepts, so we reject
// here what it would reject when the file is uploaded
const SDP_PHONE = /^\+[1-9][0-9]{9,14}$/;
const SDP_EMAIL =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

const PIN_MIN = 4;
const PIN_MAX = 8;
const NATIONAL_ID_MAX = 50;

const encoder = new TextEncoder();
const byteLength = (text: string): number => encoder.encode(text).length;

function reject(b: Beneficiary, code: RejectionCode, detail?: string): ValidationResult {
  const rejection: Rejection = { submissionId: b.submissionId, code };
  if (detail !== undefined) rejection.detail = detail;
  return { ok: false, rejection };
}

function realDate(year: number, month: number, day: number): Date | undefined {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  const same =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return same ? date : undefined;
}

// parses a date string according to the given format and returns YYYY-MM-DD or undefined
function parseDateFormat(value: string, format: DateFormat): string | undefined {
  let year: number, month: number, day: number;

  if (format === 'YYYY-MM-DD') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) return undefined;
    year = Number(m[1]);
    month = Number(m[2]);
    day = Number(m[3]);
  } else if (format === 'DD/MM/YYYY') {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    if (!m) return undefined;
    day = Number(m[1]);
    month = Number(m[2]);
    year = Number(m[3]);
  } else {
    // MM/DD/YYYY
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    if (!m) return undefined;
    month = Number(m[1]);
    day = Number(m[2]);
    year = Number(m[3]);
  }

  if (!realDate(year, month, day)) return undefined;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function checkVerification(
  field: VerificationField,
  value: string,
  now: Date,
  dateFormat: DateFormat = 'YYYY-MM-DD',
): { normalized?: string; error?: string } {
  switch (field) {
    case 'DATE_OF_BIRTH': {
      const iso = parseDateFormat(value, dateFormat);
      if (!iso) return { error: `expected a real date as ${dateFormat}` };
      const date = new Date(iso);
      return date > now ? { error: 'date is in the future' } : { normalized: iso };
    }
    case 'YEAR_MONTH': {
      const m = /^(\d{4})-(\d{2})$/.exec(value);
      const date = m && realDate(Number(m[1]), Number(m[2]), 1);
      if (!date) return { error: 'expected a real month as YYYY-MM' };
      return date > now ? { error: 'month is in the future' } : { normalized: value };
    }
    case 'PIN': {
      const length = byteLength(value);
      return length < PIN_MIN || length > PIN_MAX
        ? { error: `pin must be ${PIN_MIN} to ${PIN_MAX} characters` }
        : { normalized: value };
    }
    case 'NATIONAL_ID_NUMBER':
      return byteLength(value) > NATIONAL_ID_MAX
        ? { error: `national id is longer than ${NATIONAL_ID_MAX} characters` }
        : { normalized: value };
  }
}

export function validateBeneficiary(b: Beneficiary, rules: ValidationRules): ValidationResult {
  const out: Beneficiary = { ...b };

  if (rules.contact === 'PHONE_NUMBER') {
    if (b.phone === undefined) return reject(b, 'missing_contact', 'no phone number');
    const phone = normalizePhone(b.phone, rules.defaultCountry);
    if (!phone.ok) return reject(b, 'invalid_phone', phone.reason);
    if (!SDP_PHONE.test(phone.e164)) {
      return reject(b, 'invalid_phone', 'not accepted by the disbursement platform');
    }
    out.phone = phone.e164;
  } else {
    if (b.email === undefined) return reject(b, 'missing_contact', 'no email address');
    const email = b.email.trim().toLowerCase();
    if (!SDP_EMAIL.test(email)) return reject(b, 'invalid_email');
    out.email = email;
  }

  if (rules.verification !== undefined) {
    const value =
      b.verification ?? (rules.verification === 'NATIONAL_ID_NUMBER' ? b.nationalId : undefined);
    if (value === undefined) return reject(b, 'missing_verification');

    const result = checkVerification(
      rules.verification,
      value,
      rules.now ?? new Date(),
      rules.dateFormat,
    );
    if (result.error) return reject(b, 'invalid_verification', result.error);
    if (result.normalized !== undefined) out.verification = result.normalized;
  }

  return { ok: true, beneficiary: out };
}
