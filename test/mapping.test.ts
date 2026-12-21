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

describe('mapSubmission strips invisible characters', () => {
  const mapping = {
    name: 'head_name',
    phone: 'phone',
    email: 'email',
    nationalId: 'nid',
    verification: 'dob',
    householdSize: 'hh_size',
  };

  // Escapes, not raw characters: the PR safety check rejects invisible code points in a diff.
  const noise = [
    ['zero-width space', '\u200B'],
    ['byte order mark', '\uFEFF'],
    ['left-to-right mark', '\u200E'],
    ['right-to-left mark', '\u200F'],
  ] as const;

  for (const [label, ch] of noise) {
    it(`removes a ${label} at the start, middle and end`, () => {
      const out = mapSubmission(
        sub({
          head_name: `${ch}Amina${ch} Okoye${ch}`,
          phone: `${ch}0712${ch}345678${ch}`,
          email: `${ch}amina${ch}@example.test${ch}`,
          nid: `${ch}ID${ch}-1001${ch}`,
          dob: `${ch}1990${ch}-04-12${ch}`,
          hh_size: `${ch}4${ch}`,
        }),
        mapping,
      );
      expect(out).toEqual({
        submissionId: '101',
        name: 'Amina Okoye',
        phone: '0712345678',
        email: 'amina@example.test',
        nationalId: 'ID-1001',
        verification: '1990-04-12',
        householdSize: 4,
      });
    });
  }

  it('removes a zero-width joiner at the start, middle and end of Latin names and non-name fields', () => {
    const zwj = '\u200D';
    const out = mapSubmission(
      sub({
        head_name: `${zwj}Ami${zwj}na${zwj}`,
        phone: `${zwj}0712${zwj}345678${zwj}`,
        email: `${zwj}amina${zwj}@example.test${zwj}`,
        nid: `${zwj}ID${zwj}-1001${zwj}`,
        dob: `${zwj}1990${zwj}-04-12${zwj}`,
        hh_size: `${zwj}4${zwj}`,
      }),
      mapping,
    );
    expect(out).toEqual({
      submissionId: '101',
      name: 'Amina',
      phone: '0712345678',
      email: 'amina@example.test',
      nationalId: 'ID-1001',
      verification: '1990-04-12',
      householdSize: 4,
    });
  });

  it('keeps a zero-width joiner in script contexts inside a name', () => {
    const zwj = '\u200D';
    const devanagariConjunct = '\u0930\u094D' + zwj + '\u092F';
    const malayalamTrailingChillu = '\u0D28\u0D4D' + zwj;
    const arabicJoined = '\u0645' + zwj + '\u0646';

    expect(
      mapSubmission(sub({ head_name: `${zwj}${devanagariConjunct}${zwj}` }), { name: 'head_name' })
        .name,
    ).toBe(devanagariConjunct);

    expect(
      mapSubmission(sub({ head_name: `${zwj}${malayalamTrailingChillu}` }), { name: 'head_name' })
        .name,
    ).toBe(malayalamTrailingChillu);

    expect(
      mapSubmission(sub({ head_name: `${zwj}${arabicJoined}${zwj}` }), { name: 'head_name' }).name,
    ).toBe(arabicJoined);

    // Non-name fields strip zero-width joiners even around script characters.
    expect(
      mapSubmission(sub({ nid: devanagariConjunct }), { nationalId: 'nid' }).nationalId,
    ).toBe('\u0930\u094D\u092F');
  });

  it('strips invisible characters from multi-field names', () => {
    const out = mapSubmission(
      sub({
        first: '\u200BAmina\u200E',
        last: '\uFEFFOkoye\u200F',
      }),
      { name: ['first', 'last'] },
    );
    expect(out.name).toBe('Amina Okoye');
  });

  it('drops a value that is only invisible characters', () => {
    const out = mapSubmission(sub({ head_name: '\u200B\uFEFF\u200E\u200F\u200D' }), {
      name: 'head_name',
    });
    expect(out).toEqual({ submissionId: '101' });
  });
});
