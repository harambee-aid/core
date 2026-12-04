import { compareIds } from './ids.js';

export interface SampleOptions {
  seed: string;
  size?: number;
  percent?: number;
  exclude?: readonly string[];
}

// fnv-1a, to turn the seed text into a number
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// small seeded generator. good enough to pick a monitoring sample, not for secrets
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickCount(total: number, opts: SampleOptions): number {
  if ((opts.size === undefined) === (opts.percent === undefined)) {
    throw new RangeError('give either size or percent');
  }
  if (opts.size !== undefined) {
    if (!Number.isInteger(opts.size) || opts.size < 0) {
      throw new RangeError('size must be a whole number of 0 or more');
    }
    return Math.min(opts.size, total);
  } else {
    const percent = opts.percent as number;
    if (!Number.isInteger(percent) || percent < 1 || percent > 100) {
      throw new RangeError('percent must be a whole number from 1 to 100');
    }
    return Math.floor((percent * total + 99) / 100);
  }
}

function shufflePick(pool: string[], count: number, random: () => number): string[] {
  for (let i = pool.length - 1; i > pool.length - 1 - count; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j] as string, pool[i] as string];
  }
  return pool.slice(pool.length - count).sort(compareIds);
}

// the same seed and the same ids always give the same sample, whatever order
// the ids arrive in, so a donor can re-run it and check
export function sampleIds(ids: readonly string[], opts: SampleOptions): string[] {
  const excluded = new Set(opts.exclude ?? []);
  const pool = [...new Set(ids)]
    .filter((id) => !excluded.has(id))
    .sort(compareIds);

  const count = pickCount(pool.length, opts);
  const random = mulberry32(hash(opts.seed));
  return shufflePick(pool, count, random);
}

// samples from each group independently and returns a flat list of chosen ids.
// the same seed applied across groups is deterministic per group.
export function stratifiedSampleIds(
  groups: Record<string, readonly string[]>,
  opts: SampleOptions,
): string[] {
  const result: string[] = [];
  for (const [group, ids] of Object.entries(groups)) {
    const groupSeed = `${opts.seed}:${group}`;
    result.push(...sampleIds(ids, { ...opts, seed: groupSeed }));
  }
  return result.sort(compareIds);
}
