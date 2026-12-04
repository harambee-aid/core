import { describe, expect, it } from 'vitest';
import { validateBeneficiary, type Beneficiary, type ValidationRules } from '../src/index.js';

const now = new Date('2026-12-01T10:00:00Z');
const base: Beneficiary = { submissionId: 's1' };

const phoneRules: ValidationRules = { contact: 'PHONE_NUMBER', defaultCountry: 'KE', now };
const emailRules: ValidationRules = { contact: 'EMAIL', now };

function rejected(b: Beneficiary, rules: ValidationRules) {
  const res = validateBeneficiary(b, rules);
  if (res.ok) throw new Error('expected a rejection');
  return res.rejection;
}

function accepted(b: Beneficiary, rules: ValidationRules): Beneficiary {
  const res = validateBeneficiary(b, rules);
  if (!res.ok) throw new Error(`expected a pass, got ${res.rejection.code}`);
  return res.beneficiary;
}

describe('phone contact', () => {
  it('normalizes a local number with the default country', () => {
    const out = accepted({ ...base, phone: '0712 345 678' }, phoneRules);
    expect(out.phone).toBe('+254712345678');
  });

  it('does not change the beneficiary it was given', () => {
    const input = { ...base, phone: '0712345678' };
    accepted(input, phoneRules);
    expect(input.phone).toBe('0712345678');
  });

  it('rejects a missing phone', () => {
    expect(rejected(base, phoneRules)).toEqual({
      submissionId: 's1',
      code: 'missing_contact',
      detail: 'no phone number',
    });
  });

  it('says why a phone is invalid', () => {
    expect(rejected({ ...base, phone: 'call me' }, phoneRules)).toMatchObject({
      code: 'invalid_phone',
      detail: 'unparseable',
    });
    expect(
      rejected({ ...base, phone: '0712345678' }, { contact: 'PHONE_NUMBER', now }),
    ).toMatchObject({ code: 'invalid_phone', detail: 'needs_country' });
  });

  it('rejects numbers the platform would not take', () => {
    // a real Cook Islands number, but shorter than the platform allows
    expect(rejected({ ...base, phone: '+68271234' }, phoneRules)).toMatchObject({
      code: 'invalid_phone',
      detail: 'not accepted by the disbursement platform',
    });
  });

  it('ignores a missing email', () => {
    const out = accepted({ ...base, phone: '+254712345678' }, phoneRules);
    expect(out.email).toBeUndefined();
  });
});

describe('email contact', () => {
  it('trims and lowercases', () => {
    const out = accepted({ ...base, email: '  Amina.Okoye@Example.ORG ' }, emailRules);
    expect(out.email).toBe('amina.okoye@example.org');
  });

  it('rejects a missing or malformed email', () => {
    expect(rejected(base, emailRules)).toMatchObject({ code: 'missing_contact' });
    for (const bad of ['no-at-sign', 'a@', '@b.org', 'a b@c.org', 'a@-b.org', 'a@b..org']) {
      expect(rejected({ ...base, email: bad }, emailRules).code).toBe('invalid_email');
    }
  });
});

describe('date of birth', () => {
  const rules: ValidationRules = { ...emailRules, verification: 'DATE_OF_BIRTH' };
  const withDob = (verification: string): Beneficiary => ({
    ...base,
    email: 'a@b.org',
    verification,
  });

  it('accepts real dates, including leap days and today', () => {
    expect(accepted(withDob('1990-04-12'), rules).verification).toBe('1990-04-12');
    expect(accepted(withDob('2024-02-29'), rules).verification).toBe('2024-02-29');
    expect(accepted(withDob('2026-12-01'), rules).verification).toBe('2026-12-01');
  });

  it('rejects impossible, malformed and future dates', () => {
    for (const bad of ['1990-02-30', '2023-02-29', '1990-13-01', '12/01/1990', '1990-4-12']) {
      expect(rejected(withDob(bad), rules)).toMatchObject({ code: 'invalid_verification' });
    }
    expect(rejected(withDob('2026-12-02'), rules).detail).toBe('date is in the future');
  });

  it('requires a value', () => {
    expect(rejected({ ...base, email: 'a@b.org' }, rules).code).toBe('missing_verification');
  });
});

describe('year and month', () => {
  const rules: ValidationRules = { ...emailRules, verification: 'YEAR_MONTH' };
  const withYm = (verification: string): Beneficiary => ({
    ...base,
    email: 'a@b.org',
    verification,
  });

  it('accepts a past month and the current month', () => {
    accepted(withYm('1990-12'), rules);
    accepted(withYm('2026-12'), rules);
  });

  it('rejects a bad or future month', () => {
    expect(rejected(withYm('1990-13'), rules).code).toBe('invalid_verification');
    expect(rejected(withYm('1990-00'), rules).code).toBe('invalid_verification');
    expect(rejected(withYm('2027-01'), rules).detail).toBe('month is in the future');
  });
});

describe('pin', () => {
  const rules: ValidationRules = { ...emailRules, verification: 'PIN' };
  const withPin = (verification: string): Beneficiary => ({
    ...base,
    email: 'a@b.org',
    verification,
  });

  it('allows 4 to 8 characters', () => {
    accepted(withPin('1234'), rules);
    accepted(withPin('12345678'), rules);
  });

  it('rejects anything shorter or longer', () => {
    expect(rejected(withPin('123'), rules).code).toBe('invalid_verification');
    expect(rejected(withPin('123456789'), rules).code).toBe('invalid_verification');
  });
});

