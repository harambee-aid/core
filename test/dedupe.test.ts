import { describe, expect, it } from 'vitest';
import { dedupe } from '../src/dedupe.js';
import type { Beneficiary } from '../src/types.js';

const phone = (id: string, number: string, nationalId?: string): Beneficiary => ({
  submissionId: id,
  phone: number,
  ...(nationalId ? { nationalId } : {}),
});

describe('dedupe', () => {
  it('keeps everyone when nobody repeats, in order', () => {
    const list = [phone('a', '+254712345671'), phone('b', '+254712345672')];
    const res = dedupe(list, { contact: 'PHONE_NUMBER' });
    expect(res.unique.map((b) => b.submissionId)).toEqual(['a', 'b']);
    expect(res.rejections).toEqual([]);
  });

  it('handles an empty list', () => {
    expect(dedupe([], { contact: 'EMAIL' })).toEqual({ unique: [], rejections: [] });
  });

  it('keeps the first of a repeated phone', () => {
    const list = [phone('a', '+254712345671'), phone('b', '+254712345671')];
    const res = dedupe(list, { contact: 'PHONE_NUMBER' });
    expect(res.unique.map((b) => b.submissionId)).toEqual(['a']);
    expect(res.rejections).toEqual([
      { submissionId: 'b', code: 'duplicate', detail: 'same phone as a' },
    ]);
  });

  it('points every later repeat at the first', () => {
    const list = [
      phone('a', '+254712345671'),
      phone('b', '+254712345671'),
      phone('c', '+254712345671'),
    ];
    const res = dedupe(list, { contact: 'PHONE_NUMBER' });
    expect(res.rejections.map((r) => r.detail)).toEqual(['same phone as a', 'same phone as a']);
  });

  it('catches a repeated email', () => {
    const list: Beneficiary[] = [
      { submissionId: 'a', email: 'amina@example.org' },
      { submissionId: 'b', email: 'AMINA@example.org' },
    ];
    const res = dedupe(list, { contact: 'EMAIL' });
    expect(res.rejections).toEqual([
      { submissionId: 'b', code: 'duplicate', detail: 'same email as a' },
    ]);
  });

  it('catches the same national id behind different phones', () => {
    const list = [
      phone('a', '+254712345671', 'A1234567'),
      phone('b', '+254712345672', ' a1234567 '),
    ];
    const res = dedupe(list, { contact: 'PHONE_NUMBER' });
    expect(res.rejections).toEqual([
      { submissionId: 'b', code: 'duplicate', detail: 'same national id as a' },
    ]);
  });

  it('follows a chain back to the original', () => {
    const list = [
      phone('a', '+254712345671'),
      phone('b', '+254712345671', 'A1234567'),
      phone('c', '+254712345673', 'A1234567'),
    ];
    const res = dedupe(list, { contact: 'PHONE_NUMBER' });
    expect(res.unique.map((b) => b.submissionId)).toEqual(['a']);
    expect(res.rejections.find((r) => r.submissionId === 'c')?.detail).toBe(
      'same national id as a',
    );
  });

  it('ignores an email when the program pays by phone', () => {
    const list: Beneficiary[] = [
      { submissionId: 'a', phone: '+254712345671', email: 'family@example.org' },
      { submissionId: 'b', phone: '+254712345672', email: 'family@example.org' },
    ];
    expect(dedupe(list, { contact: 'PHONE_NUMBER' }).rejections).toEqual([]);
  });

  it('never repeats the contact in a rejection', () => {
    const list = [phone('a', '+254712345671'), phone('b', '+254712345671')];
    const text = JSON.stringify(dedupe(list, { contact: 'PHONE_NUMBER' }).rejections);
    expect(text).not.toContain('254712345671');
  });
});

describe('wallet address dedup', () => {
  const account1 = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
  const account2 = 'GDQNY3PBOJOKYZSRMK2S7LHHGWZIUISD4QORETLMXEWXBI7KFZZMKTL2';

  it('catches two records sharing the same wallet address', () => {
    const list: Beneficiary[] = [
      { submissionId: 'a', phone: '+254712345671', walletAddress: account1 },
      { submissionId: 'b', phone: '+254712345672', walletAddress: account1 },
    ];
    const res = dedupe(list, { contact: 'PHONE_NUMBER_AND_WALLET_ADDRESS' });
    expect(res.rejections).toEqual([
      { submissionId: 'b', code: 'duplicate', detail: 'same wallet address as a' },
    ]);
  });

  it('keeps records with different wallet addresses', () => {
    const list: Beneficiary[] = [
      { submissionId: 'a', phone: '+254712345671', walletAddress: account1 },
      { submissionId: 'b', phone: '+254712345672', walletAddress: account2 },
    ];
    const res = dedupe(list, { contact: 'PHONE_NUMBER_AND_WALLET_ADDRESS' });
    expect(res.unique).toHaveLength(2);
    expect(res.rejections).toEqual([]);
  });

  it('ignores wallet address when contact type is PHONE_NUMBER', () => {
    const list: Beneficiary[] = [
      { submissionId: 'a', phone: '+254712345671', walletAddress: account1 },
      { submissionId: 'b', phone: '+254712345672', walletAddress: account1 },
    ];
    expect(dedupe(list, { contact: 'PHONE_NUMBER' }).rejections).toEqual([]);
  });
});
