import { describe, expect, it } from 'vitest';
import { resolvePath } from '../src/mapping.js';
import { normalizePhone, type CountryCode } from '../src/phone.js';

// Seeded PRNG (mulberry32) so any fuzz failure can be reproduced deterministically.
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

const ALPHABET =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' +
  '+-()[]/._ \t\r\n\0\x01\x07\x1b\x7f' +
  '\\"\'`:;!@#$%^&*=<>?|~' +
  '٠١٢٣٤٥٦٧٨٩éüñ中😀';

const PROTO_KEYS = [
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
];

function randomString(rng: () => number, maxLen: number): string {
  const len = Math.floor(rng() * (maxLen + 1));
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ALPHABET[Math.floor(rng() * ALPHABET.length)];
  }
  return out;
}

describe('fuzz: resolvePath', () => {
  it('never reads prototype properties at top level or inside repeat groups', () => {
    const fields: Record<string, unknown> = {
      name: 'Test Person',
      members: [{ 'members/name': 'Child One' }, {}],
    };

    for (const key of PROTO_KEYS) {
      expect(resolvePath(fields, key)).toBeUndefined();
      expect(resolvePath(fields, `${key}[0]`)).toBeUndefined();
      expect(resolvePath(fields, `${key}[0]/${key}`)).toBeUndefined();
      expect(resolvePath(fields, `members[0]/${key}`)).toBeUndefined();
      expect(resolvePath(fields, `members[1]/${key}`)).toBeUndefined();
    }
  });

  it('never throws on 3,000 seeded random paths including long strings and control chars', () => {
    const rng = createRng(0x5eed0064);
    const fields: Record<string, unknown> = {
      'group/name': 'Amina Test',
      members: [
        { 'members/name': 'First', role: 'head' },
        null,
        'scalar',
        42,
      ],
      notArray: { '0': 'nope' },
    };

    const edgeCases = [
      '',
      '[]',
      '[0]',
      'members[]',
      'members[-1]',
      'members[999999999999999999999]',
      'members[0]/',
      'members[1]/name',
      'members[2]/name',
      'members[3]/name',
      'notArray[0]',
      '\0\x01\x02\x1f\x7f',
      'a'.repeat(10_000),
      `${'a'.repeat(5_000)}[0]/${'b'.repeat(5_000)}`,
      ...PROTO_KEYS,
    ];

    for (const path of edgeCases) {
      expect(() => resolvePath(fields, path)).not.toThrow();
    }

    for (let i = 0; i < 3_000; i++) {
      const maxLen = i % 100 === 0 ? 4_000 : 80;
      const path = randomString(rng, maxLen);
      expect(() => resolvePath(fields, path)).not.toThrow();
    }
  });
});

describe('fuzz: normalizePhone', () => {
  it('never throws on 3,000 seeded random inputs including long strings and control chars', () => {
    const rng = createRng(0x5eed0065);
    const countries: (CountryCode | undefined)[] = [undefined, 'KE', 'UG', 'TZ', 'US', 'GB'];

    const edgeCases = [
      '',
      '   ',
      '+',
      '00',
      '00000000000000000000000000000000',
      '\0\x01\x07\x1b\x7f',
      '0'.repeat(10_000),
      `+${'9'.repeat(10_000)}`,
      ...PROTO_KEYS,
    ];

    for (const input of edgeCases) {
      for (const country of countries) {
        expect(() => normalizePhone(input, country)).not.toThrow();
      }
    }

    for (let i = 0; i < 3_000; i++) {
      const maxLen = i % 100 === 0 ? 4_000 : 40;
      const input = randomString(rng, maxLen);
      const country = countries[i % countries.length];
      expect(() => normalizePhone(input, country)).not.toThrow();
    }
  });
});