describe('national id', () => {
  const rules: ValidationRules = { ...emailRules, verification: 'NATIONAL_ID_NUMBER' };

  it('falls back to the national id field', () => {
    const out = accepted({ ...base, email: 'a@b.org', nationalId: 'A1234567' }, rules);
    expect(out.verification).toBe('A1234567');
  });

  it('prefers an explicit verification value', () => {
    const out = accepted(
      { ...base, email: 'a@b.org', nationalId: 'A1', verification: 'B2' },
      rules,
    );
    expect(out.verification).toBe('B2');
  });

  it('rejects an id over 50 characters and a missing one', () => {
    const long = 'x'.repeat(51);
    expect(rejected({ ...base, email: 'a@b.org', nationalId: long }, rules).code).toBe(
      'invalid_verification',
    );
    expect(rejected({ ...base, email: 'a@b.org' }, rules).code).toBe('missing_verification');
  });
});

describe('without a verification rule', () => {
  it('leaves verification alone', () => {
    const out = accepted({ ...base, email: 'a@b.org', verification: 'whatever' }, emailRules);
    expect(out.verification).toBe('whatever');
  });
});

describe('wallet address contact', () => {
  const walletRules: ValidationRules = { contact: 'PHONE_NUMBER_AND_WALLET_ADDRESS', defaultCountry: 'KE', now };
  const emailWalletRules: ValidationRules = { contact: 'EMAIL_AND_WALLET_ADDRESS', now };
  const account = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
  const contract = 'CA7QYNF7SOWQ3GLR2BGMZEHXR6YYVQLLZ5FLQ7P5BYYGSM3WGLYXLFTX';

  it('accepts a valid G account with phone', () => {
    const out = accepted({ ...base, phone: '0712345678', walletAddress: account }, walletRules);
    expect(out.walletAddress).toBe(account);
  });

  it('accepts a valid C contract with email', () => {
    const out = accepted({ ...base, email: 'a@b.org', walletAddress: contract }, emailWalletRules);
    expect(out.walletAddress).toBe(contract);
  });

  it('rejects a missing wallet address', () => {
    expect(rejected({ ...base, phone: '+254712345678' }, walletRules)).toMatchObject({
      code: 'missing_contact',
      detail: 'no wallet address',
    });
  });

  it('rejects an invalid strkey', () => {
    for (const bad of ['not-a-key', 'BAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN', 'GAAZI4TCR']) {
      expect(rejected({ ...base, phone: '+254712345678', walletAddress: bad }, walletRules)).toMatchObject({
        code: 'invalid_address',
      });
    }
  });

  it('rejects a memo on a contract address', () => {
    expect(rejected(
      { ...base, email: 'a@b.org', walletAddress: contract, walletAddressMemo: 'some-memo' },
      emailWalletRules,
    )).toMatchObject({ code: 'invalid_address', detail: 'memos are not supported for contract addresses' });
  });

  it('allows a memo on an account address', () => {
    const out = accepted(
      { ...base, phone: '0712345678', walletAddress: account, walletAddressMemo: 'my-memo' },
      walletRules,
    );
    expect(out.walletAddressMemo).toBe('my-memo');
  });

  it('still requires a valid phone with PHONE_NUMBER_AND_WALLET_ADDRESS', () => {
    expect(rejected({ ...base, walletAddress: account }, walletRules)).toMatchObject({
      code: 'missing_contact',
      detail: 'no phone number',
    });
  });

  it('still requires a valid email with EMAIL_AND_WALLET_ADDRESS', () => {
    expect(rejected({ ...base, walletAddress: account }, emailWalletRules)).toMatchObject({
      code: 'missing_contact',
    });
  });
});

describe('national id country format', () => {
  const rules = (nationalIdCountry: string): ValidationRules => ({
    contact: 'EMAIL',
    verification: 'NATIONAL_ID_NUMBER',
    nationalIdCountry: nationalIdCountry as import('../src/phone.js').CountryCode,
    now,
  });
  const ben = (nationalId: string): Beneficiary => ({ ...base, email: 'a@b.org', nationalId });

  describe('Kenya (KE)', () => {
    it('accepts valid 7-9 digit ids', () => {
      for (const id of ['1234567', '12345678', '123456789']) {
        expect(accepted(ben(id), rules('KE')).verification).toBe(id);
      }
    });

    it('rejects non-numeric or wrong length', () => {
      for (const id of ['A1234567', '1234567890', '']) {
        expect(rejected(ben(id), rules('KE'))).toMatchObject({ code: 'invalid_verification' });
      }
    });

    it('still rejects ids over 50 characters even without KE format', () => {
      const long = '1'.repeat(51);
      expect(rejected(ben(long), rules('KE'))).toMatchObject({ code: 'invalid_verification' });
    });
  });

  describe('unknown country', () => {
    it('falls back to length-only check for a country with no registered format', () => {
      // ZA has no registered format yet, so any string up to 50 bytes passes
      expect(accepted(ben('AB-123456'), rules('ZA')).verification).toBe('AB-123456');
    });
  });

  describe('no nationalIdCountry set', () => {
    it('keeps legacy behavior: length only', () => {
      const legacyRules: ValidationRules = { contact: 'EMAIL', verification: 'NATIONAL_ID_NUMBER', now };
      expect(accepted(ben('ANYFORMAT1'), legacyRules).verification).toBe('ANYFORMAT1');
    });
  });
});
