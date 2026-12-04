import { describe, expect, it } from 'vitest';
import { sampleIds, stratifiedSampleIds } from '../src/sample.js';

const ids = Array.from({ length: 40 }, (_, i) => String(i + 1));

describe('sampleIds', () => {
  it('gives the same sample for the same seed', () => {
    expect(sampleIds(ids, { seed: 'nov', size: 8 })).toEqual(sampleIds(ids, { seed: 'nov', size: 8 }));
  });

  it('does not depend on the order or repeats in the input', () => {
    const shuffled = [...ids].reverse().concat(ids.slice(0, 5));
    expect(sampleIds(shuffled, { seed: 'nov', size: 8 })).toEqual(
      sampleIds(ids, { seed: 'nov', size: 8 }),
    );
  });

  it('changes with the seed', () => {
    const results = new Set(
      ['a', 'b', 'c', 'd', 'e', 'f'].map((seed) => sampleIds(ids, { seed, size: 8 }).join(',')),
    );
    expect(results.size).toBeGreaterThan(1);
  });

  it('returns the requested number of distinct ids from the input, sorted', () => {
    const sample = sampleIds(ids, { seed: 'nov', size: 8 });
    expect(sample).toHaveLength(8);
    expect(new Set(sample).size).toBe(8);
    expect(sample.every((id) => ids.includes(id))).toBe(true);
    expect(sample).toEqual([...sample].sort((a, b) => Number(a) - Number(b)));
  });

  it('takes a percentage, rounding up', () => {
    expect(sampleIds(ids.slice(0, 25), { seed: 's', percent: 10 })).toHaveLength(3);
    expect(sampleIds(ids, { seed: 's', percent: 100 })).toHaveLength(40);
    expect(sampleIds(['1'], { seed: 's', percent: 1 })).toEqual(['1']);
  });

  it('handles small and empty pools', () => {
    expect(sampleIds(['1', '2'], { seed: 's', size: 10 })).toEqual(['1', '2']);
    expect(sampleIds(ids, { seed: 's', size: 0 })).toEqual([]);
    expect(sampleIds([], { seed: 's', percent: 10 })).toEqual([]);
  });

  it('rejects unclear or bad options', () => {
    expect(() => sampleIds(ids, { seed: 's' })).toThrow(/either size or percent/);
    expect(() => sampleIds(ids, { seed: 's', size: 1, percent: 10 })).toThrow(/either/);
    expect(() => sampleIds(ids, { seed: 's', size: -1 })).toThrow(RangeError);
    expect(() => sampleIds(ids, { seed: 's', size: 1.5 })).toThrow(RangeError);
    expect(() => sampleIds(ids, { seed: 's', percent: 0 })).toThrow(RangeError);
    expect(() => sampleIds(ids, { seed: 's', percent: 101 })).toThrow(RangeError);
  });

  it('excludes given ids before sampling', () => {
    const sample = sampleIds(ids, { seed: 'nov', size: 8, exclude: ['1', '2', '3'] });
    expect(sample).toHaveLength(8);
    expect(sample).not.toContain('1');
    expect(sample).not.toContain('2');
    expect(sample).not.toContain('3');
  });

  it('gives the same result when exclude list has the same members, regardless of order', () => {
    const a = sampleIds(ids, { seed: 'nov', size: 8, exclude: ['5', '10', '15'] });
    const b = sampleIds(ids, { seed: 'nov', size: 8, exclude: ['15', '5', '10'] });
    expect(a).toEqual(b);
  });

  it('excludes duplicates silently', () => {
    const sample = sampleIds(ids, { seed: 'nov', size: 8, exclude: ['1', '1', '2'] });
    expect(sample).not.toContain('1');
    expect(sample).not.toContain('2');
  });
});

describe('stratifiedSampleIds', () => {
  it('samples from each group independently', () => {
    const groups = {
      north: Array.from({ length: 20 }, (_, i) => `n${i + 1}`),
      south: Array.from({ length: 20 }, (_, i) => `s${i + 1}`),
    };
    const sample = stratifiedSampleIds(groups, { seed: 'nov', size: 3 });
    const northPicked = sample.filter((id) => id.startsWith('n'));
    const southPicked = sample.filter((id) => id.startsWith('s'));
    expect(northPicked).toHaveLength(3);
    expect(southPicked).toHaveLength(3);
    expect(sample).toHaveLength(6);
  });

  it('returns ids sorted', () => {
    const groups = { a: ['a3', 'a1', 'a2'], b: ['b2', 'b1'] };
    const sample = stratifiedSampleIds(groups, { seed: 'x', size: 2 });
    expect(sample).toEqual([...sample].sort());
  });

  it('is deterministic: same seed gives same result', () => {
    const groups = {
      x: Array.from({ length: 15 }, (_, i) => `x${i}`),
      y: Array.from({ length: 15 }, (_, i) => `y${i}`),
    };
    expect(stratifiedSampleIds(groups, { seed: 'q', size: 4 })).toEqual(
      stratifiedSampleIds(groups, { seed: 'q', size: 4 }),
    );
  });

  it('honours exclude within each group', () => {
    const groups = { a: ['a1', 'a2', 'a3', 'a4', 'a5'] };
    const sample = stratifiedSampleIds(groups, { seed: 's', size: 3, exclude: ['a1', 'a2'] });
    expect(sample).not.toContain('a1');
    expect(sample).not.toContain('a2');
    expect(sample).toHaveLength(3);
  });
});
