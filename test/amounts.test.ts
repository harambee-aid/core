import { describe, expect, it } from 'vitest';
import {
  createAmountCalculator,
  formatAmount,
  parseAmount,
  sumAmounts,
} from '../src/amounts.js';
import type { Beneficiary } from '../src/types.js';

const person = (householdSize?: number): Beneficiary => ({
  submissionId: 's1',
  ...(householdSize === undefined ? {} : { householdSize }),
});

describe('parseAmount', () => {
  it('reads decimals exactly', () => {
    expect(parseAmount('12.5')).toBe(125000000n);
    expect(parseAmount('12')).toBe(120000000n);
    expect(parseAmount('0.0000001')).toBe(1n);
  });

  it('rejects anything that is not a plain decimal', () => {
    for (const bad of ['', '-1', '1e3', '1,5', '1.', '.5', '12.12345678', ' 1', 'abc']) {
      expect(() => parseAmount(bad)).toThrow(RangeError);
    }
  });

  it('allows the largest platform amount and nothing above it', () => {
    expect(parseAmount('922337203685.4775807')).toBe(9223372036854775807n);
    expect(() => parseAmount('922337203685.4775808')).toThrow(/larger/);
  });
});

describe('formatAmount', () => {
  it('pads to the precision', () => {
    expect(formatAmount(125000000n)).toBe('12.50');
    expect(formatAmount(0n)).toBe('0.00');
    expect(formatAmount(1n, 7)).toBe('0.0000001');
  });

  it('rounds half up', () => {
    expect(formatAmount(parseAmount('0.005'))).toBe('0.01');
    expect(formatAmount(parseAmount('0.0049999'))).toBe('0.00');
    expect(formatAmount(parseAmount('123.455'))).toBe('123.46');
    expect(formatAmount(parseAmount('12.5'), 0)).toBe('13');
  });

  it('refuses a bad precision', () => {
    expect(() => formatAmount(1n, 8)).toThrow(RangeError);
    expect(() => formatAmount(1n, -1)).toThrow(RangeError);
    expect(() => formatAmount(1n, 1.5)).toThrow(RangeError);
  });
});

describe('sumAmounts', () => {
  it('adds without float error', () => {
    expect(sumAmounts(['0.1', '0.2'])).toBe('0.30');
    expect(sumAmounts([])).toBe('0.00');
    expect(sumAmounts(['900000000000.10', '0.20'])).toBe('900000000000.30');
  });
});

describe('flat rule', () => {
  const calc = createAmountCalculator({ rule: { type: 'flat', amount: '25' } });

  it('pays the same to everyone', () => {
    expect(calc(person())).toEqual({ ok: true, amount: '25.00' });
    expect(calc(person(7))).toEqual({ ok: true, amount: '25.00' });
  });
});

describe('per household rule', () => {
  const calc = createAmountCalculator({
    rule: { type: 'per_household', base: '10', perMember: '5.5' },
  });

  it('adds a base to a rate per member', () => {
    expect(calc(person(1))).toEqual({ ok: true, amount: '15.50' });
    expect(calc(person(4))).toEqual({ ok: true, amount: '32.00' });
  });

  it('works without a base', () => {
    const noBase = createAmountCalculator({ rule: { type: 'per_household', perMember: '5' } });
    expect(noBase(person(3))).toEqual({ ok: true, amount: '15.00' });
  });

  it('rejects a missing household size', () => {
    expect(calc(person())).toEqual({
      ok: false,
      rejection: { submissionId: 's1', code: 'invalid_amount', detail: 'household size is missing' },
    });
  });

  it('rounds the total, not each member', () => {
    const odd = createAmountCalculator({ rule: { type: 'per_household', perMember: '3.333' } });
    expect(odd(person(3))).toEqual({ ok: true, amount: '10.00' });
  });
});

