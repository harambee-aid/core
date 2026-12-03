import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBatch, REJECTION_CODES, type BatchOptions, type Rejection, type Submission } from '../src/index.js';

interface Example {
  mapping: BatchOptions['mapping'];
  validation: BatchOptions['validation'];
  amount: BatchOptions['amount'];
  submissions: Omit<Submission, 'submittedAt'>[];
  rejections: Rejection[];
}

const document = readFileSync(new URL('../docs/rejections.md', import.meta.url), 'utf8');
const sections = document.split(/^## /m).slice(1).map((section) => {
  const [code, ...body] = section.split('\n');
  return { code: code!, body: body.join('\n') };
});

describe('documented rejection examples', () => {
  it('covers every public rejection code exactly once', () => {
    expect(sections.map((section) => section.code)).toEqual([...REJECTION_CODES]);
  });

  for (const section of sections) {
    const code = section.code;
    it(`produces the exact documented ${code} rejection`, () => {
      const block = /```json\n([\s\S]*?)\n```/.exec(section.body);
      expect(block, 'each section must contain an executable JSON example').not.toBeNull();
      const example = JSON.parse(block![1]!) as Example;
      const now = new Date('2026-12-01T10:00:00Z');
      const result = buildBatch(
        example.submissions.map((submission) => ({
          ...submission,
          submittedAt: new Date('2026-11-02T08:00:00Z'),
        })),
        {
          name: 'Synthetic rejection example',
          mapping: example.mapping,
          validation: { ...example.validation, now },
          amount: example.amount,
          now,
        },
      );
      expect(example.rejections).toHaveLength(1);
      expect(example.rejections[0]?.code).toBe(code);
      expect(result.rejections).toEqual(example.rejections);
      expect(result.transfers.length + result.rejections.length).toBe(example.submissions.length);
    });
  }
});
