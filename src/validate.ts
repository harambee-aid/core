import { normalizePhone, type CountryCode } from './phone.js';
import { checkNationalIdFormat } from './national-id.js';
import type { Beneficiary, Rejection, RejectionCode } from './types.js';

export type ContactType =
  | 'PHONE_NUMBER'
  | 'EMAIL'
  | 'PHONE_NUMBER_AND_WALLET_ADDRESS'
  | 'EMAIL_AND_WALLET_ADDRESS';

export type VerificationField = 'DATE_OF_BIRTH' | 'YEAR_MONTH' | 'PIN' | 'NATIONAL_ID_NUMBER';

export interface ValidationRules {
  contact: ContactType;
  defaultCountry?: CountryCode;
  verification?: VerificationField;
  nationalIdCountry?: CountryCode;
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

// Stellar StrKey: G... (account) or C... (contract), 56 base32 chars (A-Z2-7)
const STELLAR_STRKEY = /^[GC][A-Z2-7]{55}$/;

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

function checkVerification(
  field: VerificationField,
  value: string,
  now: Date,
  nationalIdCountry?: CountryCode,
): string | undefined {
  switch (field) {
    case 'DATE_OF_BIRTH': {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
      const date = m && realDate(Number(m[1]), Number(m[2]), Number(m[3]));
      if (!date) return 'expected a real date as YYYY-MM-DD';
      return date > now ? 'date is in the future' : undefined;
    }
    case 'YEAR_MONTH': {
      const m = /^(\d{4})-(\d{2})$/.exec(value);
      const date = m && realDate(Number(m[1]), Number(m[2]), 1);
      if (!date) return 'expected a real month as YYYY-MM';
      return date > now ? 'month is in the future' : undefined;
    }
    case 'PIN': {
      const length = byteLength(value);
      return length < PIN_MIN || length > PIN_MAX
        ? `pin must be ${PIN_MIN} to ${PIN_MAX} characters`
        : undefined;
    }
    case 'NATIONAL_ID_NUMBER': {
      if (byteLength(value) > NATIONAL_ID_MAX) {
        return `national id is longer than ${NATIONAL_ID_MAX} characters`;
      }
      if (nationalIdCountry !== undefined) {
        return checkNationalIdFormat(value, nationalIdCountry);
      }
      return undefined;
    }
  }
}

function validateWalletAddress(b: Beneficiary): ValidationResult | undefined {
  if (b.walletAddress === undefined) {
    return reject(b, 'missing_contact', 'no wallet address');
  }
  if (!STELLAR_STRKEY.test(b.walletAddress)) {
    return reject(b, 'invalid_address', 'wallet address must be a valid Stellar StrKey (G... or C..., 56 characters)');
  }
  // contract addresses (C...) cannot have a memo
  if (b.walletAddress.startsWith('C') && b.walletAddressMemo !== undefined) {
    return reject(b, 'invalid_address', 'memos are not supported for contract addresses');
  }
  return undefined;
}

export function validateBeneficiary(b: Beneficiary, rules: ValidationRules): ValidationResult {
  const out: Beneficiary = { ...b };

  if (rules.contact === 'PHONE_NUMBER' || rules.contact === 'PHONE_NUMBER_AND_WALLET_ADDRESS') {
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

  if (rules.contact === 'PHONE_NUMBER_AND_WALLET_ADDRESS' || rules.contact === 'EMAIL_AND_WALLET_ADDRESS') {
    const walletResult = validateWalletAddress(b);
    if (walletResult !== undefined) return walletResult;
  }

  if (rules.verification !== undefined) {
    const value =
      b.verification ?? (rules.verification === 'NATIONAL_ID_NUMBER' ? b.nationalId : undefined);
    if (value === undefined) return reject(b, 'missing_verification');

    const problem = checkVerification(rules.verification, value, rules.now ?? new Date(), rules.nationalIdCountry);
    if (problem) return reject(b, 'invalid_verification', problem);
    out.verification = value;
  }

  return { ok: true, beneficiary: out };
}
