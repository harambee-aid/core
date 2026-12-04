import { describe, expect, it } from 'vitest';
import { buildBatch } from '../src/batch.js';
import type { Submission } from '../src/types.js';

// generates a unique invented phone number for each index
function phone(i: number): string {
  return `+254${700000000 + i}`;
}

function sub(i: number): Submission {
  return {
    id: `s${i}`,
    submittedAt: new Date(Date.UTC(2026, 10, 1, 0, 0, i % 60)),
    fields: { phone: phone(i), members: '2' },
  };
}

describe('buildBatch performance', () => {
  it('processes 100,000 unique submissions in under 10 seconds', () => {
    const COUNT = 100_000;
    const submissions: Submission[] = Array.from({ length: COUNT }, (_, i) => sub(i));

    const start = Date.now();
    const result = buildBatch(submissions, {
      name: 'perf-test',
      mapping: { phone: 'phone', householdSize: 'members' },
      validation: { contact: 'PHONE_NUMBER' },
      amount: { rule: { type: 'flat', amount: '10.00' } },
    });
    const ms = Date.now() - start;

    expect(result.transfers).toHaveLength(COUNT);
    expect(result.rejections).toHaveLength(0);
    // note: consistently under 2s on current hardware; 10s is the safety bound
    expect(ms).toBeLessThan(10_000);
    console.info(`buildBatch 100,000 submissions: ${ms}ms`);
  }, 15_000);
});
