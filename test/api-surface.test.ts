import { describe, expect, it } from 'vitest';
import * as api from '../src/index.js';

// snapshot of the public API names. if a name disappears the test fails,
// which catches accidental removals before they reach dependents
const EXPECTED_EXPORTS = [
  'REJECTION_CODES',
  'buildBatch',
  'buildReport',
  'createAmountCalculator',
  'dedupe',
  'formatAmount',
  'isSupportedCountry',
  'mapSubmission',
  'normalizePhone',
  'parseAmount',
  'renderReportCsv',
  'renderReportMarkdown',
  'resolvePath',
  'sampleIds',
  'sumAmounts',
  'validateBeneficiary',
] as const;

describe('public API surface', () => {
  it('exports every name in the snapshot', () => {
    for (const name of EXPECTED_EXPORTS) {
      expect(api, `"${name}" was removed from the public API`).toHaveProperty(name);
    }
  });

  it('snapshot covers all current exports (update it when you add one)', () => {
    const actual = Object.keys(api).sort();
    const expected = [...EXPECTED_EXPORTS].sort();
    expect(actual).toEqual(expected);
  });
});
