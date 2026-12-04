import { describe, expect, it } from 'vitest';
import { mapSubmission, resolvePath, type Submission } from '../src/index.js';

function sub(fields: Record<string, unknown>): Submission {
  return { id: '101', submittedAt: new Date('2026-11-02T08:30:00Z'), fields };
}

describe('resolvePath', () => {
  it('reads a flat key and a literal group key', () => {
    const fields = { phone: '+254700000001', 'household/head_name': 'Amina' };
    expect(resolvePath(fields, 'phone')).toBe('+254700000001');
    expect(resolvePath(fields, 'household/head_name')).toBe('Amina');
  });

  it('reads into repeat groups by index', () => {
    const fields = {
      members: [
        { 'members/name': 'Amina', 'members/age': '34' },
        { 'members/name': 'Brian' },
      ],
    };
    expect(resolvePath(fields, 'members[1]/name')).toBe('Brian');
    expect(resolvePath(fields, 'members[0]/age')).toBe('34');
    expect(resolvePath(fields, 'members[0]')).toEqual(fields.members[0]);
  });

  it('accepts short keys inside a repeat item', () => {
    const fields = { members: [{ name: 'Amina' }] };
    expect(resolvePath(fields, 'members[0]/name')).toBe('Amina');
  });

  it('returns undefined for anything missing', () => {
    expect(resolvePath({}, 'phone')).toBeUndefined();
    expect(resolvePath({ members: [] }, 'members[2]/name')).toBeUndefined();
    expect(resolvePath({ members: 'x' }, 'members[0]/name')).toBeUndefined();
    expect(resolvePath({ members: ['x'] }, 'members[0]/name')).toBeUndefined();
  });
});

describe('mapSubmission', () => {
  const mapping = {
    name: 'head_name',
    phone: 'contact/phone',
    nationalId: 'nid',
    householdSize: 'hh_size',
    verification: 'dob',
  };

  it('maps fields and carries the submission id', () => {
    const out = mapSubmission(
      sub({
        head_name: '  Amina Okoye ',
        'contact/phone': '+254 700 000001',
        nid: 12345678,
        hh_size: '5',
        dob: '1990-04-12',
        unmapped: 'ignored',
      }),
      mapping,
    );
    expect(out).toEqual({
      submissionId: '101',
      name: 'Amina Okoye',
      phone: '+254 700 000001',
      nationalId: '12345678',
      householdSize: 5,
      verification: '1990-04-12',
    });
  });

  it('leaves out blank and missing values', () => {
    const out = mapSubmission(sub({ head_name: '   ', 'contact/phone': '' }), mapping);
    expect(out).toEqual({ submissionId: '101' });
  });

  it('only accepts a whole positive number for household size', () => {
    const size = (v: unknown) => mapSubmission(sub({ hh_size: v }), mapping).householdSize;
    expect(size('3')).toBe(3);
    expect(size(4)).toBe(4);
    expect(size('3 people')).toBeUndefined();
    expect(size('0')).toBeUndefined();
    expect(size('-2')).toBeUndefined();
    expect(size('2.5')).toBeUndefined();
  });

  it('accepts household size written with trailing decimal zeros', () => {
    const size = (v: unknown) => mapSubmission(sub({ hh_size: v }), mapping).householdSize;
    expect(size('4.0')).toBe(4);
    expect(size('4.00')).toBe(4);
    expect(size(4)).toBe(4);
    expect(size('4.5')).toBeUndefined();
    expect(size('0.0')).toBeUndefined();
    expect(size('0')).toBeUndefined();
    expect(size('-1')).toBeUndefined();
    expect(size('1e2')).toBeUndefined();
    expect(size('abc')).toBeUndefined();
  });

  it('ignores mapping entries that were not set', () => {
    const out = mapSubmission(sub({ head_name: 'Amina' }), { name: 'head_name' });
    expect(out).toEqual({ submissionId: '101', name: 'Amina' });
  });
});

describe('mapSubmission - name from multiple fields', () => {
  it('joins two name fields with a space', () => {
    const out = mapSubmission(sub({ first: 'Amina', last: 'Okoye' }), {
      name: ['first', 'last'],
    });
    expect(out.name).toBe('Amina Okoye');
  });

  it('skips a missing or empty part without a stray space', () => {
    const out1 = mapSubmission(sub({ first: 'Amina', last: '' }), { name: ['first', 'last'] });
    expect(out1.name).toBe('Amina');

    const out2 = mapSubmission(sub({ last: 'Okoye' }), { name: ['first', 'last'] });
    expect(out2.name).toBe('Okoye');
  });

  it('returns no name when all parts are empty', () => {
    const out = mapSubmission(sub({}), { name: ['first', 'last'] });
    expect(out.name).toBeUndefined();
  });

  it('a plain string keeps working as before', () => {
    const out = mapSubmission(sub({ head_name: 'Amina Okoye' }), { name: 'head_name' });
    expect(out.name).toBe('Amina Okoye');
  });
});