describe('tiers rule', () => {
  // 1-2 -> 20, 3-5 -> 35, 6+ -> 50
  const calc = createAmountCalculator({
    rule: {
      type: 'tiers',
      tiers: [{ upTo: 2, amount: '20' }, { upTo: 5, amount: '35' }, { amount: '50' }],
    },
  });

  it('assigns the right tier at each boundary', () => {
    expect(calc(person(1))).toEqual({ ok: true, amount: '20.00' });
    expect(calc(person(2))).toEqual({ ok: true, amount: '20.00' });
    expect(calc(person(3))).toEqual({ ok: true, amount: '35.00' });
    expect(calc(person(5))).toEqual({ ok: true, amount: '35.00' });
    expect(calc(person(6))).toEqual({ ok: true, amount: '50.00' });
    expect(calc(person(100))).toEqual({ ok: true, amount: '50.00' });
  });

  it('rejects a missing household size', () => {
    expect(calc(person())).toEqual({
      ok: false,
      rejection: { submissionId: 's1', code: 'invalid_amount', detail: 'household size is missing' },
    });
  });

  it('applies cap and precision to the tier amount', () => {
    const capped = createAmountCalculator({
      rule: {
        type: 'tiers',
        tiers: [{ upTo: 3, amount: '30' }, { amount: '60' }],
      },
      cap: '45',
    });
    expect(capped(person(2))).toEqual({ ok: true, amount: '30.00' });
    expect(capped(person(10))).toEqual({ ok: true, amount: '45.00' });
  });

  it('throws for bad config: upTo not strictly increasing', () => {
    expect(() =>
      createAmountCalculator({
        rule: {
          type: 'tiers',
          tiers: [{ upTo: 5, amount: '20' }, { upTo: 3, amount: '35' }, { amount: '50' }],
        },
      }),
    ).toThrow(/upTo/);
  });

  it('throws for bad config: last tier is not open-ended', () => {
    expect(() =>
      createAmountCalculator({
        rule: {
          type: 'tiers',
          tiers: [{ upTo: 2, amount: '20' }, { upTo: 5, amount: '50' }],
        },
      }),
    ).toThrow(/open-ended/);
  });

  it('throws for bad config: amount is not a positive decimal', () => {
    expect(() =>
      createAmountCalculator({
        rule: {
          type: 'tiers',
          tiers: [{ upTo: 2, amount: '0' }, { amount: '50' }],
        },
      }),
    ).toThrow(/greater than zero/);
  });
});

describe('cap and precision', () => {
  it('limits large households', () => {
    const calc = createAmountCalculator({
      rule: { type: 'per_household', perMember: '10' },
      cap: '50',
    });
    expect(calc(person(4))).toEqual({ ok: true, amount: '40.00' });
    expect(calc(person(9))).toEqual({ ok: true, amount: '50.00' });
  });

  it('honors the precision option', () => {
    const calc = createAmountCalculator({
      rule: { type: 'flat', amount: '12.5' },
      precision: 0,
    });
    expect(calc(person())).toEqual({ ok: true, amount: '13' });
  });

  it('rejects an amount that rounds to nothing', () => {
    const calc = createAmountCalculator({ rule: { type: 'flat', amount: '0.001' } });
    expect(calc(person())).toMatchObject({ ok: false, rejection: { code: 'invalid_amount' } });
  });

  it('rejects a result above the platform maximum', () => {
    const calc = createAmountCalculator({
      rule: { type: 'per_household', perMember: '900000000000' },
      precision: 7,
    });
    expect(calc(person(11))).toMatchObject({ ok: false, rejection: { detail: expect.stringContaining('larger') } });
  });
});

describe('config errors', () => {
  it('fails early with the name of the bad field', () => {
    expect(() => createAmountCalculator({ rule: { type: 'flat', amount: 'ten' } })).toThrow(
      /rule\.amount/,
    );
    expect(() => createAmountCalculator({ rule: { type: 'flat', amount: '0' } })).toThrow(
      /greater than zero/,
    );
    expect(() =>
      createAmountCalculator({ rule: { type: 'per_household', perMember: '-1' } }),
    ).toThrow(/rule\.perMember/);
    expect(() => createAmountCalculator({ rule: { type: 'flat', amount: '5' }, cap: '0' })).toThrow(
      /cap/,
    );
    expect(() =>
      createAmountCalculator({ rule: { type: 'flat', amount: '5' }, cap: '9.999', precision: 2 }),
    ).toThrow(/decimal places/);
    expect(() =>
      createAmountCalculator({ rule: { type: 'flat', amount: '5' }, precision: 9 }),
    ).toThrow(/precision/);
  });
});
